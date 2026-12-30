// Rendered smoke test for the network path: two real browser players on the
// production bundle, driving with real key presses. It watches the frames on
// the wire and the authority's state. Small viewports and long waits so it
// also runs on software WebGL, where the game manages only a few frames a
// second (which is itself a useful stress: many steps per frame).
//
//   node scripts/build.mjs
//   node test/net-browser.mjs              # Edge
//   SY_BROWSER=/path/to/chromium node test/net-browser.mjs
import assert from 'node:assert/strict';
import {run,click,button} from './browser.mjs';
import {inviteLink,stepTicks} from '../shared/wire.mjs';

// 520x340 is about the smallest landscape window the road controls fit in.
const size=process.env.SY_NET_SIZE?.split('x').map(Number)??[520,340];
const slow={viewport:{width:size[0],height:size[1]}};
const until=async(test,what,limit=45000)=>{
  const start=Date.now();
  while(!await test()){
    if(Date.now()-start>limit)throw Error('Timed out waiting for '+what);
    await new Promise(r=>setTimeout(r,60));
  }
};
function tap(page){
  const wire={sent:[],errors:[],snaps:0,sockets:0,kinds:new Set()};
  page.on('websocket',ws=>{
    wire.sockets++;
    ws.on('framesent',f=>{try{const m=JSON.parse(f.payload);wire.kinds.add(m.type);if(m.type==='drive')wire.sent.push(m)}catch{}});
    ws.on('framereceived',f=>{try{const m=JSON.parse(f.payload);if(m.type==='error')wire.errors.push(m.reason);if(m.type==='snap')wire.snaps++}catch{}});
  });
  return wire;
}
const state=(p,s)=>p.locator('#game'+s).waitFor({timeout:60000});
async function eco(p){
  p.setDefaultTimeout(60000);
  await click(p,'skip').catch(()=>{});
  await click(p,'settings');await click(p,'settings:1');await click(p,'pref:tier:1');await click(p,'pref:frame:1');
  await click(p,'dismiss','#sheet');
}
await run(async({open,server,errors})=>{
  let wa,wb;
  const a=await open(slow,server.origin,p=>{wa=tap(p)});
  await eco(a);
  await click(a,'crew');await click(a,'host');await button(a,'reveal').waitFor();
  await click(a,'dismiss','#sheet');
  const room=[...server.club.rooms][0];
  const b=await open(slow,inviteLink(server.origin,room.code),p=>{wb=tap(p)});
  b.setDefaultTimeout(60000);
  await b.locator('#joinCode').waitFor();await click(b,'join');
  for(const p of [a,b])await state(p,'[data-connection=live][data-crew="2"]');
  await click(b,'dismiss','#sheet').catch(()=>{});await eco(b);
  const [host,guest]=[...room.members.values()];
  await click(a,'drive');await state(a,'[data-mode=drive]');
  await click(b,'drive');await state(b,'[data-mode=drive][data-replicas="1"]');
  await until(()=>host.zone==='road'&&guest.zone==='road','both on the road');
  console.log('PASS · two rendered players joined and reached the road');

  // Drive forward on both. The authority integrates the reported steps.
  await a.locator('#view').focus();await b.locator('#view').focus();
  await a.keyboard.down('w');await b.keyboard.down('w');
  await until(()=>host.v.speed>3&&guest.v.speed>3&&host.v.z>4,'authority movement from reported steps');
  assert.ok(host.stream&&guest.stream,'both players use the input stream');
  await new Promise(r=>setTimeout(r,2500));
  await a.keyboard.down('d');await new Promise(r=>setTimeout(r,700));await a.keyboard.up('d');
  await a.keyboard.up('w');await b.keyboard.up('w');
  // Park both. A parked truck stops reporting, so the last batch sent must
  // be the last step the authority accounted for: nothing lost, nothing extra.
  await a.keyboard.down('Space');await b.keyboard.down('Space');
  await until(()=>host.v.speed===0&&guest.v.speed===0,'both stopped');
  await a.keyboard.up('Space');await b.keyboard.up('Space');
  const quiet=async wire=>{let n=-1;await until(async()=>{const same=wire.sent.length===n;n=wire.sent.length;if(!same)await new Promise(r=>setTimeout(r,1500));return same},'stream at rest')};
  await quiet(wa);await quiet(wb);
  for(const [name,wire,member] of [['host',wa,host],['guest',wb,guest]]){
    assert.ok(wire.sent.length>10,name+' sent input batches');
    assert.ok(wire.sent.every(m=>Array.isArray(m.steps)&&stepTicks(m.steps)>0&&Number.isInteger(m.e)),name+' sent only stream batches');
    const seqs=wire.sent.map(m=>m.seq);
    assert.ok(seqs.every((q,i)=>!i||q>seqs[i-1]),name+' step numbers increase');
    // Every step claimed is covered exactly once: no gaps, no overlap.
    let covered=0;
    for(const m of wire.sent){assert.ok(stepTicks(m.steps)<=m.seq-covered,name+' batch fits its step range');covered=m.seq}
    assert.deepEqual(wire.errors,[],name+' was never told off by the authority');
    assert.ok(wire.snaps>20,name+' kept receiving snapshots');
    assert.equal(member.ack,seqs.at(-1),name+' authority accounted for every reported step');
    assert.equal(member.stream.queued,0);
    console.log(name,'batches',wire.sent.length,'steps',seqs.at(-1),'largest batch',Math.max(...wire.sent.map(m=>stepTicks(m.steps))),'acked',member.ack,'cushion',member.stream.cushion);
  }
  const {stalls,dropped,faults}=server.club.stats;
  assert.equal(dropped,0,'no reported step was dropped');assert.equal(faults,0,'no server fault');
  // The authority stops a moving truck that reports nothing for 1.5 s. At a
  // playable frame rate that must not happen. Under software rendering a
  // single frame can take longer than that, so there it is only noted.
  const choppy=Math.max(...wa.sent.map(m=>stepTicks(m.steps)),...wb.sent.map(m=>stepTicks(m.steps)))>4;
  if(choppy)console.log('note · rendering below 15 frames a second; trucks stopped for stalling:',stalls);
  else assert.equal(stalls,0,'no truck was stopped for stalling');
  // The speedometer is the predicted truck; it must agree with the authority
  // once both have coasted for a moment.
  await until(async()=>Math.abs(Number(await a.locator('#speed').innerText())-Math.round(Math.abs(host.v.speed)*3.6))<=6,'speedometer agrees with authority');
  console.log('PASS · stepped input, acknowledgements and matching speed on both rendered players');

  // Menus stop the truck on the authority exactly once.
  const before=guest.reset;
  await click(b,'pause');
  await until(()=>guest.v.speed===0&&guest.reset===before+1,'pause stops the authority truck');
  await click(b,'dismiss','#sheet');
  console.log('PASS · pause is one clean stop');

  // Forced socket loss: the player resumes by itself with a new ticket.
  const ticket=guest.ticket,socket=guest.ws,id=guest.id;
  socket.terminate();
  await until(()=>!guest.ws,'authority saw the drop');
  await until(()=>guest.ws&&guest.ws!==socket&&guest.ticket!==ticket,'automatic resume');
  await state(b,'[data-connection=live]');
  assert.equal([...room.members.values()][1].id,id);assert.equal(room.members.size,2);
  // And it drives again on the new connection, from step one.
  await b.locator('#view').focus();await b.keyboard.down('w');
  await until(()=>guest.stream&&guest.v.speed>2,'driving after resume');
  await b.keyboard.up('w');
  console.log('PASS · forced drop, automatic resume and driving on the new connection');

  // The device goes offline with the socket left dangling, then comes back.
  const held=guest.ws;
  await b.context().setOffline(true);
  await new Promise(r=>setTimeout(r,9000));
  await b.context().setOffline(false);
  await until(()=>guest.ws&&guest.ws!==held,'resume after an offline spell',60000);
  await state(b,'[data-connection=live][data-crew="2"]');
  assert.equal(room.members.size,2);assert.equal(room.host,host.id);
  assert.deepEqual(wb.errors.filter(e=>e!=='slow'),[]);
  // The browser logs each attempt it refused while offline. Whether one
  // falls inside the spell depends on how soon the dead socket is noticed,
  // so there may be none. They are the only console errors this run allows.
  const expected=/ERR_INTERNET_DISCONNECTED/,refused=errors.filter(e=>expected.test(e)).length;
  errors.splice(0,errors.length,...errors.filter(e=>!expected.test(e)));
  console.log('PASS · offline spell, seat kept, back in the same meet · sockets used',wb.sockets,'· attempts refused while offline',refused);

  await click(a,'crew');await click(a,'end-meet');await click(a,'confirm');
  await state(b,'[data-connection=solo]');
  assert.equal(server.club.rooms.size+server.club.tickets.size+server.club.accounts.size,0);
  console.log('PASS · meet ended and the authority is clean');
});
