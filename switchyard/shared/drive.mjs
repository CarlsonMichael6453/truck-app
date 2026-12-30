import {clamp,wrap,mix,nearRoad,surface,terrain,outOfBounds,closeObjects,spawns,pads,pointsOfInterest,bridge,roads,routes,gateDistance,mapRoute} from './roads.mjs';
import {tune} from './catalog.mjs';
export const DT=1/60, NET_HZ=20;
export const idle=()=>({gas:0,brake:0,steer:0,hand:false});
export const validInput=v=>v!==null&&typeof v==='object'&&Object.keys(v).length===4&&typeof v.hand==='boolean'&&
  ['gas','brake','steer'].every(k=>Number.isFinite(v[k])&&v[k]>=(k==='steer'?-1:0)&&v[k]<=1);
export function vehicle(slot=0){return {...spawns[slot],speed:0,angle:0,slip:0,turn:0,travel:0,impact:0,lat:0,acc:0,surface:0,gear:1,reverse:0}}
// Shared travel places each member on a separate side of a three-row
// formation. Resolve the station against actual road samples, including
// landmarks whose photo pin lies a few metres off the center line.
export function landing(index,slot){
  if(index===0)return spawns[slot];
  const pin=pointsOfInterest[index],p=nearRoad(pin.x,pin.z,true).p;
  const road=roads.find(r=>r.line.includes(p)),direction=Math.cos(p.yaw-pin.heading)>=0?1:-1;
  const target=p.d-direction*8.5*Math.floor(slot/2);
  const next=road.line.findIndex(q=>q.d>=target);
  const end=next<0?road.line.at(-1):road.line[next],start=road.line[Math.max(0,next-1)];
  const f=clamp((target-start.d)/Math.max(.01,end.d-start.d));
  const q={x:mix(start.x,end.x,f),z:mix(start.z,end.z,f),yaw:start.yaw+wrap(end.yaw-start.yaw)*f};
  const yaw=wrap(q.yaw+(direction<0?Math.PI:0)),side=slot%2?1.87:-1.87;
  return {x:q.x+side*Math.cos(yaw),z:q.z-side*Math.sin(yaw),yaw};
}
export function resetVehicle(s,slot=0,target='road',group=false){
  const road=nearRoad(s.x,s.z,true).p;
  const p=target==='pad'?pads[slot]:target==='start'?spawns[slot]:typeof target==='number'?(group?landing(target,slot):pointsOfInterest[target]):road;
  Object.assign(s,vehicle(slot),{x:p.x,z:p.z,yaw:p.yaw??p.heading??0,travel:s.travel});
  return s;
}
// A low-speed bicycle model blends into a lateral grip cap. Positive steer
// turns right. Brake must be held at rest before it selects reverse.
export function drive(s,u,t,wet=false,dt=DT){
  s.impact=Math.max(0,s.impact-dt*3);
  s.surface=surface(s.x,s.z);
  const loose=s.surface===2?1:s.surface===1?.48:0;
  const v=s.speed,a=Math.abs(v);
  const target=u.steer*t.steer/(1+a*.038);
  s.angle=mix(s.angle,target,1-Math.exp(-dt*(Math.abs(target)<.01?11:7.7)));
  const load=loose*(1-t.trail*.74);
  const grip=t.grip*(wet?.83:1)*(1-load*.39);
  const braking=u.hand?18:u.brake>0&&v>.08?u.brake*14:u.gas>0&&v<-.08?u.gas*12:0;
  if(v>.1||u.gas>.01||u.brake<.15||u.hand)s.reverse=0;
  else s.reverse=Math.min(.42,s.reverse+dt);
  const thrust=v>=-.08?u.gas*t.accel*(1-.46*clamp(a/t.max)):0;
  const reverse=s.reverse>=.32&&v<=.1?-u.brake*t.accel*.68:0;
  const slope=(terrain(s.x+Math.sin(s.yaw),s.z+Math.cos(s.yaw))-terrain(s.x-Math.sin(s.yaw),s.z-Math.cos(s.yaw)))*.5;
  const force=(thrust+reverse)*(1-load*.37)*(wet?.96:1)-slope*clamp(a*.35)*5.3;
  const drag=(t.drag+.0022*v*v+load*(.92+.018*a*a)+(Math.abs(force)<.04?.55:0));
  const nv=v+force*dt;
  s.speed=clamp(Math.sign(nv)*Math.max(0,Math.abs(nv)-(braking+drag)*dt),-9.8,t.max);
  if(Math.abs(s.speed)<.08&&Math.abs(force)<.13)s.speed=0;
  const wanted=-Math.tan(s.angle)*s.speed/t.wheelbase;
  const cap=Math.min(1.62,grip*11.7/(a+1));
  s.turn=mix(s.turn,clamp(wanted,-cap,cap)*(u.hand?1.55:1),1-Math.exp(-dt*9));
  s.slip=mix(s.slip,clamp(-s.turn*.075*(1+load)+(u.hand?-.3*s.turn:0),-.42,.42),1-Math.exp(-dt*(u.hand?3.6:6.2)));
  s.yaw=wrap(s.yaw+s.turn*dt);
  s.lat=mix(s.lat,s.turn*s.speed,1-Math.exp(-dt*5.5));
  s.acc=mix(s.acc,(s.speed-v)/dt,1-Math.exp(-dt*7));
  const dx=Math.sin(s.yaw+s.slip)*s.speed*dt,dz=Math.cos(s.yaw+s.slip)*s.speed*dt;
  let x=s.x+dx,z=s.z+dz;
  const length=t.wheelbase*.41,fx=Math.sin(s.yaw)*length,fz=Math.cos(s.yaw)*length;
  let hit=false;
  for(const end of [-1,0,1]){
    const nx=x+fx*end,nz=z+fz*end;
    if(outOfBounds(nx,nz)||bridge(nx,nz)&&Math.abs(nz-162)>6.42){hit=true;break}
    for(const o of closeObjects(nx,nz)){
      const radius=o.r+.86;
      if((nx-o.x)**2+(nz-o.z)**2<radius*radius&&
         (nx-o.x)*dx+(nz-o.z)*dz<0){hit=true;break}
    }
    if(hit)break;
  }
  if(hit){
    s.speed=-Math.sign(s.speed)*Math.min(3.8,a*.22);
    s.impact=clamp(a/14);s.turn*=.1;s.acc=-Math.sign(v)*14;
  }else{s.x=x;s.z=z;s.travel+=Math.hypot(dx,dz)}
  s.gear=s.speed<-.08?-1:1+Math.min(5,Math.floor(Math.abs(s.speed)/7.2));
  return s;
}
export function newRun(route,now,mode=0){return {route,mode,start:now,gate:0,finish:0,by:''}}
// Late arrivals start at the previous gate, behind those already cruising.
// The client cannot choose arbitrary coordinates or advance a gate by joining.
export function enterRelay(s,slot,run){
  resetVehicle(s,slot,'start');
  if(run.gate===0)return s;
  const route=routes[run.route],d=route.gates[run.gate-1].d-7*Math.floor(slot/2);
  const p=mapRoute(run.route,d/route.distance),side=slot%2?1.697:-1.697;
  return Object.assign(s,{x:p.x+side*Math.cos(p.yaw),z:p.z-side*Math.sin(p.yaw),yaw:p.yaw});
}
export function stepRun(run,v,now,by=''){
  if(!run||run.finish||now<run.start||gateDistance(run.route,run.gate,v.x,v.z)>11.6)return false;
  run.gate++;run.by=by;
  if(run.gate>=routes[run.route].gates.length)run.finish=Math.max(1,Math.round(now-run.start));
  return true;
}
export function samplePoses(samples,when){
  if(!samples.length)return null;
  let a=samples[0];
  if(when<=a.t)return {...a};
  for(let i=1;i<samples.length;i++){
    const b=samples[i];
    if(b.t>=when){
      if(Math.hypot(b.x-a.x,b.z-a.z)>10)return {...b};
      const f=clamp((when-a.t)/Math.max(1,b.t-a.t)),s={...b};
      for(const k of ['x','z','speed','angle','turn','acc','lat','travel'])s[k]=mix(a[k]??0,b[k]??0,f);
      s.yaw=wrap(a.yaw+wrap(b.yaw-a.yaw)*f);
      return s;
    }
    a=b;
  }
  const dt=clamp((when-a.t)/1000,0,.14);
  return {...a,x:a.x+Math.sin(a.yaw)*a.speed*dt,z:a.z+Math.cos(a.yaw)*a.speed*dt,yaw:a.yaw+a.turn*dt};
}
export function suspension(s,t,height=terrain){
  const half=t.wheelbase*.5,width=t.axle,sn=Math.sin(s.yaw),cs=Math.cos(s.yaw);
  const h=(side,end)=>height(s.x+side*width*cs+end*half*sn,s.z-side*width*sn+end*half*cs);
  const heights=[h(1,1),h(-1,1),h(1,-1),h(-1,-1)];
  const [fl,fr,rl,rr]=heights;
  return {heights,y:(fl+fr+rl+rr)*.25,pitch:Math.atan2(rl+rr-fl-fr,4*half),roll:Math.atan2(fl+rl-fr-rr,4*width)};
}
export {tune};
