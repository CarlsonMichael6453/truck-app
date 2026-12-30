import assert from 'node:assert/strict';
import {run,click,button,wait,screen} from './browser.mjs';
import {virtualPad,wheelman,convoyControl} from './convoy.mjs';
import {routes} from '../shared/roads.mjs';
import {openGarage,KEY} from '../client/save.mjs';
const routeId=Number(process.argv.find(q=>q.startsWith('--route='))?.slice(8)??0);
const route=routes[routeId];
const screenSize=[{viewport:{width:1280,height:768}},{viewport:{width:412,height:872},hasTouch:true,isMobile:true}];
await run(async({open,server})=>{
  const a=await open(screenSize[0],server.origin,virtualPad);
  const b=await open(screenSize[1],server.origin,virtualPad);
  const pages=[a,b];
  for(const [i,p] of pages.entries()){
    await click(p,'skip');
    await click(p,'settings');await click(p,'settings:1');await click(p,'pref:tier:'+(i?0:1));await click(p,'dismiss');
    if(i){
      await click(p,'fleet');await click(p,'select:9');await click(p,'part:paint:#159f98');
    }
    await click(p,'crew');
    if(i){await p.fill('#joinCode',[...server.club.rooms][0].code);await click(p,'join')}
    else await click(p,'host');
    await p.locator('#game[data-connection=live]').waitFor();
    if(i===0)await button(a,'reveal').waitFor();
    await click(p,'dismiss');
    await click(p,'drive');
    await p.locator('#game[data-mode=drive]').waitFor({timeout:18000});
  }
  const room=[...server.club.rooms][0],drivers=[...room.members.values()];
  for(const p of pages)await p.locator('#game[data-crew="2"][data-replicas="1"]').waitFor();
  await click(a,'map','#roadUI');
  if(process.argv.includes('--rain')){await click(a,'time:2');await click(a,'weather:2')}
  await click(a,'start-route:'+routeId);
  await click(b,'map','#roadUI');await click(b,'relay-join');
  for(const p of pages)await p.locator('#roadUI .route-summary').waitFor();
  const players=pages.map(p=>wheelman(p,route)),collected=[0,0],log=[];
  console.log('Start',route.name,route.gates.length,'gates','weather',room.weather);
  let last=0;
  const limit=performance.now()+route.distance*175+15000;
  while(!room.run.finish){
    const run=room.run;
    assert.ok(performance.now()<limit,'route timeout at gate '+last);
    await Promise.all(convoyControl(players,drivers,run.gate));
    if(run.gate!==last){
      const who=drivers.findIndex(d=>d.id===run.by);
      assert.ok(who>=0&&run.gate===last+1);collected[who]++;last=run.gate;
      log.push([last,who+1,Math.round((Date.now()-run.start)*.001)]);
      if(last%6===0)console.log('Gate',last,'driver odometers',drivers.map(o=>Math.floor(o.v.travel)));
      if(last===3||last===7||last===12||last===25||last===36||last===route.gates.length-1){
        const p=pages[last===7?1:0];await screen(p,'tour-'+routeId+'-gate-'+last,0);
        console.log('At gate',last,'credits',collected.join('/'),'max deviation',players.map(q=>q.stats.peak));
      }
    }
    await wait(a,29);
  }
  if(room.run.gate!==last){
    const who=drivers.findIndex(d=>d.id===room.run.by);collected[who]++;
    log.push([room.run.gate,who+1,Math.round(room.run.finish*.001)]);
  }
  const odometers=drivers.map(p=>p.v.travel);
  console.log('Finish odometers',odometers.map(Math.floor));
  await Promise.all(players.map(q=>q.stop()));
  assert.equal(room.run.gate,route.gates.length);
  assert.equal(collected[0]+collected[1],route.gates.length);
  assert.ok(collected.every(i=>i>0));console.log('Both drivers contributed',JSON.stringify(collected),'finish ms',room.run.finish);
  const states=[];
  for(const [i,p] of pages.entries()){
    await p.locator('#roadUI .finished').waitFor();await click(p,'route-result');
    await p.locator('#sheetBody').getByText('Relay complete. Every gate counted toward a shared time.').waitFor();
    const credits=await p.locator('[aria-label="Relay contributions"] li').allTextContents();
    assert.deepEqual(credits.map(s=>Number(s.match(/(\d+) gates?$/)[1])),collected);
    const time=await p.locator('#sheetBody .result strong').innerText();states.push(time);
    await screen(p,'tour-'+routeId+'-finish-'+i,100);
    await click(p,'dismiss','#sheet');
    const entries=await p.evaluate(key=>Object.fromEntries(Object.entries(localStorage).filter(([k])=>k.startsWith(key))),KEY);
    const store=openGarage({getItem:key=>entries[key]??null});
    const discrepancy=Math.abs(store.data.records.meters-odometers[i]);
    assert.ok(discrepancy<12,'saved vs finish server distance, metres '+discrepancy);
    assert.equal(store.data.records.trips,1);assert.ok(store.data.records.meters>route.distance*.825);
    assert.equal(store.data.records.best[routeId],0,'crew does not replace solo best');
    console.log('Player',1+i,'time',time,'saved meters',store.data.records.meters,'stats',players[i].stats);
    assert.equal(players[i].stats.hits,0);assert.ok(players[i].stats.peak<7.6);
  }
  assert.equal(states[0],states[1]);
  await click(a,'crew');await click(a,'end-meet');await click(a,'confirm');
  await b.locator('#game[data-connection=solo]').waitFor();
  assert.equal(server.club.rooms.size,0);
  console.log('PASS · cooperative full route, identical finish and individual persistent mileage',JSON.stringify(log));
});
