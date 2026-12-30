// Cruising together: formation geometry, the convoy chord, and what the
// authority tells each driver about it.
import test from 'node:test';
import assert from 'node:assert/strict';
import {formation,convoyTracker,CONVOY,VOICES,voice,chordRoot,hertz,CHORD_WINDOW} from '../shared/convoy.mjs';
import {World,follow,meetup} from './harness.mjs';
import {routes} from '../shared/roads.mjs';
import {SIGNALS} from '../shared/catalog.mjs';

const HONK=SIGNALS.length-1;
// Trucks heading north-east at 12 m/s; `along` metres behind the leader and
// `side` metres to its right.
function line(spots,{yaw=.7,speed=12}={}){
  const fx=Math.sin(yaw),fz=Math.cos(yaw);
  return spots.map(([along,side,v=speed,h=yaw],i)=>({id:'t'+i,x:100-along*fx+side*fz,z:50-along*fz-side*fx,yaw:h,speed:v}));
}
test('a line, a stagger and a line abreast are told apart, front to back',()=>{
  const file=formation(line([[0,0],[9,0],[18,.4],[27,-.3]]));
  assert.deepEqual(file.ids,['t0','t1','t2','t3']);assert.equal(file.shape,'file');assert.equal(file.tight,true);
  const stagger=formation(line([[0,1.8],[6,-1.8],[12,1.8],[18,-1.8]]));
  assert.equal(stagger.shape,'stagger');assert.deepEqual(stagger.ids,['t0','t1','t2','t3']);assert.equal(stagger.tight,true);
  const abreast=formation(line([[0,-4],[.5,0],[1,4]]));
  assert.equal(abreast.shape,'abreast');assert.equal(abreast.tight,true);assert.equal(abreast.ids.length,3);
  // Order does not depend on the order the trucks are listed in.
  assert.deepEqual(formation(line([[0,0],[9,0],[18,0]]).reverse()).ids,['t0','t1','t2']);
  // A stretched line is still a convoy, just not a held one.
  const loose=formation(line([[0,0],[26,0],[52,0]]));
  assert.equal(loose.shape,'file');assert.equal(loose.tight,false);
});
test('parked, oncoming, distant and mismatched trucks are not in the convoy',()=>{
  assert.equal(formation(line([[0,0],[9,0]],{speed:0})),null,'a parked lineup is a meet');
  assert.equal(formation(line([[0,0],[9,0,12,.7+Math.PI]])),null,'passing the other way');
  assert.equal(formation(line([[0,0],[CONVOY.reach+6,0]])),null,'too far back');
  assert.equal(formation(line([[0,0],[9,0,26]])),null,'one is simply overtaking');
  assert.equal(formation(line([[0,0]])),null);assert.equal(formation([]),null);
  // The pair that is together forms up; the straggler is left out.
  const mixed=formation(line([[0,0],[9,0],[80,0],[9,3,0]]));
  assert.deepEqual(mixed.ids,['t0','t1']);
  // Two groups: the larger one is the convoy.
  const two=formation([...line([[0,0],[9,0]]),...line([[0,0],[9,0],[18,0]]).map(t=>({...t,id:'far'+t.id,x:t.x+400}))]);
  assert.deepEqual(two.ids,['fart0','fart1','fart2']);
});
test('a truck earns its radio layer by holding formation and keeps its place through a brief gap',()=>{
  const track=convoyTracker(),three=line([[0,0],[9,0],[18,0]]);
  let view=track.update(three,1000);
  assert.deepEqual(view.ids,['t0','t1','t2']);assert.deepEqual(view.layers,[]);
  assert.equal(track.update(three,2000),null,'nothing new to tell');
  view=track.update(three,1000+CONVOY.warm);
  assert.deepEqual(view.layers,['t0','t1','t2']);
  // t2 drops back for a moment, then closes up again inside the linger.
  view=track.update(three.slice(0,2),6000);
  assert.deepEqual(view.ids,['t0','t1']);
  view=track.update(three,6000+CONVOY.linger-200);
  assert.deepEqual(view.layers,['t0','t1','t2'],'no need to warm up again');
  // Gone for longer, it starts over.
  track.update(three.slice(0,2),10000);
  assert.equal(track.update(three.slice(0,2),10000+CONVOY.linger+100),null);
  view=track.update(three,14000);
  assert.deepEqual(view.layers,['t0','t1']);
  view=track.update([],20000);
  assert.deepEqual(view.ids,[]);assert.equal(view.shape,'');
});
test('any set of convoy voices is consonant, and each seat keeps its own',()=>{
  assert.equal(new Set(VOICES).size,6);
  const harsh=new Set([1,6,11]);   // semitone, tritone, major seventh
  for(const a of VOICES)for(const b of VOICES)assert.ok(!harsh.has(((a-b)%12+12)%12),a+' against '+b);
  for(let seed=0;seed<64;seed++){
    const root=chordRoot(seed*7919);
    assert.ok(root>=45&&root<=52);
    assert.deepEqual([0,1,2,3,4,5].map(s=>voice(s,root)-root),VOICES);
  }
  assert.equal(Math.round(hertz(69)),440);assert.ok(Math.abs(hertz(57)-220)<1e-9);
});
test('the authority tells each driver who is cruising together, and nobody it should hide',async()=>{
  const w=new World({seed:4});
  const crew=await meetup(w,4,{up:40,down:40});
  const [a,b,c,d]=crew;
  for(const x of crew)await x.toRoad();
  const road=routes[1].line,gap=(lead,me)=>Math.hypot(lead.v.x-me.v.x,lead.v.z-me.v.z);
  a.control=follow(road,{pace:13,lane:1.7});
  b.control=follow(road,{lane:-1.7,pace:()=>13+(gap(a,b)-9)*.6});
  c.control=follow(road,{lane:1.7,pace:()=>13+(gap(b,c)-9)*.6});
  // d stays parked at the pier.
  // b and c leave the pier side by side and then settle into their gaps.
  const order=[a,b,c].map(x=>x.room.self).join();
  const convoy=await a.expect('convoy',m=>m.ids.join()===order&&m.tight,30000);
  assert.ok(['stagger','file'].includes(convoy.shape));
  const warm=await a.expect('convoy',m=>m.layers.length===3,15000);
  assert.deepEqual(warm.layers.slice().sort(),convoy.ids.slice().sort());
  assert.ok((await d.expect('convoy',m=>m.ids.length===3)).ids.every(id=>id!==d.room.self),'a parked driver hears about it but is not in it');
  // c blocks b: each drops out of the other's picture, the rest is unchanged.
  const tag=c.roster.crew.find(o=>o.id===b.room.self).tag;
  c.inbox.length=0;b.inbox.length=0;a.inbox.length=0;
  c.data.blocks.push(tag);c.room.privacy();
  const seenByC=await c.expect('convoy',m=>!m.ids.includes(b.room.self),15000);
  assert.deepEqual(seenByC.ids,[a.room.self,c.room.self]);
  assert.deepEqual((await b.expect('convoy',m=>!m.ids.includes(c.room.self),15000)).ids,[a.room.self,b.room.self]);
  assert.equal(a.roster.crew.length,4,'the host still sees everyone');
  // The leader pulls over: the convoy re-forms without them.
  a.control=()=>({gas:0,brake:1,steer:0,hand:false});
  const rest=await d.expect('convoy',m=>m.ids.length===2&&!m.ids.includes(a.room.self),20000);
  assert.deepEqual(rest.ids,[b.room.self,c.room.self]);
});
test('honking together plays the crew chord; mutes and blocks are respected',async()=>{
  const w=new World();
  const crew=await meetup(w,4,{up:30,down:30});
  const [a,b,c,d]=crew,ids=crew.map(x=>x.room.self);
  assert.ok(a.roster.chord>=45&&a.roster.chord<=52&&crew.every(x=>x.roster.chord===a.roster.chord),'everyone is given the same root');
  a.send('signal',{index:HONK});
  await w.run(400);
  assert.equal(a.take('chord'),null,'one horn is just a horn');
  b.send('signal',{index:HONK});
  const pair=await c.expect('chord');
  assert.deepEqual(pair.ids,[ids[0],ids[1]]);assert.equal(pair.full,false);assert.equal(pair.root,a.roster.chord);
  c.send('signal',{index:HONK});d.send('signal',{index:HONK});
  const full=await a.expect('chord',m=>m.ids.length===4);
  assert.equal(full.full,true);assert.deepEqual(full.ids,ids);
  // Too far apart in time is not a chord.
  await w.run(CHORD_WINDOW+3000);
  for(const x of crew)x.inbox.length=0;
  a.send('signal',{index:HONK});await w.run(CHORD_WINDOW+400);b.send('signal',{index:HONK});
  await w.run(600);
  assert.ok(crew.every(x=>!x.take('chord')));
  // d mutes a. d still hears a chord of the others, without a's voice.
  await w.run(4000);
  d.data.mutes.push(d.roster.crew.find(o=>o.id===ids[0]).tag);d.room.privacy();
  await w.run(300);
  for(const x of crew){x.inbox.length=0;x.send('signal',{index:HONK})}
  const heard=await d.expect('chord',m=>m.ids.length===3);
  assert.deepEqual(heard.ids,[ids[1],ids[2],ids[3]]);
  assert.equal((await a.expect('chord',m=>m.ids.length===4)).full,true);
  // A preset signal that is not the horn never counts.
  await w.run(CHORD_WINDOW+3000);
  for(const x of crew){x.inbox.length=0}
  a.send('signal',{index:0});b.send('signal',{index:0});
  await w.run(600);
  assert.ok(crew.every(x=>!x.take('chord')));
});
// ---- found by the independent review of this branch ----------------------
test('a driver’s convoy is made only of trucks they can see',async()=>{
  const w=new World({seed:9});
  const crew=await meetup(w,3,{up:30,down:30});
  const [a,b,c]=crew,id=x=>x.room.self;
  for(const x of crew)await x.toRoad();
  // A file with b in the middle. Each neighbour is in reach; the two ends are not.
  const road=routes[1].line,gap=(lead,me)=>Math.hypot(lead.v.x-me.v.x,lead.v.z-me.v.z);
  const space=CONVOY.reach*.68;
  a.control=follow(road,{pace:13});
  b.control=follow(road,{pace:()=>13+(gap(a,b)-space)*.6});
  c.control=follow(road,{pace:()=>13+(gap(b,c)-space)*.6});
  const all=[a,b,c].map(id).join();
  await c.expect('convoy',m=>m.ids.join()===all,40000);
  await w.until(()=>gap(a,c)>CONVOY.reach+3&&gap(a,b)<CONVOY.reach-3&&gap(b,c)<CONVOY.reach-3,20000,100);
  for(const x of crew)x.inbox.length=0;
  c.data.blocks.push(c.roster.crew.find(o=>o.id===id(b)).tag);c.room.privacy();
  // Before: c was still told about a convoy of a and c, shaped and timed by
  // the truck in between that c cannot see. Without it there is no convoy.
  const alone=await c.expect('convoy',m=>!m.ids.includes(id(b)),15000);
  assert.deepEqual([alone.ids,alone.shape,alone.tight,alone.layers,alone.since],[[],'',false,[],0]);
  assert.deepEqual((await b.expect('convoy',m=>!m.ids.includes(id(c)),15000)).ids,[id(a),id(b)]);
  await w.run(3000);
  assert.ok(gap(a,c)>CONVOY.reach,'still spread out');
  for(let m;(m=c.take('convoy'));)assert.deepEqual(m.ids,[]);
  assert.equal(a.take('convoy',m=>m.ids.length!==3),null,'the host, who sees everyone, still has all three');
});
test('a convoy that comes back into view starts again: no layers or start time carried over',async()=>{
  const w=new World({seed:11});
  const [a,b,d]=await meetup(w,3,{up:30,down:30}),id=x=>x.room.self;
  for(const x of [a,b])await x.toRoad();
  const road=routes[1].line,gap=()=>Math.hypot(a.v.x-b.v.x,a.v.z-b.v.z);
  a.control=follow(road,{pace:9});
  b.control=follow(road,{pace:()=>9+(gap()-10)*.6});
  // d watches from the garage.
  const first=await d.expect('convoy',m=>m.layers.length===2,40000);
  // d blocks b. Now d can see one truck on the road, which is no convoy.
  const tag=d.roster.crew.find(o=>o.id===id(b)).tag;
  d.data.blocks.push(tag);d.room.privacy();
  assert.deepEqual((await d.expect('convoy',m=>m.ids.length===0,10000)).layers,[]);
  await w.run(12000);
  d.inbox.length=0;
  // d lifts the block while the two are still cruising together.
  d.data.blocks.length=0;d.room.privacy();
  const again=await d.expect('convoy',m=>m.ids.length===2,10000);
  assert.ok(gap()<CONVOY.reach,'still together');
  // Before: nothing was tracked while there was no convoy to see, so it came
  // back with its old start time and both layers at once.
  assert.ok(again.since>first.since+12000,'a new start, '+(again.since-first.since)+' ms after the first');
  assert.deepEqual(again.layers,[]);
  assert.equal((await d.expect('convoy',m=>m.layers.length===2,15000)).ids.length,2,'and the layers are earned again');
});
