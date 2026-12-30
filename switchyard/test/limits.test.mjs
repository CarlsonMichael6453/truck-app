// One visitor must not be able to spend the whole server's allowance.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {setTimeout as delay} from 'node:timers/promises';
import {WebSocket} from 'ws';
import {start} from '../server/start.mjs';
import {visitorKey,visitorOf,Visitors,LIMITS} from '../server/limits.mjs';
import {peer,url} from './peer.mjs';

const from=address=>({headers:{'x-real-ip':address}});
const open=(s,address)=>new Promise(resolve=>{
  const ws=new WebSocket(url(s),{origin:s.origin,...(address?from(address):{})});
  ws.on('open',()=>resolve(ws));ws.on('error',e=>resolve(e.message));
});
const get=(s,address)=>new Promise((resolve,reject)=>{
  const req=http.request(s.origin,{path:'/',headers:address?{'x-real-ip':address}:{}},res=>{res.resume();res.on('end',()=>resolve(res.statusCode))});
  req.on('error',reject);req.end();
});
test('addresses group into one visitor per IPv4 address and per IPv6 /64',()=>{
  assert.equal(visitorKey('203.0.113.9'),'203.0.113.9');
  assert.equal(visitorKey('::ffff:203.0.113.9'),'203.0.113.9');
  assert.equal(visitorKey(' [2001:db8:12:34:aaaa:bbbb:cccc:dddd] '),'2001:db8:12:34::/64');
  assert.equal(visitorKey('2001:db8:12:34::1'),visitorKey('2001:db8:12:34:ffff:ffff:ffff:ffff'));
  assert.notEqual(visitorKey('2001:db8:12:34::1'),visitorKey('2001:db8:12:35::1'));
  assert.equal(visitorKey('fe80::1%eth0'),'fe80:0:0:0::/64');
  assert.equal(visitorKey('::1'),'0:0:0:0::/64');
  for(const junk of ['','unknown','203.0.113','1.2.3.4.5','2001:db8:::1','x'.repeat(80),null,7,'203.0.113.9, 10.0.0.1'])assert.equal(visitorKey(junk),'');
});
test('the visitor header counts only when the operator named it and the peer is the local proxy',()=>{
  const req=(remoteAddress,headers={})=>({socket:{remoteAddress},headers});
  assert.equal(visitorOf(req('127.0.0.1',{'x-real-ip':'203.0.113.9'})),'127.0.0.1','not configured: ignored');
  assert.equal(visitorOf(req('127.0.0.1',{'x-real-ip':'203.0.113.9'}),'x-real-ip'),'203.0.113.9');
  assert.equal(visitorOf(req('::1',{'x-forwarded-for':'10.9.9.9, 198.51.100.4'}),'x-forwarded-for'),'198.51.100.4','only the proxy’s own last entry');
  assert.equal(visitorOf(req('198.51.100.20',{'x-real-ip':'203.0.113.9'}),'x-real-ip'),'198.51.100.20','a remote peer cannot name itself');
  // Configured but missing, unreadable or claiming to be this machine: one
  // strict shared allowance, never the local one.
  for(const headers of [{'x-real-ip':'not an address'},{},{'x-real-ip':'203.0.113.9:4431'},{'x-real-ip':'127.0.0.1'},{'x-real-ip':'::1'},{'x-real-ip':'9'.repeat(600)}]){
    assert.equal(visitorOf(req('127.0.0.1',headers),'x-real-ip'),'unknown',JSON.stringify(headers).slice(0,60));
  }
  assert.equal(visitorOf(req(undefined,{})),'unknown');
  const v=new Visitors();
  assert.equal(v.entry('unknown').local,false);assert.equal(v.entry('127.0.0.1').local,true);
});
test('one visitor filling their own allowance leaves every other visitor untouched',async t=>{
  // A slow refill, so the outcome cannot depend on how fast this machine is.
  const s=await start({visitorHeader:'x-real-ip',limits:{visitorUpgrades:[.02,LIMITS.visitorUpgrades[1]]}});t.after(()=>s.close());
  const greedy='198.51.100.7',held=[];
  let refused=0;
  for(let i=0;i<40;i++){
    const ws=await open(s,greedy);
    if(typeof ws==='string'){refused++;assert.match(ws,/429/)}else held.push(ws);
  }
  assert.equal(held.length,LIMITS.visitorSockets,'capped at the per-visitor socket limit');
  assert.equal(refused,40-LIMITS.visitorSockets);
  // 0.9: one address could hold all 48 sockets and nobody else got in.
  for(const other of ['203.0.113.9','2001:db8:5::1','203.0.113.10']){
    const p=await peer(s,null,null,from(other));p.enter();
    assert.ok((await p.next('entered')).id,other+' hosts normally');
  }
  // Closing sockets gives the seats back, but not the spent attempt rate.
  for(const ws of held)ws.terminate();
  await delay(60);
  assert.match(await open(s,greedy),/429/,'still rate limited straight after the burst');
  assert.equal(typeof await open(s,'203.0.113.11'),'object');
});
test('file requests are budgeted per visitor',async t=>{
  const s=await start({visitorHeader:'x-real-ip',limits:{visitorRequests:[.02,12]}});t.after(()=>s.close());
  const codes=[];
  for(let i=0;i<20;i++)codes.push(await get(s,'198.51.100.7'));
  assert.deepEqual(codes.map(c=>c===429),Array.from({length:20},(_,i)=>i>=12),'twelve served, then refused: '+codes.join());
  assert.notEqual(await get(s,'203.0.113.9'),429);
});
test('rooms are budgeted per visitor and handed back when a room ends',async t=>{
  const s=await start({visitorHeader:'x-real-ip'});t.after(()=>s.close());
  const hosts=[];
  for(let i=0;i<LIMITS.visitorRooms;i++){
    const p=await peer(s,null,null,from('198.51.100.7'));p.enter();await p.next('entered');hosts.push(p);
  }
  const extra=await peer(s,null,null,from('198.51.100.7'));extra.enter();
  assert.equal((await extra.next('error')).reason,'busy');
  const other=await peer(s,null,null,from('203.0.113.9'));other.enter();await other.next('entered');
  hosts[0].send({type:'close'});await hosts[0].next('ended');
  extra.enter();await extra.next('entered');
  assert.equal(s.club.rooms.size,LIMITS.visitorRooms+1);
});
test('local play without a proxy keeps the whole allowance, and the process ceiling still holds',async t=>{
  const s=await start({limits:{sockets:14}});t.after(()=>s.close());
  const held=[];
  for(let i=0;i<14;i++)held.push(await open(s));
  assert.ok(held.every(ws=>typeof ws==='object'),'more than a household’s worth from one PC');
  assert.match(await open(s),/429/);
  // A forged header means nothing here: no header was configured.
  assert.match(await open(s,'203.0.113.200'),/429/);
  for(const ws of held)ws.terminate();
});
test('a flood of new addresses cannot grow the visitor table without bound',()=>{
  let now=0;
  const v=new Visitors({limits:{visitors:50},now:()=>now});
  for(let i=0;i<400;i++)v.request('198.51.'+(i>>8)+'.'+(i&255));
  assert.ok(v.seen.size<=51);
  now+=200000;v.request('203.0.113.1');
  assert.ok(v.seen.size<=3,'idle entries are dropped');
});
