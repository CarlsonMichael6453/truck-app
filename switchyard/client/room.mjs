import {PROTOCOL} from '../shared/catalog.mjs';
import {challengeText,isCode,unpackPose} from '../shared/wire.mjs';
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
  lost:'Connection lost. You can keep driving solo.',replaced:'You connected elsewhere.',access:'Join a room first.'
};
export class Room{
  constructor(data,onMessage){
    this.data=data;this.emit=onMessage;
    this.state='solo';this.room=null;this.slots=new Map();this.self='';this.slot=0;this.seq=0;
    this.saved='';this.ticket='';this.attempt=0;this.skew=0;this.ws=null;this.generation=0;
    try{this.saved=sessionStorage.getItem(SESSION)||''}catch{}
  }
  get active(){return this.state==='live'}
  get host(){return this.active&&this.room?.host}
  get me(){return this.room?.crew.find(o=>o.id===this.self)}
  get now(){return Date.now()+this.skew}
  setState(state,message=''){this.state=state;this.emit({type:'status',state,message})}
  remember(ticket=''){
    this.ticket=ticket;this.saved=ticket;
    try{if(ticket)sessionStorage.setItem(SESSION,ticket);else sessionStorage.removeItem(SESSION)}catch{}
  }
  send(type,body={}){
    if(this.ws?.readyState===1&&this.active&&this.ws.bufferedAmount<32768){
      this.ws.send(JSON.stringify({type,...body}));return true;
    }
    return false;
  }
  publish(){clearTimeout(this.editTimer);this.editTimer=setTimeout(()=>this.commit(),240)}
  commit(){
    clearTimeout(this.editTimer);
    if(this.active)this.send('custom',{build:this.data.build});
  }
  privacy(){this.send('privacy',{blocks:this.data.blocks,mutes:this.data.mutes})}
  motion(u){if(this.send('drive',{seq:++this.seq,u}))return this.seq;return -1}
  async start(op,value=''){
    if(this.ws||this.active)return;
    if(op==='join'&&!isCode(value))return this.setState('solo',messages.unavailable);
    if(globalThis.SY_OFFLINE||!['https:','http:'].includes(location.protocol))return this.setState('solo',messages.offline);
    if(!window.isSecureContext)return this.setState('solo',messages.secure);
    const gen=++this.generation;
    this.setState(op==='resume'?'retry':'connecting');
    try{
      this.keys??=await guest();
      if(this.generation!==gen)return;
      const ws=this.ws=new WebSocket(location.origin.replace(/^http/,'ws')+'/club');
      const timeout=setTimeout(()=>{if(!this.active&&this.ws===ws)ws.close()},9000);
      ws.onmessage=async ev=>{
        if(this.ws!==ws)return;
        try{
          const m=JSON.parse(ev.data);
          switch(m.type){
            case 'challenge':{
              if(m.version!==PROTOCOL)throw Error('identity');
              const proof=await sign(this.keys,m.nonce,location.origin);
              if(ws.readyState===1)ws.send(JSON.stringify(proof));break;
            }
            case 'verified':{
              const {build,prefs,blocks,mutes,world}=this.data;
              ws.send(JSON.stringify({type:'enter',op,value,alias:prefs.alias,build,blocks,mutes,...world}));break;
            }
            case 'entered':
              clearTimeout(timeout);this.attempt=0;this.seq=0;this.self=m.id;this.slot=m.slot;this.remember(m.ticket);
              this.state='live';this.emit(m);break;
            case 'room':
              this.room=m;
              for(const id of this.slots.keys())if(!m.crew.some(o=>o.id===id&&o.online&&o.zone==='road'))this.slots.delete(id);
              this.emit(m);break;
            case 'snap':{
              m.poses=m.poses.map(unpackPose);
              const offset=m.now-Date.now();
              this.skew=this.lastSnap?this.skew*.94+offset*.06:offset;this.lastSnap=performance.now();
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
      ws.onclose=()=>{
        clearTimeout(timeout);
        if(ws!==this.ws)return;
        this.ws=null;this.slots.clear();this.lastSnap=0;
        if(this.ticket&&this.attempt<7){
          this.setState('retry','Reconnecting to your crew…');
          this.timer=setTimeout(()=>this.start('resume',this.ticket),Math.min(3800,450*2**this.attempt++));
        }else this.finish(this.ticket?'lost':'offline');
      };
    }catch{if(gen===this.generation)this.finish('secure')}
  }
  leave(){this.send('leave');this.finish('left')}
  finish(reason){
    this.generation++;clearTimeout(this.editTimer);clearTimeout(this.timer);
    const ws=this.ws;this.ws=null;
    if(ws&&ws.readyState<2)ws.close(1000,'Leaving');
    this.attempt=0;this.self='';this.slot=0;this.slots.clear();this.lastSnap=0;this.room=null;
    this.remember();this.setState('solo',messages[reason]??messages.lost);
  }
}
