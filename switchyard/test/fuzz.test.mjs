// Message fuzz. Fourteen real clients on the virtual clock send the real
// authority a long seeded stream of plausible, out-of-place and malformed
// messages, while drivers are removed, drop, resume and come back. Nothing a
// client sends may fault the server or leave a meet inconsistent.
//
//   node test/fuzz.test.mjs            the seeds CI runs
//   SY_FUZZ=40 node --test test/fuzz.test.mjs     forty more seeds
import test from 'node:test';
import assert from 'node:assert/strict';
import {World,Driver} from './harness.mjs';
import {visible} from '../server/club.mjs';
import {openStore} from '../server/store.mjs';
import {random,routes,pointsOfInterest} from '../shared/roads.mjs';
import {factory,fleet,palette,MAX_CREW,REPORTS,SIGNALS} from '../shared/catalog.mjs';
import {CLUB} from '../shared/clubhouse.mjs';
import {THEMES,RIBBONS,KINDS,MODES,PHASES} from '../shared/activities.mjs';

const junk=[null,-1,0,1.5,1e9,2**53,'','x','x'.repeat(60),[],{},true,false,[[]],{a:1},'__proto__','constructor','0','garage',[1,2,3],-0,'ABCDEFGH2345'];
function fuzzer(seed,crowded=false){
  const rng=random(seed);
  const int=n=>Math.floor(rng()*n),pick=list=>list[int(list.length)],chance=p=>rng()<p;
  const build=()=>({...factory(pick(fleet).id),paint:palette[int(20)][1],accent:palette[int(20)][1],number:int(100)});
  // What this driver could name: anyone in their roster or on their crew wall.
  const ids=d=>d.roster?.crew.filter(o=>o.id!==d.room.self).map(o=>o.id)??[];
  const tags=d=>[...(d.roster?.crew.map(o=>o.tag)??[]),...(d.room.club?.members.map(m=>m.tag)??[])].filter(Boolean);
  const anyId=d=>chance(.9)&&ids(d).length?pick(ids(d)):chance(.5)?d.room.self:'nobody000000';
  const anyTag=d=>chance(.9)&&tags(d).length?pick(tags(d)):'t'.repeat(16);
  const some=list=>list.filter(()=>chance(.3)).slice(0,8);
  const makers=[
    [14,d=>({type:'signal',index:chance(.5)?SIGNALS.length-1:int(SIGNALS.length)})],
    [8,d=>({type:'custom',build:build()})],
    [8,d=>({type:'zone',zone:pick(['garage','road','road'])})],
    [5,d=>({type:'lights',on:chance(.5)})],
    [5,d=>({type:'profile',alias:int(256)})],
    [7,d=>({type:'privacy',blocks:chance(.75)?[]:some(tags(d)),mutes:some(tags(d))})],
    [6,d=>({type:'design',id:anyId(d),build:chance(.6)?{...(d.roster?.crew.find(o=>o.id!==d.room.self)?.build??build())}:build()})],
    [4,d=>({type:'report',id:anyId(d),reason:int(REPORTS.length)})],
    [5,d=>({type:'jump',to:chance(.5)?pick(['road','pad','start']):int(pointsOfInterest.length)})],
    [4,d=>({type:'route',index:int(routes.length+1)-1})],
    [4,d=>({type:'ride',start:d.offer?.start??d.run?.start??int(1e6),join:chance(.7)})],
    [3,d=>({type:'stop'})],
    [3,d=>({type:'pin',index:int(pointsOfInterest.length+1)-1})],
    [3,d=>({type:'scene',time:int(4),weather:int(3)})],
    [3,d=>({type:'lock',on:chance(.4)})],
    [2,d=>({type:'rotate'})],
    [2,d=>({type:'extend'})],
    [2,d=>({type:'kick',id:anyId(d)})],
    [2,d=>({type:'transfer',id:anyId(d)})],
    [.6,d=>({type:'leave'})],
    [.2,d=>({type:'close'})],
    [5,d=>({type:'activity',op:'start',kind:pick(KINDS),theme:int(THEMES.length),mode:pick(MODES)})],
    [6,d=>({type:'activity',op:pick(['join','join','ready','ready','leave'])})],
    [5,d=>({type:'activity',op:pick(['go','go','go','cancel'])})],
    [4,d=>({type:'activity',op:'ribbon',id:chance(.5)?'':anyId(d),ribbon:int(RIBBONS.length)})],
    [3,d=>({type:'club',op:'found'})],
    [4,d=>({type:'club',op:pick(['join','join','join','leave','renew','rename'])})],
    [.4,d=>({type:'club',op:'retire'})],
    [2,d=>({type:'club',op:'open',on:chance(.7)})],
    [3,d=>({type:'club',op:pick(['drop','hand']),tag:anyTag(d)})],
    [2,d=>({type:'club',op:'keeper',tag:anyTag(d),on:chance(.6)})],
    [1,d=>({type:'drive',seq:int(5000)+1,u:{gas:rng(),brake:0,steer:rng()*2-1,hand:false}})],
    [1,d=>({type:'drive',seq:int(5000)+1,e:int(4),steps:[[int(1001),int(1001),int(2001)-1000,int(2),1+int(60)]]})]
  ];
  const total=makers.reduce((n,[weight])=>n+weight,0);
  // The next sensible move in whatever garage activity is running, so that
  // runs get as far as the lineup and the reveal instead of fizzling out.
  function next(d){
    const a=d.room.activity,host=d.roster?.host;
    if(!a)return host&&chance(.5)?{type:'activity',op:'start',kind:pick(KINDS),theme:int(THEMES.length),mode:pick(MODES)}:null;
    if(a.phase==='gather')return !a.you.in?{type:'activity',op:'join'}:host&&a.entrants.length>1?{type:'activity',op:'go'}:null;
    if(a.you.in){
      const to=a.you.target&&d.roster?.crew.find(o=>o.id===a.you.target);
      if(a.kind==='santa'&&a.phase==='design'&&!a.you.done&&to)return {type:'design',id:to.id,build:{...to.build,paint:palette[int(20)][1]}};
      if(a.kind==='buildoff'&&a.phase==='show'&&!a.you.done)return {type:'activity',op:'ribbon',id:a.mode==='round'?'':anyId(d),ribbon:int(RIBBONS.length)};
      if(['build','design','show'].includes(a.phase)&&!a.you.ready)return {type:'activity',op:'ready'};
    }
    return host&&chance(.4)?{type:'activity',op:'go'}:null;
  }
  // In a crowded run most of what would empty a meet is left unsaid, so
  // meets stay full and the rules for a full meet get their turn.
  // And few clubhouses are founded, so that everyone ends up at the same ones.
  const emptying=m=>['leave','close','kick','rotate','lock'].includes(m.type)||(m.type==='privacy'&&m.blocks.length)||
    (m.type==='club'&&['retire','leave','drop','found'].includes(m.op))||(m.type==='club'&&m.op==='open'&&!m.on);
  function message(d){
    let m=chance(.3)?next(d):null;
    for(let tries=0;!m&&tries<4;tries++){
      let roll=rng()*total;
      for(const [weight,make] of makers){roll-=weight;if(roll<=0){m=make(d);break}}
      if(m&&crowded&&emptying(m)&&chance(.85))m=null;
    }
    m??=makers[0][1](d);
    // One in twelve is damaged in some way a broken or hostile client might manage.
    if(chance(1/12)){
      const keys=Object.keys(m);
      switch(int(7)){
        case 0:delete m[pick(keys)];break;
        case 1:m[pick(['x','id','op','__proto__','build','tag'])]=pick(junk);break;
        case 2:m[pick(keys)]=pick(junk);break;
        case 3:m.type=pick(['','enter','proof','verified','room','snap','constructor',7]);break;
        case 4:return pick(['[]','"club"','5','null','{','{"type":','{"type":"signal","index":1}{}','\u0000']);
        case 5:if(m.build)m.build={...m.build,[pick(Object.keys(m.build))]:pick(junk)};else m[pick(keys)]=pick(junk);break;
        default:if(m.steps)m.steps=pick([[],[[]],[[1,2,3,4]],[[0,0,0,0,0]],[[0,0,0,0,61]],Array.from({length:30},()=>[0,0,0,0,1]),'steps']);else m[pick(keys)]=pick(junk);
      }
    }
    return JSON.stringify(m);
  }
  return {rng,int,pick,chance,message,build};
}
// Everything that must hold between messages, whatever was sent.
function consistent(w,store,note){
  const c=w.club,say=text=>note+': '+text;
  assert.equal(c.stats.faults,0,say('the server faulted: '+c.lastFault));
  assert.equal(c.codes.size,c.rooms.size,say('one invite per meet'));
  let seats=0;
  for(const r of c.rooms){
    const host=r.members.get(r.host);
    assert.ok(r.members.size>=1&&r.members.size<=MAX_CREW,say('a meet has one to six drivers'));
    assert.ok(host,say('a meet has a host who is in it'));
    assert.equal(c.codes.get(r.code),r,say('its invite leads to it'));
    const slots=new Set();
    for(const p of r.members.values()){
      seats++;slots.add(p.slot);
      assert.ok(visible(host,p),say('the host can see every seat'));
      assert.equal(p.room,r);assert.equal(c.accounts.get(p.key),p,say('one seat per device'));
      assert.equal(c.tickets.get(p.ticket),p,say('every seat has its ticket'));
      assert.ok(p.slot>=0&&p.slot<MAX_CREW&&['garage','road'].includes(p.zone));
      assert.ok(!r.banned.has(p.key),say('nobody removed is still seated'));
      for(const k of ['x','z','yaw','speed','turn','travel'])assert.ok(Number.isFinite(p.v[k]),say('a truck’s '+k+' is a number'));
      assert.ok(!p.riding||r.run,say('nobody rides a relay that is not running'));
      assert.ok(p.stream===null||p.stream.queued<=120,say('the input queue is bounded'));
    }
    assert.equal(slots.size,r.members.size,say('seats are not shared'));
    if(r.house){
      assert.equal(c.live.get(r.house.id),r);assert.equal(c.houses.get(r.house.id),r.house,say('a clubhouse meet belongs to a clubhouse that exists'));
      assert.ok([...r.members.values()].some(p=>r.house.members.some(m=>m.key===p.key)),say('and has someone from that clubhouse in it'));
    }else{assert.equal(r.sealed,false);assert.equal(r.charter,null)}
    assert.ok(!c.yields(r,host),say('the host has not blocked anyone here who is above them'));
    const a=r.activity;
    if(a){
      assert.ok(PHASES[a.kind].includes(a.phase),say('an activity is in a phase of its kind'));
      for(const id of a.entrants)assert.ok(r.members.has(id),say('only drivers who are here take part'));
    }
  }
  assert.equal(c.accounts.size,seats);
  // Every meet is counted against one visitor, and nobody beyond their allowance.
  let counted=0;
  for(const [key,v] of c.visitors.seen){
    assert.ok(v.rooms>=0&&v.rooms<=v.maxRooms,say('a visitor is hosting no more meets than they may'));
    if(!key.endsWith('::/48'))counted+=v.rooms;
  }
  assert.equal(counted,c.rooms.size,say('each meet counts against exactly one visitor'));
  for(const [ticket,p] of c.tickets){
    assert.equal(p.room.members.get(p.id),p,say('no ticket outlives its seat'));
    assert.ok(p.ticket===ticket||p.spare===ticket);
  }
  assert.ok(c.tickets.size<=2*seats);
  assert.equal(c.sessions.size,c.sockets.size);
  assert.ok(c.sockets.size<=w.drivers.length*2,say('no sockets are left behind'));
  assert.equal(c.houseCodes.size,2*c.houses.size,say('each clubhouse has exactly its invite and its door'));
  assert.ok(c.houses.size<=CLUB.total);
  for(const h of c.houses.values()){
    assert.equal(c.houseCodes.get(h.code),h);assert.equal(c.houseCodes.get(h.door),h);
    assert.equal(h.members.filter(m=>m.role==='founder').length,h.members.length?1:0,say('a clubhouse with members has one founder'));
    assert.ok(h.members.length<=CLUB.members&&h.members.filter(m=>m.role==='keeper').length<=CLUB.keepers&&h.banned.length<=CLUB.banned);
    assert.equal(new Set(h.members.map(m=>m.key)).size,h.members.length);
    assert.ok(h.members.every(m=>!h.banned.includes(m.key)),say('nobody dropped is still on a roster'));
    assert.deepEqual(store.clubs.get(h.id),h,say('what is stored is what is live'));
  }
  for(const [id,r] of c.live)assert.ok(c.rooms.has(r)&&r.house?.id===id);
  assert.equal(store.clubs.all().length,c.houses.size);
}
// What the drivers themselves were told, once the network has gone quiet.
function agreed(w,note){
  for(const r of w.club.rooms){
    for(const p of r.members.values()){
      const d=w.drivers.find(x=>x.room.self===p.id);
      if(!d||!p.ws||!d.room.active||!d.roster)continue;
      const shown=d.roster.crew.map(o=>o.id).sort(),real=[...r.members.values()].filter(o=>visible(p,o)).map(o=>o.id).sort();
      assert.deepEqual(shown,real,note+': a driver’s roster is exactly the seats they may see');
      assert.equal(d.roster.host,r.host===p.id);
      if(r.host===p.id)assert.equal(shown.length,r.members.size,note+': and the host’s roster is every seat');
      assert.equal(d.room.club?.id??'',r.house?.id??'',note+': the crew wall is shown in a clubhouse meet and only there');
      assert.equal(d.room.activity?.kind??'',r.activity?.kind??'',note+': a driver is shown the activity that is running, and none when none is');
      if(r.activity)assert.equal(d.room.activity.phase,r.activity.phase);
      if(d.room.club&&d.room.club.role!=='member')assert.equal(d.room.club.size,r.house.members.length);
      if(d.room.club?.role==='member')assert.equal(d.room.club.size,d.room.club.members.length);
      // Nobody is shown a callsign or truck on the wall for someone who is here.
      for(const m of d.room.club?.members??[])assert.equal(m.build===null,!!m.id,note+': the wall leaves those present to the roster');
    }
  }
}
async function campaign(seed,messages){
  const f=fuzzer(seed,seed%3===0);
  const store=Object.assign(openStore(''),{durable:true});
  // Short graces, so that seats running out and hosts being replaced for
  // being away both happen many times within a run.
  // One run in four gives each address a single meet, so that meets change
  // hands to visitors who have no room for them.
  const w=new World({seed,store,graceMs:20000,hostGraceMs:6000,limits:seed%4===1?{visitorRooms:1}:undefined});
  const reached={faults:0,sent:0,closed:0,houses:0,phases:new Set(),relays:0,removed:0,bumped:0,convoys:0,rooms:0};
  const drivers=[];
  for(let i=0;i<14;i++){
    const d=new Driver(w,{up:5+i*4,down:5+i*3,jitter:4,alias:10+i,phase:i*1.3,visitor:i<10?'198.51.100.'+(i%5):'local',build:f.build()});
    const base=d.network.bind(d);
    d.met=new Set();
    d.network=m=>{
      if(m.type==='club')for(const x of m.members??[])if(x.tag)d.met.add(x.tag);
      if(m.type==='room')for(const o of m.crew)if(o.tag)d.met.add(o.tag);
      if(m.type==='activity'&&m.kind)reached.phases.add(m.kind+':'+m.phase);
      if(m.type==='convoy'&&m.ids.length)reached.convoys++;
      if(m.type==='status'&&m.state==='solo'){d.roster=null;if(/removed/.test(m.message))reached.removed++;if(/needed a seat/.test(m.message))reached.bumped++}
      base(m);
      // The headless driver follows the authority on where it is, as the player does.
      if(m.type==='room')d.mode=d.room.me?.zone==='road'?'drive':'garage';
    };
    d.control=()=>({gas:f.rng(),brake:f.chance(.1)?1:0,steer:f.rng()*2-1,hand:false});
    drivers.push(d);
  }
  // Anyone left without a meet starts one or tries a code they could know:
  // a live invite, a clubhouse invite or door, or one that has gone stale.
  // One run in three is crowded: almost everyone heads for the same few
  // clubhouses, so meets fill up and those who look after them arrive to
  // find no seat.
  const known=[],crowded=seed%3===0;
  let over=false,invite='';
  const director=()=>{
    if(over)return;
    for(const d of drivers){
      if(d.roster?.code)known.push(d.roster.code);
      for(const code of [d.room.club?.code,d.room.club?.door])if(code)known.push(code);
      if(d.room.club?.code)invite=d.room.club.code;
      // Each member keeps their own door, as the player would.
      if(d.room.club?.door)d.door=d.room.club.door;
    }
    if(known.length>40)known.splice(0,known.length-40);
    const starts=[];
    for(const d of drivers){
      // In a crowded run a driver alone in a meet of their own gives it up
      // for the clubhouse everyone is going to.
      if(crowded&&invite&&d.room.active&&!d.room.club&&d.roster?.crew.length===1&&f.chance(.3))d.room.leave();
      if(d.room.state!=='solo'||d.room.ws||!f.chance(.5))continue;
      // Sometimes they arrive already blocking people they have met before.
      d.data.blocks=f.chance(crowded?.08:.3)?[...d.met].filter(()=>f.chance(.25)).slice(0,6):[];
      const code=crowded&&f.chance(.95)?(d.door&&f.chance(.6)?d.door:invite):known.length&&f.chance(.8)?f.pick(known):'';
      starts.push(code?d.room.start('join',code):d.room.start('host'));
    }
    return starts.length?Promise.all(starts):undefined;
  };
  w.every(300,director);
  for(let i=0;i<messages;i++){
    const ready=drivers.filter(x=>x.room.active&&x.room.ws?.readyState===1),d=f.pick(ready.length?ready:drivers);
    if(ready.length){d.room.ws.send(f.message(d));reached.sent++}
    await w.run(6+f.int(8));
    if(i%400===399){
      consistent(w,store,'seed '+seed+' after '+(i+1));
      for(const x of drivers){x.inbox.length=0;x.fixes.length=0;x.notes.length=0}
      reached.houses=Math.max(reached.houses,w.club.houses.size);reached.rooms=Math.max(reached.rooms,w.club.rooms.size);
      if([...w.club.rooms].some(r=>r.run))reached.relays++;
    }
    // Now and then a connection just dies, or the operator's sweep runs.
    if(f.chance(.002)){d.link?.sever();reached.closed++}
    if(f.chance(.001))w.club.service();
    // Half way through the server is replaced. Clubhouses come back from
    // the store; every meet ends and is started again by whoever returns.
    if(i===messages>>1){
      const before=[...w.club.houses.keys()].sort();
      w.restart();
      assert.deepEqual([...w.club.houses.keys()].sort(),before,'seed '+seed+': clubhouses survive a restart');
      await w.run(500);
    }
  }
  // Let reconnects finish and everything in flight land, then compare what
  // the drivers were told with what the authority holds.
  over=true;
  await w.until(()=>drivers.every(d=>['live','solo'].includes(d.room.state)),60000,250);
  await w.run(1500);
  consistent(w,store,'seed '+seed+' at the end');
  agreed(w,'seed '+seed);
  // Everyone goes home. A seat whose driver never heard they had it (the
  // reply was lost with the connection) is held for the grace and then let
  // go. After that nothing is left held.
  // (Someone may be mid-reconnect at this instant; they stop trying.)
  for(const d of drivers)d.room.leave();
  await w.run(23000);
  w.club.sweep(Math.floor(w.t)+20000);
  await w.run(500);
  assert.equal(w.club.rooms.size+w.club.accounts.size+w.club.tickets.size+w.club.codes.size+w.club.live.size,0,'seed '+seed+': an empty server holds nothing');
  for(const v of w.club.visitors.seen.values())assert.equal(v.rooms,0,'seed '+seed+': every room allowance was handed back');
  reached.faults=w.club.stats.faults;
  return reached;
}
const extra=Number(process.env.SY_FUZZ)||0;
test('a long stream of random, misplaced and malformed messages never faults the server or leaves a meet inconsistent',async()=>{
  const seeds=extra?Array.from({length:extra},(_,i)=>1000+i):[3,17,58];
  const seen={sent:0,phases:new Set(),houses:0,relays:0,removed:0,bumped:0,convoys:0,rooms:0,closed:0};
  for(const seed of seeds){
    const r=await campaign(seed,extra?6000:5000);
    for(const k of ['sent','relays','removed','bumped','convoys','closed'])seen[k]+=r[k];
    for(const p of r.phases)seen.phases.add(p);
    seen.houses=Math.max(seen.houses,r.houses);seen.rooms=Math.max(seen.rooms,r.rooms);
  }
  // The run has to have gone somewhere, or passing means nothing.
  assert.ok(seen.sent>seeds.length*4000,'messages delivered: '+seen.sent);
  assert.ok(seen.rooms>=3&&seen.houses>=1&&seen.removed>=5&&seen.relays>=1&&seen.bumped>=1,JSON.stringify({...seen,phases:[...seen.phases]}));
  for(const phase of ['buildoff:build','buildoff:show','buildoff:results','santa:design','santa:reveal'])assert.ok(seen.phases.has(phase),'reached '+phase+' ('+[...seen.phases].join(' ')+')');
  if(extra||process.env.SY_FUZZ_REPORT)console.log('fuzz',JSON.stringify({...seen,phases:[...seen.phases].sort()}));
});
