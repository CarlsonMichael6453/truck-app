// Room ownership and moderation. Real sockets against a real listener, as in
// network.test.mjs. Each case here failed on 0.9.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {start} from '../server/start.mjs';
import {admin} from '../server/admin.mjs';
import {openStore} from '../server/store.mjs';
import {MAX_CREW,REPORTS,SIGNALS} from '../shared/catalog.mjs';
import {isCode} from '../shared/wire.mjs';
import {peer} from './peer.mjs';

// Removed when the process ends, after every server using it has closed.
const folder=()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sy-data-'));
  process.on('exit',()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
};
async function room(t,count,options={}){
  const s=await start(options);t.after(()=>s.close());
  const host=await peer(s);host.enter();
  host.me=await host.next('entered');host.room=await host.next('room');
  const guests=[];
  for(let i=1;i<count;i++){
    const g=await peer(s);g.enter('join',host.room.code,{alias:20+i});
    g.me=await g.next('entered');guests.push(g);
  }
  const all=[host,...guests];
  for(const p of all){p.room=await p.next('room',r=>r.crew.length===count);p.clear()}
  return {s,host,guests,all,code:host.room.code,live:()=>[...s.club.rooms][0]};
}
const tagOf=(viewer,other)=>viewer.room.crew.find(o=>o.id===other.me.id).tag;

test('a guest who blocks the host leaves the meet; the host never loses sight of a seat',async t=>{
  const {s,host,guests,code,live}=await room(t,MAX_CREW);
  const [b,c]=guests;
  b.send({type:'privacy',blocks:[tagOf(b,host)],mutes:[]});
  assert.equal((await b.next('ended')).reason,'left');
  const seen=await host.next('room',r=>r.crew.length===MAX_CREW-1);
  assert.equal(live().members.size,MAX_CREW-1,'the seat is really free, not hidden');
  assert.ok(seen.crew.every(o=>o.id!==b.me.id));
  assert.equal(seen.code,code,'the guest chose to go; the invite stands');
  // The freed seat can be taken, and the host sees who takes it.
  const next=await peer(s);next.enter('join',code);await next.next('entered');
  assert.equal((await host.next('room',r=>r.crew.length===MAX_CREW)).crew.filter(o=>o.online).length,MAX_CREW);
  // Carrying a block against the host, the same device cannot come back in.
  next.send({type:'leave'});await next.next('ended');
  const again=await peer(s,b.keys);again.enter('join',code,{blocks:[tagOf(b,host)]});
  assert.equal((await again.next('error')).reason,'unavailable');
  // Everyone still present can be managed.
  host.clear();host.send({type:'kick',id:c.me.id});
  assert.equal((await c.next('ended')).reason,'removed');
});
test('removing a guest retires the invite, so a fresh profile with the old code stays out',async t=>{
  const {s,host,guests,code,live}=await room(t,3);
  const [b,c]=guests;
  host.send({type:'kick',id:b.me.id});
  assert.equal((await b.next('ended')).reason,'removed');
  const after=await host.next('room',r=>r.crew.length===2);
  assert.ok(isCode(after.code)&&after.code!==code);
  assert.equal((await c.next('room',r=>r.crew.length===2)).code,'','guests never see the code');
  const fresh=await peer(s);fresh.enter('join',code);
  assert.equal((await fresh.next('error')).reason,'unavailable');
  const same=await peer(s,b.keys);same.enter('join',after.code);
  assert.equal((await same.next('error')).reason,'unavailable','the removed device is refused even with the new code');
  fresh.enter('join',after.code);await fresh.next('entered');
  assert.equal(live().members.size,3);
  // A host block does the same three things: remove, ban, new invite.
  const hr=await host.next('room',r=>r.crew.length===3);
  host.send({type:'privacy',blocks:[hr.crew.find(o=>o.id===c.me.id).tag],mutes:[]});
  assert.equal((await c.next('ended')).reason,'removed');
  const last=await host.next('room',r=>r.crew.length===2&&r.code!==after.code);
  assert.equal(live().banned.size,2);
  const back=await peer(s,c.keys);back.enter('join',last.code);
  assert.equal((await back.next('error')).reason,'unavailable');
});
test('when the host changes, anyone the new host has blocked or been blocked by cannot stay hidden in the room',async t=>{
  const {host,guests,live}=await room(t,4);
  const [b,c,d]=guests;
  // Guests may block each other and both stay: that is the designed filter.
  c.send({type:'privacy',blocks:[tagOf(c,b)],mutes:[]});
  await b.next('room',r=>r.crew.length===3);
  assert.equal(live().members.size,4);
  // Handing the meet to b makes b the host c has blocked. c leaves.
  host.send({type:'transfer',id:b.me.id});
  assert.equal((await c.next('ended')).reason,'left');
  const view=await b.next('room',r=>r.host===true);
  assert.equal(view.crew.length,3);assert.equal(live().members.size,3);
  assert.deepEqual(view.crew.map(o=>o.id).sort(),[host.me.id,b.me.id,d.me.id].sort());
});
test('automatic hand-over prefers a connected driver nobody has blocked',async t=>{
  const {host,guests,live}=await room(t,4,{graceMs:400,hostGraceMs:120});
  const [b,c,d]=guests;
  c.send({type:'privacy',blocks:[tagOf(c,b)],mutes:[]});
  await b.next('room',r=>r.crew.length===3);
  host.ws.terminate();
  // b is next by seat but would unseat c. d clashes with nobody.
  const promoted=await d.next('room',r=>r.host===true,2000);
  assert.equal(live().host,d.me.id);
  assert.equal(live().members.size,4,'the dropped host keeps a seat through its grace');
  assert.equal(promoted.crew.length,4);
  await d.next('room',r=>r.crew.length===3,2000);
  assert.equal(live().members.size,3);
});
test('a report is kept on disk with stable device handles and what the subject was doing',async t=>{
  const dataDir=folder(t);
  const {s,host,guests,live}=await room(t,3,{dataDir});
  const [b,c]=guests;
  for(const i of [11,11,2])b.send({type:'signal',index:i});
  await c.next('signal',m=>m.index===2);
  c.send({type:'report',id:b.me.id,reason:1});
  const receipt=await c.next('receipt');
  assert.equal(receipt.kept,true);
  let [saved]=s.store.reports.list();
  assert.equal(saved.receipt,receipt.receipt);assert.equal(saved.reason,REPORTS[1]);assert.equal(saved.status,'open');
  const member=id=>live().members.get(id);
  assert.equal(saved.subject.device,s.store.handle(member(b.me.id).key));
  assert.equal(saved.reporter.device,s.store.handle(member(c.me.id).key));
  assert.equal(saved.subject.seat,2);assert.equal(saved.subject.present,true);
  assert.deepEqual(saved.context.signals.map(q=>q.signal),[SIGNALS[11],SIGNALS[11],SIGNALS[2]]);
  assert.equal(saved.context.drivers,3);
  // Nothing that identifies a person or a place: no key, ticket, invite or address.
  const text=fs.readFileSync(path.join(dataDir,'reports.jsonl'),'utf8');
  for(const secret of [member(b.me.id).key,b.me.ticket,host.room.code,'127.0.0.1',b.me.id])assert.ok(!text.includes(secret));
  // Asking twice is one report, and it does not cost a second line.
  c.send({type:'report',id:b.me.id,reason:1});
  assert.equal((await c.next('receipt')).receipt,receipt.receipt);
  assert.equal(s.store.reports.list().length,1);
  // Someone who misbehaves and leaves at once can still be reported.
  b.send({type:'leave'});await b.next('ended');
  host.send({type:'report',id:b.me.id,reason:0});
  const late=await host.next('receipt');
  assert.equal(s.store.reports.list()[0].subject.present,false);
  assert.equal(s.store.reports.list()[0].subject.device,saved.subject.device,'same device handle after leaving');
  // The record outlives the room and the process.
  host.send({type:'close'});await c.next('ended');
  await s.close();
  const reopened=openStore(dataDir);
  assert.deepEqual(reopened.reports.list().map(r=>r.receipt).sort(),[receipt.receipt,late.receipt].sort());
  // The operator can read and close it from the command line.
  const lines=[];
  await admin(['reports','--data',dataDir],{out:x=>lines.push(x)});
  assert.match(lines.join('\n'),new RegExp(receipt.receipt));assert.match(lines.join('\n'),/Honk \(\d+ s ago\)/);
  await admin(['resolve',receipt.receipt,'spoke','to','the','host','--data',dataDir],{out:()=>{}});
  assert.deepEqual(openStore(dataDir).reports.list().map(r=>r.receipt),[late.receipt]);
  assert.equal(openStore(dataDir).reports.list({all:true}).find(r=>r.receipt===receipt.receipt).note,'spoke to the host');
});
test('without a data folder a report still gets a receipt and says it is not kept',async t=>{
  const {s,host,guests}=await room(t,2);
  guests[0].send({type:'report',id:host.me.id,reason:3});
  const receipt=await guests[0].next('receipt');
  assert.equal(receipt.kept,false);assert.equal(s.club.reports.length,1);
  assert.equal(s.store.reports.list()[0].receipt,receipt.receipt);
});
test('a data folder that fails never takes the meets down: the report is refused honestly and play goes on',async t=>{
  const dataDir=folder(t);
  const {s,host,guests}=await room(t,2,{dataDir});
  const quiet=console.error,logged=[];
  console.error=(...args)=>logged.push(args.join(' '));
  t.after(()=>{console.error=quiet});
  // The disk goes away underneath the running server.
  fs.rmSync(dataDir,{recursive:true,force:true});
  guests[0].send({type:'report',id:host.me.id,reason:0});
  const receipt=await guests[0].next('receipt');
  assert.equal(receipt.kept,false,'the driver is not told it was kept');
  assert.match(s.store.fault,/save a report/);
  assert.equal(logged.length,1,'said once, not on every write');
  assert.match(logged[0],/Meets continue/);
  s.club.service();
  host.send({type:'scene',time:2,weather:1});
  assert.equal((await guests[0].next('room',r=>r.weather===1)).time,2,'the meet carries on');
  assert.equal(s.club.admin({op:'status'}).fault,s.store.fault,'and the operator can see why');
  await s.close();
});
test('an operator can refuse a reported device: it is removed at once and cannot return',async t=>{
  const dataDir=folder(t);
  const {s,host,guests,code,live}=await room(t,3,{dataDir});
  const [b,c]=guests;
  c.send({type:'report',id:b.me.id,reason:2});await c.next('receipt');
  const device=s.store.reports.list()[0].subject.device;
  // The command line hands the change to the running server.
  // The server looks at its request folder every five seconds; do it now.
  s.club.service();
  const done=admin(['deny',device,'--days','7','--reason','test','--data',dataDir],{out:()=>{},wait:4000});
  const pump=setInterval(()=>s.club.service(),40);
  t.after(()=>clearInterval(pump));
  await done;clearInterval(pump);
  assert.equal((await b.next('ended')).reason,'suspended');
  assert.equal(live().members.size,2);
  // They still know the invite and a new device identity is free, so it is replaced.
  assert.notEqual((await host.next('room',r=>r.crew.length===2&&r.code!==code)).code,'');
  const fresh=await peer(s);fresh.enter('join',code);
  assert.equal((await fresh.next('error')).reason,'unavailable');
  const again=await peer(s,b.keys);again.enter('join',live().code);
  assert.equal((await again.next('error')).reason,'suspended');
  const hosting=await peer(s,b.keys);hosting.enter();
  assert.equal((await hosting.next('error')).reason,'suspended');
  // Lifting it works the same way, and survives a restart either way.
  assert.equal(openStore(dataDir).deny.has(device),true);
  await s.close();
  await admin(['allow',device,'--data',dataDir],{out:()=>{}});
  assert.equal(openStore(dataDir).deny.has(device),false);
});
test('the host can keep a meet open past its limit and everyone is warned before it closes',async t=>{
  const {s,host,guests,live}=await room(t,2,{roomMs:660000});
  const r=live(),now=Date.now();
  s.club.pulse(r,now+61000);
  const warned=await guests[0].next('notice');
  assert.equal(warned.code,'closing');assert.equal(warned.minutes,10);assert.match(warned.message,/closes in 10 minutes/);
  assert.match((await host.next('notice')).message,/Extend it from Crew/);
  guests[0].send({type:'extend'});assert.equal((await guests[0].next('error')).reason,'host');
  const until=r.until;
  host.send({type:'extend'});
  assert.ok((await guests[0].next('room',m=>m.until>until)).until>=now+660000-50);
  s.club.pulse(r,r.until-590000);
  assert.equal((await guests[0].next('notice')).minutes,10,'warned again for the new closing time');
  s.club.pulse(r,r.until-45000);
  assert.equal((await guests[0].next('notice',m=>m.minutes===1)).minutes,1);
});
test('a fault in one meet or one message ends only that meet or that connection',async t=>{
  const quiet=console.error,logged=[];
  console.error=(...args)=>logged.push(args.join(' '));
  t.after(()=>{console.error=quiet});
  const {s,host,guests}=await room(t,2);
  const other=await peer(s);other.enter();await other.next('entered');
  const [bad,good]=[...s.club.rooms];
  // Corrupt one room's state so that stepping it throws.
  host.send({type:'zone',zone:'road'});await host.next('room',r=>r.crew[0].zone==='road');
  [...bad.members.values()][0].tune=null;
  assert.equal((await guests[0].next('ended')).reason,'fault');
  assert.equal((await host.next('ended')).reason,'fault');
  assert.equal(s.club.rooms.size,1);assert.ok(s.club.rooms.has(good));
  assert.equal(s.club.accounts.size,1);assert.equal(s.club.tickets.size,1);
  other.send({type:'scene',time:3,weather:0});
  assert.equal((await other.next('room',r=>r.time===3)).host,true,'the other meet never noticed');
  // A handler that throws costs that driver the connection, not the server.
  const action=s.club.action;
  s.club.action=()=>{throw Error('injected')};
  const closed=new Promise(resolve=>other.ws.once('close',code=>resolve(code)));
  other.send({type:'lights',on:false});
  assert.equal(await closed,1011);
  s.club.action=action;
  assert.equal(s.club.stats.faults,2);assert.match(s.club.lastFault,/injected/);
  assert.equal(s.club.admin({op:'status'}).faults,2);
  assert.equal(logged.length,2);
  const fresh=await peer(s);fresh.enter();await fresh.next('entered');
  assert.equal(s.club.rooms.size,2,'and the server is still taking new meets');
});
// ---- found by the independent review of this branch ----------------------
test('reports are counted per visitor, so one visitor with many identities cannot switch reporting off for everyone',async t=>{
  const dataDir=folder(t);
  const from=address=>({headers:{'x-real-ip':address}});
  const s=await start({dataDir,visitorHeader:'x-real-ip'});t.after(()=>s.close());
  const meet=async(address,count)=>{
    const crew=[];
    for(let i=0;i<count;i++){
      const p=await peer(s,null,null,from(address));
      p.enter(i?'join':'host',i?crew[0].room.code:'',{alias:30+i});
      p.me=await p.next('entered');p.room=await p.next('room');crew.push(p);
    }
    return crew;
  };
  const report=async(p,id,reason)=>{
    p.clear();p.send({type:'report',id,reason});
    const m=await p.first(['receipt','error']);
    return m.type==='receipt'?'kept':m.reason;
  };
  // One address, five device identities, reporting for every reason there is.
  const flood=await meet('198.51.100.7',5);
  const outcome=[];
  for(const p of flood.slice(1))for(let reason=0;reason<3;reason++)outcome.push(await report(p,flood[0].me.id,reason));
  // Each identity has its own small allowance (two, then 'slow'). Before,
  // nothing counted the visitor: forty reports from fresh identities used up
  // the whole server's budget, and nobody else's report was taken.
  assert.deepEqual(outcome,['kept','kept','slow','kept','kept','slow','kept','kept','slow','limit','limit','limit']);
  assert.equal(s.store.reports.list().length,6);
  // A refusal for the visitor costs the driver nothing of their own.
  const last=[...s.club.accounts.values()].find(p=>p.id===flood[4].me.id);
  assert.equal(last.limit.report.ready(2),true);
  // Another household reports as normal, and is on file.
  const honest=await meet('203.0.113.9',2);
  assert.equal(await report(honest[1],honest[0].me.id,1),'kept');
  const kept=s.store.reports.list();
  assert.equal(kept.length,7);assert.equal(kept[0].reason,REPORTS[1]);
  // The new 'limit' answer is worded truthfully by this client, and an older one falls back to its general message.
  const {messages}=await import('../client/room.mjs');
  assert.match(messages.limit,/later/);
});
test('a dropped driver who is turned away somewhere else keeps the seat they had',async t=>{
  const {s,host,guests,code}=await room(t,2);
  const [b]=guests;
  const other=await peer(s);other.enter();
  const there=await other.next('room');
  other.send({type:'lock',on:true});await other.next('room',r=>r.locked);
  b.ws.terminate();
  await host.next('room',r=>r.crew.some(o=>o.id===b.me.id&&!o.online));
  // Before: asking to join anywhere else gave the old seat away first, even when the answer was no.
  const b2=await peer(s,b.keys);
  b2.enter('join',there.code);
  assert.equal((await b2.next('error')).reason,'unavailable');
  assert.equal([...s.club.rooms].find(r=>r.code===code).members.size,2,'still seated');
  b2.enter('join',code);
  const back=await b2.next('entered');
  assert.equal(back.resumed,true);assert.equal(back.id,b.me.id);assert.equal(back.slot,b.me.slot);
  // Accepted somewhere else, the old seat is given up as before.
  b2.ws.terminate();
  await host.next('room',r=>r.crew.some(o=>o.id===b.me.id&&!o.online));
  other.send({type:'lock',on:false});await other.next('room',r=>!r.locked);
  const b3=await peer(s,b.keys);
  b3.enter('join',there.code);
  assert.equal((await b3.next('entered')).resumed,false);
  assert.equal((await host.next('room',r=>r.crew.length===1)).crew[0].id,host.me.id);
  // A new meet of their own counts as somewhere else too.
  b3.ws.terminate();
  await other.next('room',r=>r.crew.some(o=>!o.online));
  const b4=await peer(s,b.keys);b4.enter();
  await b4.next('entered');
  assert.equal((await other.next('room',r=>r.crew.length===1)).crew.length,1);
  assert.equal(s.club.accounts.size,3);
});
