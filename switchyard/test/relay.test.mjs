import test from 'node:test';
import assert from 'node:assert/strict';
import {peer} from './peer.mjs';
import {start} from '../server/start.mjs';
import {vehicle,newRun,enterRelay,stepRun,resetVehicle,landing} from '../shared/drive.mjs';
import {routes,outOfBounds,closeObjects,gateDistance,nearRoad,length,pointsOfInterest} from '../shared/roads.mjs';
import {MAX_CREW} from '../shared/catalog.mjs';

test('six separate arrivals at each landmark with space for the 6x6 and no fixed obstacles',()=>{
  for(const [i,place] of pointsOfInterest.entries()){
    const spots=[];
    const solo=resetVehicle(vehicle(),0,i);
    assert.equal(length(solo,place),0);
    for(let n=0;n<6;n++){
      const p=resetVehicle(vehicle(),n,i,true);
      const text=place.name+' '+n;
      assert.ok(length(p,place)<28,text);
      assert.ok(!outOfBounds(p.x,p.z),text);
      assert.ok(Math.cos(p.yaw-place.heading)>.52,text);
      for(const d of [-3.04,0,3.04]){
        const v={x:p.x+d*Math.sin(p.yaw),z:p.z+d*Math.cos(p.yaw)};
        assert.ok(!outOfBounds(v.x,v.z),text);
        for(const o of closeObjects(v.x,v.z))assert.ok(length(o,v)>o.r+1.16,text+' near '+o.type);
      }
      for(const q of spots){
        const side=Math.abs((q.x-p.x)*Math.cos(p.yaw)-(q.z-p.z)*Math.sin(p.yaw));
        assert.ok(side>2.75||length(q,p)>6.92,text+' separated '+length(q,p));
      }
      spots.push(p);
    }
  }
});

test('relay starts and late arrivals clear buildings, water, other slots and the active gate',()=>{
  let cases=0;
  for(const [i,r] of routes.entries())for(let gate=0;gate<r.gates.length;gate++){
    const run={...newRun(i,0,1),gate},line=[];
    for(let slot=0;slot<MAX_CREW;slot++){
      const s=enterRelay(Object.assign(vehicle(slot),{travel:521,speed:7,turn:.4}),slot,run);
      const context=r.short+' '+gate+' slot '+slot;
      assert.equal(s.travel,521);assert.equal(s.speed,0);assert.equal(s.turn,0);
      assert.ok(!outOfBounds(s.x,s.z)&&Number.isFinite(s.yaw),context);
      assert.ok(gate===0||nearRoad(s.x,s.z).d<3,context);
      for(const o of closeObjects(s.x,s.z))assert.ok(length(o,s)>o.r+.89,context+' prop');
      assert.ok(gateDistance(i,gate,s.x,s.z)>18,context+' distance');
      assert.equal(stepRun(run,s,101),false,context+' no free gate');
      assert.ok(line.every(p=>length(p,s)>3.1),context+' spacing');
      line.push(s);cases++;
    }
  }
  assert.ok(cases>=420);
});

test('invitation requires explicit consent, validates event identity and leaves other drivers in place',async t=>{
  const s=await start();t.after(()=>s.close());
  const a=await peer(s);a.enter();await a.next('entered');const room=await a.next('room');
  const b=await peer(s);b.enter('join',room.code);
  const guest=await b.next('entered');
  const mine=m=>m.poses.find(p=>p.id===guest.id);
  const qualify=(p,m)=>p.send({type:'ride',...m});
  a.send({type:'route',index:1});assert.equal((await a.next('error')).reason,'event');
  a.send({type:'zone',zone:'road'});a.send({type:'route',index:0});
  const {offer}=await b.next('snap',m=>m.offer);
  assert.equal(offer.route,0);assert.deepEqual(Object.keys(offer).sort(),['gate','route','start']);
  const req={start:offer.start,join:true};
  qualify(b,req);assert.equal((await b.next('error')).reason,'invalid');
  b.send({type:'zone',zone:'road'});b.send({type:'jump',to:'pad'});
  const still=await b.next('snap',m=>m.offer&&mine(m).x===-12);
  assert.equal(still.run,null);
  a.send({type:'route',index:2});assert.equal((await a.next('error')).reason,'event');
  qualify(b,{...req,start:req.start-1});assert.equal((await b.next('error')).reason,'event');
  qualify(b,{...req,id:guest.id});assert.equal((await b.next('error')).reason,'invalid');
  qualify(b,req);
  const ride=await b.next('snap',m=>m.run?.start===req.start);
  assert.equal(mine(ride).x,-4);assert.equal(ride.offer,null);
  qualify(b,req);assert.equal((await b.next('error')).reason,'event');
  b.send({type:'jump',to:2});assert.equal((await b.next('error')).reason,'route');
  qualify(b,{...req,join:false});
  await b.next('room',m=>m.crew.find(p=>p.id===guest.id).riding===true);
  await b.next('room',m=>m.crew.every(p=>p.id===guest.id?!p.riding:p.riding));
  b.send({type:'jump',to:2});
  await b.next('snap',m=>!m.run&&m.offer?.start===req.start&&length(mine(m),landing(2,guest.slot))<.001);
  a.send({type:'zone',zone:'garage'});
  await b.next('room',m=>m.crew[0].zone==='garage'&&m.crew[1].zone==='road'&&!m.crew[0].riding);
  assert.equal([...s.club.rooms][0].run,null);
});
