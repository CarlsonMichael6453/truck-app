import {run,desktop,mobile,screen,wait,click,offline} from './browser.mjs';
await run(async({open,server})=>{
  for(const target of process.argv.slice(2).length?process.argv.slice(2):['desktop','phone','short']){
    const size=target==='desktop'?desktop:target==='phone'?mobile:target==='short'?{...mobile,viewport:{width:360,height:640}}:target==='wide'?{viewport:{width:1920,height:860}}:target==='tablet'?{...mobile,viewport:{width:768,height:1024}}:target==='tiny'?{...mobile,viewport:{width:320,height:568}}:{...mobile,viewport:{width:844,height:390}};
    const page=await open(size,target==='phone'?offline:server.origin);
    const snap=key=>screen(page,'screen-'+target+'-'+key,520);
    await snap('garage');
    console.log(await page.evaluate(()=>{
      const c=document.getElementById('view'),gl=c.getContext('webgl2'),ext=gl.getExtension('WEBGL_debug_renderer_info');
      const el=document.getElementById('choices');
      return [ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'',c.width,c.height,c.dataset.vehicle,el.clientWidth,el.clientHeight,el.scrollHeight,el.scrollWidth];
    }));
    await click(page,'tab:2');await snap('wheels');
    await click(page,'tab:5');await snap('cabin');
    await click(page,'drive');
    await page.locator('[data-mode="drive"]').waitFor({timeout:19000});
    await snap('drive');
    await click(page,'map','#roadUI');await snap('map');
    await click(page,'dismiss');await click(page,'photo','#roadUI');await snap('photo');
    await page.context().close();
  }
});
