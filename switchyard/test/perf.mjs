import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {run,desktop,mobile,click,wait,reports} from './browser.mjs';
const outName=process.argv.find(s=>s.startsWith('--tag='))?.slice(6)??'current';
if(!/^[a-zA-Z0-9_-]+$/.test(outName))throw Error('Invalid tag');
const number=process.argv.includes('--short')?2:5;
const rows=[];
const next=async(p,previous='')=>{
  await p.waitForFunction(last=>{
    const v=document.getElementById('view');return !!v.dataset.sample&&v.dataset.sample!==last;
  },previous,{timeout:10500});
  return p.evaluate(()=>{
    const c=document.getElementById('view'),d=c.dataset;
    return {sample:d.sample,resolution:c.width+'x'+c.height,fps:Number(d.fps),p95:Number(d.p95),calls:Number(d.calls),triangles:Number(d.triangles),textures:Number(d.textures),geometry:Number(d.geometry)};
  });
};
const setup=async(p,road,tier,first=false)=>{
  if(road)await click(p,'pause');
  await click(p,'settings');await click(p,'settings:1');
  if(first)await click(p,'toggle:stats');
  await click(p,'pref:tier:'+tier);
  await click(p,'dismiss');
};
const mean=n=>Number((n.reduce((a,b)=>a+b,0)/n.length).toFixed(1));
async function measure(p,device,scene,tier,start){
  let current=await next(p);current=await next(p,current.sample);current=await next(p,current.sample);
  if(start)await start();
  const samples=[];
  for(let n=0;n<number;n++){current=await next(p,current.sample);samples.push(current)}
  const items=k=>samples.map(s=>s[k]);
  const row={device,scene,tier:['Auto','Eco','Balanced','Showcase'][tier],resolution:current.resolution,
    fps:mean(items('fps')),minFps:Math.min(...items('fps')),ms95:mean(items('p95')),calls:mean(items('calls')),triangles:mean(items('triangles')),textures:current.textures,geometries:current.geometry};
  assert.ok(row.fps>1&&row.triangles>3000);
  rows.push({...row,samples});
  console.log(JSON.stringify(row));
  fs.writeFileSync(path.join(reports,'bench-'+outName+'.json'),JSON.stringify(rows,null,2));
}
await run(async({open})=>{
  for(const [name,params] of [['desktop',desktop],['touch',mobile]]){
    const p=await open(params);
    for(const tier of [1,2,3]){
      await setup(p,false,tier,tier===1);if(tier===1)await click(p,'spin');
      await measure(p,name,'turntable',tier);
    }
    await click(p,'drive');await p.locator('[data-mode=drive]').waitFor({timeout:24000});
    for(const tier of [3,2,1]){
      await setup(p,true,tier);await click(p,'map','#roadUI');await click(p,'weather:0');await click(p,'time:1');await click(p,'travel:0');
      await measure(p,name,'harbor',tier,()=>p.keyboard.down('w'));await p.keyboard.up('w');
    }
    await setup(p,true,2);await click(p,'map','#roadUI');await click(p,'time:3');await click(p,'weather:2');await click(p,'travel:1');
    await measure(p,name,'night rain',2,()=>p.keyboard.down('w'));await p.keyboard.up('w');
    await setup(p,true,3);await click(p,'map','#roadUI');await click(p,'weather:0');await click(p,'time:1');await click(p,'travel:1');
    await click(p,'camera','#roadUI');await click(p,'camera','#roadUI');
    await measure(p,name,'cockpit',3,()=>p.keyboard.down('w'));await p.keyboard.up('w');
    await p.context().close();
  }
});
