// One real browser plus five separately authenticated protocol clients. Read
// positions to steer through the ordinary inputs only. No pose injection or
// test hooks in the game. No private identities, tickets or codes in receipts.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {run,click,button,wait,screen,reports} from './browser.mjs';
import {virtualPad,wheelman} from './convoy.mjs';
import {peer} from './peer.mjs';
import {factory,fleet} from '../shared/catalog.mjs';
import {routes,clamp} from '../shared/roads.mjs';
import {deadzone} from '../client/input.mjs';
const route=routes[0];
const save=info=>fs.writeFileSync(path.join(reports,'full-grid.json'),JSON.stringify(info,null,2));
const slotModels=[1,9,6,10,11,2];
const colors=['#f27436','#147c79','#e2b858','#782331','#60568a','#f5e7c8'];
const noClientErrors=[];
const close=p=>click(p,'dismiss','#sheet');
await run(async({open,server})=>{
  const p=await open({viewport:{width:1024,height:640},isMobile:true,hasTouch:true},server.origin,virtualPad);
  await click(p,'skip');await click(p,'settings');await click(p,'settings:1');await click(p,'pref:tier:2');
  await click(p,'toggle:stats');await close(p);
  await click(p,'crew');await click(p,'host');await button(p,'reveal').waitFor();await close(p);
  const room=[...server.club.rooms][0];
  const sockets=[],pilots=[wheelman(p,route)];
  function watch(q,seat){
    q.ws.on('message',data=>{
      const msg=JSON.parse(data);
      if(msg.type==='error')noClientErrors.push(msg.reason);
      if(!seat.meter)return;
      seat.rx+=data.length;
      if(msg.type==='snap'){
        seat.snaps++;seat.six+=Number(msg.poses.length===6);
        if(msg.run?.finish)seat.result=msg.run;
      }
    });
  }
  function startPilot(i,origin=0){
    const seat=sockets[i];
    pilots[i]=wheelman(null,route,([x,gas,brake,hand=0])=>{
      if(seat.down)return;
      const m={type:'drive',seq:++seat.sequence,u:{gas,brake,steer:deadzone(x),hand:!!hand}};
      seat.tx+=Buffer.byteLength(JSON.stringify(m));
      seat.q.send(m);
    },origin);
  }
  await click(p,'drive');await p.locator('#game[data-mode=drive]').waitFor({timeout:18000});
  for(let i=1;i<=5;i++){
    const q=await peer(server);
    const build={...factory(fleet[slotModels[i]].id),paint:colors[i],wheel:i,number:10*i,roof:i%4};
    q.enter('join',room.code,{alias:i*28,build});
    const entry=await q.next('entered');assert.equal(entry.slot,i);
    const seat=sockets[i]={q,entry,sequence:0,tx:0,rx:0,snaps:0,six:0};
    watch(q,seat);q.send({type:'zone',zone:'road'});
    if(i<5)startPilot(i);
  }
  const six=p.locator('#game[data-crew="6"][data-replicas="5"]');
  await six.waitFor({timeout:16000});
  const drivers=[...room.members.values()];
  assert.equal(new Set(drivers.map(v=>v.key)).size,6);
  assert.equal(new Set(drivers.map(v=>v.build.id)).size,6);
  await click(p,'map','#roadUI');await click(p,'start-route:0');
  await p.locator('#roadUI .route-summary').waitFor();
  const join=async seat=>{
    const {offer}=await seat.q.next('snap',m=>!!m.offer);
    seat.q.send({type:'ride',start:offer.start,join:true});
    await seat.q.next('snap',m=>m.run?.start===offer.start);
  };
  await Promise.all(sockets.slice(1,5).map(join));
  assert.deepEqual(drivers.map(q=>q.riding),[true,true,true,true,true,false]);
  await screen(p,'full-grid-start',180);
  const credits=drivers.map(()=>0),clock=performance.now(),gates=[],fps=[];
  let last=0,later=false,cut=false,restored=false;
  for(const seat of sockets.slice(1))seat.meter=true;
  while(!room.run.finish){
    assert.ok(performance.now()-clock<168000,'Full crew timed out at '+last);
    const {gate,by}=room.run;
    if(gate!==last){
      assert.equal(gate,last+1);last=gate;
      const i=drivers.findIndex(d=>d.id===by);assert.ok(i>=0);
      credits[i]++;gates.push(i+1);
      const value=Number(await p.locator('#view').getAttribute('data-fps'));
      if(value>0)fps.push(value);
      if([2,6,10,13].includes(gate)){
        console.log('Gate',gate,'driver',i+1,'metres',drivers.map(d=>Math.round(d.v.travel)).join('/'));
        await screen(p,'full-grid-gate-'+gate,0);
      }
      if(gate===3){
        const seat=sockets[5];
        const start=drivers[5].v.travel;
        await join(seat);assert.equal(room.run.gate,3);assert.ok(drivers[5].riding);
        assert.ok(drivers[5].v.travel-start<1);
        const at=route.gates[2].d-14;
        startPilot(5,Math.max(0,route.line.findIndex(q=>q.d>=at)-1));
        later=true;console.log('Seat six opted in after the third gate.');
      }
      if(gate===7){
        const seat=sockets[1];
        seat.down=performance.now();seat.q.ws.terminate();cut=true;
        await p.locator('#game[data-replicas="4"]').waitFor();
        assert.ok(!drivers[1].ws);
        seat.atDrop=drivers[1].v.travel;
        console.log('Seat two disconnected. Other trucks continue.');
      }
    }
    const dropped=sockets[1];
    if(dropped.down&&performance.now()-dropped.down>1350){
      const prev=dropped.entry;
      assert.equal(drivers[1].v.travel,dropped.atDrop);
      const q=await peer(server,dropped.q.keys);
      watch(q,dropped);q.enter('resume',prev.ticket);
      const entry=await q.next('entered');
      assert.equal(entry.id,prev.id);assert.equal(entry.slot,prev.slot);
      assert.ok(entry.resumed&&entry.ticket!==prev.ticket);
      assert.equal(drivers[1].build.id,fleet[slotModels[1]].id);
      assert.ok(drivers[1].riding);
      dropped.q=q;dropped.sequence=0;dropped.down=0;
      await six.waitFor();restored=true;
      console.log('Seat two resumed in the event with its original truck.');
    }
    const lead=Math.floor(gate/2)%6;
    const stations=pilots.map(q=>q.station);
    const focus=Math.max(...stations);
    await Promise.all(pilots.map((pilot,i)=>{
      if(sockets[i]?.down)return;
      // The leader changes every two gates. Other vehicles occupy a
      // staggered two-lane formation behind the lead pair when possible.
      const turn=(i-lead+6)%6;
      const lag=turn===0?0:turn===1?5:Math.floor(turn/2)*7.5+5;
      const pace=clamp((focus-stations[i]-lag)*.32,-4.3,4.1)+(turn===0?1.65:-1.85);
      return pilot.sample(drivers[i].v,pace,i%2?-1.78:1.78);
    }));
    await wait(p,38);
  }
  const end=room.run;
  if(end.gate===last+1){
    const i=drivers.findIndex(q=>q.id===end.by);assert.ok(i>=0);credits[i]++;gates.push(i+1);
  }
  await Promise.all(pilots.map(q=>q.stop()));
  const elapsed=(performance.now()-clock)/1000;
  assert.ok(cut&&later&&restored);assert.equal(end.gate,route.gates.length);
  assert.equal(gates.length,end.gate);assert.deepEqual(drivers.map(d=>d.gates),credits);
  assert.ok(credits.filter(Boolean).length>=4,'Several grid members should share gate credit.');
  await p.locator('#roadUI .finished').waitFor();
  await click(p,'route-result');
  await p.locator('#sheetBody').getByText('Relay complete. Every gate counted toward a shared time.').waitFor();
  const rows=await p.locator('[aria-label="Relay contributions"] li').allTextContents();
  assert.deepEqual(rows.map(s=>Number(s.match(/(\d+) gates?$/)[1])),credits);
  await screen(p,'full-grid-finish',190);
  const finish=await p.locator('#sheetBody .result strong').innerText();
  assert.deepEqual(noClientErrors,[]);
  const meters=drivers.map(d=>Math.round(d.v.travel));
  const stats=pilots.map(q=>q.stats);
  const receipt={route:route.name,finish,ms:end.finish,credits,gates,meters,fps,stats,lateJoinAfter:3,rejoinAfter:7,protocol:[]};
  for(const [i,seat] of sockets.slice(1).entries()){
    assert.ok(seat.result&&seat.result.finish===end.finish);
    assert.deepEqual(seat.result.credits.map(q=>q.gates),credits);
    assert.ok(seat.six>elapsed*14,'Expected a full moving stream');
    receipt.protocol.push({slot:i+2,driveBytesPerSecond:Math.round(seat.tx/elapsed),receivedBytesPerSecond:Math.round(seat.rx/elapsed),snapshots:seat.snaps,allSix:seat.six});
  }
  console.log('Credits',credits,'metres',meters,'observed impact ticks',stats.map(q=>q.hits));
  assert.ok(meters.every((d,i)=>d>route.distance*(i===5?.6:.82)));
  assert.ok(stats.every(q=>!q.hits));
  await close(p);await click(p,'crew');await click(p,'end-meet');await click(p,'confirm');
  await p.locator('#game[data-connection=solo]').waitFor();
  assert.equal(server.club.rooms.size+server.club.tickets.size+server.club.accounts.size,0);
  save(receipt);
  console.log('PASS - One rendered player and five signed clients, live joining, dropout, resume, same finish and closure.');
});
