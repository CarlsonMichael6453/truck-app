import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {WebSocket} from 'ws';
import {start} from '../server/start.mjs';
import {factory} from '../shared/catalog.mjs';
import {peer,url} from './peer.mjs';
import {idle} from '../shared/drive.mjs';
import {cleanCode,isCode,showCode} from '../shared/wire.mjs';
async function setup(t,opts={}){
  const s=await start(opts);t.after(()=>s.close());
  const a=await peer(s);a.enter();
  const hello=await a.next('entered'),room=await a.next('room');
  assert.equal(room.host,true);assert.ok(isCode(room.code));
  assert.equal(cleanCode(showCode(room.code)),room.code);
  return {s,a,hello,code:room.code};
}
test('two signed guests, separate rooms, synchronized garage, controls and co-op',async t=>{
  const {s,a,hello,code}=await setup(t);
  const b=await peer(s),c=await peer(s);
  c.enter();await c.next('entered');const roomC=await c.next('room');
  assert.notEqual(roomC.code,code);
  b.enter('join',code,{alias:82});const guest=await b.next('entered');
  const ar=await a.next('room',r=>r.crew.length===2),br=await b.next('room');
  assert.notEqual(guest.id,hello.id);assert.equal(br.code,'');assert.equal(br.host,false);
  assert.equal(ar.crew.find(p=>p.id===guest.id).alias,82);
  const build={...factory('hexline-sextant'),paint:'#5264ae',decal:5,number:87,lift:6};
  b.send({type:'custom',build});
  const changed=await a.next('room',r=>r.crew.find(p=>p.id===guest.id)?.build.paint===build.paint);
  assert.deepEqual(changed.crew[1].build,build);
  assert.ok(!JSON.stringify(changed).includes(guest.ticket));
  a.send({type:'scene',time:2,weather:2});await b.next('room',r=>r.weather===2&&r.time===2);
  for(const p of [a,b])p.send({type:'zone',zone:'road'});
  await b.next('room',r=>r.crew.every(p=>p.zone==='road'));b.clear();a.clear();
  const u={...idle(),gas:1,steer:.18};
  for(let seq=1;seq<=8;seq++){b.send({type:'drive',seq,u});await delay(64)}
  const seen=await a.next('snap',m=>m.poses.find(p=>p.id===guest.id)?.speed>1.8);
  const truck=seen.poses.find(p=>p.id===guest.id);
  assert.ok(truck.z>-5&&truck.yaw<0);assert.equal(seen.poses.length,2);
  assert.equal((await c.next('snap')).poses.length,1);
  assert.ok(c.backlog.every(m=>!JSON.stringify(m).includes(guest.id)));
  a.send({type:'route',index:1});
  const offered=await b.next('snap',m=>m.offer?.route===1);
  assert.equal(offered.run,null);assert.ok(offered.poses.find(p=>p.id===guest.id).speed>1);
  b.send({type:'ride',start:offered.offer.start,join:true});
  const route=await b.next('snap',m=>m.run?.route===1);
  assert.equal(route.run.gate,0);
  b.send({type:'jump',to:2});assert.equal((await b.next('error')).reason,'route');
  b.send({type:'signal',index:1});assert.equal((await a.next('signal')).id,guest.id);
  b.send({type:'leave'});await a.next('room',m=>m.crew.length===1);
  assert.equal(s.club.rooms.size,2);
});
test('rejoin binds a fresh nonce to the original key, rotates ticket and preserves state',async t=>{
  const {s,a,code,hello}=await setup(t,{graceMs:1600});
  const b=await peer(s);b.enter('join',code);
  const guest=await b.next('entered');await b.next('room');
  a.send({type:'custom',build:{...factory(),paint:'#aa0022'}});
  await b.next('room',r=>r.crew[0].build.paint==='#aa0022');
  a.ws.terminate();await b.next('room',r=>r.crew[0].online===false);
  const outsider=await peer(s);outsider.enter('resume',hello.ticket);assert.equal((await outsider.next('error')).reason,'expired');
  const a2=await peer(s,a.keys);a2.enter('resume',hello.ticket);
  const second=await a2.next('entered');
  assert.equal(second.id,hello.id);assert.notEqual(second.ticket,hello.ticket);
  const rejoined=await a2.next('room');
  assert.equal(rejoined.host,true);assert.equal(rejoined.crew[0].build.paint,'#aa0022');
  // The presented ticket stays good only until the resumed client speaks,
  // which proves the rotated one arrived. After that a replay is refused.
  a2.send({type:'privacy',blocks:[],mutes:[]});await a2.next('room');
  const a3=await peer(s,a.keys);a3.enter('resume',hello.ticket);assert.equal((await a3.next('error')).reason,'expired');
  a2.send({type:'transfer',id:guest.id});
  const promoted=await b.next('room',r=>r.host===true);
  assert.notEqual(promoted.code,code);assert.equal(promoted.crew[1].host,true);
  b.send({type:'close'});assert.equal((await a2.next('ended')).reason,'closed');
  assert.equal(s.club.rooms.size,0);assert.equal(s.club.tickets.size,0);
});
test('dropped host grace, automatic migration and expiry of empty room',async t=>{
  const {s,a,code}=await setup(t,{graceMs:280});
  const b=await peer(s);b.enter('join',code);await b.next('entered');await b.next('room');
  a.ws.terminate();const r=await b.next('room',r=>r.host&&r.crew.length===1);
  assert.notEqual(r.code,code);b.ws.terminate();await delay(430);assert.equal(s.club.rooms.size,0);
});
test('origin, nonce, lock, rotation, guest access, type, range and payload limits',async t=>{
  const {s,a,code}=await setup(t);
  const untrusted=new WebSocket(url(s),{origin:'http://wrong.invalid'});
  const error=await once(untrusted,'error');assert.match(error[0].message,/403/);
  const replay=await peer(s,null,a.proof);assert.equal((await replay.next('error')).reason,'identity');
  const b=await peer(s);
  b.enter('join','AAAAAAAAAAAA');assert.equal((await b.next('error')).reason,'unavailable');
  a.send({type:'lock',on:true});await a.next('room',r=>r.locked);
  b.enter('join',code);assert.equal((await b.next('error')).reason,'unavailable');
  a.send({type:'rotate'});const newCode=(await a.next('room',r=>r.code!==code)).code;
  a.send({type:'lock',on:false});await a.next('room',r=>!r.locked);
  b.enter('join',code);assert.equal((await b.next('error')).reason,'unavailable');
  b.enter('join',newCode);await b.next('entered');
  for(const m of [{type:'close'},{type:'kick',id:'abc'},{type:'scene',time:3,weather:1}]){
    b.send(m);assert.equal((await b.next('error')).reason,'host');
  }
  for(const m of [{type:'custom',build:{...factory(),paint:'url(evil)'}},{type:'custom',build:{...factory(),lift:100}},
    {type:'signal',index:1,text:'unbounded'},{type:'drive',seq:1,u:{...idle(),gas:3}},
    {type:'pose',x:500,z:12}]){
    b.send(m);assert.equal((await b.next('error')).reason,'invalid');
  }
  const c=await peer(s);const closed=once(c.ws,'close').catch(()=>[1009]);c.ws.send('a'.repeat(7000));
  assert.equal((await closed)[0],1009);assert.equal(s.club.rooms.size,1);
});
test('mute, report, block, direct recipient filtering, kick and ban',async t=>{
  const {s,a,code,hello}=await setup(t);
  const b=await peer(s);b.enter('join',code);const guest=await b.next('entered');
  const br=await b.next('room'),ar=await a.next('room',m=>m.crew.length===2);
  const aTag=br.crew[0].tag,bTag=ar.crew[1].tag;
  assert.ok(aTag&&bTag&&aTag!==bTag);
  a.send({type:'privacy',mutes:[bTag],blocks:[]});await a.next('room');
  b.send({type:'signal',index:2});await b.next('signal');await delay(110);
  assert.ok(!a.backlog.some(m=>m.type==='signal'));
  b.send({type:'report',id:hello.id,reason:1});const receipt=await b.next('receipt');
  assert.equal(s.club.reports[0].receipt,receipt.receipt);
  // Two guests who block each other vanish from one another and stay put.
  const c=await peer(s);c.enter('join',code);const third=await c.next('entered');
  const cr=await c.next('room',m=>m.crew.length===3);
  await a.next('room',m=>m.crew.length===3);await b.next('room',m=>m.crew.length===3);
  c.send({type:'privacy',blocks:[cr.crew.find(o=>o.id===guest.id).tag],mutes:[]});
  await c.next('room',m=>m.crew.length===2);await b.next('room',m=>m.crew.length===2);
  assert.equal((await a.next('room')).crew.length,3,'the host still sees and manages everyone');
  b.clear();c.send({type:'signal',index:4});await c.next('signal');await a.next('signal',m=>m.id===third.id);await delay(100);
  assert.ok(!b.backlog.some(m=>m.type==='signal'));
  c.send({type:'privacy',blocks:[],mutes:[]});await b.next('room',m=>m.crew.length===3);
  // Removing a guest bans the device and retires the invite it knows.
  a.clear();a.send({type:'kick',id:guest.id});assert.equal((await b.next('ended')).reason,'removed');
  const after=await a.next('room',m=>m.crew.length===2);
  assert.notEqual(after.code,code);
  const d=await peer(s,b.keys);
  d.enter('join',code);assert.equal((await d.next('error')).reason,'unavailable');
  d.enter('join',after.code);assert.equal((await d.next('error')).reason,'unavailable');
});
test('bounded messages, capacity and room timeouts',async t=>{
  const {s,a,code}=await setup(t,{inviteMs:1200,roomMs:1750});
  const guests=[];
  for(let i=0;i<5;i++){const b=await peer(s);b.enter('join',code);await b.next('entered');guests.push(b)}
  const extra=await peer(s);extra.enter('join',code);assert.equal((await extra.next('error')).reason,'unavailable');
  for(let i=0;i<4;i++)a.send({type:'signal',index:3});
  assert.equal((await a.next('error')).reason,'slow');
  guests.at(-1).send({type:'leave'});await guests.at(-1).next('ended');
  await delay(1220);extra.enter('join',code);assert.equal((await extra.next('error')).reason,'unavailable');
  await a.next('ended');assert.equal(s.club.rooms.size,0);
});

test('crew destination is scoped, host-only, clearable and range validated',async t=>{
  const {s,a,code}=await setup(t);
  const b=await peer(s);b.enter('join',code);await b.next('entered');await b.next('room');
  b.send({type:'pin',index:1});assert.equal((await b.next('error')).reason,'host');
  a.send({type:'pin',index:42});assert.equal((await a.next('error')).reason,'invalid');
  a.send({type:'pin',index:4});await b.next('room',r=>r.pin===4);
  a.send({type:'pin',index:-1});await b.next('room',r=>r.pin===-1);
});
