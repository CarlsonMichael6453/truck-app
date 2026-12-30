// Local art contact sheets and mesh health metrics, isolated from the player.
import {build} from 'esbuild';
import {chromium} from 'playwright-core';
import {start} from '../server/start.mjs';
import fs from 'node:fs';
import path from 'node:path';
const root=path.resolve('dist/studio');
const out=process.env.SY_OUTPUT||'qa-output';
fs.mkdirSync(root+'/fonts',{recursive:true});fs.mkdirSync(out,{recursive:true});
for(const f of ['Anton-Regular.ttf','Figtree.ttf'])fs.copyFileSync('media/fonts/'+f,root+'/fonts/'+f);
fs.writeFileSync(root+'/index.html',`<!DOCTYPE html><html><head><meta charset="UTF-8"><link rel="icon" href="data:,"><style>@font-face{font-family:Anton;src:url(fonts/Anton-Regular.ttf)}@font-face{font-family:Figtree;src:url(fonts/Figtree.ttf)}*{margin:0}canvas{display:block}</style></head><body><canvas></canvas><script src="/game.js"></script></body></html>`);
await build({entryPoints:['test/studio-client.mjs'],bundle:true,format:'iife',outfile:root+'/game.js'});
const server=await start({root});
let browser;
try{
  browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-gpu','--disable-background-networking','--mute-audio']});
  const page=await browser.newPage({viewport:{width:1120,height:680}});
  page.on('pageerror',err=>console.error('art error',err.message));
  page.on('console',m=>{if(m.type()!=='log')console.log(m.text().slice(0,300))});
  await page.goto(server.origin);
  await page.waitForFunction(()=>window.stage,undefined,{timeout:15000});
  for(const token of process.argv.slice(2).length?process.argv.slice(2):['1']){
    if(!/^\d{1,2}(?:-[a-z0-9]+){0,3}$/.test(token))throw Error('Invalid studio shot');
    const result=await page.evaluate(token=>window.stage(token),token);
    console.log(token,JSON.stringify(result));
    await page.screenshot({path:path.join(out,'studio-'+token+'.jpg'),quality:94});
  }
}finally{await browser?.close();await server.close()}
