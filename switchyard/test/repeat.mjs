// Exercise repeated garage/road resource replacement and interrupted
// sessions on a real renderer. The five other guests each sign their own
// connection and never write a position into the game or server.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {run,mobile,click,button,wait,reports,screen} from './browser.mjs';
import {peer} from './peer.mjs';
import {factory,fleet} from '../shared/catalog.mjs';
const close=p=>click(p,'dismiss','#sheet');
const group=async p=>{
  await click(p,'crew');await click(p,'lineup','#sheet');
  await p.locator('#game[data-mode=photo] [data-act=lineup].active').waitFor();
};
function tune(i,k){
  const slot=(k+i*3)%15;
  return {...factory(fleet[slot].id),finish:slot%6,wheel:slot%12,tire:i%6,
    roof:slot%4,number:40+slot,body:i%4,lamps:slot%4,neon:i%6,decal:1+slot%6};
}
const rows=[];
async function read(p,pass,scene){
  await group(p);await wait(p,2170);
  const stamp=await p.evaluate(()=>{
    const d=document.getElementById('view').dataset;
    const g=document.getElementById('game').dataset;
    return {crew:+g.crew,other:+g.replicas,model:d.vehicle,fps:+d.fps,geometry:+d.geometry,textures:+d.textures,calls:+d.calls};
  });
  assert.equal(stamp.crew,6);assert.equal(stamp.other,5);
  assert.ok(stamp.geometry>100&&stamp.textures>10&&stamp.fps>1,JSON.stringify(stamp));
  const item={pass,scene,...stamp};console.log(JSON.stringify(item));rows.push(item);
  if(pass===3)await screen(p,'repeat-'+scene,75);
  await click(p,'photo','#cameraUI');
}
await run(async({open,server})=>{
  const p=await open(mobile);
  await click(p,'skip');await click(p,'part:paint:#f2b638');
  await click(p,'quick-save');await p.fill('#presetNameDialog','Recovery test');await click(p,'save-confirm');
  await click(p,'settings');await click(p,'settings:1');await click(p,'pref:tier:2');await click(p,'toggle:stats');await close(p);
  await click(p,'crew');await click(p,'host');await button(p,'reveal').waitFor();await close(p);
  const room=[...server.club.rooms][0],owner=room.host,clients=[];
  for(let i=1;i<6;i++){
    const q=await peer(server);
    q.enter('join',room.code,{alias:24*i,build:tune(i,0)});
    await q.next('entered');clients.push(q);
  }
  const six=()=>p.locator('#game[data-crew="6"][data-replicas="5"]').waitFor({timeout:18000});
  await six();
  for(let pass=0;pass<4;pass++){
    if(pass)for(let k=1;k<=15;k++){
      clients[0].clear();
      for(const [i,q] of clients.entries())q.send({type:'custom',build:tune(i+1,k)});
      await click(p,'next');
      const expected=fleet[(1+k)%15].id;
      await p.locator('#view[data-vehicle="'+expected+'"]').waitFor();
      await clients[0].next('room',r=>r.crew.length===6&&r.crew.every(m=>m.build.id===(m.slot===0?expected:tune(m.slot,k).id)),6500);
      await wait(p,102);
    }
    await read(p,pass,'garage');
    await click(p,'crew');await click(p,'park');
    await p.locator('#game[data-mode=drive]').waitFor({timeout:20000});
    for(const q of clients){q.send({type:'zone',zone:'road'});q.send({type:'jump',to:'pad'})}
    await six();await read(p,pass,'pier');
    await click(p,'garage','#roadUI');
    for(const q of clients)q.send({type:'zone',zone:'garage'});
    await p.locator('#game[data-mode=garage]').waitFor();await six();
  }
  fs.writeFileSync(path.join(reports,'repeat-scenes.json'),JSON.stringify(rows,null,2));
  for(const scene of ['garage','pier']){
    const warmed=rows.filter(r=>r.scene===scene&&r.pass>0);
    for(const key of ['textures','geometry']){
      const values=warmed.map(r=>r[key]);
      assert.ok(Math.max(...values)-Math.min(...values)<=3,scene+' unstable '+key+' '+values);
    }
  }
  for(const q of clients)assert.ok(!q.backlog.some(m=>m.type==='error'||m.type==='ended'));
  console.log('PASS — six-driver garage and pier, 45 owner swaps and 225 signed remote changes');
  // Deliberately lose only this page's WebGL context. Recovery should
  // restore the save and wait for explicit consent before rejoining.
  await click(p,'part:paint:#337fab');
  await p.evaluate(()=>{
    const ext=document.getElementById('view').getContext('webgl2').getExtension('WEBGL_lose_context');
    if(!ext)throw Error('GL context loss unavailable');
    window.restoreGameContext=()=>ext.restoreContext();ext.loseContext();
  });
  await p.locator('#loadingText').filter({hasText:'Graphics paused'}).waitFor();
  await wait(p,490);
  const reload=p.waitForEvent('framenavigated',{timeout:9000});
  await p.evaluate(()=>window.restoreGameContext());await reload;
  await p.locator('#game[data-ready=true]:not([data-connection=live])').waitFor({timeout:15000});
  assert.equal(!!room.members.get(owner)?.ws,false);
  assert.equal((await p.locator('#hex-paint').inputValue()).toLowerCase(),'#337fab');
  await click(p,'tab:7');await p.locator('#choices').getByText('Recovery test').waitFor();
  await click(p,'crew');await click(p,'resume');await six();
  await button(p,'reveal').waitFor();
  assert.equal(room.host,owner);assert.equal(room.members.size,6);
  await click(p,'end-meet');await click(p,'confirm');
  await p.locator('#game[data-connection=solo]').waitFor();
  await wait(p,340);
  assert.equal(server.club.rooms.size+server.club.tickets.size+server.club.accounts.size,0);
  console.log('PASS — intentional GL context loss, saved paint, named preset, explicit signed resume, owner retained and room closed');
});
