import test from 'node:test';
import assert from 'node:assert/strict';
import {coverage,passing} from '../client/art/passing.mjs';
const car=(x=0,z=0,yaw=0,y=0)=>({root:{position:{x,y,z},rotation:{y:yaw}},g:{front:3,rear:-2.5,half:1,top:1.65,t:{sprung:.65}}});
test('safe passing follows rotated trucks, leaves adjacent lanes clear and restores sight lines',()=>{
  const a=car();
  assert.equal(coverage(a,car(3.56,0)),1);
  assert.equal(coverage(a,car(0,0)),.035);
  assert.equal(coverage(a,car(2.3,-1,Math.PI/2)),.035);
  assert.equal(coverage(a,car(0,0,0,3.8)),1);
  const eye={x:0,y:2.17,z:-8.5};
  assert.equal(coverage(a,car(0,-7)),1);
  assert.ok(coverage(a,car(0,-7),eye)<.1);
  assert.equal(coverage(a,car(3,-7),eye),1);
  assert.equal(coverage(a,car(0,7),eye),1);
  let prior=0;
  for(let i=0;i<450;i++){
    const b=car(.01*i,0),v=coverage(a,b);
    assert.ok(v>=prior&&v<=1);
    assert.equal(v,coverage(b,a));prior=v;
  }
});
test('one screen mask per replica covers glazing, lamps and instanced wheels, with no physics edits',()=>{
  const a=car(),b=car(0,1);
  let first=0;
  const mat=()=>({onBeforeCompile(){first++},customProgramCacheKey:()=>'base'});
  const ms=[mat(),mat(),mat()];
  b.root.traverse=fn=>[...ms,ms[0]].forEach(material=>fn({material}));
  const init=JSON.stringify(b),update=passing(b),masks=[];
  for(const m of ms){
    const program={uniforms:{},fragmentShader:'void main() { gl_FragColor=vec4(1.); }'};
    m.onBeforeCompile(program);
    assert.equal(m.customProgramCacheKey(),'base|sy-passing-1');
    assert.match(program.fragmentShader,/syCoverage.*discard/);
    masks.push(program.uniforms.syCoverage);
  }
  assert.equal(first,3);
  update(a);assert.ok(masks.every(m=>m.value===.035));
  update(null);assert.ok(masks.every(m=>m.value===1));
  assert.equal(JSON.stringify(b),init);
});
