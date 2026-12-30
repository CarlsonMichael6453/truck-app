import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as delay} from 'node:timers/promises';
import {packPose,unpackPose} from '../shared/wire.mjs';
import {vehicle,idle,drive,tune} from '../shared/drive.mjs';
import {fleet,factory} from '../shared/catalog.mjs';
import {peer} from './peer.mjs';
import {start} from '../server/start.mjs';

test('compact snapshots round trip all 15 models with millimetre precision',()=>{
  const id='AAaABfa59kbeWzb3';
  for(const [i,s] of fleet.entries()){
    const v=vehicle(i%6),t=tune(factory(s.id));
    for(let tick=1;tick<=260;tick++){
      drive(v,{...idle(),gas:.8,steer:Math.cos(tick/53),hand:tick>219},t,!!(i%2));
      const row=packPose(id,v,9,tick),json=JSON.stringify(row);
      assert.ok(json.length<160);
      const p=unpackPose(JSON.parse(json));
      assert.equal(p.id,id);assert.equal(p.ack,tick);assert.equal(p.reset,9);
      for(const k of ['x','z','yaw','speed','travel','angle','turn','slip','acc','lat','gear','impact','surface','reverse']){
        assert.ok(Math.abs(v[k]-p[k])<=.000501,k);
      }
    }
  }
  for(const row of [null,[],[id],Array(17).fill(0),[id,...Array(16).fill(Infinity)],[id,...Array(16).fill('0')]])assert.throws(()=>unpackPose(row));
});
test('private suggestions have no write permissions, third-party broadcast or arbitrary payload',async t=>{
  const s=await start();t.after(()=>s.close());
  const a=await peer(s);a.enter();const owner=await a.next('entered'),r=await a.next('room');
  const b=await peer(s),c=await peer(s);
  for(const q of [b,c]){q.enter('join',r.code);await q.next('entered')}
  const roster=await a.next('room',m=>m.crew.length===3),id=owner.id;
  const build={...factory(),paint:'#337fab',wheel:7,number:99};
  const offer={type:'design',id,build};
  a.clear();b.clear();c.clear();
  b.send({...offer,build:{...build,number:-10}});assert.equal((await b.next('error')).reason,'invalid');
  b.send({...offer,text:'outside the format'});assert.equal((await b.next('error')).reason,'invalid');
  b.send({...offer,id:roster.crew[1].id});assert.equal((await b.next('error')).reason,'invalid');
  b.send(offer);await b.next('offered');const received=await a.next('design');
  assert.equal(received.id,roster.crew[1].id);assert.deepEqual(received.build,build);
  assert.ok(received.until-Date.now()<=90000&&received.until>Date.now());
  const room=[...s.club.rooms][0];
  for(const p of room.members.values())assert.deepEqual(p.build,factory());
  assert.ok(c.backlog.every(m=>m.type!=='design'));
  a.send({type:'privacy',blocks:[],mutes:[roster.crew[1].tag]});await a.next('room');
  b.send(offer);await b.next('offered');await delay(86);
  assert.ok(a.backlog.every(m=>m.type!=='design'));
  b.send(offer);assert.equal((await b.next('error')).reason,'slow');
  c.send({...offer,build:factory(fleet[12].id)});assert.equal((await c.next('error')).reason,'design');
  c.send({type:'zone',zone:'road'});c.send(offer);assert.equal((await c.next('error')).reason,'design');
  assert.ok(a.backlog.every(m=>m.type!=='design'));
});
test('moving without fresh controls releases input then brakes, stale sequence is rejected',async t=>{
  const s=await start();t.after(()=>s.close());
  const a=await peer(s);a.enter();await a.next('entered');await a.next('room');
  a.send({type:'zone',zone:'road'});
  const u={...idle(),gas:1},packet={type:'drive',seq:3,u};
  a.send(packet);await a.next('snap',m=>m.poses[0].speed>.9);
  a.send(packet);assert.equal((await a.next('error')).reason,'invalid');
  const p=[...[...s.club.rooms][0].members.values()][0];
  s.club.step(p.last+460);assert.deepEqual(p.u,idle());assert.ok(p.v.speed>0);
  s.club.step(p.last+1550);assert.equal(p.v.speed,0);
});
