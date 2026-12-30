// Independent profiles, offline, playing through Builds. Sharing here is
// intercepted before boot. No share sheet, account or external recipient.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {run,offline,mobile,desktop,click,tap,wait,button,screen,reports} from './browser.mjs';
import {openGarage,KEY} from '../client/save.mjs';
import {cardImage} from '../shared/card-code.mjs';
import {fleet,factory} from '../shared/catalog.mjs';
const engine=process.argv.includes('--webkit')?'webkit':'edge';
const state=async p=>{
  await wait(p,481);
  const stored=await p.evaluate(key=>Object.fromEntries(Object.entries(localStorage).filter(([k])=>k.startsWith(key))),KEY);
  return openGarage({getItem:k=>stored[k]??null}).data;
};
const mock=p=>p.addInitScript(()=>{
  window.shared=[];
  Object.defineProperties(navigator,{
    canShare:{configurable:true,value:payload=>payload.files?.length===1},
    share:{configurable:true,value:async payload=>{
      window.shared.push([Object.keys(payload),payload.files[0].name,payload.files[0].type,payload.files[0].size]);
    }}
  });
});
async function make(p,id,name){
  const shares=await p.evaluate(()=>window.shared.length);
  await tap(p,'tab:7');await wait(p,510);
  await tap(p,'build-card');
  const img=p.locator('#sheet[open][data-type="build-card"] .shot');
  await img.waitFor();await img.evaluate(i=>i.decode());
  if(id===12)await screen(p,'review-card-'+engine,120);
  const [dl]=await Promise.all([p.waitForEvent('download',{timeout:12000}),tap(p,'download-card')]);
  assert.equal(dl.suggestedFilename(),'Switchyard-'+fleet[id].id+'-card.png');
  const dest=path.join(reports,'card-'+engine+'-'+name+'.png');
  await dl.saveAs(dest);await dl.delete();
  const bytes=fs.readFileSync(dest);
  assert.deepEqual(cardImage(bytes),{width:1080,height:1350,mime:'image/png'});
  assert.ok(bytes.length>120000&&bytes.length<4000000,'visible picture, bounded size');
  assert.equal(await p.evaluate(()=>window.shared.length),shares);
  await tap(p,'share-card');
  assert.deepEqual(await p.evaluate(()=>window.shared.at(-1)),[['files'],dl.suggestedFilename(),'image/png',bytes.length]);
  const variants=await img.evaluate(img=>{
    function convert(width,damage=false){
      const c=document.createElement('canvas');c.width=width;c.height=width*1.25;
      const ctx=c.getContext('2d');
      ctx.drawImage(img,0,0,c.width,c.height);
      if(damage){ctx.fillStyle='white';ctx.fillRect(60,1210,20,20)}
      return c.toDataURL('image/jpeg',.65).split(',')[1];
    }
    return {compact:convert(432),damaged:convert(1080,true)};
  });
  await tap(p,'dismiss','#sheet');
  await button(p,'build-card').waitFor();
  return {bytes,compact:Buffer.from(variants.compact,'base64'),damaged:Buffer.from(variants.damaged,'base64')};
}
async function load(p,buffer,type){
  const input=p.locator('#import');
  await input.setInputFiles({name:'Friend.'+(type==='png'?'png':'jpg'),mimeType:'image/'+type,buffer});
}
await run(async({open,server})=>{
  const a=await open(mobile,offline,mock);
  await tap(a,'skip');
  const gifts=[];
  for(const [i,name,paint,finish,wheel,tire,lift,decal] of [
    [12,'sunset','#159f98',4,5,3,-1,4],
    [9,'ridge','#f2b638',2,8,2,7,2],
    [11,'night','#1f3857',1,1,0,0,3]
  ]){
    if(engine==='webkit'&&i!==12)continue;
    await tap(a,'fleet');await tap(a,'select:'+i);
    await tap(a,'tab:0');await tap(a,'part:paint:'+paint);await tap(a,'part:finish:'+finish);
    await tap(a,'tab:2');await tap(a,'part:wheel:'+wheel);await tap(a,'part:tire:'+tire);
    await tap(a,'tab:3');await a.locator('#opt-lift').fill(String(lift));
    await tap(a,'tab:6');await tap(a,'part:decal:'+decal);
    await a.locator('[data-act="part:decal:'+decal+'"][aria-pressed="true"]').waitFor();
    const expected={...factory(fleet[i].id),paint,finish,wheel,tire,lift,decal};
    assert.deepEqual((await state(a)).build,expected);
    const gift=await make(a,i,name);
    gifts.push({...gift,expected});
    console.log('Card',name,'PNG',gift.bytes.length,'JPEG',gift.compact.length);
  }
  await a.context().close();
  const b=await open(engine==='edge'?desktop:mobile,offline);
  await click(b,'skip');await click(b,'tab:7');
  const first=await state(b);
  for(const {bytes,compact,damaged,expected} of gifts){
    for(const [image,type] of [[bytes,'png'],[compact,'jpeg']]){
      await load(b,image,type);
      await button(b,'take').waitFor();
      assert.deepEqual((await state(b)).build,first.build,'preview does not write save');
      await click(b,'take');
      assert.deepEqual((await state(b)).build,expected,'all fields after acceptance');
      await click(b,'undo');
      assert.deepEqual((await state(b)).build,first.build,'undo recovers owner setup');
    }
    await load(b,damaged,'jpeg');
    await b.locator('#toast.visible').filter({hasText:'Could not read this card'}).waitFor();
    assert.equal(await button(b,'take').count(),0);
    assert.deepEqual((await state(b)).build,first.build);
  }
  assert.equal(server.club.rooms.size,0);assert.equal(server.club.sockets.size,0);
  console.log('PASS — offline card exchange, preview, loading, undo, compressed JPEG, corrupt strip, share interception',engine);
},{engine});
