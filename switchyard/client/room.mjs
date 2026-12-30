import {PROTOCOL} from '../shared/catalog.mjs';
import {challengeText,isCode,unpackPose,CAPS} from '../shared/wire.mjs';
import {drive} from '../shared/drive.mjs';
import {mix,wrap} from '../shared/roads.mjs';
import {Predictor,bodyOf} from '../shared/predict.mjs';
const SESSION='sy.resume.v1';
const encode=buf=>btoa(String.fromCharCode(...new Uint8Array(buf))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
export const generate=()=>crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},false,['sign','verify']);
export async function sign(keys,nonce,origin){
  const data=challengeText(nonce,origin);
  const publicKey=encode(await crypto.subtle.exportKey('raw',keys.publicKey));
  const signature=encode(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},keys.privateKey,data));
  return {type:'proof',version:PROTOCOL,publicKey,signature};
}
function lookup(db,write){
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('keys',write?'readwrite':'readonly');
    const keys=tx.objectStore('keys');
    const request=write?keys.add(write,'local'):keys.get('local');
    tx.oncomplete=()=>resolve(request.result);
    tx.onabort=()=>reject(tx.error);tx.onerror=()=>reject(tx.error);
  });
}
async function guest(){
  if(!globalThis.crypto?.subtle)throw Error('secure');
  let db;
  try{
    db=await new Promise((resolve,reject)=>{
      const request=indexedDB.open('SwitchyardIdentity',1);
      request.onupgradeneeded=()=>request.result.createObjectStore('keys');
      request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);request.onblocked=()=>reject(Error('busy'));
    });
    const existing=await lookup(db);
    if(existing)return existing;
    const key=await generate();
    try{await lookup(db,key);return key}catch{return await lookup(db)??key}
  }catch{return await generate()}finally{db?.close()}
}
export const messages={
  invalid:'That action could not be applied.',identity:'Guest verification failed.',host:'Only the host can change that.',
  expired:'The room or reconnect window expired.',left:'You left the room.',closed:'The host ended the meet.',
  busy:'This server is full.',already:'This guest is already connected in another window.',shutdown:'The local server shut down.',
  unavailable:'Invite unavailable. Ask the host for a current code.',route:'End the crew route to travel instantly.',
  removed:'The host removed you from this room.',secure:'Private rooms need localhost or a secure connection.',
  design:'That truck changed or left the garage.',
  event:'That relay changed. Check the map for the current route.',
  slow:'Give it a moment and try again.',offline:'No room server here. Solo play is still available.',
  lost:'Connection lost. You can keep driving solo.',replaced:'You connected elsewhere.',access:'Join a room first.',
  suspended:'This device cannot join meets on this server.',activity:'That activity has moved on.',
  limit:'This server has taken as many of those as it allows for now. Try again later.',
  bumped:'Someone who looks after this clubhouse needed a seat and the meet was full. Yours was the newest.',
  fault:'The server had a problem and this meet ended. You can start another.'
};
// A silent connection is treated as gone after this long. The authority
// sends every driver at least one snapshot a second.
export const SILENCE=6000;
// The browser pieces the room needs, gathered in one place so the same
// class runs against a simulated network in test/harness.mjs.
const browser=()=>({
  socket:url=>new WebSocket(url),
  origin:()=>location.origin,protocol:()=>location.protocol,
  secure:()=>window.isSecureContext,offlineBuild:()=>!!globalThis.SY_OFFLINE,
  storage:()=>sessionStorage,keys:guest,
  after:(fn,ms)=>setTimeout(fn,ms),cancel:id=>clearTimeout(id),
  now:()=>Date.now(),mono:()=>performance.now(),
  online:()=>globalThis.navigator?.onLine!==false,
  wake(fn){
    if(typeof addEventListener!=='function')return;
    addEventListener('online',fn);
    globalThis.document?.addEventListener('visibilitychange',()=>{if(!document.hidden)fn()});
  }
});
export class Room{
  constructor(data,onMessage,env=browser()){
    this.data=data;this.emit=onMessage;this.env=env;
    this.state='solo';this.room=null;this.slots=new Map();this.self='';this.slot=0;this.seq=0;
    this.saved='';this.ticket='';this.attempt=0;this.skew=0;this.ws=null;this.generation=0;
    this.net=null;this.caps=0;this.grace=30000;this.lostAt=0;this.heard=0;this.lastSend=0;this.lastParked=false;
    // The latest crew wall, garage activity and convoy the authority sent, or
    // null. Read these rather than keeping copies of the messages: what was
    // said just before a drop may never have arrived, and what ended while
    // this device was away was never said, so every `entered`, new or
    // resumed, starts them clean and the authority then sends whichever of
    // them there is.
    this.club=null;this.activity=null;this.convoy=null;
    // Set to keep to plain wire v3 even when the authority offers more.
    this.plain=false;
    // Days this server keeps a report on disk. 0: an hour, in memory only.
    this.reportDays=0;
    try{this.saved=env.storage().getItem(SESSION)||''}catch{}
    // Back on a network, or back in front of the player: try again now
    // rather than waiting out the retry timer.
    env.wake(()=>this.nudge());
  }
  get active(){return this.state==='live'}
  get host(){return this.active&&this.room?.host}
  get me(){return this.room?.crew.find(o=>o.id===this.self)}
  get now(){return this.env.now()+this.skew}
  setState(state,message=''){this.state=state;this.emit({type:'status',state,message})}
  remember(ticket=''){
    this.ticket=ticket;this.saved=ticket;
    try{if(ticket)this.env.storage().setItem(SESSION,ticket);else this.env.storage().removeItem(SESSION)}catch{}
  }
  send(type,body={}){
    if(this.ws?.readyState===1&&this.active&&this.ws.bufferedAmount<32768){
      this.ws.send(JSON.stringify({type,...body}));return true;
    }
    return false;
  }
  publish(){this.env.cancel(this.editTimer);this.editTimer=this.env.after(()=>this.commit(),240)}
  commit(){
    this.env.cancel(this.editTimer);
    if(this.active)this.send('custom',{build:this.data.build});
  }
  privacy(){this.send('privacy',{blocks:this.data.blocks,mutes:this.data.mutes})}
  motion(u){if(this.send('drive',{seq:++this.seq,u}))return this.seq;return -1}
  // Driving. The player loop calls these four; with the input stream they
  // run shared/predict.mjs, otherwise the wire v3 behaviour.
  input(u){return this.net?this.net.input(u):u}
  tick(v,u,tune,wet){
    if(this.net)this.net.step(v,u,tune,wet);else drive(v,u,tune,wet);
  }
  pump(v,u,force=false){
    if(!this.active)return;
    if(this.net){
      const batch=this.net.flush(force);
      if(batch&&!this.send('drive',{seq:batch.seq,e:batch.e,steps:batch.steps}))this.net.lost(batch);
      return;
    }
    const parked=!v.speed&&!u.gas&&!u.brake&&!u.hand&&!u.steer,now=this.env.mono();
    if(now-this.lastSend>=(parked&&this.lastParked?690:47)){
      this.motion(u);this.lastSend=now;this.lastParked=parked;
    }
  }
  // Bring the local truck into agreement with the authority's pose for it.
  // `snapped` tells the view to cut rather than glide the camera.
  correct(v,me,tune,wet){
    if(this.net)return this.net.reconcile(v,me,tune,wet);
    const delta=Math.hypot(v.x-me.x,v.z-me.z),placed=this.lastReset!==me.reset;
    if(placed||delta>3.2){
      Object.assign(v,bodyOf(me));this.lastReset=me.reset;
      return {reset:placed,snapped:true,error:delta};
    }
    const blend=delta>.62?.55:.24;
    for(const k of ['x','z','speed','angle','slip','turn','acc','lat','travel','reverse'])v[k]=mix(v[k],me[k],blend);
    v.yaw=wrap(v.yaw+wrap(me.yaw-v.yaw)*blend);
    v.impact=Math.max(v.impact,me.impact);
    return {reset:false,snapped:false,error:delta};
  }
  async start(op,value=''){
    if(this.ws||this.active)return;
    const env=this.env;
    if(op==='join'&&!isCode(value))return this.setState('solo',messages.unavailable);
    if(env.offlineBuild()||!['https:','http:'].includes(env.protocol()))return this.setState('solo',messages.offline);
    if(!env.secure())return this.setState('solo',messages.secure);
    const gen=++this.generation;
    // A resume chosen after a reload holds only the saved ticket. Adopt it,
    // so one failed attempt is retried like any other drop instead of
    // throwing the ticket away.
    if(op==='resume'&&!this.ticket)this.ticket=value;
    this.setState(op==='resume'?'retry':'connecting');
    try{
      this.keys??=await env.keys();
      if(this.generation!==gen)return;
      const ws=this.ws=env.socket(env.origin().replace(/^http/,'ws')+'/club');
      const timeout=env.after(()=>{if(!this.active&&this.ws===ws)this.drop(ws)},9000);
      ws.onmessage=async ev=>{
        if(this.ws!==ws)return;
        this.heard=env.mono();
        try{
          const m=JSON.parse(ev.data);
          switch(m.type){
            case 'challenge':{
              if(m.version!==PROTOCOL)throw Error('identity');
              const proof=await sign(this.keys,m.nonce,env.origin());
              if(ws.readyState===1)ws.send(JSON.stringify(proof));break;
            }
            case 'verified':{
              const {build,prefs,blocks,mutes,world}=this.data;
              ws.send(JSON.stringify({type:'enter',op,value,alias:prefs.alias,build,blocks,mutes,...world}));break;
            }
            case 'entered':
              env.cancel(timeout);this.attempt=0;this.lostAt=0;this.seq=0;this.self=m.id;this.slot=m.slot;this.remember(m.ticket);
              // Optional abilities of this authority. Without them the room
              // speaks plain wire v3.
              this.caps=m.caps|0;this.grace=Number.isFinite(m.grace)?m.grace:30000;
              this.reportDays=Number.isInteger(m.policy?.reportDays)?m.policy.reportDays:0;
              this.net=this.caps&CAPS.steps&&!this.plain?new Predictor():null;
              this.lastReset=undefined;this.lastSend=0;this.lastParked=false;
              this.club=null;this.activity=null;this.convoy=null;
              this.state='live';this.watch(ws);this.emit(m);break;
            case 'room':
              this.room=m;
              for(const id of this.slots.keys())if(!m.crew.some(o=>o.id===id&&o.online&&o.zone==='road'))this.slots.delete(id);
              this.emit(m);break;
            case 'snap':{
              m.poses=m.poses.map(unpackPose);
              const offset=m.now-env.now();
              this.skew=this.lastSnap?this.skew*.94+offset*.06:offset;this.lastSnap=env.mono();
              const present=new Set();
              for(const p of m.poses){
                if(p.id===this.self)continue;
                present.add(p.id);
                const buffer=this.slots.get(p.id)??[];
                if(buffer.length&&p.reset!==buffer.at(-1).reset)buffer.length=0;
                buffer.push({...p,t:m.now});if(buffer.length>10)buffer.shift();
                this.slots.set(p.id,buffer);
              }
              for(const id of this.slots.keys())if(!present.has(id))this.slots.delete(id);
              this.emit(m);break;
            }
            case 'club':this.club=m.id?m:null;this.emit(m);break;
            case 'activity':this.activity=m.kind&&!['done','cancelled'].includes(m.phase)?m:null;this.emit(m);break;
            case 'convoy':this.convoy=m.ids?.length?m:null;this.emit(m);break;
            case 'ended':this.finish(m.reason);break;
            case 'error':
              if(!this.active)this.finish(m.reason);
              else this.emit({type:'notice',message:messages[m.reason]??messages.invalid});
              break;
            default:this.emit(m);
          }
        }catch{this.finish('identity')}
      };
      ws.onerror=()=>{};
      ws.onclose=()=>{env.cancel(timeout);this.gone(ws)};
    }catch{if(gen===this.generation)this.finish('secure')}
  }
  // A phone that changes network leaves a socket that never reports closed.
  // Stop waiting for it once the authority has been silent too long.
  watch(ws){
    this.env.cancel(this.watchdog);
    const check=()=>{
      if(this.ws!==ws)return;
      if(this.env.mono()-this.heard>SILENCE){this.drop(ws);return}
      this.watchdog=this.env.after(check,1000);
    };
    this.watchdog=this.env.after(check,1000);
  }
  drop(ws){
    if(ws!==this.ws)return;
    try{ws.onclose=null;ws.onmessage=null;ws.close()}catch{}
    this.gone(ws);
  }
  // The seat is held for `grace` after a drop. Keep trying for that long,
  // quickly at first, instead of giving up after a fixed count.
  gone(ws){
    if(ws!==this.ws)return;
    const env=this.env;
    this.ws=null;this.slots.clear();this.lastSnap=0;this.net=null;
    env.cancel(this.watchdog);
    if(!this.ticket){this.finish('offline');return}
    if(!this.lostAt)this.lostAt=env.mono();
    if(env.mono()-this.lostAt>this.grace-1500){this.finish('lost');return}
    this.setState('retry','Reconnecting to your crew…');
    // While the device says it has no network, wait without using up the
    // quick early retries; `nudge` fires the moment it is back.
    this.timer=env.after(()=>this.start('resume',this.ticket),env.online()?Math.min(5000,300*1.7**this.attempt++):5000);
  }
  nudge(){
    this.heard=this.env.mono();
    if(this.state!=='retry'||this.ws||!this.ticket)return;
    this.env.cancel(this.timer);this.attempt=0;
    return this.start('resume',this.ticket);
  }
  leave(){this.send('leave');this.finish('left')}
  finish(reason){
    const env=this.env;
    this.generation++;env.cancel(this.editTimer);env.cancel(this.timer);env.cancel(this.watchdog);
    const ws=this.ws;this.ws=null;
    if(ws&&ws.readyState<2)ws.close(1000,'Leaving');
    this.attempt=0;this.lostAt=0;this.self='';this.slot=0;this.slots.clear();this.lastSnap=0;this.room=null;this.net=null;
    this.club=null;this.activity=null;this.convoy=null;
    this.remember();this.setState('solo',messages[reason]??messages.lost);
  }
}
