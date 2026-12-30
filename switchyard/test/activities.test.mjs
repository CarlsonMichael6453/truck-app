// Build-Off and Secret Santa: the pure rules, then the same rules as the
// authority runs them for a room that also contains a wire v3 client.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as events from '../shared/activities.mjs';
import {factory,fleet,validBuild} from '../shared/catalog.mjs';
import {random} from '../shared/roads.mjs';
import {openStore} from '../server/store.mjs';
import {World,Driver,meetup} from './harness.mjs';

const ids=n=>Array.from({length:n},(_,i)=>'driver'+i);
test('pairing: everyone gives once, receives once, never to themselves, never across a block',()=>{
  for(let n=2;n<=6;n++)for(let seed=1;seed<=200;seed++){
    const crew=ids(n),pairs=events.pairUp(crew,random(seed));
    assert.equal(pairs.size,n);
    assert.deepEqual([...pairs.values()].sort(),crew);
    for(const [giver,to] of pairs)assert.notEqual(giver,to);
  }
  // Two drivers who block each other are never paired, in either direction.
  const apart=(g,r)=>!((g==='driver0'&&r==='driver1')||(g==='driver1'&&r==='driver0'));
  for(let seed=1;seed<=200;seed++){
    const pairs=events.pairUp(ids(4),random(seed),apart);
    assert.notEqual(pairs.get('driver0'),'driver1');assert.notEqual(pairs.get('driver1'),'driver0');
  }
  assert.equal(events.pairUp(ids(2),random(1),apart),null,'no valid pairing: say so');
  assert.equal(events.pairUp(ids(1),random(1)),null);
  // Every possible assignment turns up, so nobody can predict theirs.
  const seen=new Set();
  for(let seed=1;seed<=400;seed++)seen.add([...events.pairUp(ids(3),random(seed))].sort().join());
  assert.equal(seen.size,2);
});
const ctx=(seed,extra={})=>({now:1000,rng:random(seed),builds:Object.fromEntries(ids(6).map((id,i)=>[id,factory(fleet[i].id)])),...extra});
test('Build-Off: gather, build, lineup and ribbons with everyone receiving exactly one and no totals',()=>{
  for(let seed=1;seed<=60;seed++){
    const crew=ids(2+seed%5),a=events.begin('buildoff',{host:crew[0],theme:seed%events.THEMES.length,now:0});
    assert.equal(a.phase,'gather');
    for(const id of crew.slice(1))assert.equal(events.enroll(a,id),true);
    assert.equal(events.enroll(a,crew[1]),false,'already in');
    assert.equal(events.advance(a,ctx(seed)),'build');
    assert.equal(events.enroll(a,'late'),false,'no joining once building starts');
    assert.equal(a.until,1000+events.TIMING.build);
    for(const id of crew)events.setReady(a,id);
    assert.equal(events.everyoneReady(a),true);
    assert.equal(events.advance(a,ctx(seed)),'show');
    assert.equal(events.everyoneReady(a),false,'ready is per phase');
    // All but the last driver choose a ribbon for the truck they were handed.
    for(const id of crew.slice(0,-1)){
      assert.equal(events.pickRibbon(a,id,'',crew.indexOf(id)%events.RIBBONS.length),true);
      assert.equal(events.pickRibbon(a,id,id,0),false,'not for yourself');
    }
    assert.equal(events.pickRibbon(a,crew[0],'',events.RIBBONS.length),false);
    assert.equal(events.advance(a,ctx(seed+1)),'results');
    assert.deepEqual(a.results.map(r=>r.to).sort(),crew.slice().sort(),'every truck has one ribbon');
    assert.deepEqual(a.results.map(r=>r.from).sort(),crew.slice().sort(),'every driver gave one');
    assert.equal(a.results.filter(r=>r.drawn).length,1,'the unpicked one was drawn');
    for(const key of Object.keys(a.results[0]))assert.ok(['from','to','ribbon','drawn'].includes(key),'no score, rank or count: '+key);
    assert.equal(events.advance(a,ctx(seed)),'done');
  }
});
test('Build-Off: free ribbons, drivers stepping out, and too few to carry on',()=>{
  const crew=ids(4),a=events.begin('buildoff',{host:crew[0],theme:3,mode:'free',now:0});
  for(const id of crew.slice(1))events.enroll(a,id);
  events.advance(a,ctx(2));events.advance(a,ctx(2));
  assert.equal(a.phase,'show');
  assert.equal(events.pickRibbon(a,crew[0],crew[2],4),true);
  assert.equal(events.pickRibbon(a,crew[1],crew[2],5),true,'two for the same truck is fine when ribbons are free');
  assert.equal(events.pickRibbon(a,crew[3],'',1),false,'free ribbons need a truck named');
  assert.equal(events.withdraw(a,crew[3]),true);
  events.advance(a,ctx(2));
  assert.deepEqual(a.results.map(r=>r.to),[crew[2],crew[2]]);
  // Down to one driver: nothing to show.
  const b=events.begin('buildoff',{host:'x',now:0});
  assert.equal(events.advance(b,ctx(1)),'cancelled');
  const c=events.begin('buildoff',{host:crew[0],now:0});events.enroll(c,crew[1]);events.advance(c,ctx(1));
  events.withdraw(c,crew[1]);
  assert.equal(events.advance(c,ctx(1)),'cancelled');
});
test('Secret Santa: private assignments, gifts held for the reveal, and a workshop gift for anyone left out',()=>{
  for(let seed=1;seed<=60;seed++){
    const crew=ids(3+seed%4),a=events.begin('santa',{host:crew[0],now:0});
    for(const id of crew.slice(1))events.enroll(a,id);
    assert.equal(events.advance(a,ctx(seed)),'design');
    const builds=ctx(seed).builds;
    // Everyone but one santa finishes a design.
    const idle=crew[seed%crew.length];
    for(const santa of crew){
      const to=a.pairs[santa],gift={...builds[to],paint:'#123456',number:(seed*7)%100};
      assert.equal(events.wrapGift(a,santa,santa,gift),false,'only for the assigned driver');
      assert.equal(events.wrapGift(a,santa,to,{...gift,id:fleet[14].id===gift.id?fleet[0].id:fleet[14].id}),false,'must be the truck they brought');
      assert.equal(events.wrapGift(a,santa,to,{...gift,lift:99}),false,'must be a valid build');
      if(santa!==idle)assert.equal(events.wrapGift(a,santa,to,gift),true);
    }
    // Before the reveal a driver can see only their own assignment.
    for(const viewer of crew){
      const view=events.viewFor(a,viewer);
      assert.equal(view.you.target,a.pairs[viewer]);assert.equal(view.you.done,viewer!==idle);
      assert.equal(view.results,null);
      assert.ok(!JSON.stringify(view).includes('#123456'),'no gift leaks early');
      for(const other of crew)if(other!==viewer&&other!==a.pairs[viewer])assert.ok(!Object.values(view.you).includes(a.pairs[other])||a.pairs[other]===a.pairs[viewer]);
    }
    assert.equal(events.advance(a,ctx(seed+9)),'reveal');
    assert.deepEqual(a.results.map(r=>r.to).sort(),crew.slice().sort(),'everybody opens something');
    for(const r of a.results){
      assert.ok(validBuild(r.build));assert.equal(r.build.id,builds[r.to].id);
      if(r.elf){assert.equal(r.to,a.pairs[idle]);assert.equal(r.from,'');assert.ok(r.build.paint!==builds[r.to].paint||r.build.stripe!==builds[r.to].stripe)}
      else assert.equal(r.build.paint,'#123456');
    }
    assert.equal(a.results.filter(r=>r.elf).length,1);
    assert.equal(events.advance(a,ctx(seed)),'done');
  }
});
test('what a driver is shown never includes someone they cannot see',()=>{
  const crew=ids(4),a=events.begin('buildoff',{host:crew[0],now:0});
  for(const id of crew.slice(1))events.enroll(a,id);
  events.advance(a,ctx(5));events.advance(a,ctx(5));
  for(const id of crew)events.pickRibbon(a,id,'',2);
  events.advance(a,ctx(5));
  const hidden='driver2',view=events.viewFor(a,'driver1',id=>id!==hidden);
  assert.ok(!view.entrants.includes(hidden));
  assert.ok(view.results.every(r=>r.to!==hidden&&r.from!==hidden));
  assert.ok(events.viewFor(a,'driver1').results.length>view.results.length);
  // Someone who did not take part can watch the lineup but has nothing to do.
  const watcher=events.viewFor(a,'nobody');
  assert.equal(watcher.you.in,false);assert.equal(watcher.results.length,4);
});
const reveal=d=>d.roster.crew.map(o=>o.build.paint);
test('a Build-Off run by the authority: opt-in, hidden builds until the lineup, ribbons revealed together',async()=>{
  const w=new World();
  // The third driver is a wire v3 client. It ignores the new messages and
  // must keep working.
  const crew=await meetup(w,4,i=>({up:30,down:30,plain:i===2}));
  const [a,b,c,d]=crew,id=x=>x.room.self;
  b.send('activity',{op:'start',kind:'buildoff',theme:1,mode:'round'});
  assert.equal((await b.expect('notice')).message,'Only the host can change that.');
  a.send('activity',{op:'start',kind:'buildoff',theme:4,mode:'round'});
  const open=await b.expect('activity',m=>m.phase==='gather');
  assert.equal(open.theme,4);assert.deepEqual(open.entrants,[id(a)]);assert.equal(open.you.in,false);
  b.send('activity',{op:'join'});d.send('activity',{op:'join'});
  await a.expect('activity',m=>m.entrants.length===3);
  a.send('activity',{op:'go'});
  assert.equal((await d.expect('activity',m=>m.phase==='build')).until-Math.floor(w.t)>events.TIMING.build-2000,true);
  // Entrants repaint. Nobody else sees it yet, including the driver who sat out.
  const before=reveal(c);
  a.data.build={...a.data.build,paint:'#aa0011'};a.room.commit();
  b.data.build={...b.data.build,paint:'#00bb22'};b.room.commit();
  c.data.build={...c.data.build,paint:'#3333cc'};c.room.commit();
  await w.until(()=>d.roster.crew.find(o=>o.id===id(c)).build.paint==='#3333cc');
  assert.equal(a.roster.crew.find(o=>o.id===id(a)).build.paint,'#aa0011','you see your own work');
  assert.equal(d.roster.crew.find(o=>o.id===id(a)).build.paint,before[0]);
  assert.equal(c.roster.crew.find(o=>o.id===id(b)).build.paint,before[1]);
  assert.equal(w.member(a).build.paint,'#aa0011','the authority has the real build');
  for(const x of [a,b,d])x.send('activity',{op:'ready'});
  const show=await a.expect('activity',m=>m.phase==='show');
  await w.until(()=>c.roster.crew.find(o=>o.id===id(a)).build.paint==='#aa0011');
  assert.equal(d.roster.crew.find(o=>o.id===id(b)).build.paint,'#00bb22','lineup: everything revealed at once');
  // Each entrant is handed one other entrant's truck.
  const targets={};
  for(const x of [a,b,d]){
    const view=x===a?show:await x.expect('activity',m=>m.phase==='show');
    targets[id(x)]=view.you.target;
    assert.ok([id(a),id(b),id(d)].includes(view.you.target)&&view.you.target!==id(x));
  }
  assert.deepEqual(Object.values(targets).sort(),[id(a),id(b),id(d)].sort());
  c.send('activity',{op:'ribbon',id:'',ribbon:1});
  assert.equal((await c.expect('notice')).message,'That activity has moved on.','only entrants hand out ribbons');
  a.send('activity',{op:'ribbon',id:'',ribbon:3});b.send('activity',{op:'ribbon',id:'',ribbon:7});
  assert.equal((await a.expect('activity',m=>m.you.done)).results,null,'nothing shown until everyone has chosen');
  d.send('activity',{op:'ribbon',id:'',ribbon:10});
  for(const x of [a,b,d])x.send('activity',{op:'ready'});
  const results=await Promise.all([a,b,d].map(x=>x.expect('activity',m=>m.phase==='results')));
  for(const r of results)assert.deepEqual(r.results,results[0].results,'the same list for everyone');
  assert.deepEqual(results[0].results.map(r=>r.to).sort(),[id(a),id(b),id(d)].sort());
  assert.deepEqual(results[0].results.map(r=>r.ribbon).sort((x,y)=>x-y),[3,7,10]);
  a.send('activity',{op:'go'});
  assert.equal((await b.expect('activity',m=>m.phase==='done')).kind,'buildoff');
  assert.equal(w.room.activity,null);
  // The wire v3 client saw none of it as an error and is still in the meet.
  assert.equal(c.room.state,'live');
  assert.ok(c.inbox.every(m=>m.type!=='error'));
});
test('Secret Santa run by the authority: gifts are held, then arrive as ordinary private design offers',async()=>{
  const w=new World({seed:12});
  const crew=await meetup(w,3,{up:30,down:30});
  const [a,b,c]=crew,id=x=>x.room.self,by=key=>crew.find(x=>id(x)===key);
  a.send('activity',{op:'start',kind:'santa',theme:0,mode:'round'});
  b.send('activity',{op:'join'});c.send('activity',{op:'join'});
  await a.expect('activity',m=>m.entrants.length===3);
  a.send('activity',{op:'go'});
  const views=await Promise.all(crew.map(x=>x.expect('activity',m=>m.phase==='design')));
  const target=Object.fromEntries(crew.map((x,i)=>[id(x),views[i].you.target]));
  assert.deepEqual(Object.values(target).sort(),crew.map(id).sort());
  for(const x of crew)assert.notEqual(target[id(x)],id(x));
  // a and b design for their driver; c never gets round to it.
  for(const x of crew)x.inbox.length=0;
  for(const [x,paint] of [[a,'#ff8800'],[b,'#0088ff']]){
    const to=by(target[id(x)]);
    x.send('design',{id:id(to),build:{...to.data.build,paint}});
    await x.expect('offered');
    assert.equal((await x.expect('activity',m=>m.you.done)).results,null);
  }
  await w.run(1500);
  assert.ok(crew.every(x=>!x.take('design')),'nothing is delivered before the reveal');
  // A design for anyone else is still an ordinary, immediate offer.
  const other=crew.find(x=>x!==c&&id(x)!==target[id(c)]);
  await w.run(26000);
  c.send('design',{id:id(other),build:{...other.data.build,number:42}});
  assert.equal((await other.expect('design')).build.number,42);
  a.send('activity',{op:'go'});
  const opened=await Promise.all(crew.map(x=>x.expect('activity',m=>m.phase==='reveal')));
  assert.deepEqual(opened[0].results,opened[1].results);
  assert.equal(opened[0].results.length,3);assert.equal(opened[0].results.filter(r=>r.elf).length,1);
  for(const x of [a,b]){
    const to=by(target[id(x)]),gift=await to.expect('design');
    assert.equal(gift.id,id(x),'the santa is named at the reveal');
    assert.equal(gift.build.paint,x===a?'#ff8800':'#0088ff');
    assert.equal(w.member(to).build.paint,to.data.build.paint,'nothing is applied for them');
  }
  // The driver whose santa did not finish still has a gift in the reveal.
  const left=opened[0].results.find(r=>r.elf);
  assert.equal(left.to,target[id(c)]);assert.equal(left.from,'');
  a.send('activity',{op:'cancel'});
  await b.expect('activity',m=>m.phase==='cancelled');
});
test('an activity survives its host leaving and ends tidily when too few remain',async()=>{
  const w=new World();
  const crew=await meetup(w,3,{up:20,down:20});
  const [a,b,c]=crew;
  a.send('activity',{op:'start',kind:'buildoff',theme:2,mode:'round'});
  b.send('activity',{op:'join'});c.send('activity',{op:'join'});
  await a.expect('activity',m=>m.entrants.length===3);
  a.send('activity',{op:'go'});
  await b.expect('activity',m=>m.phase==='build');
  a.room.leave();
  const after=await b.expect('activity',m=>m.phase==='build'&&m.entrants.length===2);
  assert.equal(b.roster.host,true,'the next driver now paces it');
  c.room.leave();
  await w.until(()=>b.roster.crew.length===1);
  b.send('activity',{op:'go'});
  assert.equal((await b.expect('activity',m=>m.phase==='cancelled')).kind,'buildoff');
  assert.equal(w.member(b).veil,null);
  // And time alone moves a phase on.
  const d=new Driver(w,{});await d.join(b.roster.code);
  b.send('activity',{op:'start',kind:'santa',theme:0,mode:'round'});
  await d.expect('activity',m=>m.kind==='santa'&&m.phase==='gather');
  d.send('activity',{op:'join'});
  await b.expect('activity',m=>m.kind==='santa'&&m.entrants.length===2);
  await w.run(events.TIMING.gather+600);
  assert.equal((await d.expect('activity',m=>m.phase==='design')).kind,'santa');
});
// ---- found by the independent review of this branch ----------------------
test('a block made after the pairing is honoured: nobody is pointed at, credited to or gifted by a driver they cannot see',()=>{
  for(let seed=1;seed<=40;seed++){
    // Build-Off in a round. One giver and their truck fall out with each other during the lineup.
    const crew=ids(3+seed%4),a=events.begin('buildoff',{host:crew[0],now:0});
    for(const id of crew.slice(1))events.enroll(a,id);
    events.advance(a,ctx(seed));events.advance(a,ctx(seed));
    const giver=crew[seed%crew.length],truck=a.pairs[giver];
    const apart=(g,t)=>!((g===giver&&t===truck)||(g===truck&&t===giver));
    const sees=viewer=>id=>apart(viewer,id);
    // Chosen before the block, it no longer stands; afterwards it is refused.
    assert.equal(events.pickRibbon(a,giver,'',3),true);
    assert.equal(events.pickRibbon(a,giver,'',4,apart),false);
    assert.equal(events.viewFor(a,giver,sees(giver)).you.target,'','and the giver is no longer pointed at them');
    assert.equal(events.viewFor(a,truck,sees(truck)).you.target,a.pairs[truck]===giver?'':a.pairs[truck]);
    // Another driver steps out altogether.
    const gone=crew.find(id=>id!==giver&&id!==truck&&a.pairs[id]!==truck)??'';
    if(gone)events.withdraw(a,gone);
    assert.equal(events.advance(a,ctx(seed,{allowed:apart})),'results');
    const left=crew.filter(id=>id!==gone);
    assert.deepEqual(a.results.map(r=>r.to).sort(),left.slice().sort(),'every truck still there has exactly one ribbon');
    const row=a.results.find(r=>r.to===truck);
    assert.equal(row.from,'');assert.equal(row.drawn,true,'drawn for them, credited to nobody');
    if(gone){
      const orphan=a.results.find(r=>r.to===a.pairs[gone]);
      assert.equal(orphan.from,'');assert.equal(orphan.drawn,true,'a truck whose giver left is not forgotten');
    }
    for(const viewer of [giver,truck])assert.ok(events.viewFor(a,viewer,sees(viewer)).results.every(r=>apart(viewer,r.to)&&apart(viewer,r.from)));
    // Secret Santa. The same falling out after the draw.
    const b=events.begin('santa',{host:crew[0],now:0});
    for(const id of crew.slice(1))events.enroll(b,id);
    events.advance(b,ctx(seed));
    const santa=crew[(seed+1)%crew.length],to=b.pairs[santa],split=(g,t)=>!((g===santa&&t===to)||(g===to&&t===santa));
    for(const id of crew)assert.equal(events.wrapGift(b,id,b.pairs[id],{...ctx(seed).builds[b.pairs[id]],paint:'#654321'}),true);
    assert.equal(events.viewFor(b,santa,id=>split(santa,id)).you.target,'');
    assert.equal(events.advance(b,ctx(seed,{allowed:split})),'reveal');
    const gift=b.results.find(r=>r.to===to);
    assert.equal(gift.elf,true);assert.equal(gift.from,'');assert.notEqual(gift.build.paint,'#654321','the blocked santa’s design is not delivered');
    // A two-driver swap is across the block both ways; otherwise only one gift is.
    assert.equal(b.results.filter(r=>r.elf).length,b.pairs[to]===santa?2:1);
  }
  // In free mode a ribbon cannot name a truck its giver cannot see.
  const crew=ids(3),f=events.begin('buildoff',{host:crew[0],mode:'free',now:0});
  for(const id of crew.slice(1))events.enroll(f,id);
  events.advance(f,ctx(1));events.advance(f,ctx(1));
  assert.equal(events.pickRibbon(f,crew[1],crew[2],2,()=>false),false);
  assert.equal(events.pickRibbon(f,crew[1],crew[2],2,()=>true),true);
  // A gift cannot be wrapped for a driver who has stepped out.
  const g=events.begin('santa',{host:crew[0],now:0});
  for(const id of crew.slice(1))events.enroll(g,id);
  events.advance(g,ctx(3));
  const out=g.pairs[crew[0]];events.withdraw(g,out);
  assert.equal(events.wrapGift(g,crew[0],out,ctx(3).builds[out]),false);
  assert.equal(events.viewFor(g,crew[0]).you.target,'');
});
// Three drivers and a Secret Santa as far as the design phase. With three
// the draw is always a ring, so exactly one pair does not involve the host.
async function santaRing(seed){
  const w=new World({seed});
  const crew=await meetup(w,3,{up:20,down:20});
  const [a]=crew,id=x=>x.room.self,by=key=>crew.find(x=>id(x)===key);
  a.send('activity',{op:'start',kind:'santa',theme:0,mode:'round'});
  for(const x of crew.slice(1))x.send('activity',{op:'join'});
  await a.expect('activity',m=>m.entrants.length===3);
  a.send('activity',{op:'go'});
  const views=await Promise.all(crew.map(x=>x.expect('activity',m=>m.phase==='design')));
  const target=Object.fromEntries(crew.map((x,i)=>[id(x),views[i].you.target]));
  const santa=crew.find(x=>x!==a&&target[id(x)]!==id(a)),recipient=by(target[id(santa)]);
  for(const x of crew){
    const to=by(target[id(x)]);
    x.send('design',{id:id(to),build:{...to.data.build,paint:x===santa?'#00ff00':'#8800ff'}});
    await x.expect('offered');
  }
  for(const x of crew)x.inbox.length=0;
  return {w,crew,a,santa,recipient,id,tagFor:(viewer,other)=>viewer.roster.crew.find(o=>o.id===id(other)).tag};
}
test('Secret Santa: a gift from a driver blocked since the draw is never delivered, and a mute hides it quietly',async()=>{
  {
    const {w,a,santa,recipient,id,tagFor}=await santaRing(31);
    recipient.data.blocks.push(tagFor(recipient,santa));recipient.room.privacy();
    await w.until(()=>!recipient.roster.crew.some(o=>o.id===id(santa)));
    assert.equal((await santa.expect('activity',m=>m.phase==='design')).you.target,'','the santa is no longer told who they had');
    a.send('activity',{op:'go'});
    const opened=await recipient.expect('activity',m=>m.phase==='reveal');
    const mine=opened.results.find(r=>r.to===id(recipient));
    assert.equal(mine.elf,true);assert.equal(mine.from,'');assert.notEqual(mine.build.paint,'#00ff00');
    assert.ok(opened.results.every(r=>r.to!==id(santa)&&r.from!==id(santa)));
    await w.run(1500);
    // Before: the blocked driver's design arrived as a private offer, with their id on it.
    assert.equal(recipient.take('design'),null);
    assert.ok((await santa.expect('activity',m=>m.phase==='reveal')).results.every(r=>r.to!==id(recipient)&&r.from!==id(recipient)));
    assert.equal((await a.expect('activity',m=>m.phase==='reveal')).results.length,3,'the host still sees the whole reveal');
  }
  {
    const {w,a,santa,recipient,id,tagFor}=await santaRing(32);
    recipient.data.mutes.push(tagFor(recipient,santa));recipient.room.privacy();
    await w.run(400);
    a.send('activity',{op:'go'});
    const opened=await santa.expect('activity',m=>m.phase==='reveal');
    const row=opened.results.find(r=>r.to===id(recipient));
    assert.equal(row.elf,false);assert.equal(row.from,id(santa));assert.equal(row.build.paint,'#00ff00','nothing tells the santa they were muted');
    await w.run(1500);
    assert.equal(recipient.take('design'),null,'but no offer from someone they muted pops up');
    assert.ok(a.take('design')||santa.take('design'),'the other gifts arrive as usual');
  }
});
test('a Build-Off truck stays under wraps on the clubhouse wall, and from a design offer, as well as in the meet',async()=>{
  // A store that keeps clubhouses in memory, as an operator's data folder would on disk.
  const w=new World({store:Object.assign(openStore(''),{durable:true})});
  const [a,b,c]=await meetup(w,3,{up:20,down:20}),id=x=>x.room.self;
  const walls=d=>{const seen=[];for(let m;(m=d.take('club'));)seen.push(m);return seen};
  a.send('club',{op:'found'});
  await w.until(()=>!!b.room.club);
  b.send('club',{op:'join'});
  await w.until(()=>b.room.club.role==='member');
  a.send('activity',{op:'start',kind:'buildoff',theme:0,mode:'round'});
  await b.expect('activity',m=>m.phase==='gather');
  b.send('activity',{op:'join'});
  await a.expect('activity',m=>m.entrants.length===2);
  a.send('activity',{op:'go'});
  await b.expect('activity',m=>m.phase==='build');
  const before=a.data.build,other=fleet.find(f=>f.id!==before.id).id;
  walls(b);
  // a swaps to a different truck altogether and repaints it.
  a.data.build={...factory(other),paint:'#abcdef'};a.room.commit();
  await w.until(()=>w.member(a).build.paint==='#abcdef');
  await w.run(600);
  assert.equal(b.roster.crew.find(o=>o.id===id(a)).build.id,before.id,'hidden in the meet');
  // The wall names a member who is here and leaves the truck to the meet's
  // own roster, so there is nothing on it to give the build away, and it is
  // not sent again for a garage edit. Before, it showed the new build.
  assert.deepEqual(walls(b),[]);
  const entry=b.room.club.members.find(x=>x.id===id(a));
  assert.equal(entry.build,null);assert.equal(entry.alias,null);
  assert.equal(w.room.house.members[0].build.id,before.id,'the roster keeps the truck they arrived with until they leave');
  // A design offer is judged against the truck the sender can see. Before,
  // "that truck changed" for the shown model and "sent" for the real one told the sender which it was.
  for(const x of [a,b,c])x.inbox.length=0;
  c.send('design',{id:id(a),build:{...factory(other),number:7}});
  assert.equal((await c.expect('notice')).message,'That truck changed or left the garage.');
  c.send('design',{id:id(a),build:{...before,number:7}});
  await c.expect('offered');
  await w.run(600);
  assert.equal(a.take('design'),null,'and an offer for the truck that is no longer there is quietly not delivered');
  for(const x of [a,b])x.send('activity',{op:'ready'});
  await b.expect('activity',m=>m.phase==='show');
  await w.until(()=>b.roster.crew.find(o=>o.id===id(a)).build.paint==='#abcdef');
  assert.deepEqual(walls(b),[],'the lineup is revealed in the meet; the wall has nothing to add');
  a.room.leave();
  await w.until(()=>b.roster.crew.length===2);
  assert.equal(w.room.house.members[0].build.paint,'#abcdef','and what they left with is what the wall remembers');
  assert.equal((await b.expect('club',m=>m.members.some(x=>!x.id))).members.find(x=>!x.id).build.paint,'#abcdef');
});
test('handing the meet on tells everyone left what has become of the activity',async()=>{
  const w=new World();
  const crew=await meetup(w,4,{up:20,down:20});
  const [a,b,c,d]=crew,id=x=>x.room.self;
  a.send('activity',{op:'start',kind:'buildoff',theme:2,mode:'round'});
  for(const x of [b,c,d])x.send('activity',{op:'join'});
  await a.expect('activity',m=>m.entrants.length===4);
  // c has blocked b. Both stay while a hosts.
  c.data.blocks.push(c.roster.crew.find(o=>o.id===id(b)).tag);c.room.privacy();
  await w.until(()=>b.roster.crew.length===3);
  for(const x of crew)x.inbox.length=0;
  // a hands the meet to b. c cannot be in b's meet, and leaves the activity with the room.
  a.send('transfer',{id:id(b)});
  await w.until(()=>c.room.state==='solo');
  assert.deepEqual(w.room.activity.entrants.slice().sort(),[id(a),id(b),id(d)].sort());
  // Before: nobody was told, and d went on being shown four entrants.
  await w.run(500);
  for(const x of [a,b,d])assert.deepEqual(x.room.activity.entrants.slice().sort(),[id(a),id(b),id(d)].sort());
});
