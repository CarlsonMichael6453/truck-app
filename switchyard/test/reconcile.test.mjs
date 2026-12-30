// Authoritative input reconciliation, on the virtual clock in test/harness.mjs.
// The "wire v3" driver is the same Room kept to the 0.9 behaviour (one control
// per packet, ease toward the authority's delayed pose), so every comparison
// here is against the real previous code path, not a remembered number.
import test from 'node:test';
import assert from 'node:assert/strict';
import {World,Driver,follow,roughen,bridgeRun,meetup} from './harness.mjs';
import {PACE} from '../server/club.mjs';
import {routes} from '../shared/roads.mjs';
import {drive,idle,vehicle,DT} from '../shared/drive.mjs';
import {factory,tune,fleet} from '../shared/catalog.mjs';
import {TOLERANCE,SNAP} from '../shared/predict.mjs';

const TICK=1000/60;
const gas=(amount=1,steer=0)=>()=>({...idle(),gas:amount,steer});
async function solo(rtt,options={}){
  const w=new World(options.world);
  const d=new Driver(w,{up:rtt/2,down:rtt/2,...options});
  await d.host();await d.toRoad();
  return {w,d};
}
// Ticks until the yaw rate reaches half of what the same truck settles at
// when driven alone, after a full steering step at `cruise` m/s.
function soloRise(cruise){
  const v=vehicle(),t=tune(factory());
  while(v.speed<cruise)drive(v,{...idle(),gas:1},t);
  const trace=[];
  for(let i=0;i<60;i++){drive(v,{...idle(),gas:.5,steer:1},t);trace.push(Math.abs(v.turn))}
  const half=Math.max(...trace)/2;
  return {ticks:trace.findIndex(x=>x>=half)+1,half};
}
async function onlineRise(rtt,cruise,plain,phase){
  const {w,d}=await solo(rtt,{plain,jitter:rtt*.1,world:{seed:5+phase}});
  d.control=gas(1);
  await w.until(()=>d.v.speed>=cruise,30000,TICK);
  await w.run(phase);
  const {half}=soloRise(cruise);
  let ticks=0,at=0;
  d.control=gas(.5,1);
  d.onTick=()=>{ticks++;if(!at&&Math.abs(d.v.turn)>=half)at=ticks};
  await w.run(900);
  return at;
}
test('online steering answers exactly like solo at 100, 200 and 300 ms round trips',async()=>{
  for(const cruise of [8,14]){
    const alone=soloRise(cruise).ticks;
    for(const rtt of [100,200,300]){
      const stream=[],before=[];
      for(const phase of [0,13,29,43]){
        stream.push(await onlineRise(rtt,cruise,false,phase));
        before.push(await onlineRise(rtt,cruise,true,phase));
      }
      assert.deepEqual(stream,stream.map(()=>alone),'steer response at '+cruise+' m/s, '+rtt+' ms');
      // The 0.9 path this replaces was measurably softer; keep that visible.
      const mean=before.reduce((a,b)=>a+b)/before.length;
      assert.ok(mean>=alone*1.15,'wire v3 baseline '+mean+' vs solo '+alone);
    }
  }
});
test('a whole route at 100 to 300 ms with jitter needs no correction the driver could see',async()=>{
  for(const [rtt,jitter,route] of [[100,15,1],[200,40,0],[300,60,2]]){
    const {w,d}=await solo(rtt,{jitter,build:factory(fleet[(rtt/100)%fleet.length].id)});
    d.control=follow(routes[route].line);
    await w.run(45000);
    const seen=d.fixes.filter(f=>!f.reset);
    assert.ok(seen.length>600,'snapshots kept arriving');
    assert.equal(seen.filter(f=>f.snapped).length,0,rtt+' ms: no cuts');
    assert.ok(Math.max(...seen.map(f=>f.jump))<.05,rtt+' ms: nothing moved the truck more than 5 cm');
    assert.ok(d.room.net.stats.worst<TOLERANCE.position,rtt+' ms: replay agrees to '+d.room.net.stats.worst);
    const p=w.member(d);
    assert.ok(p.v.travel>350&&Math.abs(p.v.travel-d.v.travel)<p.v.speed*(rtt/1000+.3)+1,'authority drove the same road');
    assert.equal(p.reset,1,'never stopped by the authority');
  }
});
test('snapshot stalls of 150, 300 and 450 ms no longer pull the truck back',async()=>{
  for(const hold of [150,300,450]){
    const result={};
    for(const plain of [false,true]){
      const {w,d}=await solo(100,{plain});
      d.send('jump',{to:1});await w.run(700);
      d.control=bridgeRun;
      await w.until(()=>d.v.x>=165,40000,TICK);
      assert.ok(d.v.speed>26,'at speed on the bridge');
      d.fixes.length=0;
      d.net.holdDown=w.t+hold;
      await w.run(hold+500);
      result[plain?'before':'now']={back:-Math.min(0,...d.fixes.map(f=>f.along)),cuts:d.fixes.filter(f=>f.snapped).length};
    }
    assert.ok(result.now.back<.02&&result.now.cuts===0,hold+' ms: '+JSON.stringify(result.now));
    // 0.9 measured on the same run: eased back at 150 ms, cut back beyond it.
    if(hold>=300)assert.ok(result.before.back>5&&result.before.cuts===1,'wire v3 baseline '+JSON.stringify(result.before));
  }
});
test('input stalls inside the allowance are caught up in full; a longer one stops the truck where it was confirmed',async()=>{
  for(const hold of [150,300,450,1000]){
    const {w,d}=await solo(100);
    d.send('jump',{to:1});await w.run(700);
    d.control=bridgeRun;
    await w.until(()=>d.v.x>=(hold>500?128:150),40000,TICK);
    d.fixes.length=0;
    d.net.holdUp=w.t+hold;
    await w.run(hold+700);
    const p=w.member(d);
    assert.equal(p.reset,2,hold+' ms: not stopped');
    assert.equal(d.fixes.filter(f=>f.snapped||f.eased).length,0,hold+' ms: driver untouched');
    assert.ok(Math.hypot(p.v.x-d.v.x,p.v.z-d.v.z)<p.v.speed*.25,'authority caught up');
  }
  const {w,d}=await solo(100);
  d.send('jump',{to:1});await w.run(700);
  d.control=bridgeRun;
  await w.until(()=>d.v.x>=120,40000,TICK);
  const p=w.member(d),before=p.reset;
  d.net.holdUp=w.t+2400;
  await w.run(1450);
  assert.equal(p.reset,before,'still waiting inside the allowance');
  await w.run(300);
  assert.equal(p.reset,before+1,'stopped after a second and a half without input');
  assert.equal(p.v.speed,0);
  const at={x:p.v.x,z:p.v.z};
  // The driver hit the end of the bridge long ago on their own screen.
  d.control=()=>idle();
  await w.run(1600);
  // The late steps belonged to the old epoch and are void. The driver is
  // placed at the confirmed position and carries on from there.
  assert.ok(d.fixes.some(f=>f.reset));
  assert.ok(Math.hypot(p.v.x-d.v.x,p.v.z-d.v.z)<3,'driver and authority agree again');
  assert.ok(p.v.x>=at.x-.01,'nothing was rewound on the authority');
  d.control=bridgeRun;
  await w.run(2500);
  assert.ok(p.v.speed>8,'driving again');
});
test('a frozen page loses only its own frozen time',async()=>{
  const {w,d}=await solo(120);
  d.control=follow(routes[1].line);
  await w.run(9000);
  const p=w.member(d),reset=p.reset;
  d.fixes.length=0;
  d.hitch(220);
  await w.run(1500);
  assert.equal(p.reset,reset);
  assert.equal(d.fixes.filter(f=>f.snapped).length,0);
  assert.ok(Math.max(...d.fixes.map(f=>f.jump))<.05);
});
test('nobody is integrated faster than real time plus the stall allowance',async()=>{
  const {w,d}=await solo(60);
  d.send('jump',{to:1});await w.run(700);
  // A modified client that claims two steps for every real one.
  const honest=d.frame.bind(d);
  d.frame=()=>{honest();if(d.driving){d.room.tick(d.v,d.u,d.t,false);d.room.pump(d.v,d.u)}};
  d.control=bridgeRun;
  const p=w.member(d),t0=w.t,claimed=d.room.net.tick,from=p.v.travel;
  let steps=0;
  const integrate=w.club.integrate.bind(w.club);
  w.club.integrate=(...args)=>{steps++;integrate(...args)};
  await w.run(4000);
  const real=(w.t-t0)/TICK,top=tune(factory()).max;
  assert.ok(d.room.net.tick-claimed>real*1.8,'the client really did claim double');
  assert.ok(steps<=real+PACE.credit+1,'authority integrated '+steps+' steps in '+Math.round(real)+' ticks');
  assert.ok(p.v.travel-from<=top*(real+PACE.credit+1)*DT,'and no further than that allows');
});
test('batches of steps followed by a pause cannot be used to outrun the clock',async()=>{
  const {w,d}=await solo(20);
  d.send('jump',{to:1});await w.run(700);
  const p=w.member(d),t0=w.t,from=p.v.travel;
  let steps=0;
  const integrate=w.club.integrate.bind(w.club);
  w.club.integrate=(...args)=>{steps++;integrate(...args)};
  // A modified client on the open bridge: every 50 ms it claims a second and
  // a half of full throttle and then "pauses", which finishes what is queued.
  d.control=()=>idle();
  let seq=p.stream?.seen??0,claimed=0,pauses=0;
  const cheat=()=>{
    if(w.t-t0>=2000)return;
    seq+=90;claimed+=90;pauses++;
    d.room.ws.send(JSON.stringify({type:'drive',seq,e:p.reset,steps:[[1000,0,0,0,60],[1000,0,0,0,30]]}));
    d.room.ws.send(JSON.stringify({type:'stop'}));
    w.after(50,cheat);
  };
  cheat();
  await w.run(2100);
  const real=(w.t-t0)/TICK,drove=p.v.travel-from;
  assert.ok(claimed>=3500,'claimed '+claimed+' steps in '+Math.round(real)+' real ones');
  // A pause may finish the few steps still in the cushion. Everything else
  // comes out of the real-time allowance.
  assert.ok(steps<=real+PACE.cushionMax*(pauses+1),'integrated '+steps+' steps in '+Math.round(real)+' real ones over '+pauses+' pauses');
  // And it does not pay: an honest driver flat out from rest goes further.
  const honest=vehicle(),t=tune(factory());
  for(let i=0;i<real;i++)drive(honest,{...idle(),gas:1},t);
  assert.ok(drove<honest.travel,'drove '+drove.toFixed(1)+' m; an honest driver covers '+honest.travel.toFixed(1)+' m');
});
test('pausing over and over earns nothing: the free cushion is only free as often as a person pauses',async()=>{
  const {w,d}=await solo(5);
  d.send('jump',{to:1});await w.run(700);
  const p=w.member(d),t0=w.t,from=p.v.travel;
  let steps=0;
  const integrate=w.club.integrate.bind(w.club);
  w.club.integrate=(...args)=>{steps++;integrate(...args)};
  d.control=()=>idle();
  // Twenty-four times a second: exactly a cushion's worth of full throttle, then "pause".
  let seq=p.stream?.seen??0,e=p.reset,free=0;
  const cheat=()=>{
    if(w.t-t0>=10000)return;
    const n=p.stream?.cushion??PACE.cushion;
    seq+=n;free+=n;
    d.room.ws.send(JSON.stringify({type:'drive',seq,e,steps:[[1000,0,0,0,n]]}));
    d.room.ws.send(JSON.stringify({type:'stop'}));e++;
    w.after(1000/24,cheat);
  };
  cheat();
  await w.run(10200);
  const real=(w.t-t0)/TICK;
  // Before: every one of those was integrated without touching the allowance.
  assert.ok(free>=900,'offered '+free+' free steps');
  assert.ok(steps<=real+PACE.cushionMax*(4+10+1),'integrated '+steps+' steps in '+Math.round(real)+' real ones');
  assert.ok(p.v.travel-from<12,'and it went '+(p.v.travel-from).toFixed(1)+' m in ten seconds');
  assert.equal(d.room.state,'live','a real pause is never refused');
});
test('a parked truck reports nothing, and pausing leaves it where the driver saw it stop',async()=>{
  const {w,d}=await solo(100);
  d.control=gas(1);
  await w.run(2500);
  d.control=()=>({...idle(),brake:1});
  await w.until(()=>d.v.speed===0,8000,TICK);
  d.control=()=>idle();
  await w.run(2500);
  const sent=d.link.sent.up;
  await w.run(6000);
  assert.equal(d.link.sent.up,sent,'no upstream bytes while parked');
  const p=w.member(d);
  assert.ok(Math.hypot(p.v.x-d.v.x,p.v.z-d.v.z)<.02&&p.v.speed===0);
  d.control=gas(1);
  await w.run(1800);
  assert.ok(d.v.speed>6);
  d.pause();
  const stopped={x:d.v.x,z:d.v.z};
  await w.run(600);
  assert.ok(Math.hypot(p.v.x-stopped.x,p.v.z-stopped.z)<.05,'authority stopped at the same spot');
  assert.equal(p.v.speed,0);
  d.unpause();d.fixes.length=0;
  await w.run(1500);
  assert.ok(d.fixes.every(f=>!f.snapped||f.reset)&&Math.max(0,...d.fixes.filter(f=>!f.reset).map(f=>f.jump))<.05);
  assert.ok(p.v.speed>4);
});
test('travel, relay start and the garage each start a clean epoch',async()=>{
  const w=new World();
  const [a,b]=await meetup(w,2,{up:60,down:60});
  await a.toRoad();await b.toRoad();
  a.control=gas(1);b.control=gas(.8);
  await w.run(2000);
  a.send('jump',{to:3});
  await w.run(900);
  const pa=w.member(a),pb=w.member(b);
  assert.ok(Math.hypot(a.v.x-681,a.v.z-223)<40&&Math.hypot(pa.v.x-a.v.x,pa.v.z-a.v.z)<pa.v.speed*.4+.3,'travelled and agreed');
  a.send('route',{index:0});
  const offer=await b.world.until(()=>!!b.offer).then(()=>b.offer);
  b.send('ride',{start:offer.start,join:true});
  await w.until(()=>!!a.run&&!!b.run);
  // Both held on the grid through the countdown, whatever the pedals say.
  await w.run(1500);
  assert.equal(pa.v.speed,0);assert.equal(pb.v.speed,0);
  assert.ok(Math.hypot(pa.v.x,pa.v.z)<1&&Math.hypot(pb.v.x+4,pb.v.z+5)<1);
  a.control=follow(routes[0].line,{pace:16,lane:1.7});b.control=follow(routes[0].line,{pace:14,lane:-1.7});
  await w.until(()=>(a.run?.gate??0)>=2,40000,50);
  assert.ok(pa.gates+pb.gates>=2,'gates credited through the stream');
  assert.equal(a.fixes.filter(f=>f.snapped&&!f.reset).length,0);
  await a.toGarage();
  assert.equal(pa.zone,'garage');assert.equal(pa.riding,false);
  await a.toRoad();a.control=gas(1);
  await w.run(1500);
  assert.ok(pa.v.speed>3&&Math.hypot(pa.v.x-a.v.x,pa.v.z-a.v.z)<pa.v.speed*.4+.3);
});
test('a wire v3 client and a streaming client share a room unchanged',async()=>{
  const w=new World();
  const [a,b]=await meetup(w,2,i=>({up:50,down:50,plain:i===1}));
  await a.toRoad();await b.toRoad();
  a.control=follow(routes[1].line,{lane:1.7});b.control=follow(routes[1].line,{lane:-1.7,pace:15});
  await w.run(20000);
  const pa=w.member(a),pb=w.member(b);
  assert.ok(pa.stream&&!pb.stream);
  assert.ok(pa.v.travel>200&&pb.v.travel>150);
  assert.ok(a.room.slots.get(b.room.self)?.length>3&&b.room.slots.get(a.room.self)?.length>3,'each sees the other');
  assert.equal(a.fixes.filter(f=>f.snapped&&!f.reset).length,0);
});
test('an observer sees a streaming truck advance evenly through jitter and a cellular link',async()=>{
  for(const [rtt,jitter,rough] of [[100,25,false],[300,60,false],[180,30,true]]){
    const w=new World({seed:21});
    const [a,b]=await meetup(w,2,i=>i?{up:20,down:20}:{up:rtt/2,down:rtt/2,jitter});
    await a.toRoad();await b.toRoad();
    a.control=follow(routes[2].line,{pace:16});
    await w.run(4000);
    if(rough)roughen(a,{every:1500,ms:[120,300]});
    const seen=[];let last=null;
    const network=b.network.bind(b);
    b.network=m=>{
      if(m.type==='snap'){
        const p=m.poses.find(o=>o.id===a.room.self);
        if(p){if(last&&p.reset===last.reset)seen.push(Math.hypot(p.x-last.x,p.z-last.z)/Math.max(.2,p.speed*(m.now-last.t)/1000));last={x:p.x,z:p.z,t:m.now,reset:p.reset}}
      }
      network(m);
    };
    await w.run(20000);
    const p=w.member(a);
    assert.ok(seen.length>300);
    const uneven=seen.filter(r=>r<.5||r>1.6).length/seen.length;
    // Smooth links: every sample within a step of even. A rough cellular
    // link pauses and then catches up at up to three steps a tick, so a
    // small share of samples differ; it must stay small and never be a stop.
    assert.ok(uneven<=(rough?.03:.005),rtt+' ms: '+(uneven*100).toFixed(1)+'% uneven samples');
    assert.equal(a.fixes.filter(f=>!f.reset&&(f.snapped||f.jump>.05)).length,0,'and the driver felt none of it');
    assert.ok(p.stream.cushion>=PACE.cushionMin&&p.stream.cushion<=PACE.cushionMax);
    if(!rough)assert.equal(p.reset,1);
  }
});
