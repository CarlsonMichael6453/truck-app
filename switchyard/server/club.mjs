import {randomBytes,randomInt,createHash,createHmac,webcrypto} from 'node:crypto';
import {MAX_CREW,PROTOCOL,REPORTS,SIGNALS,int,validBuild,cleanBuild,plain} from '../shared/catalog.mjs';
import {packPose,alphabet,isCode,challengeText,exact,tag,tags,scene,joinedMessage,validAlias,CAPS,STREAM,stepTicks,unpackInput} from '../shared/wire.mjs';
import {DT,NET_HZ,idle,validInput,vehicle,drive,resetVehicle,newRun,stepRun,enterRelay,tune} from '../shared/drive.mjs';
import {routes,pointsOfInterest} from '../shared/roads.mjs';
import {convoyTracker,chordRoot,CHORD_WINDOW} from '../shared/convoy.mjs';
import * as events from '../shared/activities.mjs';
import * as clubhouse from '../shared/clubhouse.mjs';
import {openStore} from './store.mjs';
import {Visitors,bucket} from './limits.mjs';
const secret=n=>randomBytes(n).toString('base64url');
const makeCode=()=>Array.from({length:12},()=>alphabet[randomInt(alphabet.length)]).join('');
const digest=s=>createHash('sha256').update(s).digest('base64url');
const chance=()=>randomInt(0x100000000)/0x100000000;
// A viewer's private handle for another device. Stable across rooms, so a
// mute or block made once keeps applying. Cached: rosters ask constantly.
const pairTag=(viewerKey,otherKey)=>createHmac('sha256',viewerKey).update(otherKey).digest('base64url').slice(0,16);
function viewerTag(viewer,other){
  let t=viewer.tagCache.get(other.key);
  if(!t){
    t=pairTag(viewer.key,other.key);
    viewer.tagCache.set(other.key,t);
  }
  return t;
}
const blocks=(a,b)=>a.blocks.has(viewerTag(a,b));
const visible=(a,b)=>a===b||(!blocks(a,b)&&!blocks(b,a));
const REST=Object.freeze(idle());
// Pacing of the tick-accurate input stream, in 60 Hz steps.
//   credit   steps a driver may be owed after a stall; also the speed limit:
//            nobody is ever integrated faster than real time plus this.
//   catchUp  most steps integrated per server step while working off a stall.
//   cushion  how far behind arrival a step is integrated, so ordinary jitter
//            never leaves the truck without input. Adapts between min and max.
//   halt     steps a moving truck may go without input before it is stopped.
// A stall of up to 1.5 s is forgiven in full, the same window 0.9 allowed
// before it halted a truck. Past it the truck stops where it was confirmed.
export const PACE=Object.freeze({credit:90,catchUp:3,queue:120,cushion:4,cushionMin:3,cushionMax:12,halt:90,calm:200});
const newStream=()=>({q:[],queued:0,seen:0,offset:null,cushion:PACE.cushion,credit:PACE.cushionMax,starve:0,under:0,slack:Infinity,calm:0});
function clearStream(p){
  const s=p.stream;
  if(s){s.q.length=0;s.queued=0;s.offset=null;s.under=0;s.starve=0}
}
function halt(p){
  const v=p.v;
  v.speed=0;v.turn=0;v.acc=0;v.lat=0;p.u=idle();
}
// Every teleport, stop and rejoin starts a new epoch. Steps reported for the
// previous one are void, wherever they are in flight.
function restart(p){halt(p);p.reset++;clearStream(p)}
function withdraw(p){
  p.riding=false;
  const r=p.room;
  if(r.run&&![...r.members.values()].some(o=>o.riding))r.run=null;
}
function ride(p){
  p.riding=true;
  enterRelay(p.v,p.slot,p.room.run);restart(p);
}
function summary(p){
  const pose=packPose(p.id,p.v,p.reset,p.ack);
  const signature=pose.slice(1,-1).join(',');
  // A truck waiting on late input keeps reporting, so viewers hold it still
  // instead of coasting it forward from a stale pose.
  p.changed=p.signature!==signature||!!p.stream?.starve;p.signature=signature;
  return pose;
}
export const budget=(rate,limit=rate,now=()=>performance.now())=>bucket(rate,limit,now);
function send(ws,message){
  if(!ws||ws.readyState!==1)return;
  if(ws.bufferedAmount>131072){ws.close(1013,'Slow connection');return}
  ws.send(JSON.stringify(message));
}
const fail=(ws,reason)=>send(ws,{type:'error',reason});
const done=(ws,reason)=>{
  if(!ws)return;
  send(ws,{type:'ended',reason});ws.close(1000,'Goodbye');
};
async function authenticate(m,nonce,origin){
  if(!exact(m,['type','publicKey','signature','version'])||m.type!=='proof'||m.version!==PROTOCOL||
    typeof m.publicKey!=='string'||typeof m.signature!=='string'||!/^[\w-]{87}$/.test(m.publicKey)||!/^[\w-]{86}$/.test(m.signature))return null;
  const raw=Buffer.from(m.publicKey,'base64url'),sig=Buffer.from(m.signature,'base64url');
  if(raw.length!==65||raw[0]!==4||sig.length!==64||raw.toString('base64url')!==m.publicKey||sig.toString('base64url')!==m.signature)return null;
  const subtle=webcrypto.subtle;
  const pub=await subtle.importKey('raw',raw,{name:'ECDSA',namedCurve:'P-256'},false,['verify']);
  const ok=await subtle.verify({name:'ECDSA',hash:'SHA-256'},pub,sig,challengeText(nonce,origin));
  return ok?digest(raw):null;
}
// All identifiers with global scope stay on the authority. Other clients receive
// room-local ids and pairwise mute/block handles, never a signing key or token.
export class Club{
  constructor({graceMs=180000,hostGraceMs=45000,roomMs=14400000,inviteMs=1800000,reportNetwork=false,clock,store,visitors,limits}={}){
    // A seat is kept for graceMs after a drop. A dropped host keeps the room
    // for hostGraceMs, then a connected driver takes over.
    this.graceMs=graceMs;this.hostGraceMs=Math.min(hostGraceMs,graceMs);this.roomMs=roomMs;this.inviteMs=inviteMs;
    this.reportNetwork=reportNetwork;
    this.clock={now:()=>Date.now(),mono:()=>performance.now(),...clock};
    this.store=store??openStore('',{now:this.clock.now});
    this.visitors=visitors??new Visitors({limits,now:this.clock.mono});
    this.rooms=new Set();this.codes=new Map();this.tickets=new Map();this.accounts=new Map();
    this.reports=[];this.sockets=new Set();this.sessions=new Map();this.seq=0;this.tickCount=0;
    this.reportBudget=this.budget(.2,40);
    // Counters an operator can read: trucks stopped for stalling, and
    // reported steps that had to be dropped.
    this.stats={stalls:0,dropped:0,faults:0};this.lastFault='';
    this.houses=new Map();this.houseCodes=new Map();this.live=new Map();
    for(const raw of this.store.clubs.all()){
      const h=clubhouse.cleanHouse(raw);
      if(h){this.houses.set(h.id,h);this.houseCodes.set(h.code,h)}
    }
    this.lastBeat=-Infinity;this.lastPurge=this.clock.now();
  }
  budget(rate,limit=rate){return bucket(rate,limit,this.clock.mono)}
  freshCode(){
    let code;
    do{code=makeCode()}while(this.codes.has(code)||this.houseCodes.has(code));
    return code;
  }
  rotate(r){
    this.codes.delete(r.code);
    r.code=this.freshCode();
    r.inviteUntil=this.clock.now()+this.inviteMs;this.codes.set(r.code,r);
  }
  roster(r){
    const house=r.house;
    for(const p of r.members.values()){
      if(!p.ws)continue;
      const host=r.host===p.id;
      const crew=[];
      for(const other of r.members.values()){
        if(!visible(p,other))continue;
        // During a Build-Off the others see the truck as it arrived until
        // the lineup, so the reveal is a reveal.
        crew.push({id:other.id,alias:other.alias,slot:other.slot,host:other.id===r.host,zone:other.zone,build:other===p?other.build:other.veil??other.build,
          online:!!other.ws,riding:other.riding&&!!r.run&&!r.run.finish,tag:other===p?'':viewerTag(p,other),lights:other.lights});
      }
      const message={type:'room',crew,host,locked:r.locked,code:host?r.code:'',inviteUntil:host?r.inviteUntil:0,
        until:r.until,time:r.time,weather:r.weather,pin:r.pin,chord:r.chord};
      // The crew wall lists members who are away too. A block applies to
      // them in both directions, from the blocks they last brought.
      if(house)message.club=clubhouse.houseView(house,p.key,{
        tagOf:key=>viewerTag(p,{key}),
        hidden:m=>{
          const o=this.accounts.get(m.key);
          return o?.room===r?!visible(p,o):p.blocks.has(viewerTag(p,m))||m.blocks.includes(pairTag(m.key,p.key));
        },
        here:key=>{const o=this.accounts.get(key);return o?.room===r?o.id:''}});
      send(p.ws,message);
    }
  }
  snapshots(r,now,force=true){
    const live=[...r.members.values()].filter(p=>p.ws);
    const data=live.map(p=>summary(p));
    for(const p of live){
      if(p.ws.bufferedAmount>65536)continue;
      // Garage edits and privacy changes have their own immediate events.
      // Only moving road views need a full 20 Hz stream. Retain a sparse
      // heartbeat at rest and for map views in the garage.
      const periodic=!force&&now-(p.lastSnap??0)<990;
      if(periodic&&p.zone==='garage')continue;
      const poses=[];
      let changing=false;
      for(const [i,other] of live.entries()){
        if((other.zone!=='road'&&p!==other)||!visible(p,other))continue;
        if(other.changed)changing=true;
        poses.push(data[i]);
      }
      if(periodic&&!changing)continue;
      p.lastSnap=now;
      // Nonparticipants keep their current world position, clock and travel
      // controls. An offer has no driver ids, credits or event authority.
      const run=p.riding&&r.run?{...r.run}:null;
      const offer=!run&&r.run&&!r.run.finish?{start:r.run.start,route:r.run.route,gate:r.run.gate}:null;
      if(run?.finish)run.credits=[...r.members.values()].filter(o=>o.riding&&visible(p,o)).map(o=>({id:o.id,gates:o.gates}));
      if(run?.by&&!r.members.has(run.by))run.by='';
      if(run?.by&&!visible(p,r.members.get(run.by)))run.by='';
      send(p.ws,{type:'snap',seq:this.seq,now,poses,run,offer});
    }
  }
  connect(ws,origin,visitor='local'){
    const nonce=secret(24);
    const limit=this.budget(50,80),errors=this.budget(.75,8),enter=this.budget(.5,5);
    const session={phase:'challenge',key:'',member:null,alive:true,visitor,since:this.clock.now()};
    this.sockets.add(ws);this.sessions.set(ws,session);
    const invalid=(reason='invalid')=>{
      if(errors())fail(ws,reason);else ws.close(1008,'Invalid input');
    };
    ws.on('error',()=>{ws.terminate()});
    ws.on('pong',()=>{session.alive=true});
    ws.isAlive=()=>{if(!session.alive)return false;session.alive=false;return true};
    ws.on('close',()=>{
      this.sockets.delete(ws);this.sessions.delete(ws);session.phase='closed';
      const p=session.member;
      if(!p||p.ws!==ws)return;
      this.offline(p);this.roster(p.room);
    });
    // A fault while handling one driver's message must not end every meet.
    // It is logged, counted, and costs that driver their connection; the
    // seat is kept, so they can come straight back.
    ws.on('message',(buf,binary)=>handle(buf,binary).catch(error=>{
      this.fault('message',error);
      try{ws.close(1011,'Server error')}catch{}
    }));
    const handle=async (buf,binary)=>{
      if(binary||!limit()){ws.close(1008,'Payload limit');return}
      let m;
      try{m=JSON.parse(buf.toString('utf8'))}catch{invalid();return}
      if(!plain(m)||typeof m.type!=='string'){invalid();return}
      if(session.phase==='challenge'){
        session.phase='checking';
        const key=await authenticate(m,nonce,origin).catch(()=>null);
        if(session.phase!=='checking'||ws.readyState!==1)return;
        if(!key){fail(ws,'identity');ws.close(1008,'Identity rejected');return}
        session.key=key;session.phase='verified';
        send(ws,{type:'verified'});return;
      }
      if(session.phase==='verified'){
        if(!enter()){invalid('slow');return}
        if(!joinedMessage(m)||!validBuild(m.build)){invalid();return}
        const p=this.enter(ws,session.key,m,session);
        if(p){session.member=p;session.phase='joined'}
        return;
      }
      const p=session.member;
      if(session.phase!=='joined'||!p||p.ws!==ws||!p.room.members.has(p.id)){invalid('access');return}
      // The first thing a resumed client says proves it holds the rotated
      // ticket, so the one it presented can be retired.
      if(p.spare){this.tickets.delete(p.spare);p.spare=''}
      if(!this.action(p,m,invalid))invalid();
    };
    send(ws,{type:'challenge',nonce,version:PROTOCOL});
  }
  fault(where,error){
    this.stats.faults++;
    this.lastFault=where+': '+(error?.message??error);
    if(this.stats.faults<=20)console.error('Switchyard fault in '+where+':',error?.stack??error);
  }
  offline(p){
    const now=this.clock.now();
    p.ws=null;p.last=0;restart(p);
    p.expires=now+this.graceMs;p.hostExpires=now+this.hostGraceMs;
  }
  // Tonight's meet behind a permanent clubhouse code, if one is open.
  houseRoom(house,now){
    const r=this.live.get(house.id);
    return r&&r.until>now?r:null;
  }
  open(key,m,session,now,house=null){
    const visitor=session.visitor;
    const release=this.visitors.room(visitor,this.rooms.size);
    if(!release)return null;
    const r={id:secret(12),members:new Map(),banned:new Set(),host:'',until:now+this.roomMs,locked:false,time:m.time,weather:m.weather,run:null,pin:-1,
      release,departed:[],warned:0,convoy:convoyTracker(),convoyAt:0,activity:null,house,chord:chordRoot(house?house.seed:randomInt(0x7fffffff))};
    this.rotate(r);this.rooms.add(r);
    if(house)this.live.set(house.id,r);
    return r;
  }
  enter(ws,key,m,session){
    const now=this.clock.now();
    if(this.store.deny.has(this.store.handle(key))){fail(ws,'suspended');ws.close(1008,'Suspended');return null}
    let r,p,presented='',resumed=false,house=null,enrol=false;
    if(m.op==='resume'){
      presented=digest(m.value);
      p=this.tickets.get(presented);
      if(!p||p.key!==key||p.room.until<=now||(!p.ws&&p.expires<=now))return fail(ws,'expired');
      resumed=true;
    }else{
      if(m.op==='join'){
        r=this.codes.get(m.value);
        if(!r&&(house=this.houseCodes.get(m.value))){
          // A clubhouse code names the crew, not one evening. Members always
          // get in; newcomers only while enrolment is open.
          const verdict=clubhouse.admit(house,key);
          if(!['member','enrol'].includes(verdict))return fail(ws,'unavailable');
          enrol=verdict==='enrol';
          r=this.houseRoom(house,now);
        }
        if(!r&&!house)return fail(ws,'unavailable');
      }
      const seat=this.accounts.get(key);
      if(seat){
        // Coming back to the same meet reclaims the seat, whether or not the
        // old connection has been noticed as dead. Anywhere else, a live
        // seat means another window; a dropped one is simply given up.
        if(r&&seat.room===r){p=seat;resumed=true;presented=p.ticket}
        else if(seat.ws)return fail(ws,'already');
        else this.remove(seat,'left');
      }
    }
    if(resumed){
      r=p.room;
      if(r.banned.has(key)||r.until<=now)return fail(ws,'unavailable');
      if(p.ws){const old=p.ws;p.ws=null;done(old,'replaced')}
      for(const old of [p.ticket,p.spare])if(old&&old!==presented)this.tickets.delete(old);
      p.spare=presented;
      p.ack=0;p.last=0;p.stream=null;restart(p);
      // Resume restores the authoritative build and privacy state.
    }else{
      const fresh=!r;
      if(fresh){
        r=this.open(key,m,session,now,house);
        if(!r)return fail(ws,'busy');
      }else{
        const member=house&&!enrol;
        if(r.until<=now||r.members.size>=MAX_CREW||r.banned.has(key)||(!member&&(r.locked||(!house&&r.inviteUntil<=now))))return fail(ws,'unavailable');
      }
      const slot=Array.from({length:MAX_CREW},(_,i)=>i).find(i=>![...r.members.values()].some(member=>member.slot===i));
      p={id:secret(12),key,alias:m.alias,room:r,slot,zone:'garage',build:cleanBuild(m.build),tune:tune(m.build),u:idle(),v:vehicle(slot),ack:0,reset:0,
         last:0,riding:false,gates:0,blocks:new Set(m.blocks),mutes:new Set(m.mutes),lights:true,tagCache:new Map(),visitor:session.visitor,
         stream:null,spare:'',ticket:'',honk:-Infinity,recent:[],offers:[],veil:null,limit:{
           drive:this.budget(40,60),design:this.budget(.08,2),social:this.budget(.65,3),custom:this.budget(5,8),manage:this.budget(3,10),jump:this.budget(.6,3),report:this.budget(.05,2)}};
      const owner=r.members.get(r.host);
      if(owner&&!visible(owner,p)){
        if(fresh)this.end(r,'closed');
        return fail(ws,'unavailable');
      }
      if(!r.host)r.host=p.id;
      r.members.set(p.id,p);this.accounts.set(key,p);
      const home=r.house;
      if(home){
        if(enrol&&home===house)clubhouse.enrol(home,key,{alias:p.alias,build:p.build,now});
        if(clubhouse.touch(home,key,{alias:p.alias,build:p.build,blocks:p.blocks,now}))this.store.clubs.put(home);
      }
    }
    const ticket=secret(24);p.ticket=digest(ticket);this.tickets.set(p.ticket,p);
    p.ws=ws;p.expires=0;
    // `policy` lets the player say truthfully what happens to a report here.
    send(ws,{type:'entered',id:p.id,ticket,slot:p.slot,zone:p.zone,resumed,caps:CAPS.steps|CAPS.resume,grace:this.graceMs,
      policy:{reportDays:this.store.durable?this.store.keep.reportDays:0}});
    this.roster(r);this.snapshots(r,now);
    if(r.activity)this.announce(r,p);
    return p;
  }
  // The host can always see and manage every seat. A driver who has blocked
  // the host, or whom the host has blocked, cannot stay in that host's meet.
  settle(r){
    const host=r.members.get(r.host);
    if(!host)return;
    let banned=false;
    for(const o of [...r.members.values()]){
      if(o===host||visible(host,o))continue;
      if(blocks(host,o)){
        // In a clubhouse, tonight's host cannot remove someone who looks
        // after the house by blocking them. The host steps out instead.
        if(this.standing(r,o)>this.standing(r,host)){this.remove(host,'left');return}
        r.banned.add(o.key);banned=true;this.forget(o,'removed');
      }else this.forget(o,'left');
    }
    // A removed guest still knows the invite. Retire it.
    if(banned)this.rotate(r);
  }
  // Standing in a clubhouse: founder 2, keeper 1, member 0, guest -1.
  // Everyone is equal in an ordinary meet.
  standing(r,q){return r.house?clubhouse.rank(clubhouse.memberOf(r.house,q.key)?.role??''):0}
  successor(r){
    const pool=[...r.members.values()];
    const clashes=c=>pool.reduce((n,o)=>n+(o!==c&&!visible(c,o)?1:0),0);
    return pool.sort((a,b)=>(+!!b.ws-+!!a.ws)||this.standing(r,b)-this.standing(r,a)||clashes(a)-clashes(b)||a.slot-b.slot)[0];
  }
  promote(r,next){
    r.host=next.id;this.rotate(r);this.settle(r);
  }
  report(p,o,reason,now){
    const r=p.room,handle=this.store.handle;
    const from=handle(p.key),about=handle(o.key),label=REPORTS[reason];
    const again=this.reports.find(q=>q.from===from&&q.subject===about&&q.reason===label&&q.room===r.id&&now-q.time<600000);
    if(again)return again.receipt;
    if(!this.reportBudget())return '';
    const receipt=secret(9),age=t=>Math.round((now-t)/1000);
    const who=(q,present)=>{
      const out={device:handle(q.key),callsign:q.alias,seat:q.slot+1,host:r.host===q.id,present,truck:q.build.id,paint:q.build.paint};
      if(this.reportNetwork)out.network=handle('net\n'+q.visitor).slice(0,10);
      return out;
    };
    // No free text exists in a room, so the context is what the subject was
    // doing: recent preset signals, private design offers to the reporter,
    // and where both drivers were.
    const kept=this.store.reports.add({receipt,time:now,reason:label,room:r.id,club:r.house?.id??'',
      reporter:who(p,true),subject:who(o,r.members.has(o.id)),
      context:{drivers:r.members.size,subjectZone:o.zone,reporterZone:p.zone,relay:!!(r.run&&!r.run.finish),
        signals:o.recent.filter(q=>now-q.t<600000).map(q=>({secondsAgo:age(q.t),signal:SIGNALS[q.i]})),
        offersToReporter:o.offers.filter(q=>q.to===p.key&&now-q.t<600000).length,
        reporterMutedSubject:p.mutes.has(viewerTag(p,o))}});
    this.reports.push({receipt,time:now,room:r.id,from,subject:about,reason:label,kept:kept&&this.store.durable});
    if(this.reports.length>128)this.reports.shift();
    return receipt;
  }
  // Honks that land together are a chord. Each viewer hears only the voices
  // they have not muted or blocked.
  chord(r,now){
    const voices=[...r.members.values()].filter(o=>o.ws&&now-o.honk<=CHORD_WINDOW);
    if(voices.length<2)return;
    for(const v of r.members.values()){
      if(!v.ws)continue;
      const heard=voices.filter(o=>o===v||(visible(v,o)&&!v.mutes.has(viewerTag(v,o))));
      if(heard.length<2)continue;
      const present=[...r.members.values()].filter(o=>o.ws&&visible(v,o)).length;
      send(v.ws,{type:'chord',ids:heard.map(o=>o.id),root:r.chord,full:heard.length===present});
    }
  }
  announce(r,only=null){
    const a=r.activity;
    for(const p of only?[only]:r.members.values()){
      if(!p.ws)continue;
      if(!a){send(p.ws,{type:'activity',kind:'',phase:'done'});continue}
      send(p.ws,{type:'activity',...events.viewFor(a,p.id,id=>{const o=r.members.get(id);return !!o&&visible(p,o)})});
    }
  }
  closeActivity(r,phase){
    for(const o of r.members.values())o.veil=null;
    const kind=r.activity?.kind??'';
    r.activity=null;
    for(const p of r.members.values())if(p.ws)send(p.ws,{type:'activity',kind,phase});
    this.roster(r);
  }
  advanceActivity(r,now){
    const a=r.activity,member=id=>r.members.get(id);
    const builds={};
    for(const id of a.entrants)if(member(id))builds[id]=member(id).build;
    const phase=events.advance(a,{now,rng:chance,builds,allowed:(g,t)=>!!member(g)&&!!member(t)&&visible(member(g),member(t))});
    if(phase==='cancelled'||phase==='done'){this.closeActivity(r,phase);return}
    if(phase==='build')for(const id of a.entrants){const o=member(id);if(o)o.veil=o.build}
    if(phase==='show')for(const o of r.members.values())o.veil=null;
    if(phase==='reveal'){
      // Gifts arrive as ordinary private design offers, so a wire v3 client
      // already knows how to preview, accept and undo them.
      for(const g of a.results){
        const to=member(g.to),from=g.from&&member(g.from);
        if(to?.ws&&from&&to.zone==='garage'&&to.build.id===g.build.id)send(to.ws,{type:'design',id:from.id,build:g.build,until:now+90000});
      }
    }
    this.roster(r);this.announce(r);
  }
  action(p,m,invalid){
    const r=p.room,ws=p.ws;
    const ok=(...names)=>exact(m,['type',...names]);
    const rate=k=>{if(p.limit[k]())return true;invalid('slow');return false};
    const host=()=>{if(r.host===p.id)return true;invalid('host');return false};
    const target=()=>tag(m.id)&&m.id!==p.id&&r.members.has(m.id)&&visible(p,r.members.get(m.id))?r.members.get(m.id):null;
    const now=this.clock.now();
    switch(m.type){
      case 'drive':{
        if(p.zone!=='road'||!int(m.seq,1,STREAM.maxSeq))return false;
        if(Object.hasOwn(m,'steps')){
          // Tick-accurate stream: every step the driver simulated, once, in order.
          const total=stepTicks(m.steps);
          if(!ok('seq','e','steps')||!total||!int(m.e,0,STREAM.maxSeq))return false;
          const s=p.stream??=newStream();
          if(m.seq<=s.seen||total>m.seq-s.seen)return false;
          s.seen=m.seq;p.last=now;
          if(!rate('drive'))return true;
          if(m.e!==p.reset)return true;
          let end=m.seq-total;
          for(const step of m.steps){end+=step[4];s.q.push({u:unpackInput(step),n:step[4],end})}
          s.queued+=total;
          // A long calm spell with margin to spare: play input a step sooner.
          if(s.offset!==null&&!s.under){
            s.slack=Math.min(s.slack,m.seq+s.offset-this.tickCount);
            if(++s.calm>=PACE.calm){
              if(s.slack-(STREAM.batch-1)>=2){
                // One step sooner costs one step of allowance, granted here.
                s.offset--;if(s.credit<PACE.credit)s.credit++;
                if(s.cushion>PACE.cushionMin)s.cushion--;
              }
              s.calm=0;s.slack=Infinity;
            }
          }
          // More than a driver could have produced in real time is dropped
          // from the oldest end and acknowledged as not driven.
          while(s.queued>PACE.queue){
            const h=s.q[0];
            p.ack=h.end-h.n+1;s.queued--;this.stats.dropped++;
            if(!--h.n)s.q.shift();
          }
          return true;
        }
        if(!ok('seq','u')||p.stream||m.seq<=p.ack||!validInput(m.u))return false;
        if(!rate('drive'))return true;
        p.u=m.u;p.last=now;p.ack=m.seq;return true;
      }
      case 'stop':{
        if(!ok())return false;
        // Finish what the driver already did before the pause, so the truck
        // stops where they saw it stop. The steps still waiting in the
        // cushion are theirs by right; anything beyond is paid for from the
        // real-time allowance like any other catching up, or it would be a
        // way to drive faster than the clock.
        const s=p.stream;
        if(s&&p.zone==='road'){
          const waiting=p.riding&&r.run&&now<r.run.start;
          for(let held=s.cushion;s.q.length&&(held>0||s.credit>=1);){
            if(held>0)held--;else s.credit--;
            this.integrate(p,r,now,r.weather===2,waiting);
          }
        }
        restart(p);return true;
      }
      case 'leave':if(!ok())return false;this.remove(p,'left');return true;
      case 'signal':{
        if(!ok('index')||!int(m.index,0,SIGNALS.length-1))return false;
        if(!rate('social'))return true;
        p.recent.push({t:now,i:m.index});if(p.recent.length>16)p.recent.shift();
        for(const o of r.members.values())if(o.ws&&visible(p,o)&&!o.mutes.has(viewerTag(o,p)))send(o.ws,{type:'signal',id:p.id,index:m.index});
        if(m.index===SIGNALS.length-1){p.honk=now;this.chord(r,now)}
        return true;
      }
      case 'custom':{
        if(!ok('build')||!validBuild(m.build)||p.zone!=='garage')return false;
        if(!rate('custom'))return true;
        p.build=cleanBuild(m.build);p.tune=tune(p.build);
        if(r.house&&clubhouse.touch(r.house,p.key,{build:p.build,now}))this.store.clubs.put(r.house);
        break;
      }
      case 'design':{
        // Never apply or persist a proposed build. Only the intended driver
        // can inspect it. A mute does not reveal itself to the sender.
        const recipient=target();
        if(!ok('id','build')||!recipient||!validBuild(m.build))return false;
        if(!rate('design'))return true;
        const a=r.activity;
        if(a?.kind==='santa'&&a.phase==='design'&&a.pairs[p.id]===recipient.id){
          // Secret Santa: held until everyone's gift is revealed together.
          if(p.zone!=='garage'||!events.wrapGift(a,p.id,recipient.id,m.build)){invalid('design');return true}
          send(ws,{type:'offered'});this.announce(r,p);return true;
        }
        if(p.zone!=='garage'||recipient.zone!=='garage'||!recipient.ws||recipient.build.id!==m.build.id){invalid('design');return true}
        p.offers.push({t:now,to:recipient.key});if(p.offers.length>8)p.offers.shift();
        if(!recipient.mutes.has(viewerTag(recipient,p))){
          send(recipient.ws,{type:'design',id:p.id,build:cleanBuild(m.build),until:now+90000});
        }
        send(ws,{type:'offered'});return true;
      }
      case 'report':{
        // A driver who has just left can still be reported by those who saw them.
        const gone=tag(m.id)?r.departed.find(d=>d.p.id===m.id&&now-d.at<900000&&visible(p,d.p))?.p:null;
        const o=target()??gone;
        if(!ok('id','reason')||!o||!int(m.reason,0,REPORTS.length-1))return false;
        if(!rate('report'))return true;
        const receipt=this.report(p,o,m.reason,now);
        if(!receipt){invalid('slow');return true}
        // `kept` is honest: false when there is no data folder or the write failed.
        send(ws,{type:'receipt',receipt,kept:!!this.reports.find(q=>q.receipt===receipt)?.kept});return true;
      }
      default: {
        if(!rate('manage'))return true;
        switch(m.type){
          case 'profile':
            if(!ok('alias')||!validAlias(m.alias))return false;p.alias=m.alias;
            if(r.house&&clubhouse.touch(r.house,p.key,{alias:p.alias,now}))this.store.clubs.put(r.house);
            break;
          case 'privacy':{
            if(!ok('blocks','mutes')||!tags(m.blocks)||!tags(m.mutes))return false;
            p.blocks=new Set(m.blocks);p.mutes=new Set(m.mutes);
            if(r.house&&clubhouse.touch(r.house,p.key,{blocks:p.blocks,now}))this.store.clubs.put(r.house);
            this.settle(r);
            if(r.activity)this.announce(r);
            break;
          }
          case 'zone':
            if(!ok('zone')||!['garage','road'].includes(m.zone))return false;
            if(m.zone==='garage')withdraw(p);
            // Roster first: the driver accepts a road pose only once the
            // roster says they are on the road.
            p.zone=m.zone;restart(p);this.roster(r);this.snapshots(r,now);return true;
          case 'lights':
            if(!ok('on')||typeof m.on!=='boolean')return false;p.lights=m.on;break;
          case 'ride':
            if(!ok('start','join')||typeof m.join!=='boolean'||!Number.isSafeInteger(m.start)||p.zone!=='road')return false;
            if(!r.run||m.start!==r.run.start||p.riding===m.join||m.join&&r.run.finish){invalid('event');return true}
            if(m.join){if(!rate('jump'))return true;ride(p)}else withdraw(p);
            this.snapshots(r,now);break;
          case 'jump':
            if(!ok('to')||p.zone!=='road'||!(['road','pad','start'].includes(m.to)||int(m.to,0,pointsOfInterest.length-1)))return false;
            if(p.riding&&r.run&&!r.run.finish&&m.to!=='road'){invalid('route');return true}
            if(!rate('jump'))return true;
            resetVehicle(p.v,p.slot,m.to,true);restart(p);this.snapshots(r,now);return true;
          case 'activity':return this.activityAction(p,m,ok,invalid,now);
          case 'club':return this.clubAction(p,m,ok,invalid,now);
          default:{
            if(!['scene','pin','lock','rotate','kick','transfer','route','close','extend'].includes(m.type))return false;
            if(!host())return true;
            switch(m.type){
              case 'pin':
                if(!ok('index')||!int(m.index,-1,pointsOfInterest.length-1))return false;
                r.pin=m.index;break;
              case 'scene':
                if(!ok('time','weather')||!scene(m))return false;
                r.time=m.time;r.weather=m.weather;break;
              case 'lock':
                if(!ok('on')||typeof m.on!=='boolean')return false;r.locked=m.on;break;
              case 'rotate':
                if(!ok())return false;this.rotate(r);break;
              case 'extend':
                // A meet that is still going can be kept open past its limit.
                if(!ok())return false;r.until=now+this.roomMs;r.warned=0;break;
              case 'kick':case 'transfer':{
                const o=target();
                if(!ok('id')||!o)return false;
                if(m.type==='kick'){
                  // In a clubhouse a member cannot remove someone who looks after it.
                  if(this.standing(r,o)>this.standing(r,p)){invalid('host');return true}
                  r.banned.add(o.key);this.forget(o,'removed');this.rotate(r);
                  if(r.activity)this.announce(r);
                  break;
                }
                if(!o.ws)return false;
                this.promote(r,o);break;
              }
              case 'route':
                if(!ok('index')||!int(m.index,-1,routes.length-1))return false;
                if(m.index>=0&&(p.zone!=='road'||(r.run&&!r.run.finish))){invalid('event');return true}
                r.run=m.index<0?null:newRun(m.index,Math.max(now+3000,(r.lastStart??0)+1),1);
                for(const o of r.members.values()){o.riding=false;o.gates=0}
                if(r.run){r.lastStart=r.run.start;ride(p)}
                this.snapshots(r,now);break;
              case 'close':if(!ok())return false;this.end(r,'closed');return true;
              default:return false;
            }
          }
        }
      }
    }
    this.roster(r);
    return true;
  }
  // Build-Off and Secret Santa. The host proposes and paces; everyone else
  // chooses whether to take part.
  activityAction(p,m,ok,invalid,now){
    const r=p.room,a=r.activity,isHost=r.host===p.id;
    if(typeof m.op!=='string')return false;
    switch(m.op){
      case 'start':
        if(!ok('op','kind','theme','mode')||!events.KINDS.includes(m.kind)||!int(m.theme,0,events.THEMES.length-1)||!events.MODES.includes(m.mode))return false;
        if(!isHost){invalid('host');return true}
        if(a){invalid('activity');return true}
        r.activity=events.begin(m.kind,{host:p.id,theme:m.theme,mode:m.mode,now});
        this.announce(r);return true;
      case 'go':case 'cancel':
        if(!ok('op'))return false;
        if(!isHost){invalid('host');return true}
        if(!a){invalid('activity');return true}
        if(m.op==='cancel')this.closeActivity(r,'cancelled');else this.advanceActivity(r,now);
        return true;
      case 'join':case 'leave':case 'ready':{
        if(!ok('op'))return false;
        if(!a){invalid('activity');return true}
        const done=m.op==='join'?events.enroll(a,p.id):m.op==='leave'?events.withdraw(a,p.id):events.setReady(a,p.id);
        if(!done){invalid('activity');return true}
        if(m.op==='leave'){p.veil=null;this.roster(r)}
        if(events.everyoneReady(a))this.advanceActivity(r,now);else this.announce(r);
        return true;
      }
      case 'ribbon':{
        if(!ok('op','id','ribbon')||!(m.id===''||tag(m.id)))return false;
        if(!a||!events.pickRibbon(a,p.id,m.id,m.ribbon)){invalid('activity');return true}
        this.announce(r,p);return true;
      }
      default:return false;
    }
  }
  // Clubhouse upkeep. Sent from inside a live meet; every right is checked
  // against the stored roster, not against who happens to be hosting.
  clubAction(p,m,ok,invalid,now){
    const r=p.room,house=r.house;
    if(typeof m.op!=='string')return false;
    const refuse=()=>{invalid('host');return true};
    const named=()=>tag(m.tag)?house?.members.find(q=>q.key!==p.key&&viewerTag(p,{key:q.key})===m.tag)??null:null;
    const saved=()=>{this.store.clubs.put(house);this.roster(r);return true};
    if(m.op==='found'){
      if(!ok('op'))return false;
      if(r.host!==p.id)return refuse();
      if(house||!this.store.durable||this.houses.size>=clubhouse.CLUB.total||
        [...this.houses.values()].filter(h=>clubhouse.memberOf(h,p.key)?.role==='founder').length>=clubhouse.CLUB.perFounder){invalid('unavailable');return true}
      let id;
      do{id='c'+Array.from({length:10},()=>'0123456789abcdefghijklmnopqrstuvwxyz'[randomInt(36)]).join('')}while(this.houses.has(id));
      const h=clubhouse.newHouse({id,code:this.freshCode(),key:p.key,alias:p.alias,build:p.build,now,seed:randomInt(0x7fffffff)});
      this.houses.set(id,h);this.houseCodes.set(h.code,h);this.live.set(id,r);
      r.house=h;r.chord=chordRoot(h.seed);
      this.store.clubs.put(h);this.roster(r);return true;
    }
    if(!house){invalid('unavailable');return true}
    switch(m.op){
      case 'join':{
        // Everyone already in the room chooses for themselves whether their
        // device joins the permanent roster.
        if(!ok('op'))return false;
        const verdict=clubhouse.enrol(house,p.key,{alias:p.alias,build:p.build,now});
        if(verdict!=='enrol'){invalid('unavailable');return true}
        return saved();
      }
      case 'leave':
        if(!ok('op'))return false;
        if(!clubhouse.leave(house,p.key)){invalid('unavailable');return true}
        if(!house.members.length){this.retire(house);return true}
        return saved();
      case 'open':
        if(!ok('op','on')||typeof m.on!=='boolean')return false;
        if(!clubhouse.can(house,p.key,'open'))return refuse();
        house.open=m.on;return saved();
      case 'renew':
        if(!ok('op'))return false;
        if(!clubhouse.can(house,p.key,'renew'))return refuse();
        this.houseCodes.delete(house.code);house.code=this.freshCode();this.houseCodes.set(house.code,house);
        return saved();
      case 'rename':
        if(!ok('op'))return false;
        if(!clubhouse.can(house,p.key,'rename'))return refuse();
        house.seed=randomInt(0x7fffffff);r.chord=chordRoot(house.seed);return saved();
      case 'drop':{
        const q=named();
        if(!ok('op','tag')||!q)return false;
        if(!clubhouse.drop(house,p.key,q.key))return refuse();
        // If they are here tonight they go now, and whoever was hosting is
        // replaced if it was them.
        const here=this.accounts.get(q.key);
        if(here?.room===r){r.banned.add(q.key);this.remove(here,'removed');this.rotate(r)}
        return saved();
      }
      case 'keeper':{
        const q=named();
        if(!ok('op','tag','on')||!q||typeof m.on!=='boolean')return false;
        if(!clubhouse.setKeeper(house,p.key,q.key,m.on))return refuse();
        return saved();
      }
      case 'hand':{
        const q=named();
        if(!ok('op','tag')||!q)return false;
        if(!clubhouse.hand(house,p.key,q.key))return refuse();
        return saved();
      }
      case 'retire':
        if(!ok('op'))return false;
        if(!clubhouse.can(house,p.key,'retire'))return refuse();
        this.retire(house);return true;
      default:return false;
    }
  }
  retire(house){
    this.houses.delete(house.id);this.houseCodes.delete(house.code);this.store.clubs.remove(house.id);
    const r=this.live.get(house.id);
    this.live.delete(house.id);
    if(r){r.house=null;this.roster(r)}
  }
  forget(p,reason){
    const r=p.room;
    if(p.riding)withdraw(p);
    if(r.activity)events.withdraw(r.activity,p.id);
    this.accounts.delete(p.key);this.tickets.delete(p.ticket);if(p.spare)this.tickets.delete(p.spare);
    r.members.delete(p.id);
    r.departed.push({p,at:this.clock.now()});if(r.departed.length>8)r.departed.shift();
    if(r.house&&clubhouse.touch(r.house,p.key,{alias:p.alias,build:p.build,now:this.clock.now()}))this.store.clubs.put(r.house);
    const ws=p.ws;p.ws=null;done(ws,reason);
  }
  remove(p,reason){
    const r=p.room;
    this.forget(p,reason);
    if(!r.members.size){this.end(r,'closed');return}
    if(r.host===p.id)this.promote(r,this.successor(r));
    this.roster(r);
    if(r.activity)this.announce(r);
  }
  end(r,reason){
    for(const p of [...r.members.values()])this.forget(p,reason);
    this.rooms.delete(r);this.codes.delete(r.code);
    if(r.house&&this.live.get(r.house.id)===r)this.live.delete(r.house.id);
    r.release?.();r.release=null;r.departed.length=0;
  }
  // One reported step of one truck.
  integrate(p,r,now,wet,waiting){
    const s=p.stream,h=s.q[0];
    p.u=h.u;
    drive(p.v,waiting?REST:h.u,p.tune,wet);
    p.ack=h.end-h.n+1;s.queued--;
    if(!--h.n)s.q.shift();
    if(!waiting&&p.riding&&stepRun(r.run,p.v,now,p.id)){
      p.gates++;
      if(r.run.finish)this.roster(r);
    }
  }
  consume(p,r,now,wet,waiting){
    const s=p.stream,T=this.tickCount;
    if(s.credit<PACE.credit)s.credit++;
    if(s.q.length){
      // Step n is integrated at server step n+offset. Everything that
      // arrived since the last step is queued by now, so a burst after a
      // stall is judged as a whole.
      if(s.offset===null)s.offset=T-s.seen+s.cushion;
      else if(s.under){
        // Input ran out while the truck was moving: leave more room.
        if(p.v.speed!==0&&s.cushion<PACE.cushionMax){s.cushion++;s.offset++}
        // A stall the driver kept driving through arrives complete and is
        // caught up below. If even the newest step is already late, the
        // driver's own clock slipped (a pause, a frozen page, a slower
        // path): start their timeline from here instead.
        const lead=s.seen+s.offset-T;
        if(lead<s.cushion-STREAM.batch)s.offset+=s.cushion-lead;
        s.calm=0;s.slack=Infinity;
      }
      s.under=0;
    }
    let n=0;
    while(s.q.length&&n<PACE.catchUp&&s.credit>=1){
      const h=s.q[0];
      if(h.end-h.n+1+s.offset>T)break;
      this.integrate(p,r,now,wet,waiting);
      s.credit--;n++;
    }
    if(s.q.length&&s.credit<1){
      // The allowance is spent and steps are still overdue. They cannot be
      // made up at one step per step, so this driver's timeline simply runs
      // that much later from here. Nothing the driver did is thrown away;
      // the queue limit is what bounds how far behind anyone can be.
      const late=T-(s.q[0].end-s.q[0].n+1+s.offset);
      if(late>0)s.offset+=late;
    }
    if(n){s.starve=0;return}
    if(s.q.length)return;
    if(s.offset!==null&&s.seen+1+s.offset<=T)s.under++;
    // Moving with nothing reported for a second and a half: the driver has
    // stalled. Stop the truck where it was last confirmed.
    if(p.v.speed!==0&&++s.starve>PACE.halt){restart(p);this.stats.stalls++}
  }
  step(now=this.clock.now()){
    this.tickCount++;
    const broadcast=this.tickCount%Math.round(1/DT/NET_HZ)===0;
    if(broadcast)this.seq++;
    if(this.tickCount%60===0)this.sweep(now);
    const quarter=this.tickCount%15===0;
    for(const r of this.rooms){
      // One room's fault ends that room, not the others.
      try{this.stepRoom(r,now,broadcast,quarter)}
      catch(error){
        this.fault('room',error);
        try{this.end(r,'fault')}catch{
          // Even a room too broken to close tidily gives everything back.
          for(const p of r.members.values()){
            this.accounts.delete(p.key);this.tickets.delete(p.ticket);this.tickets.delete(p.spare);
            try{p.ws?.terminate()}catch{}
          }
          this.rooms.delete(r);this.codes.delete(r.code);
          if(r.house&&this.live.get(r.house.id)===r)this.live.delete(r.house.id);
          try{r.release?.()}catch{}
        }
      }
    }
  }
  stepRoom(r,now,broadcast,quarter){
    if(now>=r.until){this.end(r,'expired');return}
    const wet=r.weather===2;
    for(const p of r.members.values()){
      if(!p.ws){
        if(now>=p.expires)this.remove(p,'expired');
        else if(r.host===p.id&&now>=p.hostExpires){
          const next=this.successor(r);
          if(next.ws){this.promote(r,next);this.roster(r)}
        }
        continue;
      }
      if(p.zone!=='road')continue;
      const waiting=p.riding&&r.run&&now<r.run.start;
      if(p.stream){this.consume(p,r,now,wet,waiting);continue}
      if(waiting)continue;
      if(now-p.last>450)p.u=idle();
      if(now-p.last>1500){p.v.speed=0;p.v.turn=0}
      drive(p.v,p.u,p.tune,wet);
      if(p.riding&&stepRun(r.run,p.v,now,p.id)){
        p.gates++;
        if(r.run.finish)this.roster(r);
      }
    }
    if(!this.rooms.has(r))return;
    if(quarter)this.pulse(r,now);
    if(broadcast)this.snapshots(r,now,false);
  }
  // Four times a second: who is cruising together, whether an activity
  // phase is over, and whether the meet is about to close.
  pulse(r,now){
    const trucks=[];
    for(const p of r.members.values())if(p.ws&&p.zone==='road')trucks.push(p);
    trucks.sort((a,b)=>a.slot-b.slot);
    const view=trucks.length>1||r.convoyAt?r.convoy.update(trucks.map(p=>({id:p.id,x:p.v.x,z:p.v.z,yaw:p.v.yaw,speed:p.v.speed})),now):null;
    if(view||(r.convoyAt&&now-r.convoyAt>=2000)){
      if(view)r.convoyView=view;
      const v=r.convoyView;
      r.convoyAt=v.ids.length?now:0;
      for(const p of r.members.values()){
        if(!p.ws)continue;
        const sees=id=>{const o=r.members.get(id);return !!o&&visible(p,o)};
        const ids=v.ids.filter(sees);
        send(p.ws,ids.length>1?{type:'convoy',ids,shape:v.shape,tight:v.tight,layers:v.layers.filter(sees),since:v.since}:
          {type:'convoy',ids:[],shape:'',tight:false,layers:[],since:0});
      }
    }
    const a=r.activity;
    if(a&&now>=a.until)this.advanceActivity(r,now);
    const left=r.until-now;
    for(const [bit,minutes] of [[1,10],[2,1]]){
      if(left<=minutes*60000&&!(r.warned&bit)){
        r.warned|=bit;
        if(left>minutes*30000)for(const p of r.members.values())if(p.ws)send(p.ws,{type:'notice',code:'closing',minutes,
          message:'This meet closes in '+minutes+(minutes===1?' minute.':' minutes.')+(r.host===p.id?' Extend it from Crew to keep going.':'')});
      }
    }
  }
  // Once a second: connections that never finished joining.
  sweep(now){
    for(const [ws,session] of this.sessions)if(!session.member&&now-session.since>12000)ws.close(1008,'Join timeout');
    this.reports=this.reports.filter(q=>now-q.time<3600000);
    if(now-this.lastBeat>=5000){this.lastBeat=now;this.service(now)}
  }
  // Every five seconds: the operator's files.
  service(now=this.clock.now()){
    this.store.beat();
    for(const {name,body} of this.store.requests.take())this.store.requests.reply(name,this.admin(body));
    if(this.store.deny.reload())this.enforce();
    this.store.clubs.flush();
    if(now-this.lastPurge>86400000){
      this.lastPurge=now;this.store.reports.purge();
      const before=this.houses.size;
      for(const h of [...this.houses.values()])if(!this.live.has(h.id)&&(h.seen||h.created)<now-this.store.keep.clubDays*86400000)this.retire(h);
      if(this.houses.size!==before)this.store.clubs.flush();
    }
  }
  enforce(){
    for(const p of [...this.accounts.values()])if(this.store.deny.has(this.store.handle(p.key)))this.remove(p,'suspended');
  }
  // Operator requests arrive as files from server/admin.mjs. There is no
  // network path to any of this.
  admin(body){
    const text=v=>typeof v==='string'?v:'';
    switch(body.op){
      case 'status':return {ok:true,rooms:this.rooms.size,drivers:this.accounts.size,sockets:this.sockets.size,clubhouses:this.houses.size,denied:this.store.deny.list().length,durable:this.store.durable,fault:this.store.fault,lastFault:this.lastFault,...this.stats};
      case 'deny':{
        const ok=this.store.deny.add(text(body.handle),{days:+body.days||0,reason:text(body.reason)});
        if(ok)this.enforce();
        return {ok};
      }
      case 'allow':return {ok:this.store.deny.remove(text(body.handle))};
      case 'resolve':return {ok:!!this.store.reports.resolve(text(body.receipt),text(body.note))};
      case 'purge':return {ok:true,reports:this.store.reports.purge()};
      case 'club-new':{
        if(this.houses.size>=clubhouse.CLUB.total)return {ok:false,error:'Clubhouse limit reached'};
        let id;
        do{id='c'+Array.from({length:10},()=>'0123456789abcdefghijklmnopqrstuvwxyz'[randomInt(36)]).join('')}while(this.houses.has(id));
        const now=this.clock.now();
        const h={id,code:this.freshCode(),seed:randomInt(0x7fffffff),created:now,seen:now,open:true,banned:[],members:[]};
        this.houses.set(id,h);this.houseCodes.set(h.code,h);this.store.clubs.put(h);this.store.clubs.flush();
        return {ok:true,id,code:h.code,name:clubhouse.crewName(h.seed)};
      }
      case 'club-renew':case 'club-retire':case 'club-open':{
        const h=this.houses.get(text(body.id));
        if(!h)return {ok:false,error:'No such clubhouse'};
        if(body.op==='club-retire'){this.retire(h);this.store.clubs.flush();return {ok:true}}
        if(body.op==='club-open')h.open=!!body.on;
        else{this.houseCodes.delete(h.code);h.code=this.freshCode();this.houseCodes.set(h.code,h)}
        this.store.clubs.put(h);this.store.clubs.flush();
        const r=this.live.get(h.id);if(r)this.roster(r);
        return {ok:true,id:h.id,code:h.code,open:h.open};
      }
      default:return {ok:false,error:'Unknown request'};
    }
  }
  keepAlive(){
    for(const ws of this.sockets)if(ws.readyState===1){if(!ws.isAlive())ws.terminate();else ws.ping()}
  }
  shutdown(){
    for(const r of this.rooms)this.end(r,'shutdown');
    for(const ws of this.sockets)ws.terminate();
    this.store.stop();
  }
}
