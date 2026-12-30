// Garage activities for a crew: Build-Off and Secret Santa. Pure state, no
// sockets or clocks of their own; the authority feeds in time and a random
// source and decides who may see what. There are no points, placings or
// totals anywhere in here, by design.
import {options,palette,cleanBuild,validBuild} from './catalog.mjs';

export const KINDS=Object.freeze(['buildoff','santa']);
// Fixed vocabularies. Drivers choose an index; no free text crosses the wire.
export const THEMES=Object.freeze(['Sunset cruise','Mud season','Night market','Parade day','Beach run','Work truck',
  'Showroom shine','Retro racer','Storm chaser','Forest ranger','Ice cream run','Moonlight']);
export const RIBBONS=Object.freeze(['Boldest paint','Cleanest stance','Best wheels','Coziest cabin','Most ready for mud','Parade favorite',
  'Sunset glow','Wildest idea','Sharpest stripes','Best lights','Most likely to tow a house','Photo finish']);
// Milliseconds per phase. `gather` and the working phases end early when the
// host says go or every entrant is ready.
export const TIMING=Object.freeze({gather:30000,build:180000,show:75000,design:240000,reveal:120000,results:60000});
export const PHASES=Object.freeze({buildoff:['gather','build','show','results'],santa:['gather','design','reveal']});
// `round`: each driver is handed one other truck to ribbon, so everyone gives
// one and everyone gets one. `free`: each driver picks any other truck.
export const MODES=Object.freeze(['round','free']);

function shuffled(list,rng){
  const a=list.slice();
  for(let i=a.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[a[i],a[j]]=[a[j],a[i]]}
  return a;
}
// Everyone gives to exactly one other entrant and receives from exactly one.
// `allowed(giver,receiver)` rules out pairs that have blocked each other.
// Returns a Map giver -> receiver, or null when no such pairing exists.
export function pairUp(ids,rng,allowed=()=>true){
  if(ids.length<2)return null;
  const givers=shuffled(ids,rng),taken=new Set(),out=new Map();
  const place=i=>{
    if(i===givers.length)return true;
    const g=givers[i];
    for(const r of shuffled(ids,rng)){
      if(r===g||taken.has(r)||!allowed(g,r))continue;
      taken.add(r);out.set(g,r);
      if(place(i+1))return true;
      taken.delete(r);out.delete(g);
    }
    return false;
  };
  return place(0)?out:null;
}
// A workshop gift for a driver whose santa could not finish. Same truck,
// new colours and trim, never the build they already have.
export function surprise(base,rng){
  const pick=n=>Math.floor(rng()*n),b={...base};
  for(let tries=0;tries<8;tries++){
    b.paint=palette[pick(20)][1];b.accent=palette[pick(20)][1];
    b.finish=pick(options.finish.length);b.stripe=1+pick(options.stripe.length-1);b.rim=pick(options.rim.length);
    if(b.paint!==base.paint||b.stripe!==base.stripe)break;
  }
  return cleanBuild(b);
}

export function begin(kind,{host,theme=0,mode='round',now}){
  return {kind,theme,mode,born:now,phase:'gather',until:now+TIMING.gather,entrants:[host],ready:[],
    pairs:{},picks:{},gifts:{},bases:{},results:null};
}
export const isIn=(a,id)=>a.entrants.includes(id);
// Opting in is only possible while the crew is gathering.
export function enroll(a,id){
  if(a.phase!=='gather'||isIn(a,id))return false;
  a.entrants.push(id);return true;
}
// A driver may step out at any time. Their partner is looked after when the
// phase closes: see `advance`.
export function withdraw(a,id){
  if(!isIn(a,id))return false;
  a.entrants=a.entrants.filter(x=>x!==id);a.ready=a.ready.filter(x=>x!==id);
  delete a.picks[id];delete a.gifts[id];
  return true;
}
export function setReady(a,id){
  if(!isIn(a,id)||a.ready.includes(id)||!['build','design','show'].includes(a.phase))return false;
  a.ready.push(id);return true;
}
export const everyoneReady=a=>['build','design','show'].includes(a.phase)&&a.entrants.length>0&&a.entrants.every(id=>a.ready.includes(id));
// Build-Off, show phase: hand out one ribbon. `allowed(giver,receiver)` is
// false for two drivers who have blocked each other since the pairing.
export function pickRibbon(a,giver,to,ribbon,allowed=()=>true){
  if(a.kind!=='buildoff'||a.phase!=='show'||!isIn(a,giver)||!Number.isInteger(ribbon)||ribbon<0||ribbon>=RIBBONS.length)return false;
  const target=a.mode==='round'?a.pairs[giver]:to;
  if(!target||target===giver||!isIn(a,target)||(a.mode==='round'&&to&&to!==target)||!allowed(giver,target))return false;
  a.picks[giver]={to:target,ribbon};return true;
}
// Secret Santa, design phase: the latest design for the assigned driver is
// held until the reveal. It must be for the truck they brought.
export function wrapGift(a,giver,to,build){
  if(a.kind!=='santa'||a.phase!=='design'||!isIn(a,giver)||!isIn(a,to)||a.pairs[giver]!==to||!validBuild(build))return false;
  if(build.id!==a.bases[to]?.id)return false;
  a.gifts[giver]=cleanBuild(build);return true;
}
// Move to the next phase. ctx: {now, rng, allowed(giver,receiver), builds:
// id -> current build}. Returns 'cancelled' when too few drivers remain,
// 'done' after the last phase, otherwise the new phase name.
export function advance(a,ctx){
  const {now,rng,allowed=()=>true,builds={}}=ctx;
  const order=PHASES[a.kind],next=order[order.indexOf(a.phase)+1];
  if(a.entrants.length<2&&a.phase!=='results'&&a.phase!=='reveal')return a.phase='cancelled';
  a.ready=[];
  if(!next)return a.phase='done';
  if(a.kind==='buildoff'){
    if(next==='show'&&a.mode==='round'){
      const pairs=pairUp(a.entrants,rng,allowed);
      if(!pairs)a.mode='free';else a.pairs=Object.fromEntries(pairs);
    }
    if(next==='results'){
      const rows=[];
      if(a.mode==='round'){
        // In a round nobody goes without. A truck whose giver did not pick,
        // stepped out, or has since been blocked gets a ribbon drawn for it,
        // and a drawn ribbon is never credited across a block.
        const giverOf=new Map(Object.entries(a.pairs).map(([g,r])=>[r,g]));
        for(const to of a.entrants){
          const g=giverOf.get(to),fair=!!g&&isIn(a,g)&&allowed(g,to),pick=fair?a.picks[g]:null;
          rows.push(pick?.to===to?{from:g,to,ribbon:pick.ribbon,drawn:false}:{from:fair?g:'',to,ribbon:Math.floor(rng()*RIBBONS.length),drawn:true});
        }
      }else for(const giver of a.entrants){
        const pick=a.picks[giver];
        if(pick&&isIn(a,pick.to)&&allowed(giver,pick.to))rows.push({from:giver,to:pick.to,ribbon:pick.ribbon,drawn:false});
      }
      // Presentation order is shuffled so it never reads as a placing.
      a.results=shuffled(rows,rng);
    }
  }else if(a.kind==='santa'){
    if(next==='design'){
      const pairs=pairUp(a.entrants,rng,allowed);
      if(!pairs)return a.phase='cancelled';
      a.pairs=Object.fromEntries(pairs);
      for(const id of a.entrants)a.bases[id]=cleanBuild(builds[id]);
    }
    if(next==='reveal'){
      const rows=[],santaOf=new Map(Object.entries(a.pairs).map(([g,r])=>[r,g]));
      for(const to of a.entrants){
        // A santa who stepped out, never finished, or whom the driver has
        // blocked since the draw is replaced by a workshop gift.
        const from=santaOf.get(to),made=from&&isIn(a,from)&&allowed(from,to)?a.gifts[from]:null;
        rows.push(made?{from,to,build:made,elf:false}:{from:'',to,build:surprise(a.bases[to]??builds[to],rng),elf:true});
      }
      a.results=shuffled(rows,rng);
    }
  }
  a.phase=next;a.until=now+TIMING[next];
  return next;
}
// What one driver may know. `sees(id)` says whether that driver is visible
// to the viewer. A santa's assignment and unrevealed work stay private.
export function viewFor(a,viewer,sees=()=>true){
  const inside=isIn(a,viewer);
  const view={kind:a.kind,phase:a.phase,theme:a.theme,mode:a.mode,born:a.born,until:a.until,
    entrants:a.entrants.filter(id=>id===viewer||sees(id)),ready:a.ready.filter(id=>id===viewer||sees(id)),
    you:{in:inside,ready:a.ready.includes(viewer),target:'',done:false},results:null};
  if(inside){
    // Nobody is pointed at a driver who has stepped out or whom they can no
    // longer see.
    const paired=a.pairs[viewer]??'',target=paired&&isIn(a,paired)&&sees(paired)?paired:'';
    if(a.kind==='santa'&&a.phase==='design'){view.you.target=target;view.you.done=!!a.gifts[viewer]}
    if(a.kind==='buildoff'&&a.phase==='show'){view.you.target=a.mode==='round'?target:'';view.you.done=!!a.picks[viewer]}
  }
  if(a.results&&(a.phase==='results'||a.phase==='reveal')){
    view.results=a.results.filter(r=>(r.to===viewer||sees(r.to))&&(!r.from||r.from===viewer||sees(r.from)));
  }
  return view;
}
