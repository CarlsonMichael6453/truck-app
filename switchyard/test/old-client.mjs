// Runs an earlier release's web client, unmodified, against this authority:
// two rendered players host, join by link, drive, survive a forced drop, and
// one is removed. Use it whenever the wire or the room rules change.
//
//   git worktree add --detach ../../old 98b0a35         # the release to check
//   (cd ../../old/switchyard && npm ci --ignore-scripts && npm run build)
//   SY_OLD_ROOT=../../old/switchyard/dist/web/ node test/old-client.mjs
//   git worktree remove --force ../../old
//
// SY_BROWSER names a Chromium binary other than Edge. Small windows and long
// waits, like test/net-browser.mjs, so it also runs on software WebGL.
import assert from 'node:assert/strict';
import path from 'node:path';
import {chromium} from 'playwright-core';
import {start} from '../server/start.mjs';
import {inviteLink} from '../shared/wire.mjs';

if(!process.env.SY_OLD_ROOT)throw Error('Set SY_OLD_ROOT to the dist/web folder of the release to check. See the top of this file.');
const server=await start({root:path.resolve(process.env.SY_OLD_ROOT)+path.sep});
const chosen=process.env.SY_BROWSER?{executablePath:process.env.SY_BROWSER}:{channel:'msedge'};
const browser=await chromium.launch({...chosen,headless:true,args:['--enable-gpu','--mute-audio']});
const until=async(test,what,limit=60000)=>{
  const t=Date.now();
  while(!await test()){
    if(Date.now()-t>limit)throw Error('Timed out waiting for '+what);
    await new Promise(r=>setTimeout(r,60));
  }
};
const errors=[],drives=[];
async function open(url){
  const ctx=await browser.newContext({viewport:{width:520,height:340}});
  const p=await ctx.newPage();p.setDefaultTimeout(60000);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('websocket',ws=>{
    ws.on('framesent',f=>{try{const m=JSON.parse(f.payload);if(m.type==='drive')drives.push(m)}catch{}});
    ws.on('framereceived',f=>{try{const m=JSON.parse(f.payload);if(m.type==='error')errors.push('authority answered '+m.reason)}catch{}});
  });
  await p.goto(url,{waitUntil:'domcontentloaded'});
  await p.locator('#game[data-ready="true"]').waitFor({timeout:Number(process.env.SY_READY_MS)||120000});
  return p;
}
const click=(p,act,scope='')=>p.locator(scope+' [data-act="'+act+'"]:visible').first().click();
const state=(p,s)=>p.locator('#game'+s).waitFor({timeout:60000});
const eco=async p=>{
  await click(p,'skip').catch(()=>{});
  await click(p,'settings');await click(p,'settings:1');await click(p,'pref:tier:1');await click(p,'pref:frame:1');await click(p,'dismiss','#sheet');
};
try{
  const a=await open(server.origin);await eco(a);
  await click(a,'crew');await click(a,'host');await a.locator('[data-act="reveal"]:visible').first().waitFor();await click(a,'dismiss','#sheet');
  const room=[...server.club.rooms][0];
  const b=await open(inviteLink(server.origin,room.code));
  await b.locator('#joinCode').waitFor();await click(b,'join');
  for(const p of [a,b])await state(p,'[data-connection=live][data-crew="2"]');
  await click(b,'dismiss','#sheet').catch(()=>{});await eco(b);
  const [host,guest]=[...room.members.values()];
  await click(a,'drive');await state(a,'[data-mode=drive]');
  await click(b,'drive');await state(b,'[data-mode=drive][data-replicas="1"]');
  await a.locator('#view').focus();await b.locator('#view').focus();
  await a.keyboard.down('w');await b.keyboard.down('w');
  await until(()=>host.v.speed>3&&guest.v.speed>3&&host.v.z>4,'authority movement');
  await a.keyboard.up('w');await b.keyboard.up('w');
  assert.ok(drives.length>10,'the old client drove');
  console.log('PASS · host, join by link and driving ·',drives.length,'drive packets ·',host.stream?'input stream':'one control per packet');
  const ticket=guest.ticket,socket=guest.ws;
  socket.terminate();
  await until(()=>guest.ws&&guest.ws!==socket&&guest.ticket!==ticket,'automatic resume');
  await state(b,'[data-connection=live][data-crew="2"]');
  console.log('PASS · resumes by itself after a forced drop');
  const code=room.code;
  await click(a,'crew');await a.locator('#sheet [data-act^="member:"]').first().click();
  await a.locator('#sheet [data-act^="kick:"]').first().click();await click(a,'confirm');
  await state(b,'[data-connection=solo]');
  await until(()=>room.code!==code&&room.members.size===1,'removal and a replaced invite');
  console.log('PASS · the host removes a guest, the guest is told, the invite is replaced');
  await click(a,'end-meet');await click(a,'confirm');
  await state(a,'[data-connection=solo]');
  assert.equal(server.club.rooms.size+server.club.tickets.size+server.club.accounts.size,0);
  assert.deepEqual(errors,[],'page or protocol errors');
  console.log('PASS · no page errors and nothing the authority refused');
}finally{await browser.close();await server.close()}
