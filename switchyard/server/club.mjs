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
const digest=s=>createHash('sha256').update(s).digest('base64url');
// Every id, code, ticket and draw comes from the operating system's
// generator. Tests pass a seeded one so that a run can be replayed.
const system=Object.freeze({bytes:randomBytes,int:randomInt});
// A viewer's private handle for another device. Stable across rooms, so a
// mute or block made once keeps applying. Cached: rosters ask constantly.
const pairTag=(viewerKey,otherKey)=>createHmac('sha256',viewerKey).update(otherKey).digest('base64url').slice(0,16);
function viewerTag(viewer,other){
  let t=viewer.tagCache.get(other.key);
  if(!t){
    t=pairTag(viewer.key,other.key);
    if(viewer.tagCache.size>=512)viewer.tagCache.clear();
    viewer.tagCache.set(other.key,t);
  }
  return t;
}
const blocks=(a,b)=>a.blocks.has(viewerTag(a,b));
// Two drivers see each other unless either has blocked the other.
export const visible=(a,b)=>a===b||(!blocks(a,b)&&!blocks(b,a));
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
  constructor({graceMs=180000,hostGraceMs=45000,roomMs=14400000,inviteMs=1800000,reportNetwork=false,clock,store,visitors,limits,entropy=system}={}){
    this.entropy=entropy;
    // A seat is kept for graceMs after a drop. A dropped host keeps the room
    // for hostGraceMs, then a connected driver takes over.
    this.graceMs=graceMs;this.hostGraceMs=Math.min(hostGraceMs,graceMs);this.roomMs=roomMs;this.inviteMs=inviteMs;
    this.reportNetwork=reportNetwork;
    this.clock={now:()=>Date.now(),mono:()=>performance.now(),...clock};
    this.store=store??openStore('',{now:this.clock.now});
    this.visitors=visitors??new Visitors({limits,now:this.clock.mono});
    this.rooms=new Set();this.codes=new Map();this.tickets=new Map();this.accounts=new Map();
    this.reports=[];this.sockets=new Set();this.sessions=new Map();this.seq=0;this.tickCount=0;
    // Counters an operator can read: trucks stopped for stalling, and
    // reported steps that had to be dropped.
    this.stats={stalls:0,dropped:0,faults:0};this.lastFault='';
    this.houses=new Map();this.houseCodes=new Map();this.live=new Map();
    for(const raw of this.store.clubs.all()){
      const h=clubhouse.cleanHouse(raw);
      if(h&&!this.houses.has(h.id)&&!this.houseCodes.has(h.code)){this.houses.set(h.id,h);this.houseCodes.set(h.code,h)}
    }
    for(const h of this.houses.values()){
      if(!h.door||this.houseCodes.has(h.door)){h.door=this.freshCode();this.store.clubs.put(h)}
      this.houseCodes.set(h.door,h);
    }
    // The first sweep trims what is past its keeping time, so a server that
    // is restarted every night still does.
    this.lastBeat=-Infinity;this.lastPurge=-Infinity;
    // Refusals already on the list when the server starts were dealt with
    // when they were made.
    this.refused=new Set(this.store.deny.list().map(e=>e.handle));
  }
  budget(rate,limit=rate){return bucket(rate,limit,this.clock.mono)}
  secret(n){return this.entropy.bytes(n).toString('base64url')}
  int(n){return this.entropy.int(n)}
  freshCode(){
    let code;
    do{code=Array.from({length:12},()=>alphabet[this.int(alphabet.length)]).join('')}while(this.codes.has(code)||this.houseCodes.has(code));
    return code;
  }
  rotate(r){
    // Only a meet that is still going has an invite.
    if(!this.rooms.has(r))return;
    this.codes.delete(r.code);
    r.code=this.freshCode();
    r.inviteUntil=this.clock.now()+this.inviteMs;this.codes.set(r.code,r);
  }
  roster(r){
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
      send(p.ws,{type:'room',crew,host,locked:r.locked,code:host?r.code:'',inviteUntil:host?r.inviteUntil:0,
        until:r.until,time:r.time,weather:r.weather,pin:r.pin,chord:r.chord});
      this.wall(r,p);
    }
  }
  // The crew wall of a clubhouse meet. It can be far bigger than a roster,
  // so it travels on its own and only when what this driver may see of it
  // has changed. It lists members who are away too; a block applies to them
  // in both directions, from the blocks they last brought.
  wall(r,p){
    const house=r.house;
    let view=null;
    if(house){
      const present=key=>{const o=this.accounts.get(key);return o?.room===r?o:null};
      view=clubhouse.houseView(house,p.key,{
        tagOf:key=>viewerTag(p,{key}),
        hidden:m=>{
          const o=present(m.key);
          return o?!visible(p,o):p.blocks.has(viewerTag(p,m))||m.blocks.includes(pairTag(m.key,p.key));
        },
        here:key=>present(key)?.id??'',
        sealed:!!r.sealed});
    }
    // `p.wall` is what this driver was last sent on this connection.
    const text=view?JSON.stringify(view):'';
    if(text===p.wall)return;
    p.wall=text;
    send(p.ws,view?{type:'club',...view}:{type:'club',id:''});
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
    const nonce=this.secret(24);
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
    const r={id:this.secret(12),members:new Map(),banned:new Set(),host:'',until:now+this.roomMs,locked:false,time:m.time,weather:m.weather,run:null,pin:-1,
      release,holder:visitor,departed:[],warned:0,sealed:false,charter:null,activity:null,house,chord:chordRoot(house?house.seed:this.int(0x7fffffff))};
    this.rooms.add(r);this.rotate(r);
    if(house)this.live.set(house.id,r);
    return r;
  }
  enter(ws,key,m,session){
    const now=this.clock.now();
    if(this.store.deny.has(this.store.handle(key))){fail(ws,'suspended');ws.close(1008,'Suspended');return null}
    let r,p,presented='',resumed=false,house=null,enrol=false,stale=null,bump=null,unsettled=false;
    if(m.op==='resume'){
      presented=digest(m.value);
      p=this.tickets.get(presented);
      if(!p||p.key!==key||p.room.until<=now||(!p.ws&&p.expires<=now))return fail(ws,'expired');
      resumed=true;
    }else{
      if(m.op==='join'){
        r=this.codes.get(m.value);
        if(!r&&(house=this.houseCodes.get(m.value))){
          // A clubhouse has two codes. The door admits the roster and nobody
          // else. The invite also enrols a newcomer while enrolment is open.
          const verdict=clubhouse.admit(house,key);
          enrol=verdict==='enrol'&&m.value===house.code;
          if(verdict!=='member'&&!enrol)return fail(ws,'unavailable');
          r=this.houseRoom(house,now);
          // After a removal nobody new is enrolled until that meet has ended.
          if(enrol&&r?.sealed)return fail(ws,'unavailable');
        }
        if(!r&&!house)return fail(ws,'unavailable');
      }
      const seat=this.accounts.get(key);
      if(seat){
        // Coming back to the same meet reclaims the seat, whether or not the
        // old connection has been noticed as dead. Anywhere else, a live
        // seat means another window. A dropped one is given up, but only
        // once the new place has said yes.
        if(r&&seat.room===r){p=seat;resumed=true;presented=p.ticket}
        else if(seat.ws)return fail(ws,'already');
        else stale=seat;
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
      // The device may have changed network on the way back. A client starts
      // every `entered` with no crew wall, activity or convoy, because what
      // was sent just before a drop may never have arrived: say them again.
      p.visitor=session.visitor;p.convoy=null;p.wall='';
      if(r.host===p.id)this.hold(r,p.visitor);
    }else{
      const fresh=!r;
      if(fresh){
        r=this.open(key,m,session,now,house);
        // A driver alone in a meet they dropped out of, counted against this
        // same visitor, is replacing it with this one: ending the old one is
        // what makes room. Otherwise the old seat is kept and the answer is no.
        if(!r&&stale&&stale.room.members.size===1&&stale.room.holder===session.visitor){
          this.remove(stale,'left');stale=null;r=this.open(key,m,session,now,house);
        }
        if(!r)return fail(ws,'busy');
      }else{
        const member=house&&!enrol;
        // Removed from this meet tonight, or from its clubhouse for good:
        // not by tonight's ordinary invite either.
        if(r.until<=now||r.banned.has(key)||r.house?.banned.includes(key)||
          (!member&&(r.locked||(!house&&r.inviteUntil<=now))))return fail(ws,'unavailable');
        if(r.members.size>=MAX_CREW){
          // Six seats, first come first served, with one exception: someone
          // who looks after a clubhouse can always get into it, or a full
          // meet would be a way to keep them from ever managing it.
          bump=this.makesRoom(r,key);
          if(!bump)return fail(ws,'unavailable');
        }
      }
      p={id:this.secret(12),key,alias:m.alias,room:r,slot:0,zone:'garage',build:cleanBuild(m.build),tune:tune(m.build),u:idle(),v:null,ack:0,reset:0,
         last:0,riding:false,gates:0,blocks:new Set(m.blocks),mutes:new Set(m.mutes),lights:true,tagCache:new Map(),visitor:session.visitor,
         stream:null,spare:'',ticket:'',honk:-Infinity,recent:[],offers:[],veil:null,wall:'',convoy:null,limit:{
           drive:this.budget(40,60),design:this.budget(.08,2),social:this.budget(.65,3),custom:this.budget(5,8),manage:this.budget(3,10),jump:this.budget(.6,3),
           report:this.budget(.05,2),stop:this.budget(1,2)}};
      // Can this driver share the meet with whoever will be hosting it? If
      // the seat that makes room is the host's, that is whoever hosts next,
      // and the meet has to be able to go on under them: nothing is given
      // up, here or elsewhere, for an arrival that would end the meet.
      const seated=[...r.members.values()].filter(o=>o!==bump);
      let owner=r.members.get(r.host);
      if(bump===owner){
        owner=this.successor(r,[...seated,p],p);
        if(!this.takes(r,owner))return fail(ws,'unavailable');
      }
      const verdict=owner===p?1:this.clear(r,p,owner,seated);
      if(!verdict)return fail(ws,'unavailable');
      unsettled=verdict===2||!!bump;
      // Everyone has said yes. Now the seats that were to be given up are.
      if(stale)this.remove(stale,'left');
      p.slot=bump?bump.slot:Array.from({length:MAX_CREW},(_,i)=>i).find(i=>![...r.members.values()].some(member=>member.slot===i));
      p.v=vehicle(p.slot);
      if(!r.host)r.host=p.id;
      r.members.set(p.id,p);this.accounts.set(key,p);
      const home=r.house;
      if(home){
        if(enrol&&home===house)clubhouse.enrol(home,key,{alias:p.alias,build:p.build,now});
        if(clubhouse.touch(home,key,{alias:p.alias,build:p.build,blocks:p.blocks,now}))this.store.clubs.put(home);
      }
    }
    const ticket=this.secret(24);p.ticket=digest(ticket);this.tickets.set(p.ticket,p);
    p.ws=ws;p.expires=0;
    // `policy` lets the player say truthfully what happens to a report here.
    send(ws,{type:'entered',id:p.id,ticket,slot:p.slot,zone:p.zone,resumed,caps:CAPS.steps|CAPS.resume,grace:this.graceMs,
      policy:{reportDays:this.store.durable?this.store.keep.reportDays:0}});
    // The seat that makes room is given up once the newcomer is in theirs
    // and connected, so the meet is never without the person it is making
    // room for, and they count as present when the next host is chosen.
    if(bump)this.remove(bump,'bumped');
    if(unsettled)this.settle(r);
    this.roster(r);this.snapshots(r,now);
    if(r.activity)this.announce(r,p);
    return p;
  }
  // The host can always see and manage every seat. A driver who has blocked
  // the host, or whom the host has blocked, cannot stay in that host's meet.
  // It is always somebody's own block that moves them: a driver who blocks
  // the host leaves, and a host who blocks a driver removes them. The one
  // exception is a clubhouse, where a host's block cannot move someone of
  // higher standing: there it is the host who steps out.
  settle(r){
    const host=r.members.get(r.host);
    if(!host)return;
    let banned=false;
    for(const o of [...r.members.values()]){
      if(o===host||visible(host,o))continue;
      if(!blocks(host,o)){this.forget(o,'left');continue}
      if(this.standing(r,o)>this.standing(r,host)){
        // If that driver is here, the host goes and the next host is settled
        // in turn. A seat merely held for someone who is away is let go
        // instead: nobody connected is put out for an empty seat, and its
        // owner takes precedence again when they come back.
        if(o.ws||!host.ws){this.remove(host,'left');return}
        this.forget(o,'left');continue;
      }
      this.expel(r,o);banned=true;
    }
    // A removed guest still knows the invite. Retire it.
    if(banned)this.rotate(r);
  }
  // Whether `p` may take a seat under `owner`. 0: no. 1: yes. 2: yes, and
  // the host steps out, because the host has blocked someone above them in
  // the clubhouse. That is only allowed when the newcomer can stay under
  // whoever hosts next, so nobody is put out for an arrival that cannot stay.
  clear(r,p,owner,seated){
    if(!owner||visible(owner,p))return 1;
    if(!blocks(owner,p)||this.standing(r,p)<=this.standing(r,owner))return 0;
    const next=this.successor(r,[...seated.filter(o=>o!==owner),p],p);
    return (next===p||visible(next,p))&&this.takes(r,next)?2:0;
  }
  // The seat that makes room in a full clubhouse meet for a keeper or the
  // founder: the newest arrival among those of the lowest standing below
  // theirs. Nobody else is ever moved for a full meet.
  makesRoom(r,key){
    const rank=r.house?clubhouse.rank(clubhouse.memberOf(r.house,key)?.role??''):-1;
    if(rank<1)return null;
    const below=[...r.members.values()].filter(o=>this.standing(r,o)<rank);
    const low=Math.min(...below.map(o=>this.standing(r,o))),lowest=below.filter(o=>this.standing(r,o)===low);
    // A seat held for someone who is away goes before anyone who is here.
    return lowest.filter(o=>!o.ws).at(-1)??lowest.at(-1)??null;
  }
  // A clubhouse meet needs someone from the clubhouse in it. When the last
  // of them has gone, the guests' meet carries on as an ordinary one and the
  // clubhouse is free to be opened again, so a guest left behind cannot sit
  // on it.
  tether(r){
    const h=r.house;
    if(!h||!r.members.size||[...r.members.values()].some(o=>clubhouse.memberOf(h,o.key)))return;
    if(this.live.get(h.id)===r)this.live.delete(h.id);
    r.house=null;r.sealed=false;r.charter=null;
  }
  // Out of tonight's meet for good. In a clubhouse the same person could
  // come straight back as a new device with the code they already hold, so
  // nobody new is enrolled until this meet has ended. The caller retires
  // the invite.
  expel(r,o){
    this.ban(r,o.key);
    if(r.house)r.sealed=true;
    this.forget(o,'removed');
  }
  ban(r,key){
    r.banned.add(key);
    if(r.banned.size>512)r.banned.delete(r.banned.values().next().value);
  }
  // Standing in a clubhouse: founder 2, keeper 1, member 0, guest -1.
  // Everyone is equal in an ordinary meet.
  standing(r,q){return r.house?clubhouse.rank(clubhouse.memberOf(r.house,q.key)?.role??''):0}
  // Who hosts next: someone whose visitor has room for the meet, connected,
  // who would not have to step straight out again, of the highest standing,
  // with the fewest blocks against the others. `arriving` is a driver about
  // to be seated, counted as connected.
  successor(r,pool=[...r.members.values()],arriving=null){
    const online=o=>+(!!o.ws||o===arriving);
    const takes=c=>+this.takes(r,c);
    const yields=c=>+this.yields(r,c,pool,arriving);
    const clashes=c=>pool.reduce((n,o)=>n+(o!==c&&!visible(c,o)?1:0),0);
    return pool.slice().sort((a,b)=>takes(b)-takes(a)||online(b)-online(a)||yields(a)-yields(b)||this.standing(r,b)-this.standing(r,a)||clashes(a)-clashes(b)||a.slot-b.slot)[0];
  }
  // A meet counts against the visitor hosting it. Could it count against
  // this driver's?
  takes(r,c){return r.holder===c.visitor||this.visitors.spare(c.visitor,r.holder)}
  // As host, would this driver have to step out? Only if they have blocked
  // someone of higher standing who is here.
  yields(r,c,pool=[...r.members.values()],arriving=null){
    return pool.some(o=>o!==c&&(o.ws||o===arriving)&&blocks(c,o)&&this.standing(r,o)>this.standing(r,c));
  }
  promote(r,next){
    r.host=next.id;this.hold(r,next.visitor);this.rotate(r);this.settle(r);
    // Someone may have had to leave: what the others are shown of an
    // activity has to follow.
    if(r.activity)this.announce(r);
  }
  // A meet counts against the visitor who is hosting it, not the one who
  // opened it, so nobody's allowance is tied up by a meet they have left.
  // It never counts against a visitor who has their fill already: then it
  // stays where it was, which only happens to a host's own meet when they
  // come back to it from another address.
  hold(r,visitor){
    if(r.holder===visitor||!r.release)return;
    const release=this.visitors.adopt(visitor,r.holder);
    if(!release)return;
    r.release();r.release=release;r.holder=visitor;
  }
  report(p,o,reason,now){
    const r=p.room,handle=this.store.handle;
    const from=handle(p.key),about=handle(o.key),label=REPORTS[reason];
    const again=this.reports.find(q=>q.from===from&&q.subject===about&&q.reason===label&&q.room===r.id&&now-q.time<600000);
    if(again)return {receipt:again.receipt,kept:again.kept};
    // The driver's own allowance, then their visitor's and the server's.
    // Device identities are free, so the visitor is what stops one person
    // using up everybody's. A refusal spends nothing.
    if(!p.limit.report.ready())return {refused:'slow'};
    if(!this.visitors.report(p.visitor))return {refused:'limit'};
    p.limit.report();
    const receipt=this.secret(9),age=t=>Math.round((now-t)/1000);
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
    const entry={receipt,time:now,room:r.id,from,subject:about,reason:label,kept:kept&&this.store.durable};
    this.reports.push(entry);
    if(this.reports.length>128)this.reports.shift();
    return entry;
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
    const phase=events.advance(a,{now,rng:()=>this.int(0x100000000)/0x100000000,builds,allowed:(g,t)=>!!member(g)&&!!member(t)&&visible(member(g),member(t))});
    if(phase==='cancelled'||phase==='done'){this.closeActivity(r,phase);return}
    if(phase==='build')for(const id of a.entrants){const o=member(id);if(o)o.veil=o.build}
    if(phase==='show')for(const o of r.members.values())o.veil=null;
    if(phase==='reveal'){
      // Gifts arrive as ordinary private design offers, so a wire v3 client
      // already knows how to preview, accept and undo them.
      for(const g of a.results){
        const to=member(g.to),from=g.from&&member(g.from);
        // The pairing already kept blocked drivers apart, and a gift across
        // a later block became a workshop gift. A mute hides the offer, as
        // it would any other, without telling the santa.
        if(to?.ws&&from&&visible(to,from)&&!to.mutes.has(viewerTag(to,from))&&to.zone==='garage'&&to.build.id===g.build.id)
          send(to.ws,{type:'design',id:from.id,build:g.build,until:now+90000});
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
          // The cushion is free only as often as a person pauses.
          for(let held=p.limit.stop()?s.cushion:0;s.q.length&&(held>0||s.credit>=1);){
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
        // The clubhouse remembers the truck a member leaves with, not every
        // edit on the way, which would also show a Build-Off truck early.
        p.build=cleanBuild(m.build);p.tune=tune(p.build);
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
        // Judged against the truck the sender is shown. If the driver has a
        // different one under wraps for a Build-Off, the offer is quietly not
        // delivered, so the answer does not give the real model away.
        if(p.zone!=='garage'||recipient.zone!=='garage'||!recipient.ws||(recipient.veil??recipient.build).id!==m.build.id){invalid('design');return true}
        p.offers.push({t:now,to:recipient.key});if(p.offers.length>8)p.offers.shift();
        if(recipient.build.id===m.build.id&&!recipient.mutes.has(viewerTag(recipient,p))){
          send(recipient.ws,{type:'design',id:p.id,build:cleanBuild(m.build),until:now+90000});
        }
        send(ws,{type:'offered'});return true;
      }
      case 'report':{
        // A driver who has just left can still be reported by those who saw them.
        const gone=tag(m.id)?r.departed.find(d=>d.p.id===m.id&&now-d.at<900000&&visible(p,d.p))?.p:null;
        const o=target()??gone;
        if(!ok('id','reason')||!o||!int(m.reason,0,REPORTS.length-1))return false;
        const filed=this.report(p,o,m.reason,now);
        if(filed.refused){invalid(filed.refused);return true}
        // `kept` is honest: false when there is no data folder or the write failed.
        send(ws,{type:'receipt',receipt:filed.receipt,kept:!!filed.kept});return true;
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
                  this.expel(r,o);this.rotate(r);
                  if(r.activity)this.announce(r);
                  break;
                }
                if(!o.ws)return false;
                // Not to someone who would have to step straight out again.
                if(this.yields(r,o)){invalid('host');return true}
                // Nor to someone whose address already hosts all it may.
                if(!this.takes(r,o)){invalid('limit');return true}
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
        const sees=(g,t)=>{const x=r.members.get(g),y=r.members.get(t);return !!x&&!!y&&visible(x,y)};
        if(!a||!events.pickRibbon(a,p.id,m.id,m.ribbon,sees)){invalid('activity');return true}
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
    // Who is on a roster and what its codes are is written at once, not at
    // the next sweep, so a crash cannot bring back a removed member or a
    // retired invite.
    const saved=()=>{this.store.clubs.put(house);this.store.clubs.flush();this.roster(r);return true};
    if(m.op==='found'){
      if(!ok('op'))return false;
      if(r.host!==p.id)return refuse();
      if(house||!this.store.durable||this.houses.size>=clubhouse.CLUB.total||
        [...this.houses.values()].filter(h=>clubhouse.memberOf(h,p.key)?.role==='founder').length>=clubhouse.CLUB.perFounder){invalid('unavailable');return true}
      // A new device identity costs nothing, so the per-founder limit alone
      // would let one visitor fill the table.
      if(!this.visitors.found(p.visitor)){invalid('limit');return true}
      const h=clubhouse.newHouse({id:this.houseId(),code:this.freshCode(),door:'',key:p.key,alias:p.alias,build:p.build,now,seed:this.int(0x7fffffff)});
      const id=h.id;
      this.houses.set(id,h);this.houseCodes.set(h.code,h);
      h.door=this.freshCode();this.houseCodes.set(h.door,h);this.live.set(id,r);
      r.house=h;r.chord=chordRoot(h.seed);
      // The drivers here at the founding may each put themselves on the
      // roster. Anyone later needs the invite from someone who looks after
      // the house.
      r.charter=new Set([...r.members.values()].map(o=>o.key));
      this.store.clubs.put(h);this.store.clubs.flush();this.roster(r);return true;
    }
    if(!house){invalid('unavailable');return true}
    switch(m.op){
      case 'join':{
        // Everyone already in the room chooses for themselves whether their
        // device joins the permanent roster.
        if(!ok('op'))return false;
        // Only for those who were here when it was founded, and not while
        // new members are paused after a removal. Otherwise whoever hosts
        // tonight could enrol anyone they let in.
        if(r.sealed||!r.charter?.has(p.key)){invalid('unavailable');return true}
        const verdict=clubhouse.enrol(house,p.key,{alias:p.alias,build:p.build,now});
        if(verdict!=='enrol'){invalid('unavailable');return true}
        return saved();
      }
      case 'leave':
        if(!ok('op'))return false;
        if(!clubhouse.leave(house,p.key)){invalid('unavailable');return true}
        if(!house.members.length){this.retire(house);this.store.clubs.flush();return true}
        this.store.clubs.put(house);this.store.clubs.flush();
        this.tether(r);this.roster(r);return true;
      case 'open':
        if(!ok('op','on')||typeof m.on!=='boolean')return false;
        if(!clubhouse.can(house,p.key,'open'))return refuse();
        house.open=m.on;return saved();
      case 'renew':
        if(!ok('op'))return false;
        if(!clubhouse.can(house,p.key,'renew'))return refuse();
        this.renew(house);
        return saved();
      case 'rename':
        if(!ok('op'))return false;
        if(!clubhouse.can(house,p.key,'rename'))return refuse();
        house.seed=this.int(0x7fffffff);r.chord=chordRoot(house.seed);return saved();
      case 'drop':{
        // Rights are checked before the handle is looked up, so the answer
        // never tells someone without them whether a device is on the roster.
        if(!ok('op','tag')||!tag(m.tag))return false;
        if(!clubhouse.can(house,p.key,'drop'))return refuse();
        const q=named();
        if(!q)return false;
        if(!clubhouse.drop(house,p.key,q.key))return refuse();
        // They may hold the invite, and a new device identity is free: the
        // invite is replaced. The crew still on the roster come in by the
        // door, which never admitted anyone else.
        this.renew(house);
        // If they are here tonight they go now, and whoever was hosting is
        // replaced if it was them.
        const here=this.accounts.get(q.key);
        if(here?.room===r){this.ban(r,q.key);this.remove(here,'removed');this.rotate(r)}
        return saved();
      }
      case 'keeper':{
        if(!ok('op','tag','on')||!tag(m.tag)||typeof m.on!=='boolean')return false;
        if(!clubhouse.can(house,p.key,'keeper'))return refuse();
        const q=named();
        if(!q)return false;
        if(!clubhouse.setKeeper(house,p.key,q.key,m.on))return refuse();
        return saved();
      }
      case 'hand':{
        if(!ok('op','tag')||!tag(m.tag))return false;
        if(!clubhouse.can(house,p.key,'hand'))return refuse();
        const q=named();
        if(!q)return false;
        if(!clubhouse.hand(house,p.key,q.key))return refuse();
        return saved();
      }
      case 'retire':
        if(!ok('op'))return false;
        if(!clubhouse.can(house,p.key,'retire'))return refuse();
        this.retire(house);this.store.clubs.flush();return true;
      default:return false;
    }
  }
  houseId(){
    let id;
    do{id='c'+Array.from({length:10},()=>'0123456789abcdefghijklmnopqrstuvwxyz'[this.int(36)]).join('')}while(this.houses.has(id));
    return id;
  }
  // Replace a clubhouse's invite. Its door, and so its members, are untouched.
  // Whoever was removed tonight does not know the new one, so enrolment can
  // carry on.
  renew(house){
    this.houseCodes.delete(house.code);house.code=this.freshCode();this.houseCodes.set(house.code,house);
    const r=this.live.get(house.id);
    if(r)r.sealed=false;
  }
  retire(house){
    this.houses.delete(house.id);this.houseCodes.delete(house.code);this.houseCodes.delete(house.door);this.store.clubs.remove(house.id);
    const r=this.live.get(house.id);
    this.live.delete(house.id);
    if(r){r.house=null;r.sealed=false;r.charter=null;this.roster(r)}
  }
  forget(p,reason){
    const r=p.room;
    if(p.riding)withdraw(p);
    if(r.activity)events.withdraw(r.activity,p.id);
    this.accounts.delete(p.key);this.tickets.delete(p.ticket);if(p.spare)this.tickets.delete(p.spare);
    r.members.delete(p.id);
    r.departed.push({p,at:this.clock.now()});if(r.departed.length>8)r.departed.shift();
    if(r.house&&clubhouse.touch(r.house,p.key,{alias:p.alias,build:p.build,now:this.clock.now()}))this.store.clubs.put(r.house);
    this.tether(r);
    const ws=p.ws;p.ws=null;done(ws,reason);
  }
  remove(p,reason){
    const r=p.room;
    this.forget(p,reason);
    if(!r.members.size){this.end(r,'closed');return}
    if(r.host===p.id){
      // A meet has to count against somebody's allowance. If nobody left
      // has room for it, it ends with its host: otherwise one address
      // could collect meets without limit by having them left to it.
      const next=this.successor(r);
      if(!this.takes(r,next)){this.end(r,'closed');return}
      this.promote(r,next);
    }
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
          if(next.ws&&this.takes(r,next)){this.promote(r,next);this.roster(r)}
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
    const road=[];
    for(const p of r.members.values())if(p.ws&&p.zone==='road')road.push(p);
    road.sort((a,b)=>a.slot-b.slot);
    // Each driver's convoy is made of the trucks they can see, so someone
    // they have blocked never shapes it, times it or lends it a layer.
    for(const p of r.members.values()){
      if(!p.ws)continue;
      const c=p.convoy??={tracker:convoyTracker(),at:0,view:null};
      const trucks=road.filter(o=>visible(p,o));
      // With nobody to cruise with and nothing left to say, the tracker is
      // emptied, so a convoy formed later does not inherit an old start.
      const tracking=trucks.length>1||c.at;
      if(!tracking)c.tracker.clear();
      const view=tracking?c.tracker.update(trucks.map(o=>({id:o.id,x:o.v.x,z:o.v.z,yaw:o.v.yaw,speed:o.v.speed})),now):null;
      // Said again every two seconds while it lasts, for anyone who missed it.
      if(!view&&!(c.at&&now-c.at>=2000))continue;
      if(view)c.view=view;
      const v=c.view;
      c.at=v.ids.length?now:0;
      send(p.ws,{type:'convoy',ids:v.ids,shape:v.shape,tight:v.tight,layers:v.layers,since:v.since});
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
      // A clubhouse nobody has visited in a long time is let go, and one
      // that nobody else ever joined much sooner.
      const lapsed=h=>now-(h.seen||h.created)>(h.members.length===1?this.store.keep.loneClubDays:this.store.keep.clubDays)*86400000;
      for(const h of [...this.houses.values()])if(!this.live.has(h.id)&&lapsed(h))this.retire(h);
      if(this.houses.size!==before)this.store.clubs.flush();
    }
  }
  enforce(){
    const rooms=new Set();
    for(const p of [...this.accounts.values()])if(this.store.deny.has(this.store.handle(p.key))){rooms.add(p.room);this.remove(p,'suspended')}
    // They still know the invite, and a new device identity is free.
    for(const r of rooms){
      if(!this.rooms.has(r))continue;
      this.rotate(r);if(r.house)r.sealed=true;
      this.roster(r);
    }
    // The same goes for the invite of any clubhouse a newly refused device
    // is on. It is replaced once, when the refusal is first seen; the crew
    // themselves come in by their doors as before.
    const listed=new Set(this.store.deny.list().map(e=>e.handle));
    for(const handle of listed){
      if(this.refused.has(handle))continue;
      for(const h of this.houses.values()){
        if(!h.members.some(q=>this.store.handle(q.key)===handle))continue;
        this.renew(h);this.store.clubs.put(h);
        const r=this.live.get(h.id);if(r)this.roster(r);
      }
    }
    this.refused=listed;
    this.store.clubs.flush();
  }
  // Operator requests arrive as files from server/admin.mjs. There is no
  // network path to any of this.
  admin(body){
    const text=v=>typeof v==='string'?v:'';
    switch(body.op){
      case 'status':return {ok:true,rooms:this.rooms.size,drivers:this.accounts.size,sockets:this.sockets.size,clubhouses:this.houses.size,denied:this.store.deny.list().length,durable:this.store.durable,fault:this.store.fault,lastFault:this.lastFault,...this.stats};
      case 'deny':{
        const handle=text(body.handle);
        const ok=this.store.deny.add(handle,{days:+body.days||0,reason:text(body.reason)});
        if(ok)this.enforce();
        return {ok};
      }
      case 'allow':return {ok:this.store.deny.remove(text(body.handle))};
      case 'resolve':return {ok:!!this.store.reports.resolve(text(body.receipt),text(body.note))};
      case 'purge':return {ok:true,reports:this.store.reports.purge()};
      case 'club-new':{
        if(this.houses.size>=clubhouse.CLUB.total)return {ok:false,error:'Clubhouse limit reached'};
        const id=this.houseId(),now=this.clock.now();
        const h={id,code:this.freshCode(),door:'',seed:this.int(0x7fffffff),created:now,seen:now,open:true,banned:[],members:[]};
        this.houses.set(id,h);this.houseCodes.set(h.code,h);
        h.door=this.freshCode();this.houseCodes.set(h.door,h);
        this.store.clubs.put(h);this.store.clubs.flush();
        return {ok:true,id,code:h.code,name:clubhouse.crewName(h.seed)};
      }
      case 'club-renew':case 'club-retire':case 'club-open':{
        const h=this.houses.get(text(body.id));
        if(!h)return {ok:false,error:'No such clubhouse'};
        if(body.op==='club-retire'){this.retire(h);this.store.clubs.flush();return {ok:true}}
        if(body.op==='club-open')h.open=!!body.on;
        else this.renew(h);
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
