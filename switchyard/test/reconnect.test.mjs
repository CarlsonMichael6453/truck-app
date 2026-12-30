// Dropped and half-open connections, host hand-over and restarts, on the
// virtual clock. These drive the shipped client/room.mjs retry logic against
// the real authority.
import test from 'node:test';
import assert from 'node:assert/strict';
import {World,Driver,follow,meetup,roughen} from './harness.mjs';
import {SILENCE} from '../client/room.mjs';
import {routes} from '../shared/roads.mjs';
import {idle} from '../shared/drive.mjs';
import {MAX_CREW} from '../shared/catalog.mjs';
import {openStore} from '../server/store.mjs';

const gas=()=>({...idle(),gas:1});
test('a clean drop resumes on its own with the same seat, truck and host role',async()=>{
  const w=new World();
  const [a,b]=await meetup(w,2,{up:40,down:40});
  await a.toRoad();a.control=gas;
  await w.run(2500);
  const p=w.member(a),id=a.room.self,ticket=a.room.ticket,travelled=p.v.travel;
  assert.ok(p.v.speed>5);
  a.link.sever();
  await w.until(()=>b.roster.crew[0].online===false);
  assert.equal(p.v.speed,0,'truck stopped while away');
  await w.until(()=>a.room.active,6000);
  assert.equal(a.room.self,id);assert.notEqual(a.room.ticket,ticket);
  assert.equal(a.entered.resumed,true);assert.equal(a.entered.slot,0);
  await w.until(()=>b.roster.crew[0].online===true);
  assert.equal(a.roster.host,true,'still host after a short drop');
  assert.equal(w.room.members.size,2);
  await w.run(2500);
  assert.ok(p.v.speed>5&&p.v.travel>travelled,'driving again');
  assert.ok(a.notes.includes('Reconnecting to your crew…'));
});
test('a phone that changes network is back within seconds, not thrown out',async()=>{
  const w=new World();
  const [a,b]=await meetup(w,2,{up:60,down:60});
  await b.toRoad();b.control=gas;
  await w.run(2000);
  const p=w.member(b),id=b.room.self,old=p.ws,cut=w.t;
  // The path dies silently. The authority still believes the socket is fine.
  b.link.blackhole();
  await w.run(SILENCE-1200);
  assert.equal(p.ws,old,'authority has not noticed yet');
  assert.equal(b.room.state,'live','client still waiting');
  await w.until(()=>b.room.active&&p.ws!==old,6000);
  assert.ok(w.t-cut<SILENCE+3000,'recovered '+Math.round(w.t-cut)+' ms after the path died');
  assert.equal(b.room.self,id);assert.equal(b.entered.resumed,true);
  assert.equal(w.room.members.size,2);
  assert.ok(!b.notes.some(n=>/expired/.test(n)),'0.9 answered "expired" here and dropped the driver to solo');
  // The abandoned socket finally closes much later and must not unseat anyone.
  await w.run(40000);
  assert.ok(p.ws&&p.ws!==old);assert.equal(b.room.state,'live');
  assert.equal(a.roster.crew.find(o=>o.id===id).online,true);
});
test('a rotated ticket that never arrived does not strand the seat',async()=>{
  const w=new World();
  const [a,b]=await meetup(w,2,{up:50,down:50});
  const p=w.member(b),first=b.room.ticket;
  b.link.sever();
  // The resume reaches the authority, which rotates the ticket, and then
  // the reply is lost.
  await w.until(()=>!p.ws);
  await w.until(()=>!!p.ws&&p.ws===b.link.server,8000,1);
  b.link.blackhole();
  assert.equal(b.room.active,false);assert.equal(b.room.ticket,first,'client still holds the old ticket');
  await w.until(()=>b.room.active,20000);
  assert.notEqual(b.room.ticket,first);
  assert.equal(w.room.members.size,2);
  // Once the client has spoken on the new connection the old ticket is dead.
  await w.until(()=>!p.spare);
  const thief=new Driver(w,{up:10,down:10});
  thief.keys=b.keys;
  await thief.room.start('resume',first);
  await w.until(()=>thief.state==='solo');
  assert.match(thief.notes.at(-1),/expired/);
  assert.equal(b.room.state,'live');
});
test('a host away longer than the host grace hands the meet to a connected driver and keeps their own seat',async()=>{
  const w=new World({hostGraceMs:4000,graceMs:30000});
  const [a,b,c]=await meetup(w,3,{up:40,down:40});
  const code=a.roster.code,host=a.room.self;
  const gone=w.t;
  a.vanish();
  // Two missed pings tell the authority, then the host grace runs.
  await w.until(()=>!w.member(a).ws,11000);
  await w.run(3000);
  assert.equal(w.room.host,host,'inside the host grace nothing changes');
  await w.until(()=>b.roster.host===true,3000);
  assert.ok(w.t-gone<10000+4000+500,'handed over '+Math.round((w.t-gone)/1000)+' s after the host vanished');
  assert.equal(c.roster.host,false);
  assert.notEqual(b.roster.code,code,'new host, new invite');
  assert.equal(w.room.members.size,3,'the old host still has a seat');
  assert.equal(b.roster.crew.find(o=>o.id===host).online,false);
  // The new host can manage the meet straight away.
  b.send('scene',{time:3,weather:2});
  await w.until(()=>c.roster.weather===2);
  await a.online();
  await w.until(()=>a.room.active,8000);
  assert.equal(a.room.self,host);assert.equal(a.roster.host,false,'back as a guest');
  assert.equal(a.entered.slot,0);
  assert.equal(a.roster.weather,2);
});
test('a seat is released when the grace runs out, and the driver is told plainly',async()=>{
  const w=new World({graceMs:9000,hostGraceMs:3000});
  const [a,b]=await meetup(w,2,{up:30,down:30});
  b.vanish();
  await w.until(()=>a.roster.crew.length===1,10000+9000+1000);
  assert.equal(w.room.members.size,1);assert.equal(w.club.tickets.size,1);
  await w.until(()=>b.room.state==='solo',20000);
  assert.equal(b.notes.at(-1),'Connection lost. You can keep driving solo.');
  assert.equal(b.room.ticket,'');
  // And the seat can be filled again.
  const c=new Driver(w,{});
  await c.join(a.roster.code);
  assert.equal(c.entered.slot,1);
});
test('the same device joining again reclaims its seat instead of being told it is already connected',async()=>{
  const w=new World();
  const [a,b]=await meetup(w,2,{up:30,down:30});
  const p=w.member(b),id=b.room.self;
  // The tab was discarded: no ticket, and the authority has not seen the
  // old socket close.
  b.link.blackhole();
  const again=new Driver(w,{up:30,down:30});again.keys=b.keys;
  await again.join(a.roster.code);
  assert.equal(again.room.self,id);assert.equal(again.entered.resumed,true);assert.equal(again.entered.slot,1);
  assert.equal(w.room.members.size,2);
  assert.equal(p.ws,again.link.server);
  // A second meet while really connected elsewhere is still refused.
  const other=new Driver(w,{});await other.host();
  const twin=new Driver(w,{});twin.keys=b.keys;
  await twin.room.start('join',other.roster.code);
  await w.until(()=>twin.state==='solo');
  assert.equal(twin.notes.at(-1),'This guest is already connected in another window.');
  // Once the first seat has dropped, moving on is allowed and frees it.
  again.link.sever();again.vanish();
  await w.until(()=>!p.ws);
  await twin.join(other.roster.code);
  assert.equal(twin.entered.resumed,false);
  await w.until(()=>a.roster.crew.length===1);
  assert.equal(w.club.accounts.size,3);
});
test('six drivers at 100 to 300 ms finish a relay through a network change, a drop and a host hand-over',async()=>{
  const w=new World({seed:9,hostGraceMs:5000,graceMs:60000});
  const rtts=[100,140,180,220,260,300];
  const crew=await meetup(w,6,i=>({up:rtts[i]/2,down:rtts[i]/2,jitter:rtts[i]*.12,fps:i===5?30:60}));
  assert.equal(w.room.members.size,MAX_CREW);
  const members=crew.map(d=>w.member(d)),ids=crew.map(d=>d.room.self);
  for(const d of crew)await d.toRoad();
  crew[0].send('route',{index:0});
  for(const d of crew.slice(1)){
    await w.until(()=>!!d.offer);
    d.send('ride',{start:d.offer.start,join:true});
  }
  await w.until(()=>crew.every(d=>d.run));
  const line=routes[0].line;
  // A staggered two-lane convoy that trades the lead, as in test/full-grid.mjs.
  crew.forEach((d,i)=>{d.control=follow(line,{lane:i%2?-1.75:1.75,pace:()=>15.5-Math.floor(i/2)*.9+(((w.room.run?.gate??0)>>1)%3===Math.floor(i/2)?1.6:0)})});
  roughen(crew[3],{every:2200,ms:[120,280]});
  let changed=false,dropped=false,handed=false;
  await w.until(()=>{
    const gate=w.room.run?.gate??0;
    if(gate>=2&&!changed){changed=true;crew[2].link.blackhole()}
    if(gate>=4&&!dropped){dropped=true;crew[4].link.sever()}
    if(gate>=6&&!handed){handed=true;crew[0].vanish()}
    return !!w.room.run?.finish;
  },200000,100);
  const run=w.room.run;
  assert.ok(changed&&dropped&&handed);
  assert.equal(run.gate,routes[0].gates.length);
  // The first host went away mid-relay; someone connected took over and the
  // relay carried on without them.
  assert.notEqual(w.room.host,ids[0]);
  assert.ok(members[w.room.host===ids[1]?1:crew.findIndex(d=>d.room.self===w.room.host)].ws);
  assert.equal(w.room.members.size,6,'every seat kept');
  assert.equal(members.reduce((n,p)=>n+p.gates,0),run.gate);
  assert.ok(members.filter(p=>p.gates>0).length>=2,'shared credit');
  await crew[0].online();
  await w.until(()=>crew.every(d=>d.room.active),20000);
  await w.run(1500);
  for(const [i,d] of crew.entries()){
    assert.equal(d.room.self,ids[i],'driver '+i+' kept their identity');
    assert.equal(d.run?.finish,run.finish,'driver '+i+' sees the same finish');
    assert.deepEqual(d.run.credits.map(q=>q.gates),members.map(p=>p.gates));
  }
  // Drivers whose links stayed up were never cut or put back. The first
  // host stops counting from the moment they went away.
  for(const i of [1,3,5]){
    const bad=crew[i].fixes.filter(f=>!f.reset&&(f.snapped||f.jump>.05));
    assert.equal(bad.length,0,'driver '+i+' at '+rtts[i]+' ms: '+JSON.stringify(bad.slice(0,2)));
    assert.ok(members[i].v.travel>routes[0].distance*.8,'driver '+i+' drove the route');
  }
  assert.ok(crew[2].entered.resumed&&crew[4].entered.resumed&&crew[0].entered.resumed);
});
test('a restart never leaves a driver stuck reconnecting',async()=>{
  for(const graceful of [true,false]){
    const w=new World();
    const [a,b]=await meetup(w,2,{up:30,down:30});
    w.restart({graceful});
    await w.until(()=>a.room.state==='solo'&&b.room.state==='solo',30000);
    assert.equal(a.notes.at(-1),graceful?'The local server shut down.':'The room or reconnect window expired.');
    assert.equal(a.room.ticket,'');assert.equal(w.club.rooms.size,0);
    await a.host();await b.join(a.roster.code);
    assert.equal(w.room.members.size,2);
  }
});
test('Resume after a reload survives a failed first attempt',async()=>{
  const w=new World({graceMs:60000});
  const [a,b]=await meetup(w,2,{up:30,down:30});
  const id=b.room.self,ticket=b.room.ticket;
  // The page reloads: a new Room that knows only the ticket in session
  // storage, and the first attempt to use it finds no network.
  b.link.sever();
  await w.until(()=>!w.member(b)?.ws&&!!w.room.members.get(id));
  b.room.finish=()=>{};b.room.env.cancel(b.room.timer);
  const again=new Driver(w,{up:30,down:30});
  again.keys=b.keys;again.storage.setItem('sy.resume.v1',ticket);
  again.room.saved=ticket;
  again.net.offline=true;
  await again.room.start('resume',again.room.saved);
  await w.run(2500);
  assert.equal(again.room.state,'retry','still trying, ticket kept');
  assert.equal(again.storage.getItem('sy.resume.v1'),ticket);
  again.net.offline=false;
  await w.until(()=>again.room.active,10000);
  assert.equal(again.room.self,id);assert.equal(again.entered.resumed,true);
  assert.equal(w.room.members.size,2);
});
// Found by test/fuzz.test.mjs.
test('a driver who was away is never left with a crew wall, activity or convoy that ended meanwhile',async()=>{
  const w=new World({store:Object.assign(openStore(''),{durable:true})});
  const [a,b,c]=await meetup(w,3,{up:40,down:40});
  a.send('club',{op:'found'});
  await w.until(()=>!!b.room.club);
  b.send('club',{op:'join'});
  await w.until(()=>b.room.club.role==='member');
  a.send('activity',{op:'start',kind:'buildoff',theme:1,mode:'round'});
  await w.until(()=>b.room.activity?.phase==='gather');
  b.send('activity',{op:'join'});
  await w.until(()=>a.room.activity.entrants.length===2);
  // b's phone loses its network without a word. Everything b knew ends while it is away.
  b.vanish();
  await w.run(1200);
  a.send('activity',{op:'cancel'});
  a.send('club',{op:'retire'});
  await w.until(()=>!c.room.club&&!c.room.activity);
  assert.equal(w.room.house,null);assert.equal(w.room.activity,null);
  assert.ok(b.room.club&&b.room.activity,'b has not heard');
  await b.online();
  await w.until(()=>b.room.active&&b.entered.resumed&&w.member(b).ws,20000);
  await w.run(500);
  // Before: nothing was sent about what had ended, so b kept showing both.
  assert.equal(b.room.club,null);assert.equal(b.room.activity,null);assert.equal(b.room.convoy,null);
  // And what is still there is always sent again, as after a page reload.
  a.send('club',{op:'found'});
  await w.until(()=>!!c.room.club);
  a.send('activity',{op:'start',kind:'santa',theme:0,mode:'round'});
  await w.until(()=>c.room.activity?.kind==='santa');
  const wall=c.room.club.id;
  c.link.sever();
  await w.until(()=>!c.room.active);
  assert.equal(c.room.club?.id,wall,'kept on screen while reconnecting');
  await w.until(()=>c.room.active&&c.entered.resumed,8000);
  await w.run(500);
  assert.equal(c.room.club.id,wall);assert.equal(c.room.activity.kind,'santa');
  // Leaving a meet leaves all of it behind.
  c.room.leave();
  assert.equal(c.room.club,null);assert.equal(c.room.activity,null);
});
