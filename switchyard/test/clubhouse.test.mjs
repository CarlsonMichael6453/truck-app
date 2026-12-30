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
import {RETENTION,openStore} from '../server/store.mjs';
import {peer} from './peer.mjs';

const key=n=>String(n).padStart(43,'k');
const house=(members=1)=>{
  const h=club.newHouse({id:'c0123456789',code:'ABCDEFGH2345',door:'HGFEDCBA5432',key:key(0),alias:5,build:factory(),now:1000,seed:77});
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
  // Handing the house on never makes more keepers than there are places.
  const crowded=house(7);
  for(let i=1;i<=club.CLUB.keepers;i++)assert.equal(club.setKeeper(crowded,key(0),key(i),true),true);
  assert.equal(club.setKeeper(crowded,key(0),key(5),true),false,'four keepers at most');
  assert.equal(club.hand(crowded,key(0),key(6)),true);
  assert.equal(club.memberOf(crowded,key(0)).role,'member','no place left, so the old founder is a member');
  assert.equal(crowded.members.filter(m=>m.role==='keeper').length,club.CLUB.keepers);
  assert.equal(club.hand(crowded,key(6),key(1)),true);
  assert.equal(club.memberOf(crowded,key(6)).role,'keeper','a keeper who becomes founder leaves a place behind');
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
  assert.equal(mine.code,h.code);assert.equal(mine.door,h.door);assert.equal(mine.role,'founder');assert.equal(mine.members[0].tag,'');
  assert.equal(mine.size,3);assert.ok(mine.members.every(m=>m.alias!==null&&m.build),'someone away is shown with the truck they left with');
  const theirs=club.houseView(h,key(2),{tagOf,hidden:m=>m.key===key(1),here:k=>k===key(0)?'room-id':'',sealed:true});
  assert.equal(theirs.code,'','only those who look after the house hold its invite');
  assert.equal(theirs.door,h.door,'every member holds the door');assert.equal(theirs.sealed,true);
  assert.deepEqual(theirs.members.map(m=>m.tag),['tag-k0','']);
  // Someone who is here is drawn from the meet's roster: the wall names them and nothing more.
  assert.equal(theirs.members[0].id,'room-id');assert.equal(theirs.members[0].build,null);assert.equal(theirs.members[0].alias,null);
  assert.ok(theirs.members[1].build&&theirs.members[1].alias!==null);
  assert.equal(theirs.size,2,'a member is told the size of the wall they can see, not that someone is hidden from them');
  assert.equal(club.houseView(h,key(0),{tagOf,hidden:m=>m.key===key(1)}).size,3,'those who look after the house are told the real size');
  assert.ok(!JSON.stringify(theirs).includes(key(0)),'device keys never leave the authority');
  const guest=club.houseView(h,key(9),{tagOf});
  assert.equal(guest.role,'');assert.equal(guest.code,'');assert.equal(guest.door,'','a guest of one evening is handed neither code');
  assert.deepEqual(guest.members,[],'nor the list of who belongs');assert.equal(guest.size,3);
  // A record from before doors, or with a door that repeats the invite, is given a new one on load.
  assert.equal(club.cleanHouse(JSON.parse(JSON.stringify(h))).door,h.door);
  for(const door of [undefined,'short',h.code])assert.equal(club.cleanHouse({...h,door}).door,'');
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
// Someone who should not get in: the reason they are given.
const refused=async(s,code,keys,extras)=>{
  const p=await peer(s,keys);p.enter('join',code,extras);
  const reason=(await p.next('error')).reason;
  p.ws.close();
  return reason;
};
// A new clubhouse with its founder in it: the server, the founder and the
// crew wall the founder was sent.
const founded=async(t,options={})=>{
  const s=await start({dataDir:folder(),...options});t.after(()=>s.close());
  const founder=await enter(s);
  founder.send({type:'club',op:'found'});
  const wall=await founder.next('club');
  return {s,founder,wall,code:wall.code,door:wall.door,house:()=>s.club.houses.get(wall.id)};
};
const leave=async p=>{p.send({type:'leave'});await p.next('ended')};
test('a clubhouse outlives the meet and the server, and its codes keep working for wire v3 clients',async t=>{
  const dataDir=folder(t);
  // `open` makes sure every server this test starts is closed, pass or fail.
  const open=async()=>{const server=await start({dataDir});t.after(()=>server.close());return server};
  let s=await open();
  const a=await enter(s),b=await enter(s,a.room.code),c=await enter(s,a.room.code);
  b.send({type:'club',op:'found'});assert.equal((await b.next('error')).reason,'host');
  a.send({type:'club',op:'found'});
  const made=await a.next('club');
  const {code,door,id}=made;
  assert.ok(isCode(code)&&isCode(door)&&new Set([code,door,a.room.code]).size===3,'an invite and a door, both separate from tonight’s code');
  assert.equal(made.role,'founder');assert.equal(made.size,1);assert.equal(made.sealed,false);
  assert.match(made.name,/ Crew$/);
  // Nobody is put on a permanent roster without choosing to be.
  const seenByB=await b.next('club');
  assert.equal(seenByB.role,'');assert.equal(seenByB.code,'');assert.equal(seenByB.door,'');
  assert.deepEqual(seenByB.members,[]);assert.equal(seenByB.size,1);
  b.send({type:'club',op:'join'});
  const joined=await b.next('club',m=>m.role==='member');
  assert.equal(joined.size,2);assert.equal(joined.door,door);assert.equal(joined.code,'');
  // The roster no longer rides on every room message.
  assert.ok(!('club' in a.room)&&!('club' in (await a.next('room'))));
  // c stays a guest of this evening only.
  a.send({type:'close'});await c.next('ended');
  assert.equal(s.club.rooms.size,0);
  await s.close();
  // A new process, days later. A member comes back by the door.
  s=await open();
  const b2=await enter(s,door,b.keys);
  assert.equal(b2.room.host,true,'first one in hosts tonight');
  const wall=await b2.next('club');
  assert.equal(wall.id,id);assert.equal(wall.role,'member');assert.equal(wall.size,2);
  assert.equal(wall.members.find(m=>m.role==='founder').id,'','the founder is on the wall but not here');
  const a2=await enter(s,code,a.keys,{build:{...factory(),paint:'#123abc'}});
  assert.equal(a2.me.slot,1);
  const mine=await a2.next('club');
  assert.equal(mine.role,'founder');assert.equal(mine.code,code);
  assert.equal(s.club.rooms.size,1,'same live meet');
  // The door never admits a stranger. The invite enrols one while the crew is open, and not once it is closed.
  assert.equal(await refused(s,door),'unavailable');
  const d=await enter(s,code);
  assert.equal((await d.next('club')).role,'member');
  a2.send({type:'club',op:'open',on:false});
  await d.next('club',m=>m.open===false);
  assert.equal(await refused(s,code),'unavailable');
  // Locking tonight's meet stops guests, never members.
  b2.send({type:'lock',on:true});await a2.next('room',r=>r.locked);
  await leave(d);
  const d2=await enter(s,door,d.keys);
  assert.equal((await d2.next('club')).role,'member');
  // Renewing retires the old invite everywhere, and leaves the door alone.
  a2.clear();a2.send({type:'club',op:'renew'});
  const renewed=await a2.next('club',m=>m.code!==code);
  assert.equal(renewed.door,door);
  assert.equal(await refused(s,code,c.keys),'unavailable');
  // The founder removes a member: out of the meet now, and off the roster.
  a2.send({type:'club',op:'drop',tag:renewed.members.find(m=>m.id===d2.me.id).tag});
  assert.equal((await d2.next('ended')).reason,'removed');
  const after=await a2.next('club',m=>m.size===2);
  for(const value of [renewed.code,after.code,door])assert.equal(await refused(s,value,d.keys),'unavailable');
  await s.close();
  // What is on disk: no invite for tonight, no ticket, and the builds are valid.
  assert.deepEqual(fs.readdirSync(path.join(dataDir,'clubhouses')),[id+'.json'],'one small file per clubhouse');
  const saved=JSON.parse(fs.readFileSync(path.join(dataDir,'clubhouses',id+'.json'),'utf8'));
  assert.equal(saved.id,id);assert.equal(saved.code,after.code);assert.equal(saved.door,door);assert.equal(saved.members.length,2);
  assert.equal(saved.members.find(m=>m.role==='founder').build.paint,'#123abc','the wall shows what each member last brought');
  assert.deepEqual(Object.keys(saved.members[0]).sort(),['alias','blocks','build','joined','key','role','seen']);
  assert.equal(fs.statSync(path.join(dataDir,'clubhouses',id+'.json')).mode&0o077,0,'readable by the operator only');
});
test('an operator can hand a crew a clubhouse today, with no new client screens',async t=>{
  const dataDir=folder(t);
  const said=[];
  await admin(['club-new','--data',dataDir],{out:x=>said.push(x)});
  const code=said.join('\n').match(/([2-9A-Z]{4})-([2-9A-Z]{4})-([2-9A-Z]{4})/).slice(1).join('');
  const s=await start({dataDir});t.after(()=>s.close());
  // A wire v3 client simply types the code under Join.
  const first=await enter(s,code);
  assert.equal((await first.next('club')).role,'founder','whoever opens it first founds it');
  assert.equal(first.room.host,true);
  const second=await enter(s,code);
  assert.equal((await second.next('club')).role,'member');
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
  const {s,founder:a,code}=await founded(t);
  const crew=[a];
  for(let i=1;i<MAX_CREW;i++)crew.push(await enter(s,code));
  assert.equal(await refused(s,code),'unavailable','six seats a night, however many members');
  assert.equal(s.club.houses.get([...s.club.houses.keys()][0]).members.length,MAX_CREW);
  // The founder makes the second driver a keeper, then hands them tonight's meet.
  const view=await a.next('club',m=>m.size===MAX_CREW);
  const keeper=view.members.find(m=>m.id===crew[1].me.id);
  a.send({type:'club',op:'keeper',tag:keeper.tag,on:true});
  assert.equal((await crew[1].next('club',m=>m.role==='keeper')).code,code,'a keeper holds the invite too');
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
  for(const p of crew.slice(1))if(p!==crew[3])await leave(p);
  a.send({type:'close'});await a.next('ended');
  let last='';
  for(let i=1;i<=club.CLUB.perFounder;i++){
    const again=await enter(s,null,a.keys);
    again.send({type:'club',op:'found'});
    last=i<club.CLUB.perFounder?(await again.next('club')).id:(await again.next('error')).reason;
    again.send({type:'close'});await again.next('ended');
  }
  assert.equal(last,'unavailable');
  assert.equal(s.club.houses.size,club.CLUB.perFounder);
});
test('in a clubhouse a block never removes someone who looks after it, and applies to members who are away',async t=>{
  const {s,founder,wall:first,code}=await founded(t);
  const member=await enter(s,code),third=await enter(s,code);
  // The founder hands tonight's meet to an ordinary member.
  founder.send({type:'transfer',id:member.me.id});
  const hosting=await member.next('room',r=>r.host===true&&r.crew.length===3);
  // That member blocks the founder. The founder stays; the blocker steps out.
  member.send({type:'privacy',blocks:[hosting.crew.find(o=>o.id===founder.me.id).tag],mutes:[]});
  assert.equal((await member.next('ended')).reason,'left');
  const after=await founder.next('room',r=>r.crew.length===2&&r.host===true);
  assert.equal(after.host,true,'and the house is back in the founder’s hands tonight');
  assert.equal(s.club.houses.get(first.id).members.length,3,'still on the roster');
  // Away from the meet, the two no longer see each other on the crew wall.
  const mine=await founder.next('club',m=>m.size===3&&m.members.length===2);
  assert.ok(mine.members.every(m=>m.id),'the founder is not shown the member who blocked them');
  assert.equal((await third.next('club',m=>m.members.filter(x=>!x.id).length===1)).members.length,3,'everyone else still is');
  // The founder removes whoever is hosting: the meet gets a new host.
  founder.send({type:'transfer',id:third.me.id});
  await third.next('room',r=>r.host===true);
  await founder.next('room',r=>r.host===false);
  founder.send({type:'club',op:'drop',tag:mine.members.find(m=>m.id===third.me.id).tag});
  assert.equal((await third.next('ended')).reason,'removed');
  const alone=await founder.next('room',r=>r.crew.length===1);
  assert.equal(alone.host,true);assert.equal([...s.club.rooms][0].host,founder.me.id);
});
// ---- found by the independent review of this branch ----------------------
test('a driver removed from a clubhouse cannot return as a new device with a code they already hold',async t=>{
  const {s,founder,wall:first,code,door,house}=await founded(t);
  const troll=await enter(s,code);
  const held=await troll.next('club');
  assert.equal(held.door,door);
  const wall=await founder.next('club',m=>m.size===2);
  founder.send({type:'club',op:'drop',tag:wall.members.find(m=>m.id===troll.me.id).tag});
  assert.equal((await troll.next('ended')).reason,'removed');
  const after=await founder.next('club',m=>m.size===1);
  // Before: the permanent code still enrolled any fresh identity.
  assert.notEqual(after.code,code,'the invite they held is replaced');
  assert.equal(after.door,door);assert.equal(after.open,true,'and enrolment did not have to close');
  for(const keys of [troll.keys,undefined])for(const value of [code,door]){
    assert.equal(await refused(s,value,keys),'unavailable',(keys?'same device':'new identity')+' with the '+(value===code?'old invite':'door'));
  }
  assert.equal(house().members.length,1);
  // Nor as a guest of the evening with tonight's ordinary invite, should it reach them.
  const tonight=(await founder.next('room',r=>r.crew.length===1&&r.code)).code;
  assert.equal(await refused(s,tonight,troll.keys),'unavailable');
  // The founder can bring in someone new straight away with the new invite.
  const friend=await enter(s,after.code);
  assert.equal((await friend.next('club')).role,'member');
  // Removed while away, the answer is the same at the next meet.
  const wall2=await founder.next('club',m=>m.size===2);
  await leave(friend);
  founder.send({type:'club',op:'drop',tag:wall2.members.find(m=>m.role==='member').tag});
  const later=await founder.next('room',r=>r.crew.length===1&&r.code);
  assert.equal(await refused(s,later.code,friend.keys),'unavailable');
  assert.equal(await refused(s,door,friend.keys),'unavailable');
});
test('a kick in a clubhouse is for tonight, and nobody new is enrolled until the invite is renewed or the meet ends',async t=>{
  const {s,founder,code,door,house}=await founded(t);
  const host=await enter(s,code),troll=await enter(s,code);
  founder.send({type:'transfer',id:host.me.id});
  await host.next('room',r=>r.host===true&&r.crew.length===3);
  // Tonight's host is an ordinary member. They can remove another member for the evening.
  host.send({type:'kick',id:troll.me.id});
  assert.equal((await troll.next('ended')).reason,'removed');
  assert.equal((await founder.next('club',m=>m.sealed)).open,true,'enrolment itself is still the founder’s setting');
  assert.equal(await refused(s,door,troll.keys),'unavailable','out for tonight');
  // Before: a fresh identity with the same permanent code walked back in.
  assert.equal(await refused(s,code),'unavailable');
  // Nor by being let in as tonight's guest and asking to join from inside.
  const guest=await enter(s,(await host.next('room',r=>r.crew.length===2&&r.code)).code);
  guest.send({type:'club',op:'join'});
  assert.equal((await guest.next('error')).reason,'unavailable');
  await leave(guest);
  assert.equal(house().members.length,3,'and no new name on the roster');
  // Members are never kept out by this.
  await leave(founder);
  const back=await enter(s,door,founder.keys);
  const wall=await back.next('club');
  assert.equal(wall.role,'founder');assert.equal(wall.sealed,true);
  // Someone who looks after the house renews the invite, and enrolment resumes at once.
  back.send({type:'club',op:'renew'});
  const renewed=await back.next('club',m=>m.code!==code);
  assert.equal(renewed.sealed,false);
  assert.equal(await refused(s,code),'unavailable','the invite the removed driver knew is gone');
  const friend=await enter(s,renewed.code);
  assert.equal((await friend.next('club')).role,'member');
  // A kick is not a removal from the crew: at the next meet they may return.
  for(const p of [friend,back])await leave(p);
  host.send({type:'close'});await host.next('ended');
  const later=await enter(s,door,troll.keys);
  assert.equal((await later.next('club')).role,'member');
});
test('tonight’s host cannot keep out someone who looks after the clubhouse',async t=>{
  const {s,founder,code,door}=await founded(t);
  const member=await enter(s,code),third=await enter(s,code);
  const tagOfFounder=(await member.next('club')).members.find(m=>m.role==='founder').tag;
  const tagOfMember=(await founder.next('club',m=>m.size===3)).members.find(m=>m.id===member.me.id).tag;
  const thirdTagOfMember=(await third.next('club',m=>m.size===3)).members.find(m=>m.id===member.me.id).tag;
  founder.send({type:'close'});await third.next('ended');
  // Next meet: the member opens it first, carrying a block against the founder.
  const m2=await enter(s,door,member.keys,{blocks:[tagOfFounder]});
  assert.equal(m2.room.host,true);
  const t2=await enter(s,door,third.keys);
  // Before: the founder was refused entry to their own clubhouse.
  const f2=await enter(s,door,founder.keys);
  assert.equal((await m2.next('ended')).reason,'left','the host’s own block cannot move the founder: the host makes room');
  assert.equal((await f2.next('room',r=>r.host===true)).crew.length,2,'and the founder has tonight’s meet');
  assert.equal(await refused(s,door,member.keys,{blocks:[tagOfFounder]}),'unavailable','they cannot share a meet while the block stands');
  // It is always your own block that moves you. A founder who has blocked
  // tonight's host is the one who cannot come in, and nobody is put out.
  f2.send({type:'close'});await t2.next('ended');
  const m3=await enter(s,door,member.keys);
  assert.equal(await refused(s,door,founder.keys,{blocks:[tagOfMember]}),'unavailable');
  assert.equal([...s.club.rooms][0].host,m3.me.id);
  const f3=await enter(s,door,founder.keys);
  assert.equal(f3.room.host,false,'without the block they simply join');
  // Between two ordinary members the meet stays the host's, as in any meet.
  assert.equal(await refused(s,door,third.keys,{blocks:[thirdTagOfMember]}),'unavailable');
  assert.equal([...s.club.rooms][0].host,m3.me.id);assert.equal([...s.club.rooms][0].members.size,2);
});
// Three on the roster in one meet: the founder hosting, a keeper and a member.
// `walls` are the crew walls each was last sent.
const trio=async(t,options)=>{
  const made=await founded(t,options);
  const {s,founder,code}=made;
  const keeper=await enter(s,code),member=await enter(s,code);
  const wall=await founder.next('club',m=>m.size===3);
  founder.send({type:'club',op:'keeper',tag:wall.members.find(m=>m.id===keeper.me.id).tag,on:true});
  const kw=await keeper.next('club',m=>m.role==='keeper');
  const mw=await member.next('club',m=>m.members.some(x=>x.role==='keeper'));
  const tag=(view,of)=>view.members.find(m=>m.id===of.me.id).tag;
  return {...made,keeper,member,tags:{keeperOfMember:tag(kw,member),memberOfKeeper:tag(mw,keeper),keeperOfFounder:tag(kw,founder),memberOfFounder:tag(mw,founder)}};
};
test('nobody connected is put out for an empty seat, or by a hand-over they did not ask for',async t=>{
  {
    // The keeper has blocked the member. Both stay: neither is hosting.
    const {s,founder,keeper,member,tags}=await trio(t,{graceMs:900,hostGraceMs:150});
    keeper.send({type:'privacy',blocks:[tags.keeperOfMember],mutes:[]});
    await member.next('room',r=>r.crew.length===2);
    assert.equal([...s.club.rooms][0].members.size,3);
    // The founder and the keeper both lose their connection. The member is the only one left.
    founder.ws.terminate();keeper.ws.terminate();
    // Before: the member was made host and then removed for the keeper's held seat, leaving nobody connected.
    assert.equal((await member.next('room',r=>r.host===true,2000)).host,true);
    assert.equal([...s.club.rooms][0].host,member.me.id);
    assert.equal(member.backlog.some(m=>m.type==='ended'),false);
    // The keeper's block against the new host is what gives up the keeper's seat.
    assert.equal([...s.club.rooms][0].members.has(keeper.me.id),false);
  }
  {
    // The other way round: the member has blocked the keeper, who is away.
    const {s,founder,keeper,member,door,tags}=await trio(t,{graceMs:900,hostGraceMs:150});
    member.send({type:'privacy',blocks:[tags.memberOfKeeper],mutes:[]});
    await keeper.next('room',r=>r.crew.length===2);
    founder.ws.terminate();keeper.ws.terminate();
    await member.next('room',r=>r.host===true,2000);
    assert.equal([...s.club.rooms][0].members.has(keeper.me.id),false,'a held seat is let go before anyone connected is');
    // When the keeper comes back, the member's own block cannot keep them out.
    const back=await enter(s,door,keeper.keys);
    assert.equal((await member.next('ended')).reason,'left');
    assert.equal((await back.next('room',r=>r.host===true)).host,true);
  }
});
test('handing a clubhouse meet on never removes the driver it is handed to',async t=>{
  {
    const {s,founder,keeper,member,tags}=await trio(t);
    keeper.send({type:'privacy',blocks:[tags.keeperOfMember],mutes:[]});
    await member.next('room',r=>r.crew.length===2);
    founder.send({type:'transfer',id:member.me.id});
    // Before: the member was told "removed" and the founder was host again.
    assert.equal((await member.next('room',r=>r.host===true)).host,true);
    assert.equal((await keeper.next('ended')).reason,'left','the keeper had blocked the new host, and it is their own block that moves them');
    assert.equal([...s.club.rooms][0].host,member.me.id);
  }
  {
    // If the member has blocked the keeper, hosting cannot be handed to them at all.
    const {s,founder,keeper,member,tags}=await trio(t);
    member.send({type:'privacy',blocks:[tags.memberOfKeeper],mutes:[]});
    await keeper.next('room',r=>r.crew.length===2);
    founder.clear();founder.send({type:'transfer',id:member.me.id});
    assert.equal((await founder.next('error')).reason,'host');
    assert.equal([...s.club.rooms][0].host,founder.me.id);assert.equal([...s.club.rooms][0].members.size,3);
  }
});
test('nobody is put out for an arrival that could not stay',async t=>{
  const {s,founder,keeper,member,door,tags}=await trio(t);
  // The member hosts and has blocked the keeper; the keeper, away, has blocked the founder.
  await leave(keeper);
  founder.send({type:'transfer',id:member.me.id});
  await member.next('room',r=>r.host===true);
  member.send({type:'privacy',blocks:[tags.memberOfKeeper],mutes:[]});
  await founder.next('room',r=>r.host===false);
  founder.clear();member.clear();
  // If the member stepped out for the keeper, the founder would host, and the keeper cannot be in the founder's meet.
  assert.equal(await refused(s,door,keeper.keys,{blocks:[tags.keeperOfFounder]}),'unavailable');
  assert.equal([...s.club.rooms][0].host,member.me.id);assert.equal([...s.club.rooms][0].members.size,2);
  assert.equal(member.backlog.concat(founder.backlog).some(m=>m.type==='ended'),false);
  // Without that block the keeper is seated and the member, whose block it is, makes room.
  const back=await enter(s,door,keeper.keys);
  assert.equal((await member.next('ended')).reason,'left');
  assert.equal((await founder.next('room',r=>r.host===true&&r.crew.length===2)).host,true,'the founder, of the highest standing, hosts');
  assert.equal(back.me.slot,1);
});
test('a full clubhouse meet cannot be used to keep its keepers out, and a guest left behind cannot sit on it',async t=>{
  const {s,founder,code,door,wall}=await founded(t);
  const member=await enter(s,code);
  // The founder hands tonight's meet to the member and goes. The member lets in four guests.
  founder.send({type:'transfer',id:member.me.id});
  const tonight=(await member.next('room',r=>r.host===true&&r.code)).code;
  await leave(founder);
  const guests=[];
  for(let i=0;i<MAX_CREW-1;i++)guests.push(await enter(s,tonight));
  assert.equal([...s.club.rooms][0].members.size,MAX_CREW);
  // For anyone else a full meet is full.
  assert.equal(await refused(s,code),'unavailable');
  // Before: the founder was refused too, and with no seat could not manage the clubhouse at all.
  const back=await enter(s,door,founder.keys);
  assert.equal((await guests.at(-1).next('ended')).reason,'bumped','the newest arrival of the lowest standing makes room');
  assert.equal(back.me.slot,guests.at(-1).me.slot);
  assert.equal([...s.club.rooms][0].members.size,MAX_CREW);
  assert.equal((await back.next('club')).role,'founder');
  // The member, hosting, is of lower standing than the founder but not the lowest: a second keeper would move a guest too.
  assert.equal(guests[0].backlog.some(m=>m.type==='ended'),false);
  // Now everyone from the clubhouse goes home and the guests stay.
  await leave(back);
  member.send({type:'transfer',id:guests[0].me.id});
  await guests[0].next('room',r=>r.host===true);
  await leave(member);
  await guests[0].next('room',r=>r.crew.length===MAX_CREW-2);
  // Before: the guests' meet stayed the clubhouse's meet, could be kept full and extended for ever.
  assert.equal(s.club.live.size,0,'with nobody from the clubhouse in it, it is an ordinary meet');
  assert.equal([...s.club.rooms][0].house,null);
  const home=await enter(s,door,founder.keys);
  assert.equal(home.room.host,true,'and the clubhouse opens afresh for its own');
  assert.equal(s.club.rooms.size,2);
  assert.equal((await home.next('club')).id,wall.id);
});
test('a keeper taking a seat keeps the meet the clubhouse’s, and takes a held seat before anyone’s who is here',async t=>{
  const {s,founder,keeper,member,door}=await trio(t,{graceMs:60000,hostGraceMs:30000});
  // The founder hands tonight's meet to the member; the founder and the keeper go home.
  founder.send({type:'transfer',id:member.me.id});
  const tonight=(await member.next('room',r=>r.host===true&&r.code)).code;
  await leave(founder);await leave(keeper);
  // The member lets in five guests and hands the meet to the newest.
  const guests=[];
  for(let i=0;i<MAX_CREW-1;i++)guests.push(await enter(s,tonight));
  const full=await member.next('room',r=>r.crew.length===MAX_CREW);
  member.send({type:'transfer',id:guests.at(-1).me.id});
  await guests.at(-1).next('room',r=>r.host===true);
  // The member blocks the other guests, and then loses their connection.
  member.send({type:'privacy',blocks:full.crew.filter(o=>o.tag&&o.id!==guests.at(-1).me.id).map(o=>o.tag),mutes:[]});
  await guests[0].next('room',r=>r.crew.length===MAX_CREW-1);
  member.ws.terminate();
  await guests.at(-1).next('room',r=>r.crew.some(o=>!o.online));
  for(const g of guests)g.clear();
  // The keeper comes back to a full meet. The member's seat is only being held, but the member
  // is above the guests, so it is a guest who makes room: the newest, who is hosting.
  const back=await enter(s,door,keeper.keys);
  assert.equal((await guests.at(-1).next('ended')).reason,'bumped');
  const room=[...s.club.rooms][0];
  // The keeper is in their seat before the host's is given up, so the meet is never without
  // anyone from the clubhouse. Before, the next host was a guest the member had blocked, the
  // member's held seat went with that, and the meet stopped being the clubhouse's with the keeper in it.
  assert.equal((await back.next('room',r=>r.host===true)).crew.length,MAX_CREW,'being of the highest standing there, the keeper hosts');
  assert.equal(room.members.has(member.me.id),true,'the member’s held seat is untouched');
  const wall=await back.next('club');
  assert.equal(wall.role,'keeper');assert.equal(s.club.live.size,1);assert.equal(room.house.id,wall.id);
  back.send({type:'club',op:'renew'});
  assert.notEqual((await back.next('club',m=>m.code!==wall.code)).code,'','and can look after the clubhouse from there');
  // A seat held for someone who is away goes before anyone's who is here.
  guests[1].ws.terminate();
  await back.next('room',r=>r.crew.some(o=>o.id===guests[1].me.id&&!o.online));
  for(const g of guests)g.clear();
  const home=await enter(s,door,founder.keys);
  assert.equal(room.members.has(guests[1].me.id),false,'the guest’s held seat made room');
  assert.equal(home.me.slot,guests[1].me.slot);
  assert.equal(room.members.size,MAX_CREW);
  assert.equal(guests.slice(0,-1).some(g=>g.backlog.some(m=>m.type==='ended')),false,'and nobody connected was told to go');
});
// Each address may host one meet here, so that an address "has its fill" with one.
test('nothing is given up for an arrival that would end the meet',async t=>{
  const from=address=>({headers:{'x-real-ip':address}});
  const s=await start({dataDir:folder(t),visitorHeader:'x-real-ip',limits:{visitorRooms:1}});t.after(()=>s.close());
  const at=async(address,code,keys,extras)=>{
    const p=await peer(s,keys,null,from(address));p.enter(code?'join':'host',code??'',extras);
    p.me=await p.next('entered');p.room=await p.next('room');
    return p;
  };
  const busy=async address=>at(address);   // gives that address its one meet
  // A clubhouse: founder at .1, a keeper at .2 and a member at .3.
  const founder=await at('198.51.100.1');
  founder.send({type:'club',op:'found'});
  const made=await founder.next('club');
  const keeper=await at('198.51.100.2',made.code),member=await at('198.51.100.3',made.code);
  const wall=await founder.next('club',m=>m.size===3);
  founder.send({type:'club',op:'keeper',tag:wall.members.find(m=>m.id===keeper.me.id).tag,on:true});
  const tagOfKeeper=(await member.next('club',m=>m.members.some(x=>x.role==='keeper'))).members.find(m=>m.role==='keeper').tag;
  await keeper.next('club',m=>m.role==='keeper');
  // Tonight the member hosts, with a block against the keeper. The founder and the keeper are elsewhere.
  founder.send({type:'transfer',id:member.me.id});
  const tonight=(await member.next('room',r=>r.host===true&&r.code)).code;
  await leave(founder);await leave(keeper);
  member.send({type:'privacy',blocks:[tagOfKeeper],mutes:[]});
  const guest=await at('198.51.100.4',tonight);
  await member.next('room',r=>r.crew.length===2);
  // The guest's address and the keeper's each host a meet of their own already.
  const a=await busy('198.51.100.4'),b=await busy('198.51.100.2');
  member.clear();guest.clear();
  // If the member stepped out for the keeper, nobody left could have the meet counted
  // against them, and it would end for everyone. Before, that is what happened.
  const refusal=await peer(s,keeper.keys,null,from('198.51.100.2'));refusal.enter('join',made.door);
  assert.equal((await refusal.next('error')).reason,'unavailable');
  assert.equal(s.club.live.size,1);assert.equal([...s.club.rooms].filter(r=>r.house).length,1);
  assert.equal(member.backlog.concat(guest.backlog).some(m=>m.type==='ended'),false,'nobody was put out');
  // With room at the keeper's address the same arrival is seated, and the member, whose block it is, makes room.
  b.send({type:'close'});await b.next('ended');
  const back=await at('198.51.100.2',made.door,keeper.keys);
  assert.equal((await member.next('ended')).reason,'left');
  assert.equal((await back.next('room',r=>r.host===true)).crew.length,2);
  // A meet that really cannot go on ends cleanly. The keeper hands tonight's meet to a new
  // member, then hosts another meet from the keeper's own address, and then removes that
  // member from the crew. Nobody left has room for the clubhouse meet.
  const made2=await back.next('club');
  const newcomer=await at('198.51.100.5',made2.code);
  const seen=await back.next('club',m=>m.members.some(x=>x.id===newcomer.me.id));
  back.send({type:'transfer',id:newcomer.me.id});
  await newcomer.next('room',r=>r.host===true);
  const other=await busy('198.51.100.2');
  back.send({type:'club',op:'drop',tag:seen.members.find(m=>m.id===newcomer.me.id).tag});
  assert.equal((await newcomer.next('ended')).reason,'removed');
  assert.equal((await back.next('ended')).reason,'closed');
  // Before: the invite of the meet that had just ended was put back on the books.
  assert.equal(s.club.codes.size,s.club.rooms.size);
  assert.equal([...s.club.rooms].every(r=>r.members.size>0&&!r.house),true);
  assert.equal(s.club.live.size,0);
  other.send({type:'close'});await other.next('ended');a.send({type:'close'});await a.next('ended');
  for(const v of s.visitors.seen.values())assert.equal(v.rooms,0);
});
test('only those who look after a clubhouse bring new members in',async t=>{
  const {s,founder,code}=await founded(t);
  const member=await enter(s,code);
  founder.send({type:'transfer',id:member.me.id});
  const tonight=(await member.next('room',r=>r.host===true&&r.code)).code;
  // Tonight's host, a plain member, lets a friend in with tonight's code.
  const friend=await enter(s,tonight);
  assert.deepEqual((await friend.next('club')).members,[]);
  // Before: the friend could then put themselves on the roster, invite or no invite.
  friend.send({type:'club',op:'join'});
  assert.equal((await friend.next('error')).reason,'unavailable');
  assert.equal(s.club.houses.values().next().value.members.length,2);
  // Nor can a guest find out who is on the roster from the way a request is refused.
  assert.equal(friend.room.crew.length,3);
  const known=friend.room.crew.filter(o=>o.tag).map(o=>o.tag);
  for(const tag of [...known,'A'.repeat(16)])for(const op of ['drop','hand']){
    friend.send({type:'club',op,tag});
    assert.equal((await friend.next('error')).reason,'host',op+' '+tag);
  }
  // The invite, from someone who holds it, is the way in.
  await leave(friend);
  const proper=await enter(s,code,friend.keys);
  assert.equal((await proper.next('club')).role,'member');
});
test('roster changes are on disk at once, and a refused device loses the invite it knew',async t=>{
  const dataDir=folder(t);
  const s=await start({dataDir});t.after(()=>s.close());
  const founder=await enter(s);
  founder.send({type:'club',op:'found'});
  const made=await founder.next('club');
  const file=path.join(dataDir,'clubhouses',made.id+'.json'),disk=()=>JSON.parse(fs.readFileSync(file,'utf8'));
  assert.equal(disk().code,made.code,'written when it is founded, not five seconds later');
  const troll=await enter(s,made.code);
  const wall=await founder.next('club',m=>m.size===2);
  // The operator refuses the member's device.
  const handle=s.store.handle([...s.club.accounts.values()].find(p=>p.id===troll.me.id).key);
  assert.equal(s.club.admin({op:'deny',handle,days:7,reason:'test'}).ok,true);
  assert.equal((await troll.next('ended')).reason,'suspended');
  const after=await founder.next('club',m=>m.code!==made.code);
  assert.equal(disk().code,after.code);
  // Before: next meet, a new identity with the same invite was enrolled.
  founder.send({type:'close'});await founder.next('ended');
  assert.equal(await refused(s,made.code),'unavailable');
  assert.equal(await refused(s,made.door),'unavailable');
  // The same when the refusal arrives as an edit to the file under a running server.
  const lifted=await enter(s,made.door,founder.keys);
  const second=await enter(s,after.code);
  const mid=await lifted.next('club',m=>m.size===3);
  openStore(dataDir).deny.add(s.store.handle([...s.club.accounts.values()].find(p=>p.id===second.me.id).key),{days:1});
  s.club.service();
  assert.equal((await second.next('ended')).reason,'suspended');
  assert.notEqual((await lifted.next('club',m=>m.code!==after.code)).code,mid.code);
  lifted.send({type:'close'});await lifted.next('ended');
  // A removal from the crew is on disk before anything else happens.
  const again=await enter(s,made.door,founder.keys);
  const now=await again.next('club');
  const friend=await enter(s,now.code);
  const full=await again.next('club',m=>m.size===4);
  again.send({type:'club',op:'drop',tag:full.members.find(m=>m.id===friend.me.id).tag});
  await friend.next('ended');
  assert.equal(disk().members.length,3);assert.equal(disk().banned.length,1);assert.notEqual(disk().code,now.code);
});
test('a clubhouse file from before, or a damaged one, does not get in the way',async t=>{
  const dataDir=folder(t);
  // A data folder written by an earlier build: every clubhouse in one file.
  const h=club.newHouse({id:'c0123456789',code:'ABCDEFGH2345',door:'',key:key(0),alias:5,build:factory(),now:Date.now(),seed:77});
  delete h.door;
  fs.mkdirSync(dataDir,{recursive:true});
  fs.writeFileSync(path.join(dataDir,'clubhouses.json'),JSON.stringify({version:1,houses:[h]}));
  const s=await start({dataDir});t.after(()=>s.close());
  assert.equal(s.club.houses.size,1);
  assert.ok(isCode(s.club.houses.get(h.id).door),'and is given a door');
  s.club.service();
  assert.deepEqual(fs.readdirSync(path.join(dataDir,'clubhouses')),[h.id+'.json']);
  assert.equal(fs.existsSync(path.join(dataDir,'clubhouses.json')),false,'the old file does not linger');
  // A file that is not a clubhouse at all.
  fs.writeFileSync(path.join(dataDir,'clubhouses','c000000000b.json'),'{"id":"c000000000b"}');
  fs.writeFileSync(path.join(dataDir,'clubhouses','c000000000c.json'),'not json');
  const said=[];
  await admin(['clubs','--data',dataDir],{out:x=>said.push(x)});
  assert.equal(said.join('\n').split('\n').filter(line=>line.includes('Crew')).length,1,'the command line lists what the server would load');
  // A clubhouse nobody else joined is let go when the server starts, not only after a day of running.
  await s.close();
  const file=path.join(dataDir,'clubhouses',h.id+'.json'),old=JSON.parse(fs.readFileSync(file,'utf8'));
  old.seen=Date.now()-(RETENTION.loneClubDays+2)*86400000;
  fs.writeFileSync(file,JSON.stringify(old));
  const next=await start({dataDir});t.after(()=>next.close());
  assert.equal(next.club.houses.size,1);
  next.club.service();
  assert.equal(next.club.houses.size,0);
  assert.equal(fs.existsSync(file),false);
});
test('founding is counted per visitor, and a clubhouse nobody else joined is let go sooner',async t=>{
  const from=address=>({headers:{'x-real-ip':address}});
  const s=await start({dataDir:folder(),visitorHeader:'x-real-ip'});t.after(()=>s.close());
  const found=async address=>{
    const p=await peer(s,null,null,from(address));p.enter();
    await p.next('entered');p.send({type:'club',op:'found'});
    const m=await p.first(['club','error']),got=m.type==='club'?m.id:m.reason;
    p.send({type:'close'});await p.next('ended');p.ws.close();
    return got;
  };
  // Before: every fresh identity could found three more, from one address, until the table was full.
  const mine=[];
  for(let i=0;i<4;i++)mine.push(await found('198.51.100.7'));
  assert.deepEqual(mine.map(x=>x==='limit'),[false,false,true,true],'two from one visitor, whatever identity they bring');
  assert.equal(s.club.houses.size,2);
  const theirs=await found('203.0.113.9');
  assert.match(theirs,/^c[0-9a-z]{10}$/,'everyone else is unaffected');
  // One of those gains a second member; the others never do.
  const shared=s.club.houses.get(theirs);
  const friend=await peer(s,null,null,from('203.0.113.10'));friend.enter('join',shared.code);
  await friend.next('entered');friend.send({type:'leave'});await friend.next('ended');
  assert.equal(shared.members.length,2);
  const day=86400000,now=Date.now();
  s.club.lastPurge=now;
  s.club.service(now+(RETENTION.loneClubDays-1)*day);
  assert.equal(s.club.houses.size,3);
  s.club.service(now+(RETENTION.loneClubDays+2)*day);
  assert.deepEqual([...s.club.houses.keys()],[theirs],'the two nobody joined are gone, and their codes with them');
  assert.equal(s.club.houseCodes.size,2);
  s.club.service(now+(RETENTION.clubDays+3)*day);
  assert.equal(s.club.houses.size,0,'and a crew that stops meeting is forgotten in the end');
  assert.deepEqual(fs.readdirSync(path.join(s.store.dir,'clubhouses')),[]);
});
