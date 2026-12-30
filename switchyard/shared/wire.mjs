import {PROTOCOL,plain,int} from './catalog.mjs';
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
