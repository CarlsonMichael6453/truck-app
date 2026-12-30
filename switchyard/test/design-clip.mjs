import {run,mobile,button,tap,wait,screen,reports} from './browser.mjs';
import {record,tapGameAudio,pairedTake} from './recorder.mjs';
import {fleet} from '../shared/catalog.mjs';
import path from 'node:path';
import assert from 'node:assert/strict';

async function capture({open,server}){
  const owner=await open(mobile,server.origin,tapGameAudio);
  await tap(owner,'skip');await tap(owner,'fleet');await tap(owner,'select:12');
  await tap(owner,'part:paint:#337fab');await tap(owner,'crew');await tap(owner,'host');
  await button(owner,'reveal').waitFor();await tap(owner,'dismiss');
  const room=[...server.club.rooms][0];
  const stylist=await open(mobile,server.origin,tapGameAudio);
  await tap(stylist,'skip');await tap(stylist,'crew');await stylist.fill('#joinCode',room.code);
  await tap(stylist,'join');await stylist.locator('#game[data-connection=live]').waitFor();await tap(stylist,'dismiss');
  for(const p of [owner,stylist])await p.locator('#game[data-replicas="1"]').waitFor();
  const [a,b]=[...room.members.values()],first={...a.build},second={...b.build};
  assert.equal(a.build.id,fleet[12].id);
  await wait(stylist,2100);
  async function play(){
    const choose=async(p,key,t=960,scope='')=>{await tap(p,key,scope);await wait(p,t)};
    for(const p of [owner,stylist]){
      assert.ok(await p.evaluate(()=>{
        const header=document.getElementById('hero').getBoundingClientRect();
        return [...document.querySelectorAll('.name-tag:not([hidden])')].every(q=>q.getBoundingClientRect().top>=header.bottom);
      }),'visible name is clear of phone controls');
    }
    await wait(owner,771);
    await choose(stylist,'crew');await choose(stylist,'member:'+a.id,1362);
    await choose(stylist,'remix:'+a.id,1151);
    await choose(stylist,'part:paint:#159f98',1287);
    await choose(stylist,'tab:2');await choose(stylist,'part:wheel:1',1324);
    await choose(stylist,'tab:6');await choose(stylist,'part:decal:4',1324);
    await screen(stylist,'review-private-design',48);
    assert.deepEqual(a.build,first);assert.deepEqual(b.build,second);
    await choose(stylist,'tab:0',817);await choose(stylist,'rev',1145);await choose(stylist,'send-draft',1313,'#nav');
    await owner.locator('#game[data-offers="1"]').waitFor();
    await choose(owner,'crew',1537);await screen(owner,'review-design-inbox',53);
    await choose(owner,'review:'+b.id,1606);
    assert.deepEqual(a.build,first);await screen(owner,'review-design-preview',52);
    await choose(owner,'take',937);await choose(owner,'rev',1267);
    assert.equal(a.build.wheel,1);assert.equal(a.build.paint,'#159f98');assert.equal(a.build.decal,4);
    assert.deepEqual(b.build,second);
    await choose(owner,'crew',610);await choose(owner,'signals',903);await choose(owner,'signal:10',1583);
    await Promise.all([owner,stylist].map(p=>choose(p,'crew',988)));
    await Promise.all([owner,stylist].map(p=>choose(p,'lineup',1359,'#sheet')));
    await screen(owner,'review-design-lineup',52);
    await choose(stylist,'filter:1',808,'#cameraUI');
    await choose(owner,'capture',1764,'#cameraUI');
    console.log('PASS · distinct builds stay private until driver uses the offer');
  }
  let n=0,go;
  const ready=new Promise(resolve=>{go=resolve});
  const barrier=()=>{if(++n===2)go(play());return ready};
  const size={w:786,h:1704};
  return Promise.all([record(stylist,'stylist',barrier,size),record(owner,'driver',barrier,size)]);
}
let roots;
if(process.argv.length===4)roots=process.argv.slice(2).map(name=>path.resolve(reports,'capture',name));
else await run(async options=>{roots=await capture(options)});
await pairedTake(roots);
