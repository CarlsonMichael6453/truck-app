// One visitor must not be able to spend the whole server's allowance.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {setTimeout as delay} from 'node:timers/promises';
import {WebSocket} from 'ws';
import {start} from '../server/start.mjs';
import {visitorKey,visitorOf,areaKey,Visitors,LIMITS} from '../server/limits.mjs';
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
test('a meet counts against whoever is hosting it, not whoever opened it',async t=>{
  const s=await start({visitorHeader:'x-real-ip'});t.after(()=>s.close());
  const home='198.51.100.7',stayer='203.0.113.9';
  const rooms=()=>s.visitors.seen.get(home)?.rooms??0;
  const opened=[],staying=[];
  for(let i=0;i<LIMITS.visitorRooms;i++){
    const host=await peer(s,null,null,from(home));host.enter();
    await host.next('entered');const code=(await host.next('room')).code;
    const guest=await peer(s,null,null,from(stayer));guest.enter('join',code);
    await guest.next('entered');
    opened.push(host);staying.push(guest);
  }
  assert.equal(rooms(),LIMITS.visitorRooms);
  const more=await peer(s,null,null,from(home));more.enter();
  assert.equal((await more.next('error')).reason,'busy');
  // The household that opened them goes home. The guests stay, and keep the meets open.
  for(const [i,host] of opened.entries()){host.send({type:'leave'});await host.next('ended');await staying[i].next('room',r=>r.host===true)}
  assert.equal(s.club.rooms.size,LIMITS.visitorRooms);
  // Before: all four still counted against the household that had left, which could not host again.
  assert.equal(rooms(),0);
  more.enter();await more.next('entered');
  assert.equal(s.visitors.seen.get(stayer).rooms,LIMITS.visitorRooms,'they count against the visitor hosting them now');
  const extra=await peer(s,null,null,from(stayer));extra.enter();
  assert.equal((await extra.next('error')).reason,'busy');
  // A driver alone in a meet they dropped out of asks to host a new one from
  // behind an address that has its fill.
  const roaming='192.0.2.44';
  const solo=await peer(s,null,null,from(roaming));solo.enter();
  await solo.next('entered');
  solo.ws.terminate();
  await delay(60);
  const moved=await peer(s,solo.keys,null,from(stayer));moved.enter();
  // Before: the old seat was given up first, and the answer was still "full".
  assert.equal((await moved.next('error')).reason,'busy');
  assert.equal(s.club.rooms.size,LIMITS.visitorRooms+2);
  assert.equal(s.visitors.seen.get(roaming).rooms,1,'the seat they had is still theirs');
  moved.ws.terminate();
  // From an address with room, the new meet simply takes the place of the old.
  const again=await peer(s,solo.keys,null,from(roaming));again.enter();
  await again.next('entered');
  assert.equal(s.club.rooms.size,LIMITS.visitorRooms+2,'one meet in place of the other');
  assert.equal(s.visitors.seen.get(roaming).rooms,1);
  again.send({type:'close'});await again.next('ended');
  // Ending them gives everything back.
  for(const guest of staying){guest.send({type:'close'});await guest.next('ended')}
  more.send({type:'close'});await more.next('ended');
  assert.equal(s.club.rooms.size,0);
  for(const v of s.visitors.seen.values())assert.equal(v.rooms,0);
});
test('addresses cannot collect meets beyond their allowance by leaving them to each other',async t=>{
  // Connections are not what is being counted here: give those plenty of room.
  const s=await start({visitorHeader:'x-real-ip',limits:{visitorUpgrades:[200,400],visitorSockets:40}});t.after(()=>s.close());
  const one='198.51.100.7',two='203.0.113.9',count=key=>s.visitors.seen.get(key)?.rooms??0;
  // One address opens a meet, an identity from the other joins, the first leaves. Over and over.
  let most=0,closed=0;
  const kept=[];
  for(let i=0;i<LIMITS.visitorRooms*3;i++){
    const host=await peer(s,null,null,from(one));host.enter();
    await host.next('entered');const code=(await host.next('room')).code;
    const guest=await peer(s,null,null,from(two));guest.enter('join',code);
    await guest.next('entered');await guest.next('room');
    guest.clear();
    host.send({type:'leave'});await host.next('ended');host.ws.close();
    const told=await guest.first(['ended','room']);
    if(told.type==='ended'){assert.equal(told.reason,'closed');closed++;guest.ws.close()}else kept.push(guest);
    most=Math.max(most,count(two),s.club.rooms.size);
    assert.equal(count(one),0);
  }
  // Before: every one of those meets ended up counted against the second address, with no limit,
  // and two addresses could hold all 64. Now a meet nobody left has room for ends with its host.
  assert.equal(most,LIMITS.visitorRooms);assert.equal(kept.length,LIMITS.visitorRooms);
  assert.equal(closed,LIMITS.visitorRooms*2);
  // The same through a change of address: a host who comes back from an address with its
  // fill keeps the meet counted where it was.
  const mover=await peer(s,null,null,from(one));mover.enter();
  const me=await mover.next('entered');
  mover.ws.terminate();await delay(60);
  const back=await peer(s,mover.keys,null,from(two));back.enter('resume',me.ticket);
  assert.equal((await back.next('entered')).resumed,true);
  assert.equal(count(two),LIMITS.visitorRooms);assert.equal(count(one),1);
  // And hosting cannot be handed to a driver whose address has its fill.
  const giver=await peer(s,null,null,from('192.0.2.50'));giver.enter();
  await giver.next('entered');const invite=(await giver.next('room')).code;
  const taker=await peer(s,null,null,from(two));taker.enter('join',invite);
  const seat=await taker.next('entered');
  giver.clear();giver.send({type:'transfer',id:seat.id});
  assert.equal((await giver.next('error')).reason,'limit');
  assert.equal(count(two),LIMITS.visitorRooms);
  // A visitor at their limit can still replace an empty meet of their own.
  for(const p of kept){p.send({type:'close'});await p.next('ended')}
  back.send({type:'close'});await back.next('ended');
  const mine=[];
  for(let i=0;i<LIMITS.visitorRooms;i++){const p=await peer(s,null,null,from(two));p.enter();await p.next('entered');mine.push(p)}
  mine[0].ws.terminate();await delay(60);
  const anew=await peer(s,mine[0].keys,null,from(two));anew.enter();
  assert.equal((await anew.first(['entered','error'])).type,'entered');
  assert.equal(count(two),LIMITS.visitorRooms,'the new one in place of the old');
});
test('a meet can change hands inside a /48 that is at its limit, because that changes nothing for the /48',()=>{
  let now=0;
  const v=new Visitors({now:()=>now}),L=LIMITS;
  const address=i=>visitorKey('2001:db8:12:'+i.toString(16)+'::1'),area=()=>v.seen.get('2001:db8:12::/48');
  // Three households in one /48 host four meets each: the /48 has its fill.
  const held=[];
  for(let i=0;i<L.area;i++)for(let n=0;n<L.visitorRooms;n++)held.push(v.room(address(i),held.length));
  assert.ok(held.every(Boolean));assert.equal(area().rooms,L.visitorRooms*L.area);
  const guest=address(9);
  assert.equal(v.room(guest,held.length),null,'nobody there can open another');
  assert.equal(v.spare(guest),false);
  // A guest from a fourth household sits in one of those meets, and its host leaves.
  // Before: the guest could not take it, because the /48 was "full", and the meet ended.
  assert.equal(v.spare(guest,address(0)),true);
  const taken=v.adopt(guest,address(0));
  assert.ok(taken);held[0]();
  assert.equal(area().rooms,L.visitorRooms*L.area,'the /48 hosts exactly as many as before');
  assert.equal(v.seen.get(guest).rooms,1);assert.equal(v.seen.get(address(0)).rooms,L.visitorRooms-1);
  // From outside the /48 nothing is shared, and a household with its own fill cannot take one either.
  assert.equal(v.spare(guest,'203.0.113.9'),false);
  assert.equal(v.spare(address(1),address(2)),false);
  taken();for(const release of held)release();
  assert.equal(area().rooms,0);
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
// ---- found by the independent review of this branch ----------------------
test('an IPv6 /48 cannot pose as thousands of visitors',()=>{
  assert.equal(areaKey(visitorKey('2001:db8:12:34::1')),'2001:db8:12::/48');
  for(const none of ['203.0.113.9','0:0:0:0::/64','unknown','local','overflow'])assert.equal(areaKey(none),'',none);
  let now=0;
  const v=new Visitors({now:()=>now}),L=LIMITS;
  const address=i=>visitorKey('2001:db8:12:'+i.toString(16)+'::1');
  // One customer of a tunnel broker walks through its /64s, one socket each.
  const held=[];
  for(let i=0;i<400;i++){const release=v.upgrade(address(i),held.length);if(release)held.push(release);now+=1000}
  assert.ok(held.length>L.visitorSockets&&held.length<=L.visitorSockets*L.area,held.length+' sockets from one /48');
  assert.ok(v.seen.size<=L.areaVisitors+2,'and it cannot fill the visitor table: '+v.seen.size+' entries');
  // Rooms, reports and founding are held to the same few households' worth.
  const rooms=[];
  for(let i=0;i<400;i++){const release=v.room(address(i),rooms.length);if(release)rooms.push(release)}
  assert.equal(rooms.length,L.visitorRooms*L.area);
  let reports=0,houses=0;
  for(let i=0;i<400;i++){if(v.report(address(i)))reports++;if(v.found(address(i)))houses++}
  assert.equal(reports,L.visitorReports[1]*L.area);assert.equal(houses,L.visitorFounding[1]*L.area);
  // Everyone outside that /48 is untouched, on either protocol.
  for(const other of ['203.0.113.9',visitorKey('2001:db8:13:1::1')]){
    const s=v.upgrade(other,held.length),r=v.room(other,rooms.length);
    assert.ok(s&&r&&v.report(other)&&v.found(other),other);
    s();r();
  }
  // Letting go gives it all back, and nothing is left counted.
  for(const release of [...held,...rooms])release();
  const area=v.seen.get('2001:db8:12::/48');
  assert.equal(area.sockets,0);assert.equal(area.rooms,0);
  now+=8*86400000;v.trim();v.trim();
  assert.equal(v.seen.size,0,'and in time the table forgets them');
});
test('an attempt that is going to be refused does not spend what others share',()=>{
  let now=0;
  const v=new Visitors({now:()=>now}),L=LIMITS;
  const address=i=>visitorKey('2001:db8:12:'+i.toString(16)+'::1'),area=()=>v.seen.get('2001:db8:12::/48');
  // One /48 takes every socket its area allows, a second apart so no rate is in play.
  const held=[];
  for(let i=0;held.length<L.visitorSockets*L.area&&i<400;i++){const release=v.upgrade(address(i%16),held.length);if(release)held.push(release);now+=1000}
  assert.equal(area().sockets,L.visitorSockets*L.area);
  now+=60000;
  // It keeps hammering from fresh addresses. Each attempt is refused for want of a socket.
  for(let i=0;i<300;i++)assert.equal(v.upgrade(address(100+i),held.length),null);
  // Before: every one of those also took a token from the area's rate, and from the
  // whole server's, so a neighbour found the door shut even after sockets were free.
  assert.equal(area().upgrades.ready(L.visitorUpgrades[1]*L.area),true,'the area’s rate is untouched');
  assert.equal(v.upgrades.ready(L.upgrades[1]),true,'and so is the server’s');
  held.pop()();
  assert.ok(v.upgrade(address(3),held.length),'a neighbour in the same /48 gets the freed socket at once');
});
test('the slow allowances refill slowly, are kept while they matter, and a refusal spends nothing',()=>{
  let now=0;
  const v=new Visitors({now:()=>now}),L=LIMITS,who='198.51.100.7';
  const count=fn=>{let n=0;while(fn())n++;return n};
  assert.equal(count(()=>v.report(who)),L.visitorReports[1]);
  assert.equal(count(()=>v.found(who)),L.visitorFounding[1]);
  // The visitor is not forgotten while forgetting them would hand the allowance back.
  now+=30*60000;v.trim();
  assert.ok(v.seen.has(who));
  assert.equal(count(()=>v.report(who)),3,'one more every ten minutes');
  now+=2*86400000;
  assert.equal(count(()=>v.found(who)),1,'one more clubhouse every two days');
  assert.equal(count(()=>v.report(who)),L.visitorReports[1],'never more than the allowance, however long they wait');
  // The whole server has a ceiling too, for a flood from many addresses.
  const flood=new Visitors({now:()=>now});
  let taken=0;
  for(let i=0;i<4000;i++)if(flood.report('198.51.'+(i>>8)+'.'+(i&255)))taken++;
  assert.equal(taken,L.reports[1]);
  // A visitor turned away by that ceiling keeps their own allowance for later.
  const late=flood.entry('203.0.113.200');
  assert.equal(flood.report('203.0.113.200'),false);
  assert.equal(late.reports.ready(L.visitorReports[1]),true);
  // On a single PC there is no visitor to tell apart: only the ceiling applies.
  const home=new Visitors({now:()=>now});
  assert.equal(count(()=>home.found('127.0.0.1')),L.founding[1]);
});
