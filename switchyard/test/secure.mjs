import assert from 'node:assert/strict';
import {run,mobile,click,button,wait,ready} from './browser.mjs';
import {encrypted} from './secure-loopback.mjs';
import {inviteLink} from '../shared/wire.mjs';

const status=(p,condition)=>p.locator('#game'+condition).waitFor({timeout:13500});
const check=async(fn,limit=4600)=>{
  const until=Date.now()+limit;
  while(Date.now()<until){if(await fn())return;await new Promise(resolve=>setTimeout(resolve,40))}
  assert.fail('Timed out waiting for '+fn.toString());
};
const installed=p=>p.waitForFunction(()=>!!navigator.serviceWorker?.controller,null,{timeout:13500});
const master={viewport:{width:1200,height:738}};
const joinable={...mobile,deviceScaleFactor:1.5};
await run(async({open,server})=>{
  const urls=[];
  const observe=p=>p.on('websocket',ws=>urls.push(ws.url()));
  const a=await open(master,server.origin,observe);
  await installed(a);await click(a,'skip');await click(a,'crew');await click(a,'host');await button(a,'reveal').waitFor();
  const room=[...server.club.rooms][0];
  const b=await open(joinable,inviteLink(server.origin,room.code),observe);
  await installed(b);
  assert.equal(new URL(b.url()).hash,'');
  assert.equal(room.members.size,1);
  server.stats.delay=75;server.stats.jitter=27;
  await click(b,'join');
  await Promise.all([a,b].map(p=>status(p,'[data-connection=live][data-crew="2"][data-replicas="1"]')));
  const [host,guest]=[...room.members.values()];
  assert.notEqual(host.key,guest.key);
  assert.deepEqual(urls,[server.origin.replace('https:','wss:')+'/club',server.origin.replace('https:','wss:')+'/club']);
  assert.deepEqual([...server.versions],['TLSv1.3']);
  for(const p of [a,b]){
    const inventory=await p.evaluate(async()=>Promise.all((await caches.keys()).map(async name=>(await (await caches.open(name)).keys()).map(x=>x.url))));
    assert.equal(inventory.length,1);assert.equal(inventory[0].length,20);
    for(const url of inventory.flat()){
      assert.ok(url.startsWith(server.origin+'/'));assert.doesNotMatch(url,/[?#]|\/club\b/);assert.ok(!url.includes(room.code));
    }
    await click(p,'dismiss');
  }
  console.log('PASS · HTTPS install, TLS 1.3 secure sockets, isolated guest keys and no private state in shell URLs');
  const idleBytes=async label=>{
    await wait(a,450);
    const baseline={...server.stats},then=performance.now();
    await wait(a,2100);
    const dt=(performance.now()-then)/1000;
    const traffic=[server.stats.sent-baseline.sent,server.stats.received-baseline.received].map(n=>Math.round(n/2/dt));
    console.log(label,'traffic, B/s per client, upstream/downstream',traffic);
    return traffic;
  };
  await idleBytes('Garage');
  await click(b,'part:paint:#159f98');
  await check(()=>guest.build.paint==='#159f98');
  await click(a,'drive');await status(a,'[data-mode=drive]');
  await click(b,'drive');await status(b,'[data-mode=drive][data-replicas="1"]');
  await status(a,'[data-mode=drive][data-replicas="1"]');
  await wait(a,530);
  const baseline={...server.stats},t0=performance.now();
  await a.keyboard.down('w');await b.keyboard.down('w');
  await wait(a,3370);
  const speed=await Promise.all([a,b].map(p=>p.locator('#speed').innerText().then(Number)));
  const expected=[host,guest].map(o=>Math.round(o.v.speed*3.6));
  console.log('Speed UI and authority, km/h',speed,expected,'under 75±27 ms per direction');
  for(let i=0;i<2;i++)assert.ok(speed[i]>19&&Math.abs(speed[i]-expected[i])<8);
  await a.keyboard.up('w');await b.keyboard.up('w');
  const seconds=(performance.now()-t0)/1000;
  const traffic=[server.stats.sent-baseline.sent,server.stats.received-baseline.received].map(n=>Math.round(n/2/seconds));
  console.log('Measured application traffic, B/s per client, upstream/downstream',traffic);
  assert.ok(traffic[0]>500&&traffic[0]<6500&&traffic[1]>2000&&traffic[1]<31000);
  await click(a,'pause');await click(b,'pause');
  await check(()=>host.v.speed===0&&guest.v.speed===0);
  console.log('PASS · delayed controls, shared movement, stop and garage state');
  await idleBytes('Paused');
  const old=guest.ticket,oldKey=guest.key;
  await ready(b,server.origin+'/');
  await check(()=>!guest.ws);
  assert.equal(room.members.size,2);assert.equal(urls.length,2);
  await click(b,'crew');await button(b,'resume').waitFor();await click(b,'resume');
  await status(b,'[data-connection=live][data-replicas="1"][data-mode=drive]');
  assert.equal(guest.key,oldKey);assert.notEqual(guest.ticket,old);assert.equal(guest.build.paint,'#159f98');
  assert.equal(urls.length,3);
  await click(a,'crew','#sheet');await click(a,'end-meet');await click(a,'confirm');
  await status(b,'[data-connection=solo]');await check(()=>!server.club.sockets.size);
  assert.equal(server.club.accounts.size,0);assert.equal(server.club.tickets.size,0);
  await b.context().setOffline(true);
  const ms=await ready(b,server.origin+'/');await status(b,'[data-mode=garage]');
  assert.equal(await b.locator('#hex-paint').inputValue(),'#159F98');
  await b.context().setOffline(false);
  console.log('PASS · explicit resume on reload, same key and fresh ticket, close cleanup, HTTPS shell offline in',ms,'ms');
},{backend:encrypted});
