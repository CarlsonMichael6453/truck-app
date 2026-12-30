// Replayable fixtures.
//
// A tape is a recorded drive: a truck, a starting pose and run-length
// controls in the same [gas, brake, steer, hand, steps] form the wire uses.
// test/fixtures/physics.json holds tapes with the pose the simulation must
// reach at regular marks. test/fixtures/network.json holds scripted network
// conditions for the virtual-clock harness with the outcome they must
// produce. test/fixtures.test.mjs replays both.
//
// The driving model is shared by the browser and the authority and their
// agreement is what makes prediction exact, so a change that moves a truck
// differently has to be deliberate:
//
//   node test/tapes.mjs            show what the current code produces
//   node test/tapes.mjs --write    accept it as the new expectation
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {drive,vehicle,idle,resetVehicle,DT} from '../shared/drive.mjs';
import {factory,tune,fleet} from '../shared/catalog.mjs';
import {routes,clamp,wrap,pointsOfInterest} from '../shared/roads.mjs';
import {packPose,packInput,unpackInput,STREAM} from '../shared/wire.mjs';
import {World,follow,meetup} from './harness.mjs';

const here=path.dirname(fileURLToPath(import.meta.url));
export const files={physics:path.join(here,'fixtures','physics.json'),network:path.join(here,'fixtures','network.json')};
export const load=name=>JSON.parse(fs.readFileSync(files[name],'utf8'));
// x, z, yaw, speed, travel, turn, impact: the pose fields that matter, as
// wire integers (mm and 1e-4 rad).
const FIELDS=[1,2,3,4,5,7,12];
export const mark=v=>{const row=packPose('fixture-00000000',v,0,0);return FIELDS.map(i=>row[i])};
// Controls for step `i` of a tape, or null past its end. Reads are usually
// in order, so the position is kept; going back simply starts over.
export function reader(steps){
  let at=0,from=0;
  return i=>{
    if(i<from){at=0;from=0}
    while(at<steps.length&&i>=from+steps[at][4]){from+=steps[at][4];at++}
    return at<steps.length?unpackInput(steps[at]):null;
  };
}
export const length=steps=>steps.reduce((n,s)=>n+s[4],0);
export function place(tape){
  const v=vehicle(tape.start?.slot??0);
  if(tape.start?.at!==undefined)resetVehicle(v,tape.start.slot??0,tape.start.at,true);
  for(const k of ['x','z','yaw','speed'])if(tape.start?.[k]!==undefined)v[k]=tape.start[k];
  return v;
}
// Run a tape through the simulation alone and return its marks.
export function replay(tape){
  const v=place(tape),t=tune(factory(tape.truck)),read=reader(tape.steps),total=length(tape.steps),marks=[];
  for(let i=0;i<total;i++){
    drive(v,read(i),t,!!tape.wet);
    if((i+1)%tape.every===0||i===total-1)marks.push(mark(v));
  }
  return marks;
}
// Record a route drive as a tape: a simple pilot whose controls are held for
// a few steps and rounded, so the tape stays small and still wanders the
// whole road.
function recordRoute({name,truck,route,wet=false,seconds,pace=17,lane=0,every=120}){
  const v=vehicle(0),t=tune(factory(truck)),line=routes[route].line,steps=[];
  let k=0,u=idle();
  for(let i=0;i<seconds*60;i++){
    if(i%4===0){
      let best=Infinity,next=k;
      for(let j=k;j<Math.min(line.length,k+10);j++){const d=(v.x-line[j].x)**2+(v.z-line[j].z)**2;if(d<best){best=d;next=j}}
      k=next;
      const aim=line[Math.min(k+5,line.length-1)],far=line[Math.min(k+11,line.length-1)];
      const error=wrap(Math.atan2(aim.x+lane*Math.cos(aim.yaw)-v.x,aim.z-lane*Math.sin(aim.yaw)-v.z)-v.yaw);
      const goal=Math.max(7,pace-Math.abs(wrap(far.yaw-line[k].yaw))*10);
      const round=(x,q)=>Math.round(x*q)/q;
      u=unpackInput(packInput({gas:round(clamp((goal-v.speed)*.5+.15),10),brake:round(clamp((v.speed-goal)*.34),10),steer:round(clamp(-error*1.8,-1,1),20),hand:false}));
    }
    const p=packInput(u),last=steps.at(-1);
    if(last&&last.slice(0,4).join()===p.join()&&last[4]<STREAM.maxRun)last[4]++;else steps.push([...p,1]);
    drive(v,u,t,wet);
  }
  return {name,truck,wet,every,start:{slot:0},steps};
}
const hold=(gas,brake,steer,hand,n)=>{const out=[];for(;n>0;n-=STREAM.maxRun)out.push([gas,brake,steer,hand,Math.min(n,STREAM.maxRun)]);return out};
function physicsTapes(){
  const tapes=[
    recordRoute({name:'mill circuit, dry, Crest',truck:fleet[1].id,route:0,seconds:60,lane:1.7}),
    recordRoute({name:'beacon drive, rain, Summit',truck:fleet[0].id,route:1,wet:true,seconds:70,pace:15,lane:-1.7}),
    recordRoute({name:'cedar pass climb, dry, heavy truck',truck:fleet[9].id,route:2,seconds:90,pace:16}),
    {name:'brake to a stop, hold for reverse, pull away',truck:fleet[1].id,wet:false,every:30,start:{slot:0},
      steps:[...hold(1000,0,0,0,150),...hold(0,1000,0,0,170),...hold(0,0,0,0,20),...hold(1000,0,150,0,120)]},
    {name:'handbrake turn on the pier apron',truck:fleet[4].id,wet:false,every:20,start:{slot:0},
      steps:[...hold(1000,0,0,0,130),...hold(600,0,1000,1,45),...hold(1000,0,-300,0,60),...hold(0,0,0,0,60)]},
    {name:'onto gravel and dirt in rain',truck:fleet[9].id,wet:true,every:40,start:{at:3},
      steps:[...hold(800,0,0,0,90),...hold(800,0,700,0,50),...hold(900,0,0,0,160),...hold(400,0,-600,0,70),...hold(0,600,0,0,60)]},
    {name:'into the pier rail and back off',truck:fleet[0].id,wet:false,every:15,start:{x:-20,z:18,yaw:-Math.PI/2,speed:9},
      steps:[...hold(450,0,0,0,60),...hold(0,0,0,0,20),...hold(0,1000,0,0,90)]},
    {name:'bridge deck edge',truck:fleet[1].id,wet:false,every:30,start:{at:1},
      steps:[...hold(1000,0,0,0,200),...hold(1000,0,220,0,80),...hold(1000,0,-120,0,60),...hold(0,0,0,0,60)]}
  ];
  // Every truck over the same short slalom, so a tuning change to any one
  // model shows up.
  for(const spec of fleet)tapes.push({name:'slalom · '+spec.id,truck:spec.id,wet:false,every:90,start:{slot:0},
    steps:[...hold(1000,0,0,0,90),...hold(700,0,500,0,40),...hold(700,0,-500,0,80),...hold(700,0,500,0,40),...hold(0,800,0,0,20)]});
  for(const tape of tapes)tape.marks=replay(tape);
  return {version:1,units:'x z yaw speed travel turn impact, as wire integers (mm and 1e-4 rad)',tapes};
}
// One scripted network run on the virtual clock. Returns the outcome that is
// kept as the expectation.
export async function runScenario(def,tapes){
  const w=new World({seed:def.seed,...def.server});
  const drivers=await meetup(w,def.drivers.length,i=>({...def.drivers[i].link,fps:def.drivers[i].fps??60}));
  for(const [i,d] of drivers.entries()){
    await d.toRoad();
    const role=def.drivers[i];
    if(role.jump!==undefined){d.send('jump',{to:role.jump});await w.run(700)}
    // A tape is replayed blind, so it only suits the seat it was recorded
    // from. Other seats steer themselves along a route.
    if(role.tape){
      const read=reader(tapes.find(t=>t.name===role.tape).steps);
      d.steps=0;d.script=read;d.control=()=>idle();
    }else if(role.pilot)d.control=follow(routes[role.pilot.route].line,role.pilot);
  }
  const start=w.t;
  for(const e of def.events??[]){
    w.at(start+e.at,()=>{
      const d=drivers[e.driver??0];
      if(e.holdUp)d.net.holdUp=w.t+e.holdUp;
      if(e.holdDown)d.net.holdDown=w.t+e.holdDown;
      if(e.hitch)d.hitch(e.hitch);
      if(e.blackhole)d.link.blackhole();
      if(e.sever)d.link.sever();
      if(e.vanish)d.vanish();
      if(e.online)return d.online();
      if(e.pause)d.pause();
      if(e.unpause)d.unpause();
    });
  }
  for(const d of drivers)d.fixes.length=0;
  await w.run(def.duration);
  return {
    host:drivers.findIndex(d=>d.room.self===w.room?.host),
    stalls:w.club.stats.stalls,dropped:w.club.stats.dropped,
    drivers:drivers.map(d=>{
      const p=w.member(d),seen=d.fixes.filter(f=>!f.reset);
      return {live:d.room.active,seat:d.entered.slot,resumed:!!d.entered.resumed,
        authority:p?mark(p.v):null,epoch:p?.reset??null,acked:p?.ack??null,reported:d.room.net?.tick??null,
        // Corrections the driver's truck received: eased ones, cuts, and the
        // largest disagreement found, in mm.
        eased:seen.filter(f=>f.eased).length,cuts:seen.filter(f=>f.snapped).length,
        worst:Math.round(1000*Math.max(0,...seen.map(f=>f.error)))};
    })};
}
const bridge='bridge sprint';
function networkScenarios(physics){
  // A flat-out run along the Redspan deck, used where a stall has to land
  // at speed.
  const sprint={name:bridge,truck:fleet[1].id,wet:false,every:60,start:{at:1},steps:[...hold(1000,0,0,0,330)]};
  const link=(rtt,jitter=0)=>({up:rtt/2,down:rtt/2,jitter});
  const scenarios=[
    {name:'100 ms round trip, clean',seed:3,duration:30000,drivers:[{link:link(100),tape:'mill circuit, dry, Crest'}]},
    {name:'200 ms ± 40',seed:5,duration:30000,drivers:[{link:link(200,40),tape:'beacon drive, rain, Summit'}]},
    {name:'300 ms ± 60 at 30 frames a second',seed:7,duration:30000,drivers:[{link:link(300,60),fps:30,tape:'cedar pass climb, dry, heavy truck'}]},
    {name:'snapshots held 300 ms at speed',seed:9,duration:6000,drivers:[{link:link(100),jump:1,tape:bridge}],events:[{at:3600,holdDown:300}]},
    {name:'input held 450 ms at speed',seed:11,duration:6000,drivers:[{link:link(100),jump:1,tape:bridge}],events:[{at:3300,holdUp:450}]},
    {name:'input lost for 2.4 s: stopped where confirmed',seed:13,duration:7000,drivers:[{link:link(100),jump:1,tape:bridge}],events:[{at:2600,holdUp:2400}]},
    {name:'page frozen 250 ms',seed:15,duration:12000,drivers:[{link:link(120,10),tape:'mill circuit, dry, Crest'}],events:[{at:6000,hitch:250}]},
    {name:'network change mid-drive (half-open socket)',seed:17,duration:22000,drivers:[{link:link(160,20),tape:'mill circuit, dry, Crest'},{link:link(80)}],events:[{at:5000,blackhole:true}]},
    {name:'host away past the host grace',seed:19,duration:26000,server:{hostGraceMs:4000,graceMs:60000},
      drivers:[{link:link(100)},{link:link(180,20),pilot:{route:0,lane:-1.7,pace:15}},{link:link(260,30)}],events:[{at:3000,driver:0,vanish:true},{at:21000,driver:0,online:true}]},
    {name:'six drivers, 100 to 300 ms',seed:23,duration:24000,
      drivers:[100,140,180,220,260,300].map((rtt,i)=>({link:link(rtt,rtt*.12),fps:i===5?30:60,pilot:{route:1,lane:i%2?-1.75:1.75,pace:16-Math.floor(i/2)*.8}}))}
  ];
  return {version:1,note:'Outcomes of test/tapes.mjs runScenario on the virtual clock. authority = x z yaw speed travel turn impact as wire integers.',extraTapes:[sprint],scenarios};
}
export async function generate(){
  const physics=physicsTapes();
  const network=networkScenarios(physics),tapes=[...physics.tapes,...network.extraTapes];
  for(const s of network.scenarios)s.expect=await runScenario(s,tapes);
  return {physics,network};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
  const out=await generate();
  if(process.argv.includes('--write')){
    fs.mkdirSync(path.dirname(files.physics),{recursive:true});
    const compact=value=>JSON.stringify(value,null,1).replace(/\[\s+(-?[\d.e+-]+(?:,\s+-?[\d.e+-]+)*)\s+\]/g,m=>m.replace(/\s+/g,''));
    fs.writeFileSync(files.physics,compact(out.physics)+'\n');
    fs.writeFileSync(files.network,compact(out.network)+'\n');
    console.log('Wrote',path.relative(process.cwd(),files.physics),'and',path.relative(process.cwd(),files.network));
  }
  for(const t of out.physics.tapes)console.log('tape',t.name.padEnd(46),String(length(t.steps)).padStart(5),'steps ·',t.steps.length,'runs · ends',t.marks.at(-1).slice(0,5).join(' '));
  console.log('\nnetwork scenario'.padEnd(52),'host stalls  per driver: state/eased/cuts/worst mm/epoch');
  for(const s of out.network.scenarios)console.log('net ',s.name.padEnd(46),String(s.expect.host).padStart(4),String(s.expect.stalls).padStart(6),' ',s.expect.drivers.map(d=>[d.live?'live':'solo',d.eased,d.cuts,d.worst,d.epoch].join('/')).join('  '));
}
