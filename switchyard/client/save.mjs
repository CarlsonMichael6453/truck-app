import {factory,validBuild,cleanBuild,int,plain,hasSpec,classic,keys} from '../shared/catalog.mjs';
export const KEY='koiflame.switchyard.v1';
const states=['.A','.B'];
const start=()=>({
  schema:1,build:factory(),fleet:{},presets:[],
  prefs:{tier:0,sound:true,master:55,engine:65,effects:65,ambient:50,units:0,alias:Math.floor(Math.random()*256),motion:false,big:false,assist:true,contrast:false,lefty:false,vibrate:false,hideNames:false,muted:false,touch:false,stats:false,steer:50,frame:0,tutorial:0,camera:0},
  world:{time:1,weather:0},records:{meters:0,best:[0,0,0],trips:0,discoveries:0,photoStops:0,photos:0},blocks:[],mutes:[]
});
function restore(input){
  if(!plain(input)||input.schema!==1||!validBuild(input.build))return null;
  const data=start();
  data.build=cleanBuild(input.build);
  if(plain(input.fleet))for(const [id,b] of Object.entries(input.fleet))if(hasSpec(id)&&validBuild(b)&&id===b.id)data.fleet[id]=cleanBuild(b);
  if(Array.isArray(input.presets))for(const p of input.presets.slice(0,16)){
    if(plain(p)&&validBuild(p.build))data.presets.push({name:label(p.name),build:cleanBuild(p.build)});
  }
  const limits={tier:3,master:100,engine:100,effects:100,ambient:100,units:1,alias:255,steer:100,frame:2,tutorial:4,camera:3};
  for(const [k,v] of Object.entries(data.prefs)){
    const saved=input.prefs?.[k];
    if(typeof v==='boolean'?typeof saved==='boolean':int(saved,0,limits[k]))data.prefs[k]=saved;
  }
  for(const [k,n] of [['time',3],['weather',2]])if(int(input.world?.[k],0,n))data.world[k]=input.world[k];
  for(const k of ['meters','trips','photos'])if(Number.isFinite(input.records?.[k]))data.records[k]=Math.max(0,Math.min(1e10,Math.floor(input.records[k])));
  for(const k of ['discoveries','photoStops'])if(int(input.records?.[k],0,63))data.records[k]=input.records[k];
  data.records.best=data.records.best.map((_,i)=>int(input.records?.best?.[i],0,86400000)?input.records.best[i]:0);
  for(const kind of ['blocks','mutes'])if(Array.isArray(input[kind]))data[kind]=input[kind].filter(x=>typeof x==='string'&&/^[\w-]{16}$/.test(x)).slice(-64);
  return data;
}
export function label(v){
  return typeof v==='string'?v.normalize('NFKC').replace(/[^\p{L}\p{N} '._-]/gu,'').trim().slice(0,24)||'My build':'My build';
}
// This checksum detects damaged local writes only. All fields are revalidated.
function checksum(text){
  let sum=0;for(let i=0;i<text.length;i++)sum=(Math.imul(sum,31)+text.charCodeAt(i))>>>0;
  return sum.toString(16);
}
export function openGarage(storage){
  let revision=0,active=1,problem='',data=start(),pending=0,broken=0;
  try {
    if(storage===undefined)storage=window.localStorage;
    for(const i of [0,1]){
      const raw=storage.getItem(KEY+states[i]);if(raw===null)continue;
      try{
        if(raw.length>256000)throw Error('size');
        const {rev,payload,check}=JSON.parse(raw);
        if(!Number.isSafeInteger(rev)||rev<=0||typeof payload!=='string'||check!==checksum(rev+':'+payload))throw Error('check');
        const decoded=restore(JSON.parse(payload));
        if(!decoded)throw Error('schema');
        if(rev>revision){data=decoded;revision=rev;active=i}
      }catch{broken++}
    }
    if(broken)problem=revision?'Recovered the last good garage.':'Save unreadable. New session started.';
    if(!revision)data.prefs.motion=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches??false;
  }catch{storage=null;problem='Storage unavailable. Export a build before you leave.'}
  const history=[],future=[];
  const same=(x,y)=>keys.every(k=>x[k]===y[k]);
  function flush(){
    clearTimeout(pending); pending=0;
    if(!storage)return false;
    const rev=revision+1,payload=JSON.stringify(data);
    const raw=JSON.stringify({rev,payload,check:checksum(rev+':'+payload)});
    try{
      storage.setItem(KEY+states[1-active],raw);
      if(storage.getItem(KEY+states[1-active])!==raw)throw Error('write');
      revision=rev;active=1-active;return true;
    }catch{problem='Could not save. Export this build to keep it.';return false}
  }
  function queue(){ clearTimeout(pending);pending=setTimeout(flush,180) }
  function set(b){
    data.fleet[data.build.id]={...data.build};
    data.build=cleanBuild(b);
    data.fleet[data.build.id]={...data.build};queue();
  }
  function apply(b){
    if(!validBuild(b)||same(data.build,b))return false;
    history.push({...data.build});if(history.length>50)history.shift();future.length=0;
    set(b);return true;
  }
  function swap(from,to){if(!from.length)return false;to.push({...data.build});set(from.pop());return true}
  return {
    data, queue,flush,apply,history,future,get problem(){return problem},
    select:id=>hasSpec(id)&&apply(data.fleet[id]??factory(id)),
    undo:()=>swap(history,future),redo:()=>swap(future,history),
    preset(name){if(data.presets.length>=16)return false;data.presets.unshift({name:label(name),build:{...data.build}});return flush()},
    export:()=>JSON.stringify({format:'Switchyard build',version:1,build:data.build},null,2),
    inspect(text){
      if(typeof text!=='string'||text.length>256000)return null;
      try{const j=JSON.parse(text);return j?.format==='Switchyard build'&&j.version===1&&validBuild(j.build)?cleanBuild(j.build):classic(j)}catch{return null}
    }
  };
}
