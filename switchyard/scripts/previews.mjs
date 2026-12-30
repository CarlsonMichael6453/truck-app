import {start} from '../server/start.mjs';
import {fleet,options} from '../shared/catalog.mjs';
import {build} from 'esbuild';
import {chromium} from 'playwright-core';
import fs from 'node:fs';
import assert from 'node:assert/strict';
import path from 'node:path';
const root=path.resolve('dist/catalog-camera');
fs.mkdirSync(root+'/fonts',{recursive:true});fs.mkdirSync('media/cards',{recursive:true});
for(const f of ['Anton-Regular.ttf','Figtree.ttf'])fs.copyFileSync('media/fonts/'+f,root+'/fonts/'+f);
fs.writeFileSync(root+'/index.html',`<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,">
<style>@font-face{font-family:Anton;src:url(fonts/Anton-Regular.ttf)}@font-face{font-family:Figtree;src:url(fonts/Figtree.ttf)}</style>
<script defer src="game.js"></script>`);
await build({entryPoints:['scripts/preview-stage.mjs'],bundle:true,format:'iife',outfile:root+'/game.js'});
const server=await start({root});let browser;
try{
  browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-gpu','--disable-background-networking','--mute-audio']});
  const p=await browser.newPage();
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,221))});
  await p.goto(server.origin);await p.waitForFunction(()=>window.renderCard,undefined,{timeout:15000});
  let bytes=0;
  for(const [kind,items] of [['fleet',fleet],['wheel',options.wheel]]){
    const set=new Set();
    for(const index of items.keys()){
      const value=await p.evaluate(([kind,index])=>window.renderCard(kind,index),[kind,index]);
      assert.match(value,/^data:image\/webp;base64,/);
      const buf=Buffer.from(value.split(',')[1],'base64');
      assert.ok(buf.length>517&&buf.length<24576,kind+' '+index+' '+buf.length+' bytes');
      bytes+=buf.length;set.add(value);
      fs.writeFileSync('media/cards/'+kind+index+'.webp',buf);
    }
    assert.equal(set.size,items.length,'duplicate thumbnails for '+kind);
    console.log('Rendered',set.size,'unique',kind,'cards');
  }
  assert.deepEqual(errors,[]);
  console.log('Catalog size',bytes,'bytes');
}finally{await browser?.close();await server.close()}
