import {run,click,screen,button,wait,desktop,mobile,ready} from './browser.mjs';
import {peer} from './peer.mjs';
import {factory,fleet} from '../shared/catalog.mjs';
import assert from 'node:assert/strict';
const close=p=>click(p,'dismiss');
const builds=[
  {...factory(fleet[9].id),paint:'#147c79',rim:2,light:2,stripe:2,decal:1,number:72,lift:4,lamps:3},
  {...factory(fleet[6].id),paint:'#e2b858',body:1,tire:3,wheel:2,rim:3,bed:0,roof:1},
  {...factory(fleet[10].id),paint:'#782331',wheel:6,decal:3,body:3,light:1,lift:-3,tint:2},
  {...factory(fleet[11].id),paint:'#60568a',rim:4,light:4,body:2,mirrors:1,lamps:1},
  {...factory(fleet[2].id),paint:'#f5e7c8',rim:1,bumper:1,lift:2,tire:2,stripe:3,accent:'#2b648b'}
];
const group=async p=>{
  await click(p,'crew');await click(p,'lineup','#sheet');
  await p.locator('#game[data-mode="photo"] #cameraUI [data-act="lineup"].active').waitFor();
};
async function check(p,name,mode='photo'){
  await p.locator('#game[data-mode="'+mode+'"]').waitFor();
  await screen(p,name,1400);
  const metrics=await p.evaluate(()=>{
    const view=document.getElementById('view'),g=document.getElementById('game');
    return [g.dataset.crew,g.dataset.replicas,view.dataset.fps,view.dataset.p95,view.dataset.calls,view.dataset.triangles,view.dataset.textures];
  });
  console.log(name,'crew/reps/fps/p95/calls/tris/textures',metrics.map(Number).join('/'));
}
async function checkTags(p,name,min,signal=false){
  await screen(p,name,430);
  const metrics=await p.evaluate(()=>{
    const all=sel=>[...document.querySelectorAll(sel)].filter(q=>getComputedStyle(q).visibility!=='hidden').map(q=>q.getBoundingClientRect()).filter(r=>r.width&&r.height);
    const labels=all('.name-tag:not([hidden])');
    const blocked=all('.driver-actions,.top-left,.top-right,#runInfo,#minimap,#dash,.hotkeys,#steering,#pedals,#monitor,[data-hold=hand]');
    const radio=all('#radio:not(:empty)');
    const issues=[];
    for(const r of radio){
      if(blocked.some(b=>r.left<b.right&&r.right>b.left&&r.top<b.bottom&&r.bottom>b.top))issues.push('Radio over controls');
      blocked.push(r);
    }
    for(const r of labels){
      if(r.left<0||r.top<0||r.right>innerWidth||r.bottom>innerHeight)issues.push('Outside viewport');
      if(blocked.some(b=>r.left<b.right&&r.right>b.left&&r.top<b.bottom&&r.bottom>b.top))issues.push('Overlap at '+Math.round(r.left)+','+Math.round(r.top));
      blocked.push(r);
    }
    return {count:labels.length,signals:all('.speech,#radio:not(:empty)').length,issues};
  });
  console.log(name,metrics);
  assert.deepEqual(metrics.issues,[]);assert.ok(metrics.count>=min);
  if(signal)assert.ok(metrics.signals>=1);
}
await run(async({open,server})=>{
  const p=await open(desktop);
  await click(p,'skip');await click(p,'settings');await click(p,'settings:1');
  await click(p,'pref:tier:2');await click(p,'toggle:stats');await close(p);
  await click(p,'crew');await click(p,'host');await button(p,'reveal').waitFor();await close(p);
  const room=[...server.club.rooms][0],clients=[];
  for(const [i,build] of builds.entries()){
    const q=await peer(server);q.enter('join',room.code,{alias:13+i*23,build});await q.next('entered');clients.push(q);
    await p.locator('#game[data-crew="'+(2+i)+'"][data-replicas="'+(i+1)+'"]').waitFor();
    if(!i)await group(p);
    if([0,1,2,4].includes(i))await check(p,'lineup-'+(i+2)+'-garage');
  }
  assert.equal(new Set([...room.members.values()].map(q=>q.key)).size,6);
  await p.setViewportSize(mobile.viewport);await check(p,'lineup-6-portrait');
  await click(p,'capture');await p.locator('.shot').waitFor();await close(p);
  await click(p,'photo','#cameraUI');await p.setViewportSize(desktop.viewport);
  await check(p,'lineup-6-workshop','garage');
  await click(p,'settings');await click(p,'settings:3');await click(p,'toggle:touch');await close(p);
  await click(p,'crew');await click(p,'map','#sheet');await click(p,'pin:2');
  for(const q of clients)await q.next('room',r=>r.pin===2);
  for(const q of clients){q.send({type:'zone',zone:'road'});q.send({type:'jump',to:'pad'})}
  await close(p);await click(p,'drive');
  await p.locator('#game[data-mode=drive][data-crew="6"][data-replicas="5"]').waitFor({timeout:19000});
  await wait(p,550);await checkTags(p,'lineup-6-approach',3);
  clients[2].send({type:'signal',index:5});
  await p.locator('.name-tag.speech').waitFor({state:'attached'});
  await checkTags(p,'lineup-6-speech',3,true);
  await p.setViewportSize(mobile.viewport);await wait(p,500);
  clients[1].send({type:'signal',index:3});
  await checkTags(p,'lineup-6-approach-phone',0,true);
  clients[4].send({type:'zone',zone:'garage'});
  await p.locator('#game[data-replicas="4"]').waitFor();
  for(const [w,h] of [[320,568],[852,393],[820,1180],[1440,900]]){
    await p.setViewportSize({width:w,height:h});await wait(p,340);
    clients[4].send({type:'signal',index:5});
    await p.locator('#radio:not(:empty)').waitFor();
    await checkTags(p,'lineup-radio-'+w,0,true);
  }
  clients[4].send({type:'zone',zone:'road'});
  await p.locator('#game[data-replicas="5"]').waitFor();
  await click(p,'crew');await click(p,'park');
  await p.locator('[data-mode="drive"]').waitFor({timeout:20000});
  await p.locator('.meetup').filter({hasText:'Beacon Point'}).waitFor();
  await p.locator('#game[data-crew="6"][data-replicas="5"]').waitFor();
  await wait(p,930);await group(p);await check(p,'lineup-6-pier');
  await p.setViewportSize(mobile.viewport);await check(p,'lineup-6-pier-portrait');
  await click(p,'capture');await p.locator('.shot').waitFor();
  assert.match(await p.locator('#sheetBody').innerText(),/stamp recorded/i);
  await close(p);await click(p,'photo','#cameraUI');await click(p,'map','#roadUI');
  await p.locator('.stamps .snapped').filter({hasText:'Pier 06'}).waitFor();
  await click(p,'pin:-1');await p.locator('#game[data-pin="-1"]').waitFor();
  await close(p);await group(p);
  for(const c of clients)c.send({type:'leave'});
  await p.locator('#game[data-replicas="0"]').waitFor();
  await p.locator('#cameraUI [data-act="lineup"]:not(.active)').waitFor();
  await click(p,'photo','#cameraUI');await click(p,'crew');await click(p,'leave');
  await p.locator('[data-connection=solo]').waitFor();
  await wait(p,400);assert.equal(server.club.rooms.size,0);
  await ready(p,server.origin);await p.keyboard.press('m');await p.locator('.stamps .snapped').filter({hasText:'Pier 06'}).waitFor();
  console.log('PASS · six signed participants, garage and pier group cameras, host pin, all peers leave, stamp persisted');
});
