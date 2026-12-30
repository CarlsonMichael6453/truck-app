// Coordinates are metres, Y up, +Z north. Both the renderer and the authority
// use this file. No renderer or browser dependencies.
export const clamp=(v,min=0,max=1)=>Math.min(max,Math.max(min,v));
export const mix=(a,b,f)=>a+(b-a)*f;
export const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
export const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)};
export function random(seed){
  return ()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296}
}
export const length=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export const shore=z=>-38+Math.sin((z-5)/38)*5-Math.cos(z*.061)*3;
export const south=x=>-129+Math.sin((x+15)/52)*9+Math.sin(x*.091)*3;
export const inlet=x=>111+.0165*(x-127)**2+Math.sin(x*.08)*4;
export const bridge=(x,z)=>x>63&&x<193&&Math.abs(z-162)<8.6;
export function land(x,z){
  const rise=smooth(354,670,x);
  const east=smooth(435,550,x);
  return rise*30 + east*(Math.sin(z*.036+x*.014)*3.4+Math.cos(z*.017-x*.032)*1.8)
    + smooth(53,147,x)*smooth(335,193,x)*smooth(112,64,z)*(Math.cos(x*.031+z*.009)*.85+Math.sin(z*.044)*1.25+2.5)
    + smooth(32,92,Math.abs(z))*smooth(35,-3,x)*.38*Math.sin(z*.052);
}
export function ground(x,z){
  if(bridge(x,z))return 3.15*Math.sin((x-63)*Math.PI/130)**2;
  return land(x,z);
}
export const isWater=(x,z)=>x<shore(z)||z<south(x)||z>inlet(x)||(z>245&&x<388);
export const outOfBounds=(x,z)=>x>900||z>360||z<-236||x<-33||isWater(x,z)&&!bridge(x,z);
export const inPlaza=(x,z)=>x>-27&&x<25&&z>-30&&z<40;
export const pointsOfInterest=[
  {name:'Pier 06',x:0,z:0,heading:0,sign:'PIER 06',brief:'A wide apron for the whole crew.'},
  {name:'Redspan',x:57,z:161,heading:Math.PI/2,sign:'REDSPAN',brief:'Follow the red arches across the inlet.'},
  {name:'Beacon Point',x:272,z:190,heading:1.05,sign:'BEACON',brief:'A lighthouse above the north shore.'},
  {name:'Cedar Ridge',x:681,z:223,heading:1.57,sign:'CEDAR',brief:'Take the long switchbacks to the high country.'},
  {name:'Salt Market',x:111,z:-75,heading:-1.7,sign:'MARKET',brief:'Pull in by the fruit stands and string lights.'},
  {name:'Mill Pond',x:211,z:35,heading:Math.PI,sign:'MILL',brief:'The short way back to the waterfront.'}
];
// Distinct ribbons share junctions. Curves are sampled at ~3 m intervals,
// using equal endpoint tangents at joins to keep shoulders continuous.
function ribbon(name,points,width=6.2,dirt=false){
  const line=[];
  for(let i=0;i<points.length-1;i++){
    const a=points[Math.max(0,i-1)],b=points[i],c=points[i+1],d=points[Math.min(points.length-1,i+2)];
    const steps=Math.ceil(Math.hypot(b[0]-c[0],b[1]-c[1])/3);
    for(let j=0;j<steps;j++){
      const t=j/steps,u=t*t,v=u*t;
      const at=k=>.5*((2*b[k])+(-a[k]+c[k])*t+(2*a[k]-5*b[k]+4*c[k]-d[k])*u+(-a[k]+3*b[k]-3*c[k]+d[k])*v);
      line.push({x:at(0),z:at(1)});
    }
  }
  line.push({x:points.at(-1)[0],z:points.at(-1)[1]});
  let distance=0;
  for(let i=0;i<line.length;i++){
    const a=line[Math.max(0,i-1)],b=line[i],c=line[Math.min(line.length-1,i+1)];
    if(i)distance+=length(a,b);
    b.d=distance;b.h=ground(b.x,b.z);b.yaw=Math.atan2(c.x-a.x,c.z-a.z);
    b.width=width;b.dirt=dirt;
  }
  return {name,line,width,dirt,distance};
}
const pier=ribbon('Harbor road',[[0,0],[0,62],[3,113],[27,151],[63,162],[84,162],[126,162],[170,162],[193,162],[215,165]]);
const north=ribbon('North shore',[[215,165],[237,169],[290,201],[355,204],[415,165]]);
const bend=ribbon('Fox bend',[[415,165],[433,100],[408,46],[364,21],[319,14]]);
const west=ribbon('Cannery row',[[319,14],[267,23],[231,16],[201,0]]);
const market=ribbon('Dockside',[[201,0],[165,-44],[114,-75],[57,-79],[15,-58],[1,-28],[0,0]]);
const mill=ribbon('Mill cut',[[215,165],[235,158],[247,129],[280,94],[254,66],[214,49],[201,0]],5.6);
const ridge=ribbon('Cedar pass',[[415,165],[467,182],[515,237],[569,230],[580,175],[546,128],[568,84],[622,103],[646,185],[681,223],[747,215],[811,158],[826,84],[784,53],[709,72],[669,42],[697,4],[791,-19],[804,-72],[746,-101],[637,-89],[594,-49],[532,-55],[485,-91],[423,-60],[397,-10],[359,12],[319,14]],5.5);
const forest=ribbon('Fire road',[[433,100],[499,95],[491,45],[535,14],[582,21],[623,-14],[594,-49]],4.9,true);
export const roads=[pier,north,bend,west,market,mill,ridge,forest];
function route(name,short,description,color,parts,spacing){
  const line=[];let d=0;
  for(const part of parts){
    for(const p of part.line){
      if(line.length&&length(p,line.at(-1))<.01)continue;
      if(line.length)d+=length(line.at(-1),p);
      line.push({...p,d});
    }
  }
  const gates=[];let next=36;
  for(const p of line)if(p.d>=next&&p.d<d-38){gates.push(p);next+=spacing}
  gates.push(line.at(-1));
  return {name,short,description,color,line,gates,distance:d};
}
export const routes=[
  route('Mill circuit','Mill','A quick crossing and a winding shortcut.','#ffb74f',[pier,mill,market],66),
  route('Beacon drive','Beacon','Run the lighthouse coast and return by the market.','#4fc8cb',[pier,north,bend,west,market],71),
  route('Cedar pass','Cedar','Climb the ridge and drop through the switchbacks.','#b0d980',[pier,north,ridge,west,market],64)
];
export const pads=[{x:-12,z:5,yaw:Math.PI/2},{x:-12,z:10,yaw:Math.PI/2},{x:-12,z:15,yaw:Math.PI/2},{x:-12,z:20,yaw:Math.PI/2},{x:-12,z:25,yaw:Math.PI/2},{x:-12,z:30,yaw:Math.PI/2}];
export const spawns=[{x:0,z:0,yaw:0},{x:-4,z:-5,yaw:0},{x:4,z:-5,yaw:0},{x:-4,z:-13,yaw:0},{x:4,z:-13,yaw:0},{x:0,z:-21,yaw:0}];
const gridKey=(x,z)=>Math.floor(x/20)+1000*Math.floor(z/20);
function index(grid,o,pad){
  for(let i=Math.floor((o.x-pad)/20);i<=Math.floor((o.x+pad)/20);i++){
    for(let j=Math.floor((o.z-pad)/20);j<=Math.floor((o.z+pad)/20);j++){
      const k=i+j*1000;
      if(!grid.has(k))grid.set(k,[]);
      grid.get(k).push(o);
    }
  }
}
const roadIndex=new Map(),props=new Map();
for(const r of roads)for(const p of r.line)index(roadIndex,p,24);
const empty=[];
export function nearRoad(x,z,all=false){
  let best=Infinity,hit=null;
  const seek=arr=>{for(const p of arr){const d=(p.x-x)**2+(p.z-z)**2;if(d<best){hit=p;best=d}}};
  seek(roadIndex.get(gridKey(x,z))??empty);
  if(!hit&&all)for(const r of roads)seek(r.line);
  return {p:hit,d:Math.sqrt(best)};
}
export function surface(x,z){
  if(inPlaza(x,z)||bridge(x,z))return 0;
  const {d,p}=nearRoad(x,z);
  if(!p||d>p.width+1.25)return 2;
  return p.dirt||d>p.width?1:0;
}
export function terrain(x,z){
  let h=ground(x,z);
  if(inPlaza(x,z)||bridge(x,z))return h;
  const {d,p}=nearRoad(x,z);
  const rugged=p?smooth(p.width-.1,p.width+4,d):1;
  return h+(rugged+(p?.dirt?.3:0))*(.12*Math.sin(x*.8+z*.4)+.09*Math.cos(z*.7-x*.3)+.22*Math.cos(z*.35)*Math.sin(x*.27));
}
export const objects=[];
function place(type,x,z,r,scale=1,yaw=0,salt=0){
  const p={type,x,z,r,scale,yaw,salt,h:terrain(x,z)};
  objects.push(p);if(r>0)index(props,p,r+5);
  return p;
}
export const closeObjects=(x,z)=>props.get(gridKey(x,z))??empty;
export const structures=[
  // x, z, half width, half depth, use
  [38,5,14,24,'Workshop'],[38,48,13,12,'Cannery'],[37,77,11,11,'Fish market'],
  [264,218,7,7,'Lighthouse'],[232,213,9,6,'Keeper'],[107,-100,20,7,'Market'],
  [151,-94,12,6,'Market'],[77,-101,8,5,'Market'],[172,39,12,15,'Mill'],
  [330,178,11,8,'Cabin'],[698,252,18,9,'Cabin'],[760,117,9,12,'Cabin'],
  [340,-54,19,14,'Depot'],[277,-25,17,12,'Depot'],[245,-37,11,14,'Depot'],
  [96,58,17,13,'Depot'],[58,84,6,22,'Containers'],[123,69,8,11,'Silo'],[67,94,12,8,'Depot']
];
// Narrow obstacles share the authority's spatial index. Leave the two
// openings at the ends of the quay accessible and every parking bay free.
for(const side of [-1,1]){
  place('solid',side*6.92,42,.39);
  for(const z of [-18,7.623,33.246])place('solid',side*17,z,.15);
  for(let j=0;j<45;j++)place('solid',-26.953,side*(2.56+j*1.474),.203);
}
for(let j=0;j<10;j++)place('solid',-26.14,j*9.6-42,.326);
const rng=random(1703);
for(const [x,z,dx,dz] of structures){
  for(let a=x-dx+3;a<x+dx;a+=5.8)for(let b=z-dz+3;b<z+dz;b+=5.8)place('solid',a,b,3.8);
}
for(const [x,z] of [[-23,-17],[-23,4],[-23,34],[18,-20],[18,32],[18,70],[196,27],[71,-94],[137,-98],[176,-78],[645,214],[673,241],[709,243],[258,209]])place('lamp',x,z,.26,1,0,rng());
for(let i=0;i<1950;i++){
  const x=-30+rng()*890,z=-125+rng()*432;
  const {d,p}=nearRoad(x,z);
  if(outOfBounds(x,z)||isWater(x,z)||inPlaza(x,z)||x<40&&z<94||d<(p?.width??0)+5||d>85&&rng()>.55)continue;
  if(structures.some(([sx,sz,w,h])=>Math.abs(sx-x)<w+3&&Math.abs(sz-z)<h+3))continue;
  if(pointsOfInterest.some(o=>Math.hypot(o.x-x,o.z-z)<20))continue;
  const type=rng()<.17?'rock':x<310&&rng()<.31?'birch':'pine';
  const scale=.55+rng()*1.05;
  place(type,x,z,(type==='rock'?1.35:.38)*scale,scale,rng()*6.28,rng());
}
for(let i=0;i<roads.length;i++){
  const path=roads[i];
  if(path.dirt)continue;
  for(let k=9;k<path.line.length-3;k+=13){
    const p=path.line[k],side=i%2===0?1:-1;
    const x=p.x+(p.width+2.25)*Math.cos(p.yaw)*side,z=p.z-(p.width+2.25)*Math.sin(p.yaw)*side;
    if(!inPlaza(x,z)&&!isWater(x,z)&&nearRoad(x,z).d>=p.width+1.4){
      place(i===6?'arrow':'pole',x,z,.16,1,p.yaw,rng());
    }
  }
}
export function gateDistance(routeId,gate,x,z){
  const p=routes[routeId].gates[gate];return p?Math.hypot(x-p.x,z-p.z):0;
}
export function mapRoute(routeId,progress){
  const path=routes[routeId],d=clamp(progress)*path.distance;
  const j=path.line.findIndex(p=>p.d>=d);
  if(j<=0)return path.line[0];
  const a=path.line[j-1],b=path.line[j],t=(d-a.d)/(b.d-a.d);
  return {x:mix(a.x,b.x,t),z:mix(a.z,b.z,t),yaw:a.yaw+wrap(b.yaw-a.yaw)*t,d};
}
