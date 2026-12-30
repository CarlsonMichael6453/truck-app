// Browser tests drive the production bundle. There are no debug commands in the player.
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import fs from 'node:fs';
import {chromium,webkit} from 'playwright-core';
import {start} from '../server/start.mjs';
import assert from 'node:assert/strict';
export const reports=path.resolve(process.env.SY_OUTPUT||'qa-output');
fs.mkdirSync(reports,{recursive:true});
export const offline=pathToFileURL(path.resolve('dist/Switchyard-offline.html')).href;
export const desktop={viewport:{width:1440,height:900}};
export const mobile={viewport:{width:393,height:852},deviceScaleFactor:2,isMobile:true,hasTouch:true};
export const button=(p,act,scope='')=>p.locator(scope+' [data-act="'+act+'"]:visible').first();
export const click=async(p,act,scope='')=>button(p,act,scope).click();
export const tap=async(p,act,scope='')=>button(p,act,scope).tap();
export const wait=(page,ms=460)=>page.waitForTimeout(ms);
export async function screen(page,name,ms=460){
  await wait(page,ms);
  return await page.screenshot({path:path.join(reports,name+'.jpg'),type:'jpeg',quality:94,scale:'css'});
}
export async function ready(page,url){
  const start=performance.now();
  await page.goto(url,{waitUntil:'domcontentloaded'});
  // SY_READY_MS allows for software WebGL, where a second page can take far
  // longer to compile its shaders while the first is rendering.
  await page.locator('#game[data-ready="true"]').waitFor({timeout:Number(process.env.SY_READY_MS)||15000});
  return Math.round(performance.now()-start);
}
export async function run(test,{engine='edge',options={},serverOptions={},backend=start}={}){
  const server=await backend(serverOptions);
  let browser;
  const errors=[],blocked=[];
  try{
    // Edge by default, as the candidate was verified. SY_BROWSER names another
    // Chromium binary and SY_BROWSER_ARGS adds flags, e.g. software WebGL on a
    // machine without a GPU.
    const chosen=process.env.SY_BROWSER?{executablePath:process.env.SY_BROWSER}:{channel:'msedge'};
    const extra=(process.env.SY_BROWSER_ARGS??'').split(' ').filter(Boolean);
    browser=engine==='webkit'?await webkit.launch({headless:true,...options}):await chromium.launch({...chosen,headless:true,args:['--enable-gpu','--disable-background-networking','--mute-audio',...extra,...(server.browserArgs??[])],...options});
    async function open(params=desktop,url=server.origin,setup){
      const ctx=await browser.newContext({...params,acceptDownloads:true});
      const page=await ctx.newPage();
      page.setDefaultTimeout(6800);page.setDefaultNavigationTimeout(Math.max(17000,Number(process.env.SY_READY_MS)||0));
      page.on('pageerror',e=>{errors.push(e.message);console.error('page error',e.stack?.slice(0,1000))});
      page.on('console',m=>{
        if(m.type()==='error'){errors.push(m.text().slice(0,250));console.error('browser error',errors.at(-1))}
        if(m.type()==='warning'&&!/X4122|X4000|GPU stall|Autoplay|ReadPixels|readback|frequent readback/.test(m.text()))console.warn('warning',m.text().slice(0,170));
      });
      await ctx.route('**/*',r=>{
        const u=new URL(r.request().url());
        if(u.origin===server.origin||['file:','data:','blob:'].includes(u.protocol))return r.continue();
        blocked.push(u.protocol);return r.abort();
      });
      if(setup)await setup(page);
      const boot=await ready(page,url);
      console.log('Ready',url===offline?'single file':'web',params.viewport.width,boot+' ms');
      return page;
    }
    await test({open,server,errors,browser});
    assert.deepEqual(errors,[],'Browser errors');assert.deepEqual(blocked,[],'External request attempts');
    console.log('PASS · no browser errors or outside requests');
  }finally{await browser?.close();await server.close()}
}
