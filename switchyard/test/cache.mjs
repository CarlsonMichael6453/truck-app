// Isolated localhost service-worker test. Production only auto-enrolls on HTTPS.
import {run,mobile,click,wait,ready} from './browser.mjs';
import {shell} from '../shared/app-shell.mjs';
import assert from 'node:assert/strict';

await run(async({open,server})=>{
  const p=await open(mobile);
  const ctx=p.context();
  await click(p,'skip');await click(p,'part:paint:#159f98');
  assert.equal(await p.evaluate(async()=>!!await navigator.serviceWorker.getRegistration()),false);
  await p.evaluate(async()=>{
    await caches.open('switchyard-shell-obsolete');await caches.open('unrelated-test-cache');
    await navigator.serviceWorker.register('./worker.js');
    await navigator.serviceWorker.ready;
  });
  await p.waitForFunction(()=>navigator.serviceWorker.controller!==null);
  const inventory=async()=>p.evaluate(async()=>{
    const names=await caches.keys(),name=names.find(x=>x.startsWith('switchyard-shell-'));
    const paths=(await (await caches.open(name)).keys()).map(x=>x.url);
    return {names,name,paths};
  });
  const {names,name,paths}=await inventory();
  assert.match(name,/^switchyard-shell-[a-f\d]{16}$/);
  assert.deepEqual(names.sort(),[name,'unrelated-test-cache'].sort());
  assert.deepEqual(paths.sort(),['',...shell].map(asset=>server.origin+'/'+asset).sort());
  await p.evaluate(async()=>{await fetch('./game.css?temporary=1')});
  await wait(p,360);
  await ctx.setOffline(true);
  try{
    const ms=await ready(p,server.origin+'/');
    assert.equal(await p.locator('#hex-paint').inputValue(),'#159F98');
    await click(p,'drive');await p.locator('#game[data-mode=drive]').waitFor({timeout:22000});
    await click(p,'garage','#roadUI');await p.locator('#game[data-mode=garage]').waitFor();
    assert.equal(server.club.sockets.size,0);
    assert.deepEqual((await inventory()).paths.sort(),paths);
    console.log('PASS · installed',name,'with',paths.length,'entries. Offline cold navigation '+ms+' ms. Saved paint, drive and garage verified.');
  }finally{
    await ctx.setOffline(false);
    await p.evaluate(async()=>{
      const r=await navigator.serviceWorker.getRegistration();
      if(r)await r.unregister();
      for(const k of await caches.keys())await caches.delete(k);
    });
    await ctx.close();
  }
});
