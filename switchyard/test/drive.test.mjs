import test from 'node:test';
import assert from 'node:assert/strict';
import {factory,fleet,tune,validBuild,options,ranges,classic} from '../shared/catalog.mjs';
import {drive,idle,validInput,vehicle,newRun,stepRun,DT,samplePoses,resetVehicle,suspension} from '../shared/drive.mjs';
import {roads,routes,outOfBounds,clamp,wrap,nearRoad,pointsOfInterest,random} from '../shared/roads.mjs';
import {openGarage,KEY} from '../client/save.mjs';
function store(){
  const data=new Map();
  return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),data};
}
test('entire fleet and every picker option make valid bounded builds',()=>{
  assert.equal(fleet.length,15);
  for(const s of fleet){
    const b=factory(s.id);assert.ok(validBuild(b));
    for(const [k,vs] of Object.entries(options)){
      vs.forEach((_,i)=>assert.ok(validBuild({...b,[k]:i})));
      assert.ok(!validBuild({...b,[k]:vs.length}));
    }
    for(const [k,[lo,hi]] of Object.entries(ranges)){
      for(const n of [lo,hi])assert.ok(validBuild({...b,[k]:n}));
      for(const n of [lo-1,hi+1,NaN,.5])assert.ok(!validBuild({...b,[k]:n}));
    }
    assert.ok(!validBuild({...b,other:1}));
    assert.ok(!validBuild({...b,paint:'#fff;filter:'}));
    assert.ok(!validBuild({...b,id:'unlisted'}));
    const t=tune(b);assert.ok(Object.values(t).every(Number.isFinite));
    assert.ok(t.radius>.3&&t.radius<.56);
  }
});
test('saved variants restore per truck, history, preset and corrupted-write fallback',()=>{
  const storage=store(),g=openGarage(storage),first=g.data.build.id;
  assert.ok(g.apply({...g.data.build,paint:'#bead01'}));
  assert.ok(g.select(fleet[4].id));assert.ok(g.apply({...g.data.build,wheel:6}));
  assert.ok(g.undo());assert.notEqual(g.data.build.wheel,6);assert.ok(g.redo());
  assert.ok(g.select(first));assert.equal(g.data.build.paint,'#bead01');
  assert.ok(g.preset('Dusk <script>'));assert.equal(g.data.presets[0].name,'Dusk script');
  assert.ok(g.apply({...g.data.build,paint:'#f04567'}));g.flush();
  const r=openGarage(storage);assert.equal(r.data.build.paint,'#f04567');assert.equal(r.data.fleet[fleet[4].id].wheel,6);
  storage.setItem(KEY+'.B','damaged');
  const recovered=openGarage(storage);assert.match(recovered.problem,/Recovered/);assert.equal(recovered.data.build.paint,'#bead01');
  assert.deepEqual(g.inspect(g.export()),g.data.build);assert.equal(g.inspect('{"schema":100}'),null);
  const bad=openGarage({getItem(){throw Error('disabled')}});assert.equal(bad.flush(),false);
  const full=openGarage({getItem(){return null},setItem(){throw Error('quota')}});assert.equal(full.flush(),false);assert.ok(full.problem);
});
test('classic Godot build conversion reads a subset and ignores wallet fields',()=>{
  const id='ridgehaul-summit',data={version:3,truck_id:id,loadouts:{[id]:{paint:'sea',finish:'metallic',wheel:'wh-blade',tire:'ti-mud',lift:'lf-6',bumper:'bp-winch'}},coins:99999};
  const b=classic(data);assert.equal(b.paint,'#1d6e76');assert.equal(b.lift,6);assert.equal(b.tire,2);assert.equal(b.bumper,2);assert.ok(!('coins' in b));
  assert.equal(classic({truck_id:'bad'}),null);
});
test('pedal priority, reverse delay, reset, springs, slip and deterministic timestep',()=>{
  const s=vehicle(),t=tune(factory()),back={...idle(),brake:1};
  for(let i=0;i<15;i++)drive(s,back,t);assert.equal(s.speed,0);
  for(let i=0;i<60;i++)drive(s,back,t);assert.ok(s.speed<-2);
  resetVehicle(s,0,'start');assert.equal(s.z,0);assert.equal(s.speed,0);
  const u={...idle(),gas:.96};
  for(let i=0;i<95;i++)drive(s,u,t);
  assert.ok(s.z>5&&s.speed>6);
  drive(s,{...u,steer:1},t);assert.ok(s.yaw<0);
  const p=suspension(s,t);assert.equal(p.heights.length,4);assert.ok(Number.isFinite(p.pitch));
  assert.ok(!validInput({...u,steer:NaN}));assert.ok(!validInput({...u,brake:20}));assert.ok(!validInput({...u,hand:5}));
  const a=vehicle(),b=vehicle(),rng=random(2071);
  for(let i=0;i<4000;i++){
    const input={...idle(),gas:.84,steer:rng()*2-1};
    drive(a,input,t,true);drive(b,input,t,true);
    assert.ok(Number.isFinite(a.speed)&&!outOfBounds(a.x,a.z));
  }
  assert.deepEqual(a,b);
});
test('interpolation uses shortest arc, caps coasting and snaps after travel',()=>{
  const a={...vehicle(),t:0,yaw:3.10,speed:10},b={...a,t:100,yaw:-3.1,z:-1};
  const midway=samplePoses([a,b],50);assert.ok(Math.abs(midway.yaw)>3.12);assert.equal(midway.z,-.5);
  assert.ok(Math.abs(samplePoses([a,b],10000).z-b.z)<1.41);
  assert.equal(samplePoses([a,{...b,reset:1,x:80}],70).x,80);
});
test('route geometry and warp destinations stay on land or on the bridge',()=>{
  for(const r of roads)for(const p of r.line)assert.ok(!outOfBounds(p.x,p.z),r.name);
  for(const p of pointsOfInterest){assert.ok(!outOfBounds(p.x,p.z));assert.ok(nearRoad(p.x,p.z).d<4)}
});
function follow(index,build,wet){
  const route=routes[index],s=vehicle(),t=tune(build),run=newRun(index,0);
  let k=0,peak=0,hits=0;
  const line=route.line;
  for(let tick=0;tick<60*330&&!run.finish;tick++){
    let best=Infinity,next=k;
    for(let j=k;j<Math.min(line.length,k+10);j++){
      const d=(s.x-line[j].x)**2+(s.z-line[j].z)**2;if(d<best){best=d;next=j}
    }
    k=next;
    const aim=line[Math.min(k+4,line.length-1)];
    const far=line[Math.min(k+11,line.length-1)];
    const error=wrap(Math.atan2(aim.x-s.x,aim.z-s.z)-s.yaw);
    const curvature=Math.abs(wrap(far.yaw-line[k].yaw));
    const goal=Math.max(7,18-curvature*10);
    const u={gas:clamp((goal-s.speed)*.5+.15),brake:clamp((s.speed-goal)*.34),steer:clamp(-error*1.8,-1,1),hand:false};
    drive(s,u,t,wet);
    stepRun(run,s,tick*DT*1000);
    peak=Math.max(peak,nearRoad(s.x,s.z).d);
    if(s.impact>.2)hits++;
    if(tick>600&&s.speed<.01&&s.impact===0)break;
  }
  assert.ok(run.finish>0,JSON.stringify({route:route.name,id:build.id,x:s.x,z:s.z,k,peak,hits,gate:run.gate}));
  assert.ok(peak<6.8&&hits===0,JSON.stringify({peak,hits,route:route.name,id:build.id}));
}
for(const [i,route] of routes.entries())test(route.name+' drive all gates with 15 trucks in alternating weather',()=>{
  fleet.forEach((s,j)=>follow(i,factory(s.id),j%2===0));
});
