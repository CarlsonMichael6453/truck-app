// Replays the recorded fixtures in test/fixtures. See test/tapes.mjs for the
// formats and for how to accept a deliberate change.
import test from 'node:test';
import assert from 'node:assert/strict';
import {load,replay,runScenario,length,reader,place,mark} from './tapes.mjs';
import {drive} from '../shared/drive.mjs';
import {factory,tune,fleet} from '../shared/catalog.mjs';
import {Predictor} from '../shared/predict.mjs';
import {packPose,unpackPose} from '../shared/wire.mjs';

const physics=load('physics'),network=load('network');
const hint=' If this change to the driving model is intended, run: node test/tapes.mjs --write';
test('recorded drives reach the recorded poses for every truck, surface and collision',()=>{
  assert.equal(physics.version,1);
  assert.ok(physics.tapes.length>=8+fleet.length);
  for(const spec of fleet)assert.ok(physics.tapes.some(t=>t.truck===spec.id),'a tape for '+spec.id);
  let steps=0,marks=0;
  for(const tape of physics.tapes){
    const now=replay(tape);
    assert.equal(now.length,tape.marks.length,tape.name);
    for(const [i,row] of now.entries())for(const [k,value] of row.entries()){
      // Two wire units: 2 mm or 0.0002 rad.
      assert.ok(Math.abs(value-tape.marks[i][k])<=2,tape.name+' mark '+i+' field '+k+': '+value+' was '+tape.marks[i][k]+'.'+hint);
    }
    steps+=length(tape.steps);marks+=now.length;
  }
  assert.ok(steps>18000&&marks>200,'coverage: '+steps+' steps, '+marks+' marks');
  // The tapes are not all easy: some hit things and some leave the road.
  const end=t=>replay(t).at(-1);
  assert.ok(physics.tapes.some(t=>t.marks.some(m=>m[6]>200)),'an impact is on tape');
  assert.ok(physics.tapes.some(t=>end(t)[3]<0),'reversing is on tape');
});
test('replaying acknowledged steps on a millimetre pose lands where the truck already is',()=>{
  // The property prediction rests on, checked on every tape: take the pose
  // the authority would send at any mark, replay the steps since, and the
  // result matches the uninterrupted drive to well inside the tolerance.
  let worst=0,checks=0,bumps=0,worstBump=0;
  for(const tape of physics.tapes){
    const t=tune(factory(tape.truck)),read=reader(tape.steps),total=length(tape.steps);
    const truth=place(tape),history=[],hit=[];
    for(let i=0;i<total;i++){
      if(i%45===0)history.push({i,pose:unpackPose(JSON.parse(JSON.stringify(packPose('fixture-00000000',truth,0,i))))});
      drive(truth,read(i),t,!!tape.wet);hit[i]=truth.impact>0;
      // Twenty-four steps behind: a 300 ms round trip plus the cushion.
      const from=history.find(h=>h.i===i-23);
      if(!from)continue;
      const again={...from.pose};
      let bumped=from.pose.impact>0;
      for(let j=from.i;j<=i;j++){drive(again,read(j),t,!!tape.wet);bumped||=again.impact>0||hit[j]}
      const off=Math.hypot(again.x-truth.x,again.z-truth.z);
      // A collision is a discontinuity: rounding can tip which step it
      // lands on. Those cases are what easing is for; they must still stay
      // far inside the distance at which a truck would be cut.
      if(bumped){bumps++;worstBump=Math.max(worstBump,off);continue}
      worst=Math.max(worst,off);checks++;
    }
  }
  assert.ok(checks>350&&bumps>3,'checks: '+checks+', through a collision: '+bumps);
  assert.ok(worst<.005,'worst replay disagreement '+(worst*1000).toFixed(2)+' mm');
  assert.ok(worstBump<3,'worst disagreement through a collision '+worstBump.toFixed(2)+' m');
});
for(const scenario of network.scenarios)test('network fixture · '+scenario.name,async()=>{
  const now=await runScenario(scenario,[...physics.tapes,...network.extraTapes]),was=scenario.expect;
  const where=scenario.name+'.'+hint;
  assert.equal(now.host,was.host,'host · '+where);
  assert.equal(now.stalls,was.stalls,'trucks stopped for stalling · '+where);
  assert.equal(now.dropped,0);
  assert.equal(now.drivers.length,was.drivers.length);
  for(const [i,d] of now.drivers.entries()){
    const e=was.drivers[i],who='driver '+i+' · '+where;
    for(const k of ['live','seat','resumed','epoch','cuts'])assert.equal(d[k],e[k],k+' · '+who);
    assert.equal(d.cuts,0,'no fixture expects a driver to be cut · '+who);
    assert.ok(d.eased<=e.eased+3,'eased '+d.eased+' was '+e.eased+' · '+who);
    assert.ok(d.worst<=Math.max(30,e.worst*3),'worst disagreement '+d.worst+' mm was '+e.worst+' · '+who);
    for(const k of [0,1])assert.ok(Math.abs(d.authority[k]-e.authority[k])<=25,'authority position · '+who);
    if(d.reported!==null&&e.epoch===1)assert.ok(d.reported-d.acked<=45,'acknowledgements keep up: '+d.acked+' of '+d.reported+' · '+who);
  }
});
