// Cruising together. Pure geometry and bookkeeping shared by the authority
// (which decides who is in formation) and the player (which may draw and
// sound it). Nothing here is scored or ranked.
import {wrap} from './roads.mjs';

export const CONVOY=Object.freeze({
  reach:34,        // metres between neighbours that still count as together
  heading:.62,     // radians two neighbours may point apart
  speed:2.5,       // m/s: a parked lineup is a meet, not a convoy
  pace:.4,paceFloor:3.2,   // neighbours within 40 % or 3.2 m/s of each other
  tight:[4.5,20],  // nose-to-tail gaps that read as a held line
  beside:[2.2,7],  // side-by-side gaps for a line abreast
  warm:4000,       // ms in formation before a truck adds its radio layer
  linger:2500      // ms a truck may fall out before it loses its place
});
export const SHAPES=Object.freeze(['file','stagger','abreast']);

// Convoy chord. Six voices stacked from a major pentatonic, so any subset
// two to six trucks honk together is consonant. A voice belongs to a seat.
export const VOICES=Object.freeze([0,7,4,12,9,14]);
export const chordRoot=seed=>45+((seed>>>0)%8);
export const voice=(slot,root)=>root+VOICES[((slot%VOICES.length)+VOICES.length)%VOICES.length];
export const hertz=midi=>440*2**((midi-69)/12);
// Honks landing inside this window are one chord.
export const CHORD_WINDOW=1100;

const linked=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z)<=CONVOY.reach&&
  Math.abs(wrap(a.yaw-b.yaw))<=CONVOY.heading&&
  Math.abs(a.speed-b.speed)<=Math.max(CONVOY.paceFloor,CONVOY.pace*Math.max(a.speed,b.speed));

// trucks: [{id,x,z,yaw,speed}] in a stable order (seat order). Returns the
// largest group travelling together, front to back, or null.
export function formation(trucks){
  const moving=trucks.filter(t=>t.speed>=CONVOY.speed);
  const group=moving.map((_,i)=>i);
  const find=i=>{while(group[i]!==i)i=group[i]=group[group[i]];return i};
  for(let i=0;i<moving.length;i++)for(let j=i+1;j<moving.length;j++)if(linked(moving[i],moving[j]))group[find(j)]=find(i);
  const sets=new Map();
  moving.forEach((t,i)=>{const k=find(i);if(!sets.has(k))sets.set(k,[]);sets.get(k).push(t)});
  let best=null;
  for(const set of sets.values())if(set.length>=2&&(!best||set.length>best.length))best=set;
  if(!best)return null;
  let sx=0,sz=0;
  for(const t of best){sx+=Math.sin(t.yaw);sz+=Math.cos(t.yaw)}
  const heading=Math.atan2(sx,sz),fx=Math.sin(heading),fz=Math.cos(heading);
  const placed=best.map(t=>({id:t.id,along:t.x*fx+t.z*fz,side:t.x*fz-t.z*fx})).sort((a,b)=>b.along-a.along);
  const gaps=[],shifts=[];
  for(let i=1;i<placed.length;i++){gaps.push(placed[i-1].along-placed[i].along);shifts.push(placed[i].side-placed[i-1].side)}
  const span=placed[0].along-placed.at(-1).along;
  const sides=placed.map(p=>p.side),width=Math.max(...sides)-Math.min(...sides);
  let shape='file',tight;
  if(span<=7&&width>=CONVOY.beside[0]*(placed.length-1)){
    shape='abreast';
    const across=sides.slice().sort((a,b)=>a-b);
    tight=across.every((s,i)=>!i||(s-across[i-1]>=CONVOY.beside[0]&&s-across[i-1]<=CONVOY.beside[1]));
  }else{
    const zigzag=shifts.length>=1&&shifts.every((s,i)=>Math.abs(s)>=1.8&&(!i||Math.sign(s)!==Math.sign(shifts[i-1])));
    if(zigzag)shape='stagger';
    tight=gaps.every(g=>g>=(shape==='stagger'?CONVOY.tight[0]*.5:CONVOY.tight[0])&&g<=CONVOY.tight[1]);
  }
  return {ids:placed.map(p=>p.id),shape,tight,span,width,heading};
}

// Follows one room's convoy over time. `update` is called a few times a
// second with the trucks on the road; it returns the view to share when
// something a listener can hear or see has changed, otherwise null.
export function convoyTracker(){
  const members=new Map();   // id -> {since,seen}
  let last='';
  return {
    update(trucks,now){
      const f=formation(trucks),present=new Set(f?.ids??[]);
      for(const id of present){
        const m=members.get(id);
        if(m)m.seen=now;else members.set(id,{since:now,seen:now});
      }
      for(const [id,m] of members)if(!present.has(id)&&now-m.seen>CONVOY.linger)members.delete(id);
      const ids=f?f.ids:[];
      const warm=ids.filter(id=>now-members.get(id).since>=CONVOY.warm);
      const since=ids.length?Math.min(...ids.map(id=>members.get(id).since)):0;
      const view={ids,shape:f?.shape??'',tight:!!f?.tight,layers:warm,since};
      const key=ids.join()+'|'+view.shape+'|'+view.tight+'|'+warm.join();
      if(key===last)return null;
      last=key;return view;
    },
    clear(){members.clear();last=''}
  };
}
