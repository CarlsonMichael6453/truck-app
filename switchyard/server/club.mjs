import {randomBytes,randomInt,createHash,createHmac,webcrypto} from 'node:crypto';
import {MAX_CREW,PROTOCOL,REPORTS,SIGNALS,int,validBuild,cleanBuild,plain} from '../shared/catalog.mjs';
import {packPose,alphabet,challengeText,exact,tag,tags,scene,joinedMessage,validAlias} from '../shared/wire.mjs';
import {DT,NET_HZ,idle,validInput,vehicle,drive,resetVehicle,newRun,stepRun,enterRelay,tune} from '../shared/drive.mjs';
import {routes,pointsOfInterest} from '../shared/roads.mjs';
const secret=n=>randomBytes(n).toString('base64url');
const makeCode=()=>Array.from({length:12},()=>alphabet[randomInt(alphabet.length)]).join('');
const digest=s=>createHash('sha256').update(s).digest('base64url');
const viewerTag=(viewer,other)=>createHmac('sha256',viewer.key).update(other.key).digest('base64url').slice(0,16);
const blocks=(a,b)=>a.blocks.has(viewerTag(a,b));
const visible=(a,b)=>a===b||(!blocks(a,b)&&!blocks(b,a));
function withdraw(p){
  p.riding=false;
  const r=p.room;
  if(r.run&&![...r.members.values()].some(o=>o.riding))r.run=null;
}
function ride(p){
  p.riding=true;
  enterRelay(p.v,p.slot,p.room.run);p.u=idle();p.reset++;
}
function summary(p){
  const pose=packPose(p.id,p.v,p.reset,p.ack);
  const signature=pose.slice(1,-1).join(',');
  p.changed=p.signature!==signature;p.signature=signature;
  return pose;
}
export function budget(rate,limit=rate){
  let total=limit,ts=performance.now();
  return (weight=1,now=performance.now())=>{
    total=Math.min(limit,total+Math.max(0,now-ts)*rate/1000);ts=now;
    if(total<weight)return false;
    total-=weight;return true;
  };
}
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
  constructor({graceMs=30000,roomMs=14400000,inviteMs=1800000}={}){
    this.graceMs=graceMs;this.roomMs=roomMs;this.inviteMs=inviteMs;
    this.rooms=new Set();this.codes=new Map();this.tickets=new Map();this.accounts=new Map();
    this.reports=[];this.sockets=new Set();this.seq=0;this.tickCount=0;
  }
  rotate(r){
    this.codes.delete(r.code);
    do{r.code=makeCode()}while(this.codes.has(r.code));
    r.inviteUntil=Date.now()+this.inviteMs;this.codes.set(r.code,r);
  }
  roster(r){
    for(const p of r.members.values()){
      if(!p.ws)continue;
      const host=r.host===p.id;
      const crew=[];
      for(const other of r.members.values()){
        if(!visible(p,other))continue;
        crew.push({id:other.id,alias:other.alias,slot:other.slot,host:other.id===r.host,zone:other.zone,build:other.build,
          online:!!other.ws,riding:other.riding&&!!r.run&&!r.run.finish,tag:other===p?'':viewerTag(p,other),lights:other.lights});
      }
      send(p.ws,{type:'room',crew,host,locked:r.locked,code:host?r.code:'',inviteUntil:host?r.inviteUntil:0,
        until:r.until,time:r.time,weather:r.weather,pin:r.pin});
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
  connect(ws,origin){
    const nonce=secret(24);
    const limit=budget(50,80),errors=budget(.75,8),enter=budget(.5,5);
    const session={phase:'challenge',key:'',member:null,alive:true};
    this.sockets.add(ws);
    const invalid=(reason='invalid')=>{
      if(errors())fail(ws,reason);else ws.close(1008,'Invalid input');
    };
    const deadline=setTimeout(()=>{if(!session.member)ws.close(1008,'Join timeout')},12000);
    deadline.unref();
    ws.on('error',()=>{ws.terminate()});
    ws.on('pong',()=>{session.alive=true});
    ws.isAlive=()=>{if(!session.alive)return false;session.alive=false;return true};
    ws.on('close',()=>{
      clearTimeout(deadline);this.sockets.delete(ws);session.phase='closed';
      const p=session.member;
      if(!p||p.ws!==ws)return;
      p.ws=null;p.last=0;p.u=idle();p.v.speed=0;p.v.turn=0;p.v.acc=0;p.v.lat=0;
      p.expires=Date.now()+this.graceMs;this.roster(p.room);
    });
    ws.on('message',async (buf,binary)=>{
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
        const p=this.enter(ws,session.key,m);
        if(p){session.member=p;session.phase='joined';clearTimeout(deadline)}
        return;
      }
      const p=session.member;
      if(session.phase!=='joined'||!p||p.ws!==ws||!p.room.members.has(p.id)){invalid('access');return}
      if(!this.action(p,m,invalid))invalid();
    });
    send(ws,{type:'challenge',nonce,version:PROTOCOL});
  }
  enter(ws,key,m){
    let r,p;
    const now=Date.now();
    if(m.op==='resume'){
      p=this.tickets.get(digest(m.value));
      if(!p||p.key!==key||p.ws||p.expires<=now||p.room.until<=now)return fail(ws,'expired');
      r=p.room;this.tickets.delete(p.ticket);
      p.u=idle();p.ack=0;p.last=0;p.reset++;
      // Resume restores the authoritative build and privacy state.
    }else{
      if(this.accounts.has(key))return fail(ws,'already');
      if(m.op==='host'){
        if(this.rooms.size>=64)return fail(ws,'busy');
        r={id:secret(12),members:new Map(),banned:new Set(),host:'',until:now+this.roomMs,locked:false,time:m.time,weather:m.weather,run:null,pin:-1};
        this.rotate(r);this.rooms.add(r);
      }else{
        r=this.codes.get(m.value);
        if(!r||r.locked||r.inviteUntil<=now||r.until<=now||r.members.size>=MAX_CREW||r.banned.has(key))return fail(ws,'unavailable');
      }
      const slot=Array.from({length:MAX_CREW},(_,i)=>i).find(i=>![...r.members.values()].some(member=>member.slot===i));
      p={id:secret(12),key,alias:m.alias,room:r,slot,zone:'garage',build:cleanBuild(m.build),tune:tune(m.build),u:idle(),v:vehicle(slot),ack:0,reset:0,
         last:0,riding:false,gates:0,blocks:new Set(m.blocks),mutes:new Set(m.mutes),lights:true,limit:{
           drive:budget(32,48),design:budget(.08,2),social:budget(.65,3),custom:budget(5,8),manage:budget(3,10),jump:budget(.6,3),report:budget(.05,2)}};
      const owner=r.members.get(r.host);
      if(owner&&!visible(owner,p))return fail(ws,'unavailable');
      if(!r.host)r.host=p.id;
      r.members.set(p.id,p);this.accounts.set(key,p);
    }
    const ticket=secret(24);p.ticket=digest(ticket);this.tickets.set(p.ticket,p);
    p.ws=ws;p.expires=0;
    send(ws,{type:'entered',id:p.id,ticket,slot:p.slot,zone:p.zone,resumed:m.op==='resume'});
    this.roster(r);this.snapshots(r,now);
    return p;
  }
  action(p,m,invalid){
    const r=p.room,ws=p.ws;
    const ok=(...names)=>exact(m,['type',...names]);
    const rate=k=>{if(p.limit[k]())return true;invalid('slow');return false};
    const host=()=>{if(r.host===p.id)return true;invalid('host');return false};
    const target=()=>tag(m.id)&&m.id!==p.id&&r.members.has(m.id)&&visible(p,r.members.get(m.id))?r.members.get(m.id):null;
    const now=Date.now();
    switch(m.type){
      case 'drive':{
        if(!ok('seq','u')||p.zone!=='road'||!int(m.seq,1,2147483647)||m.seq<=p.ack||!validInput(m.u))return false;
        if(!rate('drive'))return true;
        p.u=m.u;p.last=now;p.ack=m.seq;return true;
      }
      case 'stop':if(!ok())return false;p.u=idle();p.v.speed=0;p.v.turn=0;p.v.acc=0;p.v.lat=0;p.reset++;return true;
      case 'leave':if(!ok())return false;this.remove(p,'left');return true;
      case 'signal':{
        if(!ok('index')||!int(m.index,0,SIGNALS.length-1))return false;
        if(!rate('social'))return true;
        for(const o of r.members.values())if(o.ws&&visible(p,o)&&!o.mutes.has(viewerTag(o,p)))send(o.ws,{type:'signal',id:p.id,index:m.index});
        return true;
      }
      case 'custom':{
        if(!ok('build')||!validBuild(m.build)||p.zone!=='garage')return false;
        if(!rate('custom'))return true;
        p.build=cleanBuild(m.build);p.tune=tune(p.build);break;
      }
      case 'design':{
        // Never apply or persist a proposed build. Only the intended driver
        // can inspect it. A mute does not reveal itself to the sender.
        const recipient=target();
        if(!ok('id','build')||!recipient||!validBuild(m.build))return false;
        if(!rate('design'))return true;
        if(p.zone!=='garage'||recipient.zone!=='garage'||!recipient.ws||recipient.build.id!==m.build.id){invalid('design');return true}
        if(!recipient.mutes.has(viewerTag(recipient,p))){
          send(recipient.ws,{type:'design',id:p.id,build:cleanBuild(m.build),until:now+90000});
        }
        send(ws,{type:'offered'});return true;
      }
      case 'report':{
        const o=target();
        if(!ok('id','reason')||!o||!int(m.reason,0,REPORTS.length-1))return false;
        if(!rate('report'))return true;
        const receipt=secret(9);
        this.reports.push({receipt,time:now,room:r.id,from:p.id,subject:o.id,reason:REPORTS[m.reason]});
        if(this.reports.length>128)this.reports.shift();
        send(ws,{type:'receipt',receipt});return true;
      }
      default: {
        if(!rate('manage'))return true;
        switch(m.type){
          case 'profile':
            if(!ok('alias')||!validAlias(m.alias))return false;p.alias=m.alias;break;
          case 'privacy':{
            if(!ok('blocks','mutes')||!tags(m.blocks)||!tags(m.mutes))return false;
            p.blocks=new Set(m.blocks);p.mutes=new Set(m.mutes);
            if(p.id===r.host){
              for(const o of [...r.members.values()])if(o!==p&&blocks(p,o)){r.banned.add(o.key);this.remove(o,'removed')}
            }
            break;
          }
          case 'zone':
            if(!ok('zone')||!['garage','road'].includes(m.zone))return false;
            if(m.zone==='garage')withdraw(p);
            p.zone=m.zone;p.v.speed=0;p.v.turn=0;p.v.lat=0;p.v.acc=0;p.u=idle();p.reset++;this.snapshots(r,now);break;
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
            resetVehicle(p.v,p.slot,m.to,true);p.u=idle();p.reset++;this.snapshots(r,now);return true;
          default:{
            if(!['scene','pin','lock','rotate','kick','transfer','route','close'].includes(m.type))return false;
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
              case 'kick':case 'transfer':{
                const o=target();
                if(!ok('id')||!o)return false;
                if(m.type==='kick'){r.banned.add(o.key);this.remove(o,'removed');return true}
                if(!o.ws)return false;
                r.host=o.id;this.rotate(r);break;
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
  forget(p,reason){
    if(p.riding)withdraw(p);
    this.accounts.delete(p.key);this.tickets.delete(p.ticket);p.room.members.delete(p.id);
    const ws=p.ws;p.ws=null;done(ws,reason);
  }
  remove(p,reason){
    const r=p.room;
    this.forget(p,reason);
    if(!r.members.size){this.end(r,'closed');return}
    if(r.host===p.id){
      const remaining=[...r.members.values()];
      r.host=(remaining.find(o=>o.ws)??remaining[0]).id;this.rotate(r);
    }
    this.roster(r);
  }
  end(r,reason){
    for(const p of [...r.members.values()])this.forget(p,reason);
    this.rooms.delete(r);this.codes.delete(r.code);
  }
  step(now=Date.now()){
    this.tickCount++;
    const broadcast=this.tickCount%Math.round(1/DT/NET_HZ)===0;
    if(broadcast)this.seq++;
    for(const r of this.rooms){
      if(now>=r.until){this.end(r,'expired');continue}
      for(const p of r.members.values()){
        if(!p.ws){if(now>=p.expires)this.remove(p,'expired');continue}
        if(p.zone!=='road'||p.riding&&r.run&&now<r.run.start)continue;
        if(now-p.last>450)p.u=idle();
        if(now-p.last>1500){p.v.speed=0;p.v.turn=0}
        drive(p.v,p.u,p.tune,r.weather===2);
        if(p.riding&&stepRun(r.run,p.v,now,p.id)){
          p.gates++;
          if(r.run.finish)this.roster(r);
        }
      }
      if(broadcast)this.snapshots(r,now,false);
    }
  }
  keepAlive(){
    for(const ws of this.sockets)if(ws.readyState===1){if(!ws.isAlive())ws.terminate();else ws.ping()}
    this.reports=this.reports.filter(r=>Date.now()-r.time<3600000);
  }
  shutdown(){
    for(const r of this.rooms)this.end(r,'shutdown');
    for(const ws of this.sockets)ws.terminate();
  }
}
