// Measured comparison of the input stream against the 0.9 path, on the
// virtual clock. Deterministic: the same code prints the same numbers.
//
//   node test/netcheck.mjs           table
//   node test/netcheck.mjs --json    the same figures as JSON
//
// "wire v3" is the same client kept to the 0.9 behaviour (one control per
// packet, ease toward the authority's delayed pose). Both run against the
// same authority, so each row is a like-for-like before and after.
import {World,Driver,follow,roughen,bridgeRun,meetup} from './harness.mjs';
import {routes} from '../shared/roads.mjs';
import {drive,idle,vehicle} from '../shared/drive.mjs';
import {factory,tune} from '../shared/catalog.mjs';

const TICK=1000/60,ms=ticks=>Math.round(ticks*TICK);
const mean=x=>x.reduce((a,b)=>a+b,0)/x.length;
async function solo(rtt,options={}){
  const w=new World(options.world);
  const d=new Driver(w,{up:rtt/2,down:rtt/2,...options});
  await d.host();await d.toRoad();
  return {w,d};
}
function soloRise(cruise){
  const v=vehicle(),t=tune(factory());
  while(v.speed<cruise)drive(v,{...idle(),gas:1},t);
  const trace=[];
  for(let i=0;i<60;i++){drive(v,{...idle(),gas:.5,steer:1},t);trace.push(Math.abs(v.turn))}
  const half=Math.max(...trace)/2;
  return {ticks:trace.findIndex(x=>x>=half)+1,half};
}
async function rise(rtt,cruise,plain){
  const out=[];
  for(const phase of [0,7,13,19,29,37,43]){
    const {w,d}=await solo(rtt,{plain,jitter:rtt*.1,world:{seed:5+phase}});
    d.control=()=>({...idle(),gas:1});
    await w.until(()=>d.v.speed>=cruise,30000,TICK);
    await w.run(phase);
    const {half}=soloRise(cruise);
    let ticks=0,at=0;
    d.control=()=>({...idle(),gas:.5,steer:1});
    d.onTick=()=>{ticks++;if(!at&&Math.abs(d.v.turn)>=half)at=ticks};
    await w.run(900);
    out.push(at);
  }
  return ms(mean(out));
}
async function stall(direction,hold,plain){
  const {w,d}=await solo(100,{plain});
  d.send('jump',{to:1});await w.run(700);
  d.control=bridgeRun;
  await w.until(()=>d.v.x>=(hold>500?128:160),40000,TICK);
  const speed=d.v.speed;
  d.fixes.length=0;
  d.net[direction==='down'?'holdDown':'holdUp']=w.t+hold;
  await w.run(hold+700);
  // Everything that moved the truck without the driver, including being
  // placed after the authority stopped it.
  const seen=d.fixes.filter(f=>!f.reset);
  return {speed:+speed.toFixed(1),back:+Math.max(0,...d.fixes.map(f=>-f.along)).toFixed(2),cuts:seen.filter(f=>f.snapped).length,stopped:w.club.stats.stalls};
}
async function watch(rtt,jitter,rough,plain){
  const w=new World({seed:21});
  const [a,b]=await meetup(w,2,i=>i?{up:20,down:20}:{up:rtt/2,down:rtt/2,jitter,plain});
  await a.toRoad();await b.toRoad();
  a.control=follow(routes[2].line,{pace:16});
  await w.run(4000);
  if(rough)roughen(a,rough);
  const seen=[];let last=null;
  const network=b.network.bind(b);
  b.network=m=>{
    if(m.type==='snap'){
      const p=m.poses.find(o=>o.id===a.room.self);
      if(p){if(last&&p.reset===last.reset)seen.push(Math.hypot(p.x-last.x,p.z-last.z)/Math.max(.2,p.speed*(m.now-last.t)/1000));last={x:p.x,z:p.z,t:m.now,reset:p.reset}}
    }
    network(m);
  };
  a.fixes.length=0;
  const up=a.link.sent.up,down=a.link.sent.down,t0=w.t;
  await w.run(30000);
  const own=a.fixes.filter(f=>!f.reset),secs=(w.t-t0)/1000;
  return {uneven:+(100*seen.filter(r=>r<.5||r>1.6).length/seen.length).toFixed(1),
    ownerCuts:own.filter(f=>f.snapped).length,ownerBack:+Math.max(0,...own.map(f=>-f.along)).toFixed(2),
    up:Math.round((a.link.sent.up-up)/secs),down:Math.round((a.link.sent.down-down)/secs),stopped:w.club.stats.stalls};
}
async function parked(plain){
  const {w,d}=await solo(100,{plain});
  await w.run(4000);
  const up=d.link.sent.up,down=d.link.sent.down;
  await w.run(20000);
  return {up:Math.round((d.link.sent.up-up)/20),down:Math.round((d.link.sent.down-down)/20)};
}
const report={steering:[],snapshotStall:[],inputStall:[],observer:[],traffic:{}};
for(const cruise of [8,14]){
  const alone=ms(soloRise(cruise).ticks);
  for(const rtt of [100,200,300])report.steering.push({speed:cruise,roundTrip:rtt,solo:alone,stream:await rise(rtt,cruise,false),wireV3:await rise(rtt,cruise,true)});
}
for(const hold of [150,300,450])report.snapshotStall.push({hold,stream:await stall('down',hold,false),wireV3:await stall('down',hold,true)});
for(const hold of [150,300,450,1000,2400])report.inputStall.push({hold,stream:await stall('up',hold,false)});
for(const [name,rtt,jitter,rough] of [['100 ms ± 25',100,25],['300 ms ± 60',300,60],['cellular: 180 ms ± 30, stalls of 120–300 ms',180,30,{every:1500,ms:[120,300]}],['poor cellular: stalls of 200–480 ms',180,30,{every:900,ms:[200,480]}]]){
  report.observer.push({link:name,stream:await watch(rtt,jitter,rough,false),wireV3:await watch(rtt,jitter,rough,true)});
}
report.traffic={driving:{stream:report.observer[0].stream,wireV3:report.observer[0].wireV3},parked:{stream:await parked(false),wireV3:await parked(true)}};
if(process.argv.includes('--json'))console.log(JSON.stringify(report,null,1));
else{
  const row=cells=>'| '+cells.join(' | ')+' |';
  console.log('Steering: time for yaw rate to reach half its settled value after a full steering step (ms)');
  console.log(row(['Speed','Round trip','Solo','Now','0.9 path']));console.log(row(['---','---:','---:','---:','---:']));
  for(const r of report.steering)console.log(row([r.speed+' m/s',r.roundTrip+' ms',r.solo,r.stream,r.wireV3]));
  console.log('\nSnapshots stalled at '+report.snapshotStall[0].stream.speed+' m/s on Redspan: how far the truck was pulled back');
  console.log(row(['Stall','Now','0.9 path']));console.log(row(['---:','---:','---:']));
  for(const r of report.snapshotStall)console.log(row([r.hold+' ms',r.stream.back+' m'+(r.stream.cuts?' (cut)':''),r.wireV3.back+' m'+(r.wireV3.cuts?' (cut)':'')]));
  console.log('\nInput stalled at speed: effect on the driver now');
  console.log(row(['Stall','Put back','Truck stopped by the authority']));console.log(row(['---:','---:','---:']));
  for(const r of report.inputStall)console.log(row([r.hold+' ms',r.stream.back+' m',r.stream.stopped?'yes, where it was last confirmed':'no']));
  console.log('\nWhat another driver sees of a moving truck, and what its own driver feels, over 30 s');
  console.log(row(['Link','Uneven samples now','0.9 path','Driver pulled back now','0.9 path']));console.log(row(['---','---:','---:','---:','---:']));
  for(const r of report.observer)console.log(row([r.link,r.stream.uneven+' %',r.wireV3.uneven+' %',r.stream.ownerBack+' m',r.wireV3.ownerBack+' m'+(r.wireV3.ownerCuts?' ('+r.wireV3.ownerCuts+' cuts)':'')]));
  const t=report.traffic;
  console.log('\nApplication bytes per second for one driver (before WebSocket, TLS and TCP framing)');
  console.log(row(['State','Up now','Up 0.9','Down now','Down 0.9']));console.log(row(['---','---:','---:','---:','---:']));
  console.log(row(['Driving, two in the room',t.driving.stream.up,t.driving.wireV3.up,t.driving.stream.down,t.driving.wireV3.down]));
  console.log(row(['Parked on the road, alone',t.parked.stream.up,t.parked.wireV3.up,t.parked.stream.down,t.parked.wireV3.down]));
}
