import {PROTOCOL,plain,int} from './catalog.mjs';
// Wire v3. A compact positional array keeps repeated field names off the
// radio. Coordinates and speeds use millimetres, rotations use 1e-4 rad.
// The acknowledgement comes last so it can be omitted from dirty checks.
const milli=n=>Math.round(n*1000),angle=n=>Math.round(n*10000);
export function packPose(id,v,reset,ack){
  return [id,milli(v.x),milli(v.z),angle(v.yaw),milli(v.speed),milli(v.travel),
    angle(v.angle),angle(v.turn),angle(v.slip),milli(v.acc),milli(v.lat),v.gear,
    milli(v.impact),v.surface,milli(v.reverse),reset,ack];
}
export function unpackPose(row){
  if(!Array.isArray(row)||row.length!==17||!tag(row[0]))throw Error('Invalid pose');
  for(let i=1;i<row.length;i++)if(!Number.isSafeInteger(row[i]))throw Error('Invalid pose field');
  const [id,x,z,yaw,speed,travel,angle,turn,slip,acc,lat,gear,impact,surface,reverse,reset,ack]=row;
  return {id,x:x/1000,z:z/1000,yaw:yaw/10000,speed:speed/1000,travel:travel/1000,
    angle:angle/10000,turn:turn/10000,slip:slip/10000,acc:acc/1000,lat:lat/1000,gear,
    impact:impact/1000,surface,reverse:reverse/1000,reset,ack};
}
export const alphabet='23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const isCode=s=>typeof s==='string'&&s.length===12&&[...s].every(c=>alphabet.includes(c));
export const cleanCode=s=>String(s).toUpperCase().replace(/[\s-]/g,'');
export const showCode=c=>c?.match(/.{1,4}/g)?.join('-')??'';
export const challengeText=(nonce,origin)=>new TextEncoder().encode(['Switchyard guest',PROTOCOL,origin,nonce].join('\n'));
export const exact=(m,names)=>plain(m)&&Object.keys(m).length===names.length&&names.every(k=>Object.hasOwn(m,k));
export const tag=v=>typeof v==='string'&&/^[\w-]{16}$/.test(v);
export const tags=v=>Array.isArray(v)&&v.length<=64&&v.every(tag);
export const scene=m=>int(m.time,0,3)&&int(m.weather,0,2);
export const validAlias=n=>int(n,0,255);
export function joinedMessage(m){
  return exact(m,['type','op','alias','build','value','blocks','mutes','time','weather'])&&
    m.type==='enter'&&validAlias(m.alias)&&tags(m.blocks)&&tags(m.mutes)&&scene(m)&&
    (m.op==='host'&&m.value===''||m.op==='join'&&isCode(m.value)||m.op==='resume'&&typeof m.value==='string'&&/^[\w-]{32}$/.test(m.value));
}
export function inviteLink(origin,code){return isCode(code)?origin+'/#join='+code:''}
// Optional capabilities announced in `entered`. Wire v3 clients ignore the
// field and keep sending one `{seq,u}` control per packet, which the authority
// still accepts. A client that sees `steps` may send the tick-accurate stream.
export const CAPS=Object.freeze({steps:1,resume:2});
// Input stream. Every fixed step the client simulates is reported once, in
// order, as run-length steps [gas, brake, steer, hand, ticks]. Pedals and
// steering travel in thousandths so both sides integrate identical numbers.
export const STREAM=Object.freeze({batch:3,maxSteps:24,maxRun:60,maxTicks:96,maxSeq:2147483647});
export const packInput=u=>[Math.round(u.gas*1000),Math.round(u.brake*1000),Math.round(u.steer*1000),u.hand?1:0];
export const unpackInput=s=>({gas:s[0]/1000,brake:s[1]/1000,steer:s[2]/1000,hand:s[3]===1});
export function stepTicks(steps){
  if(!Array.isArray(steps)||steps.length<1||steps.length>STREAM.maxSteps)return 0;
  let total=0;
  for(const s of steps){
    if(!Array.isArray(s)||s.length!==5||!int(s[0],0,1000)||!int(s[1],0,1000)||!int(s[2],-1000,1000)||!int(s[3],0,1)||!int(s[4],1,STREAM.maxRun))return 0;
    total+=s[4];
  }
  return total<=STREAM.maxTicks?total:0;
}
