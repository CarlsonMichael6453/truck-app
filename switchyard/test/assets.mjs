// Exercise the same GLB downloads as a player. Validate the binary container,
// named mechanical transforms, dimensions, skin data and external references.
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import {validateBytes} from 'gltf-validator';
import {run,offline,desktop,mobile,click,wait,reports} from './browser.mjs';
import {fleet,factory,validBuild} from '../shared/catalog.mjs';
const out=path.resolve('dist/Switchyard-Models');
fs.mkdirSync(out,{recursive:true});
const summaries=[];
async function extract(p,index,custom=false){
  const s=fleet[index];
  const [dl]=await Promise.all([p.waitForEvent('download',{timeout:13000}),click(p,'export-model')]);
  assert.equal(dl.suggestedFilename(),'Switchyard-'+s.id+'.glb');
  const suffix=custom?'-custom':'';
  const target=path.join(custom?reports:out,s.id+suffix+'.glb');
  await dl.saveAs(target);await dl.delete();
  const buf=fs.readFileSync(target);
  assert.equal(buf.toString('ascii',0,4),'glTF');assert.equal(buf.readUInt32LE(4),2);assert.equal(buf.readUInt32LE(8),buf.length);
  const data=JSON.parse(buf.toString('utf8',20,20+buf.readUInt32LE(12)));
  assert.equal(data.asset.version,'2.0');
  assert.ok(data.images.every(o=>!o.uri));assert.ok(data.buffers.every(o=>!o.uri));
  const named=data.nodes.filter(o=>o.name?.startsWith('knuckle_axle_'));
  const n=s.tandem||s.dual_gap?6:4;assert.equal(named.length,n);
  const settings=data.nodes.find(o=>o.extras?.build)?.extras?.build;
  assert.ok(validBuild(settings));assert.equal(settings.id,s.id);
  if(!custom)assert.deepEqual(settings,factory(s.id));
  else{assert.equal(settings.paint,'#159f98');assert.equal(settings.decal,4)}
  if(settings.bed!==1)assert.equal(data.animations[0].name,'Open tailgate');
  const receipt=await validateBytes(new Uint8Array(buf),{maxIssues:128,uri:path.basename(target),writeTimestamp:false});
  const {issues,info}=receipt;
  fs.writeFileSync(path.join(reports,'gltf-'+s.id+suffix+'.json'),JSON.stringify(receipt,null,2));
  const note={model:s.id+suffix,wheels:n,bytes:buf.length,meshes:data.meshes.length,textures:data.textures.length,
    triangles:info.totalTriangleCount,errors:issues.numErrors,warnings:issues.numWarnings};
  console.log(JSON.stringify(note));
  if(issues.numWarnings||issues.numErrors)console.log(issues.messages.filter(q=>q.severity<2).slice(0,2));
  summaries.push(note);
}
const isWebKit=process.argv.includes('--webkit');
await run(async({open,server})=>{
  const p=await open(isWebKit?mobile:desktop,isWebKit?server.origin:offline);
  await click(p,'skip');
  if(!isWebKit){
    for(const [i,s] of fleet.entries()){
      await click(p,'fleet');await click(p,'select:'+i);
      await p.locator('#view[data-vehicle="'+s.id+'"]').waitFor();
      await click(p,'tab:7');await extract(p,i);
      if(process.argv.includes('--quick'))break;
    }
  }
  await click(p,'fleet');await click(p,'select:1');
  await click(p,'tab:0');await click(p,'part:paint:#159f98');
  await click(p,'tab:6');await click(p,'part:decal:4');
  await click(p,'tab:7');await extract(p,1,true);await wait(p,150);
  assert.equal(await p.locator('#view').getAttribute('data-vehicle'),fleet[1].id);
  if(!process.argv.includes('--quick')&&!isWebKit){
    fs.writeFileSync(path.join(out,'fleet.json'),JSON.stringify(summaries.slice(0,15),null,2));
  }
  assert.ok(summaries.every(q=>q.errors===0&&q.warnings===0&&q.triangles>10000));
  console.log('PASS · complete embedded binary glTF exports from the Builds panel, validated by Khronos glTF Validator');
},{engine:isWebKit?'webkit':'edge'});
