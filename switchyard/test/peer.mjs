import {WebSocket} from 'ws';
import {generate,sign} from '../client/room.mjs';
import {factory} from '../shared/catalog.mjs';
import {unpackPose} from '../shared/wire.mjs';
export const url=s=>s.origin.replace(/^http/,'ws')+'/club';
export async function peer(s,keys,proofOverride,socket={}){
  const ws=new WebSocket(url(s),{origin:s.origin,...socket});
  const backlog=[],waiters=[];
  ws.on('message',data=>{
    const m=JSON.parse(data);
    if(m.type==='snap')m.poses=m.poses.map(unpackPose);
    const i=waiters.findIndex(w=>w.pred(m));
    if(i>=0){const w=waiters.splice(i,1)[0];clearTimeout(w.timer);w.resolve(m)}
    else{backlog.push(m);if(backlog.length>200)backlog.shift()}
  });
  ws.on('error',()=>{});
  const next=(type,filter=()=>true,ms=2800)=>new Promise((resolve,reject)=>{
    const pred=m=>m.type===type&&filter(m);
    const i=backlog.findIndex(pred);if(i>=0)return resolve(backlog.splice(i,1)[0]);
    const w={pred,resolve};w.timer=setTimeout(()=>{waiters.splice(waiters.indexOf(w),1);reject(Error('Missing '+type+' (saw '+backlog.map(m=>m.type==='error'?m.reason:m.type).slice(-7).join(',')+')'))},ms);
    waiters.push(w);
  });
  const send=m=>ws.send(JSON.stringify(m));
  const m=await next('challenge');
  keys??=await generate();
  const proof=proofOverride??await sign(keys,m.nonce,s.origin);
  send(proof);
  const p={ws,keys,proof,next,send,backlog,clear(){backlog.length=0},enter(op='host',value='',extras={}){
    send({type:'enter',op,value,alias:14,build:factory(),blocks:[],mutes:[],time:1,weather:0,...extras});
  }};
  if(proofOverride)return p;
  await next('verified');
  return p;
}
