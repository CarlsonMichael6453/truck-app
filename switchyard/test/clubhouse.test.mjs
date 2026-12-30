// Permanent crew clubhouses: the roster rules, and a clubhouse living on an
// operator data folder across meets and restarts.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as club from '../shared/clubhouse.mjs';
import {factory,fleet,MAX_CREW} from '../shared/catalog.mjs';
import {isCode} from '../shared/wire.mjs';
import {start} from '../server/start.mjs';
import {admin} from '../server/admin.mjs';
import {peer} from './peer.mjs';

const key=n=>String(n).padStart(43,'k');
const house=(members=1)=>{
  const h=club.newHouse({id:'c0123456789',code:'ABCDEFGH2345',key:key(0),alias:5,build:factory(),now:1000,seed:77});
  for(let i=1;i<members;i++)club.enrol(h,key(i),{alias:i,build:factory(fleet[i%15].id),now:1000+i});
  return h;
};
test('roster rules: who may enter, who may manage, and what happens when the founder goes',()=>{
  const h=house(4);
  assert.equal(club.memberOf(h,key(0)).role,'founder');assert.equal(h.members.length,4);
  assert.equal(club.admit(h,key(2)),'member');assert.equal(club.admit(h,key(9)),'enrol');
  h.open=false;
  assert.equal(club.admit(h,key(9)),'closed');assert.equal(club.admit(h,key(2)),'member','members are never locked out');
  h.open=true;
  // Only the founder names keepers; keepers manage the roster but not each other.
  assert.equal(club.setKeeper(h,key(1),key(2),true),false);
  assert.equal(club.setKeeper(h,key(0),key(1),true),true);
  assert.equal(club.setKeeper(h,key(0),key(0),true),false);
  for(const op of ['open','renew','drop','rename'])assert.deepEqual([0,1,2,9].map(i=>club.can(h,key(i),op)),[true,true,false,false],op);
  for(const op of ['keeper','hand','retire'])assert.deepEqual([0,1,2].map(i=>club.can(h,key(i),op)),[true,false,false],op);
  assert.equal(club.drop(h,key(2),key(3)),false,'a member cannot remove anyone');
  assert.equal(club.drop(h,key(1),key(0)),false,'a keeper cannot remove the founder');
  assert.equal(club.drop(h,key(1),key(1)),false);
  assert.equal(club.drop(h,key(1),key(3)),true);
  assert.equal(club.admit(h,key(3)),'banned','removed for good');assert.equal(h.members.length,3);
  // The founder leaving passes the house on: a keeper first.
  assert.equal(club.leave(h,key(0)),true);
  assert.equal(club.memberOf(h,key(1)).role,'founder');
  assert.equal(club.hand(h,key(1),key(2)),true);
  assert.deepEqual(h.members.map(m=>m.role),['keeper','founder']);
  // A full house takes nobody new.
  const big=house(club.CLUB.members);
  assert.equal(club.admit(big,key(99)),'full');
  // A crew name is two fixed words, never typed text.
  assert.match(club.crewName(h.seed),/^[A-Z][a-z]+ [A-Z][a-z]+ Crew$/);
});
test('a stored clubhouse is revalidated on load and a member sees only what they should',()=>{
  const h=house(3);
  const messy={...h,extra:'x',members:[...h.members,{key:'short',role:'founder',build:factory()},{...h.members[1]},
    {key:key(7),role:'admin',build:factory()},{key:key(8),role:'member',build:{...factory(),paint:'javascript:1'},alias:999}]};
  const clean=club.cleanHouse(JSON.parse(JSON.stringify(messy)));
  assert.deepEqual(clean.members.map(m=>m.key),[key(0),key(1),key(2)]);
  assert.ok(!('extra' in clean));
  for(const bad of [null,[],{},{...h,id:'../../etc'},{...h,code:'short'},{...h,members:'none'}])assert.equal(club.cleanHouse(bad),null);
  assert.deepEqual(club.cleanHouse({...h,members:[]}).members,[],'an unclaimed house is allowed');
  // Two founders in a damaged file: one is kept.
  const two=club.cleanHouse({...h,members:h.members.map(m=>({...m,role:'founder'}))});
  assert.equal(two.members.filter(m=>m.role==='founder').length,1);
  const tagOf=k=>'tag-'+k.slice(-2);
  const mine=club.houseView(h,key(0),{tagOf});
  assert.equal(mine.code,h.code);assert.equal(mine.role,'founder');assert.equal(mine.members[0].tag,'');
  const theirs=club.houseView(h,key(2),{tagOf,hidden:m=>m.key===key(1),here:k=>k===key(0)?'room-id':''});
  assert.equal(theirs.code,'','only those who look after the house hold its code');
  assert.deepEqual(theirs.members.map(m=>m.tag),['tag-k0','']);
  assert.equal(theirs.members[0].id,'room-id');
  assert.ok(!JSON.stringify(theirs).includes(key(0)),'device keys never leave the authority');
});
// Removed when the process ends, after every server using it has closed.
const folder=()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sy-club-'));
  process.on('exit',()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
};
const enter=async(s,code,keys,extras)=>{
  const p=await peer(s,keys);p.enter(code?'join':'host',code??'',extras);
  p.me=await p.next('entered');p.room=await p.next('room');
  return p;
};
test('a clubhouse outlives the meet and the server, and its code keeps working for wire v3 clients',async t=>{
  const dataDir=folder(t);
  // `open` makes sure every server this test starts is closed, pass or fail.
  const open=async()=>{const server=await start({dataDir});t.after(()=>server.close());return server};
  let s=await open();
  const a=await enter(s),b=await enter(s,a.room.code),c=await enter(s,a.room.code);
  b.send({type:'club',op:'found'});assert.equal((await b.next('error')).reason,'host');
  a.send({type:'club',op:'found'});
  const founded=await a.next('room',r=>!!r.club);
  const code=founded.club.code,id=founded.club.id;
  assert.ok(isCode(code)&&code!==founded.code,'a separate permanent code');
  assert.equal(founded.club.role,'founder');assert.equal(founded.club.size,1);
  assert.match(founded.club.name,/ Crew$/);
  // Nobody is put on a permanent roster without choosing to be.
  const seenByB=await b.next('room',r=>!!r.club);
  assert.equal(seenByB.club.role,'');assert.equal(seenByB.club.code,'');
  b.send({type:'club',op:'join'});
  assert.equal((await b.next('room',r=>r.club?.role==='member')).club.size,2);
  // c stays a guest of this evening only.
  a.send({type:'close'});await c.next('ended');
  assert.equal(s.club.rooms.size,0);
  await s.close();
  // A new process, days later. The code still opens the clubhouse.
  s=await open();
  const b2=await enter(s,code,b.keys);
  assert.equal(b2.room.host,true,'first one in hosts tonight');
  assert.equal(b2.room.club.id,id);assert.equal(b2.room.club.role,'member');assert.equal(b2.room.club.size,2);
  assert.equal(b2.room.club.members.find(m=>m.role==='founder').id,'','the founder is on the wall but not here');
  const a2=await enter(s,code,a.keys,{build:{...factory(),paint:'#123abc'}});
  assert.equal(a2.me.slot,1);assert.equal(a2.room.club.role,'founder');assert.equal(a2.room.club.code,code);
  assert.equal(s.club.rooms.size,1,'same live meet');
  // A stranger with the code enrols while the crew is open, and not once it is closed.
  const d=await enter(s,code);
  assert.equal(d.room.club.role,'member');
  a2.send({type:'club',op:'open',on:false});
  await d.next('room',r=>r.club.open===false);
  const e=await peer(s);e.enter('join',code);
  assert.equal((await e.next('error')).reason,'unavailable');
  // Locking tonight's meet stops guests, never members.
  b2.send({type:'lock',on:true});await a2.next('room',r=>r.locked);
  d.send({type:'leave'});await d.next('ended');
  const d2=await enter(s,code,d.keys);
  assert.equal(d2.room.club.role,'member');
  // Renewing retires the old code everywhere.
  a2.clear();a2.send({type:'club',op:'renew'});
  const renewed=(await a2.next('room',r=>r.club.code!==code)).club.code;
  const late=await peer(s,c.keys);late.enter('join',code);
  assert.equal((await late.next('error')).reason,'unavailable');
  // The founder removes a member: out of the meet now, and off the roster.
  const tag=(await a2.next('room')).club.members.find(m=>m.id===d2.me.id)?.tag??a2.backlog.at(-1);
  a2.send({type:'club',op:'drop',tag});
  assert.equal((await d2.next('ended')).reason,'removed');
  const back=await peer(s,d.keys);back.enter('join',renewed);
  assert.equal((await back.next('error')).reason,'unavailable');
  await s.close();
  // What is on disk: no invite for tonight, no ticket, and the builds are valid.
  const saved=JSON.parse(fs.readFileSync(path.join(dataDir,'clubhouses.json'),'utf8')).houses[0];
  assert.equal(saved.id,id);assert.equal(saved.code,renewed);assert.equal(saved.members.length,2);
  assert.equal(saved.members.find(m=>m.role==='founder').build.paint,'#123abc','the wall shows what each member last brought');
  assert.deepEqual(Object.keys(saved.members[0]).sort(),['alias','blocks','build','joined','key','role','seen']);
});
test('an operator can hand a crew a clubhouse today, with no new client screens',async t=>{
  const dataDir=folder(t);
  const said=[];
  await admin(['club-new','--data',dataDir],{out:x=>said.push(x)});
  const code=said.join('\n').match(/([2-9A-Z]{4})-([2-9A-Z]{4})-([2-9A-Z]{4})/).slice(1).join('');
  const s=await start({dataDir});t.after(()=>s.close());
  // A wire v3 client simply types the code under Join.
  const first=await enter(s,code);
  assert.equal(first.room.club.role,'founder','whoever opens it first founds it');
  assert.equal(first.room.host,true);
  const second=await enter(s,code);
  assert.equal(second.room.club.role,'member');
  // The meet behaves like any other: garage edits, signals, removal.
  second.send({type:'signal',index:1});await first.next('signal');
  const list=[];
  await admin(['clubs','--data',dataDir,'--json'],{out:x=>list.push(x)});
  assert.equal(JSON.parse(list[0]).length,1);
  // Without a data folder there is nowhere to keep one, and the server says so.
  const plain=await start();t.after(()=>plain.close());
  const host=await enter(plain);
  host.send({type:'club',op:'found'});
  assert.equal((await host.next('error')).reason,'unavailable');
});
test('clubhouse limits: seats per meet, houses per founder, and a member cannot remove a keeper',async t=>{
  const dataDir=folder(t);
  const s=await start({dataDir});t.after(()=>s.close());
  const a=await enter(s);
  a.send({type:'club',op:'found'});
  const code=(await a.next('room',r=>!!r.club)).club.code;
  const crew=[a];
  for(let i=1;i<MAX_CREW;i++)crew.push(await enter(s,code));
  const full=await peer(s);full.enter('join',code);
  assert.equal((await full.next('error')).reason,'unavailable','six seats a night, however many members');
  assert.equal(s.club.houses.get([...s.club.houses.keys()][0]).members.length,MAX_CREW);
  // The founder makes the second driver a keeper, then hands them tonight's meet.
  const view=await a.next('room',r=>r.club.size===MAX_CREW);
  const keeper=view.club.members.find(m=>m.id===crew[1].me.id);
  a.send({type:'club',op:'keeper',tag:keeper.tag,on:true});
  await crew[1].next('room',r=>r.club.role==='keeper');
  a.send({type:'transfer',id:crew[2].me.id});
  await crew[2].next('room',r=>r.host===true);
  // Tonight's host is an ordinary member: they cannot remove the keeper or the founder.
  for(const target of [crew[1],a]){
    crew[2].send({type:'kick',id:target.me.id});
    assert.equal((await crew[2].next('error')).reason,'host');
  }
  crew[2].send({type:'kick',id:crew[3].me.id});
  assert.equal((await crew[3].next('ended')).reason,'removed');
  // A founder can hold only so many houses.
  for(const p of crew.slice(1))if(p!==crew[3]){p.send({type:'leave'});await p.next('ended')}
  a.send({type:'close'});await a.next('ended');
  let last='';
  for(let i=1;i<=club.CLUB.perFounder;i++){
    const again=await enter(s,null,a.keys);
    again.send({type:'club',op:'found'});
    last=i<club.CLUB.perFounder?(await again.next('room',r=>!!r.club)).club.id:(await again.next('error')).reason;
    again.send({type:'close'});await again.next('ended');
  }
  assert.equal(last,'unavailable');
  assert.equal(s.club.houses.size,club.CLUB.perFounder);
});
test('in a clubhouse a block never removes someone who looks after it, and applies to members who are away',async t=>{
  const dataDir=folder(t);
  const s=await start({dataDir});t.after(()=>s.close());
  const founder=await enter(s);
  founder.send({type:'club',op:'found'});
  const code=(await founder.next('room',r=>!!r.club)).club.code;
  const member=await enter(s,code),third=await enter(s,code);
  // The founder hands tonight's meet to an ordinary member.
  founder.send({type:'transfer',id:member.me.id});
  const hosting=await member.next('room',r=>r.host===true&&r.crew.length===3);
  // That member blocks the founder. The founder stays; the blocker steps out.
  member.send({type:'privacy',blocks:[hosting.crew.find(o=>o.id===founder.me.id).tag],mutes:[]});
  assert.equal((await member.next('ended')).reason,'left');
  const after=await founder.next('room',r=>r.crew.length===2&&r.host===true);
  assert.equal(after.club.role,'founder','and the house is back in the founder’s hands tonight');
  assert.equal(s.club.houses.get(after.club.id).members.length,3,'still on the roster');
  // Away from the meet, the two no longer see each other on the crew wall.
  assert.equal(after.club.members.length,2,'the founder is not shown the member who blocked them');
  assert.equal((await third.next('room',r=>r.crew.length===2)).club.members.length,3,'everyone else still is');
  // The founder removes whoever is hosting: the meet gets a new host.
  founder.send({type:'transfer',id:third.me.id});
  await third.next('room',r=>r.host===true);
  const wall=(await founder.next('room',r=>r.host===false)).club.members;
  founder.send({type:'club',op:'drop',tag:wall.find(m=>m.id===third.me.id).tag});
  assert.equal((await third.next('ended')).reason,'removed');
  const alone=await founder.next('room',r=>r.crew.length===1);
  assert.equal(alone.host,true);assert.equal([...s.club.rooms][0].host,founder.me.id);
});
