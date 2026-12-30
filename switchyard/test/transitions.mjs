import {run,mobile,click,wait,screen,offline,reports} from './browser.mjs';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const tag=process.argv.find(s=>s.startsWith('--tag='))?.slice(6)||'sample';
assert.match(tag,/^[\w-]+$/);
const results=[];
await run(async({open})=>{
  const p=await open(mobile,offline);
  await click(p,'skip');await wait(p,780);
  await p.evaluate(()=>{
    let previous=performance.now();
    window.intervals=[];window.long=[];
    function frame(){const now=performance.now();window.intervals.push(now-previous);previous=now;requestAnimationFrame(frame)}
    requestAnimationFrame(frame);
    if(PerformanceObserver.supportedEntryTypes.includes('longtask')){
      const observer=new PerformanceObserver(list=>window.long.push(...list.getEntries().map(e=>e.duration)));
      observer.observe({type:'longtask'});
    }
  });
  async function action(name,fn){
    await p.evaluate(()=>{window.intervals.length=0;window.long.length=0});
    const began=performance.now();await fn();
    const latency=performance.now()-began;
    await wait(p,624);await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const result=await p.evaluate(()=>{
      const frames=[...window.intervals].sort((a,b)=>a-b);
      return {max:Math.round(frames.at(-1)),p95:Math.round(frames[Math.floor(frames.length*.95)]),long:window.long,observed:frames.length};
    });
    assert.ok(result.observed>0);
    const row={name,latency:Math.round(latency),...result};
    results.push(row);console.log(JSON.stringify(row));
  }
  const test=(act,scope='')=>action(act,()=>click(p,act,scope));
  await test('part:paint:#159f98');
  await test('part:finish:4');
  await test('tab:2');await test('part:wheel:7');
  await action('first drive',async()=>{await click(p,'drive');await p.locator('[data-mode=drive]').waitFor({timeout:20000})});
  await test('map','#roadUI');
  await test('time:3');await test('weather:2');await test('travel:1');
  await test('lights','#roadUI');await test('lights','#roadUI');
  await test('camera','#roadUI');await test('camera','#roadUI');
  async function pixels(label){
    const raw=await screen(p,label+'-'+tag,368);
    return p.evaluate(async url=>{
      const img=new Image();img.src=url;await img.decode();
      const c=document.createElement('canvas');c.width=40;c.height=84;
      const ctx=c.getContext('2d');ctx.drawImage(img,0,0,40,84);
      return Array.from(ctx.getImageData(4,19,32,40).data);
    },'data:image/jpeg;base64,'+raw.toString('base64'));
  }
  const diff=(a,b)=>Math.round(a.reduce((s,v,i)=>s+Math.abs(v-b[i]),0)*4/3/a.length);
  const front=await pixels('cockpit');
  await p.keyboard.down('b');const rear=await pixels('lookback');
  await p.keyboard.up('b');const back=await pixels('returned');
  const changed=diff(front,rear),restored=diff(front,back);
  console.log('Rear view mean RGB delta',changed,'released',restored);
  assert.ok(changed>19&&restored<changed*.47);
  await test('garage','#roadUI');
  await test('drive');
  await test('map','#roadUI');await test('time:0');await test('weather:0');await test('dismiss');
  fs.writeFileSync(path.join(reports,'transitions-'+tag+'.json'),JSON.stringify(results,null,2));
});
