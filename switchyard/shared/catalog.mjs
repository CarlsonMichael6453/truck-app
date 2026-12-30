import {fleet,paints} from './fleet.mjs';
export {fleet};
export const PROTOCOL=2;
export const MAX_CREW=6;
export const ZONES=['Garage','Harbor','Bridge','Lookout','Market','Pines'];
export const TIMES=['Daylight','Golden hour','Blue hour','Midnight'];
export const WEATHER=['Clear','Sea mist','Rain'];
export const SIGNALS=['Hey there!','Love your build','Cruise together?','Meet at the pier','Follow me','Photo stop!','Back to the shop','Nice line!','On my way','Be right back','Thanks!','Honk'];
export const REPORTS=['Disruption','Spam','Offensive conduct','Other safety concern'];
export const ALIASES=['Amber','Blue','Copper','Cobalt','Ember','Fern','Gold','Indigo','Jade','Lunar','Moss','Oak','Pearl','Red','Slate','Solar'];
export const CALLSIGNS=['Anchor','Badger','Bear','Bison','Comet','Finch','Fox','Gull','Hawk','Lynx','Otter','Pilot','Puma','Ranger','Seal','Wolf'];
export const aliasName=n=>ALIASES[n>>4]+' '+CALLSIGNS[n&15];
export const palette=[
  ['Flare orange','#f16226'],['Signal red','#ca302a'],['Port wine','#792d43'],['Clay dust','#cb8962'],
  ['Warm ivory','#f8eccd'],['Sunflower','#f2b638'],['Gulf green','#159f98'],['Harbor blue','#337fab'],
  ['Sea glass','#92c7b7'],['Salt blue','#9ebdd4'],['Juniper','#426550'],['Marsh','#98a66e'],
  ['Canyon rose','#f0868b'],['Mulberry','#876db3'],['Deep sea','#1f3857'],['Graphite','#393e44'],
  ['Weld black','#161a22'],['Quicksilver','#a4afb7'],['Cloud','#f2f4f2'],['Champagne','#cebb93'],
  ...paints.map(p=>[p.name,p.hex])
];
export const options={
  finish:['Gloss','Metallic','Satin','Matte','Pearl','Chrome'],
  body:['Factory','Wide arch','Trail armor','Street kit'],
  grille:['Crossbar','Honeycomb','Billet','Nightfall'],
  roof:['Match paint','Ivory','Carbon','Brushed'],
  wheel:['Rally five','Machined split','Steel dish','Beadlock','Turbine','Wire mesh','Deep lip','Monoblock','Trail seven','Aero slot','Rotor','Pinwheel'],
  rim:['Alloy','Onyx','Bronze','Ivory','Copper','Body color'],
  tire:['Highway','All terrain','Mud claw','Whitewall','Sport','Sand rib'],
  springs:['Touring','Rock crawl','Sport','Air ride'],
  bumper:['Stock','Brush guard','Winch','Pre-runner'],
  lamps:['Stock','LED pods','Roof bar','Rally quad'],
  bed:['Open bed','Tonneau','Roll bar','Expedition','Surf rack','Tool chest'],
  exhaust:['Stock','Twin tips','Side exit','Stacks'],
  engine:['Factory','Torque','Sport','Trail'],
  cabin:['Saddle','Graphite','Oxblood','Ivory','Ocean'],
  trim:['Walnut','Brushed','Painted','Carbon'],
  seat:['Bench','Bucket','Quilted'],
  wheelGrip:['Leather','Wood','Race'],
  stripe:['None','Heritage','Twin lines','Sunset','Checker','Chevron','Topography','Spear'],
  decal:['None','Roundel','Mountains','Wings','Harbor club','Lightning','Compass'],
  light:['Warm white','Ice blue','Amber','Mint','Violet'],
  tint:['Clear','Smoke','Midnight'],
  mirrors:['Classic','Towing','Sport']
};
export const ranges={
  lift:[-3,9], offset:[0,8], rubber:[0,5], diameter:[16,24], damping:[0,10],
  number:[0,99], badgeSize:[60,140], badgeX:[-25,25],badgeY:[-18,18], stripeHeight:[-15,15],
  neon:[0,5]
};
export const hex=value=>typeof value==='string'&&/^#[a-f0-9]{6}$/i.test(value);
export const int=(v,lo,hi)=>Number.isInteger(v)&&v>=lo&&v<=hi;
export const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.getPrototypeOf(v)===Object.prototype;
export const hasSpec=id=>typeof id==='string' && fleet.some(s=>s.id===id);
export function specOf(build){return fleet.find(s=>s.id===build.id)??fleet[1]}
export const factory=(id=fleet[1].id)=>{
  const s=specOf({id}), i=fleet.indexOf(s);
  return {
    id:s.id,
    paint:['#b64e27','#f16226','#d9b778','#416680','#554578','#428c94','#8fbbb5','#d3b681','#a1b878','#3f664d','#b82738','#d1d9d8','#b94231','#e8a73f','#768679'][i],
    accent:i===1?'#ffe2ac':'#f5e1bd',
    finish:i===1?1:0,body:i===9?2:0,grille:i%4,roof:[5,6,12].includes(i)?1:0,
    wheel:[0,3,6,2,4,0,2,8,10,3,5,7,2,9,3][i],rim:i===9?2:0,
    tire:[1,1,2,0,4,1,3,0,0,2,4,0,3,0,1][i],
    rubber:i===1?3:s.offroad>=70?2:0,diameter:i===10?22:18,
    springs:s.offroad>=70?1:s.handling>80?2:0,lift:i===1?2:0,offset:i===1?3:1,damping:5,
    bumper:i===9?2:0,lamps:i===9?2:0,bed:i===9?3:i===1?2:0,exhaust:i===11?3:0,
    engine:0,cabin:[5,6,12].includes(i)?3:0,trim:0,seat:i===1?2:1,wheelGrip:0,
    stripe:i===1?3:i===12?1:0,decal:0,number:6,badgeSize:100,badgeX:0,badgeY:0,stripeHeight:0,
    light:0,neon:0,tint:0,mirrors:i===11?1:0
  };
};
export const keys=Object.keys(factory());
export function validField(k,v){
  if(k==='id') return hasSpec(v);
  if(k==='paint'||k==='accent')return hex(v);
  if(Object.hasOwn(options,k))return int(v,0,options[k].length-1);
  if(Object.hasOwn(ranges,k))return int(v,...ranges[k]);
  return false;
}
export const validBuild=b=>plain(b)&&Object.keys(b).length===keys.length&&keys.every(k=>Object.hasOwn(b,k)&&validField(k,b[k]));
export function cleanBuild(b){
  const safe=factory(b?.id);
  if(plain(b))for(const k of keys)if(Object.hasOwn(b,k)&&validField(k,b[k]))safe[k]=b[k];
  return safe;
}
export function tune(b){
  const s=specOf(b);
  const weight=s.mass+[0,48,80,24][b.bumper]+[0,18,26,100,48,40][b.bed]+b.rubber*12;
  const hp=Math.round(s.power*[1,1.12,1.24,1.06][b.engine]);
  const grip=s.grip*[1,.96,.88,.96,1.09,.89][b.tire]*(1-.007*Math.max(b.lift,0));
  const trail=Math.min(1,(s.offroad*.005+[.08,.35,.5,.08,.01,.36][b.tire]+b.lift*.015+(b.springs===1?.12:0)));
  const radius=Math.min(s.tandem?.401:.55,(s.id==='vesper-lowline'?.335:.368)+b.rubber*.027+Math.max(0,b.diameter-20)*.007);
  const axle=s.track/2+b.offset*.01;
  const sprung=radius-.37 + b.lift*.0254;
  return {weight,hp,grip,trail,radius,axle,sprung,wheelbase:s.wheelbase,travel:s.travel*[1,1.22,.72,1.1][b.springs],
    accel:Math.min(11,3.3+hp/weight*23)*[1,1.1,.98,1.04][b.engine],
    max:Math.min(48,24+hp/weight*74)*[1,.97,1.07,.9][b.engine],
    steer:.56+(s.handling/100)*.11,drag:.22+weight*.00006,stiff:[66,47,104,58][b.springs],
    damping:7+b.damping*1.28,offset:b.offset*.01
  };
}
export function classic(json){
  if(!plain(json)||!hasSpec(json.truck_id)||!plain(json.loadouts))return null;
  const id=json.truck_id,l=json.loadouts[id];
  if(!plain(l))return null;
  const b=factory(id);
  b.paint=paints.find(p=>p.id===l.paint)?.hex??b.paint;
  const from={
    finish:['gloss','metallic','satin','matte','pearl','chrome'],
    wheel:['wh-five','wh-split','wh-steel','wh-bead','wh-turbine','wh-mesh','wh-deep','wh-mono','wh-bolts','wh-aero','wh-disc','wh-blade'],
    tire:['ti-hwy','ti-at','ti-mud','ti-whitewall','ti-stretch','ti-paddle'],
    bumper:['bp-factory','bp-tube','bp-winch','bp-pre'],
    exhaust:['ex-stock','ex-stock','ex-side','ex-stack'],
    lamps:['lt-none','lt-pods','lt-bar','lt-dual']
  };
  for(const [k,values] of Object.entries(from)){
    const v=values.indexOf(l[k==='lamps'?'light':k]);if(v>=0)b[k]=v;
  }
  if(/^lf-[0246]$/.test(l.lift))b.lift=Number(l.lift.slice(3));
  return cleanBuild(b);
}
