// End-to-end garage and drive regressions for the production player.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {run,desktop,mobile,click,button,tap,wait,ready,screen,offline} from './browser.mjs';
import {fleet,validBuild} from '../shared/catalog.mjs';
const engine=process.argv.includes('--webkit')?'webkit':'edge';
const mode=async(p,key)=>p.locator('#game[data-mode="'+key+'"]').waitFor({timeout:23000});
const modal=async(p,key)=>p.locator('#sheet[open][data-type="'+key+'"]').waitFor();
const close=async p=>click(p,'dismiss','#sheet');
const active=async(p,act)=>assert.equal(await button(p,act).getAttribute('aria-pressed'),'true',act);
const speed=async(p,n=8)=>p.waitForFunction(n=>Number(document.getElementById('speed')?.textContent)>n,n,{timeout:4900});
const pressed=async(p,key,ms=80)=>{await p.keyboard.down(key);await wait(p,ms);await p.keyboard.up(key)};
async function change(p,k,value){
  const slider=p.locator('#opt-'+k);
  await slider.scrollIntoViewIfNeeded();
  await slider.fill(String(value));
  assert.equal(await p.locator('#opt-'+k).inputValue(),String(value),k);
}
async function realPhoto(p,save=true){
  await click(p,'photo');await mode(p,'photo');
  await click(p,'grid');await p.locator('.guides').waitFor();
  await click(p,'filter:3');await click(p,'capture');
  await modal(p,'photo-result');
  await p.locator('.shot').evaluate(img=>img.decode());
  const result=await p.locator('.shot').evaluate(img=>{
    const c=document.createElement('canvas');c.width=64;c.height=64;
    const ctx=c.getContext('2d');ctx.drawImage(img,0,0,64,64);
    const data=ctx.getImageData(0,0,64,64).data;
    let low=255,high=0,difference=0;
    for(let i=0;i<data.length;i+=4){
      low=Math.min(low,data[i]);high=Math.max(high,data[i]);
      difference=Math.max(difference,Math.abs(data[i]-data[i+1]),Math.abs(data[i+1]-data[i+2]));
    }
    return {width:img.naturalWidth,height:img.naturalHeight,range:high-low,difference};
  });
  assert.ok(result.width>250&&result.height>250&&result.difference<3&&result.range>80,'filtered photo '+JSON.stringify(result));
  if(save){
    const event=p.waitForEvent('download');
    await click(p,'download-photo');const item=await event;
    const bytes=fs.readFileSync(await item.path());
    assert.equal(bytes.subarray(1,4).toString(),'PNG');assert.equal(bytes.readUInt32BE(16),result.width);
    assert.ok(bytes.length>16000);
  }
  await close(p);await click(p,'photo','#cameraUI');
  console.log('PASS · filtered photo and pixel range',result);
}
async function desktopSuite(open,server){
  const p=await open(desktop,server.origin,async page=>{
    await page.addInitScript(()=>{
      const Audio=window.AudioContext||window.webkitAudioContext;
      if(!Audio)return;
      const decode=Audio.prototype.decodeAudioData;
      window.decoded=0;window.played=0;
      Audio.prototype.decodeAudioData=function(...a){const data=decode.apply(this,a);data.then(()=>window.decoded++);return data};
      const play=AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start=function(...args){window.played++;return play.apply(this,args)};
    });
  });
  await click(p,'skip');await click(p,'rev');
  await p.waitForFunction(()=>window.decoded===8);
  await click(p,'horn');await click(p,'lights');await p.keyboard.press('t');
  await p.waitForFunction(()=>window.played>=6);
  console.log('PASS · all eight original Foley samples decoded, loop and effect sources started');
  await p.keyboard.press('Home');
  await click(p,'part:paint:#337fab');await active(p,'part:paint:#337fab');
  await p.keyboard.press('Control+z');await active(p,'part:paint:#f16226');
  await p.keyboard.press('Control+Shift+z');await active(p,'part:paint:#337fab');
  const hex=p.locator('#hex-paint');
  await hex.fill('20a1b7');await hex.press('Enter');assert.equal(await hex.inputValue(),'#20A1B7');
  await hex.fill('zz');await hex.press('Enter');assert.equal(await hex.inputValue(),'#20A1B7');
  await click(p,'part:finish:4');
  await click(p,'tab:1');for(const a of ['body:2','grille:3','roof:1','mirrors:1'])await click(p,'part:'+a);
  await click(p,'tab:2');for(const a of ['wheel:5','rim:2','tire:2'])await click(p,'part:'+a);
  await change(p,'diameter',21);await change(p,'rubber',4);
  await click(p,'tab:3');await click(p,'flex');await click(p,'part:springs:1');
  await change(p,'lift',5);await change(p,'offset',4);await change(p,'damping',7);
  await click(p,'tab:4');for(const a of ['bed:3','bumper:2','lamps:3','light:1','exhaust:2','engine:2'])await click(p,'part:'+a);
  await change(p,'neon',2);
  await click(p,'tab:5');for(const a of ['seat:0','trim:3','wheelGrip:2','cabin:4','tint:1'])await click(p,'part:'+a);
  await click(p,'cabin');await click(p,'tab:6');await click(p,'part:decal:1');await click(p,'part:stripe:4');
  for(const [k,v] of Object.entries({number:47,badgeX:12,badgeY:-5,badgeSize:112,stripeHeight:6}))await change(p,k,v);
  await click(p,'part:accent:#f8eccd');
  await click(p,'compare');await p.locator('#workshop[inert]').waitFor();
  await click(p,'compare');await active(p,'part:stripe:4');
  await click(p,'quick-save');await p.fill('#presetNameDialog','Harbor Runner');await p.keyboard.press('Enter');
  await click(p,'tab:7');
  await p.locator('#choices .item strong').filter({hasText:'Harbor Runner'}).waitFor();
  const download=p.waitForEvent('download');await click(p,'export');
  const file=await download,raw=fs.readFileSync(await file.path()),j=JSON.parse(raw);
  assert.deepEqual(Object.keys(j),['format','version','build']);assert.ok(validBuild(j.build));
  assert.equal(j.build.paint,'#20a1b7');
  for(const [k,v] of Object.entries({body:2,wheel:5,tire:2,diameter:21,rubber:4,springs:1,lift:5,damping:7,neon:2,cabin:4,trim:3,wheelGrip:2,tint:1,stripe:4,decal:1,badgeX:12,badgeY:-5,badgeSize:112,stripeHeight:6,number:47}))assert.equal(j.build[k],v,k);
  await click(p,'factory');await p.locator('#import').setInputFiles({name:'build.json',mimeType:'application/json',buffer:raw});
  await button(p,'take').waitFor();await click(p,'take');
  await p.locator('#import').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from('{"format":"Switchyard build","version":1,"build":{}}')});
  await p.locator('#toast.visible').filter({hasText:'Could not read'}).waitFor();
  assert.equal(await p.locator('[data-act=take]').count(),0);
  await click(p,'delete:0');await close(p);await button(p,'load:0').waitFor();
  console.log('PASS · eight workshop tabs, typed colors, undo/redo, factory comparison, model options, export/import, bad file and delete cancel');
  await click(p,'settings');await click(p,'settings:3');
  for(const key of ['motion','big','contrast','hideNames','touch'])await click(p,'toggle:'+key);
  await click(p,'settings:1');await click(p,'pref:tier:1');await click(p,'toggle:stats');await click(p,'pref:frame:1');
  await click(p,'settings:0');await click(p,'pref:units:1');await change(p,'steer',71);await close(p);
  await wait(p,370);await ready(p,server.origin);
  await p.locator('html.large.contrast.reduce #game.touch[data-graphics=Eco] #monitor').waitFor();
  assert.equal(await p.locator('#hex-paint').inputValue(),'#20A1B7');
  await click(p,'tab:7');await button(p,'load:0').waitFor();
  await screen(p,'player-access');
  await click(p,'settings');await active(p,'pref:units:1');assert.equal(await p.locator('#opt-steer').inputValue(),'71');
  await click(p,'settings:3');for(const k of ['motion','big','contrast','hideNames','touch'])await click(p,'toggle:'+k);
  await click(p,'settings:1');await click(p,'pref:tier:2');await click(p,'toggle:stats');await click(p,'pref:frame:0');await close(p);
  await click(p,'delete:0');await click(p,'confirm');assert.equal(await p.locator('[data-act="load:0"]').count(),0);
  for(let i=0;i<fleet.length;i++){
    await click(p,'fleet');await click(p,'select:'+i);assert.equal(await p.locator('#view').getAttribute('data-vehicle'),fleet[i].id);
  }
  await click(p,'next');assert.equal(await p.locator('#view').getAttribute('data-vehicle'),fleet[0].id);
  await click(p,'next');await click(p,'tab:0');assert.equal(await p.locator('#hex-paint').inputValue(),'#20A1B7');
  console.log('PASS · preference and build restore, large type and contrast, performance tiers, deletion and 15-truck changeover');
  await p.locator('#view').focus();await p.keyboard.press('Enter');await mode(p,'drive');
  assert.equal((await p.locator('#units').innerText()).toUpperCase(),'MPH');
  await p.keyboard.down('w');await speed(p,11);await pressed(p,'d',300);await p.keyboard.up('w');
  await p.keyboard.press('p');await modal(p,'pause');
  const frozen=await p.locator('#speed').innerText();await wait(p,380);assert.equal(await p.locator('#speed').innerText(),frozen);
  await p.keyboard.press('Escape');await p.keyboard.press('r');await wait(p,200);
  await p.keyboard.down('s');await p.waitForFunction(()=>document.getElementById('gear').textContent==='R');await p.keyboard.up('s');
  await p.keyboard.press('r');
  for(const name of ['Low chase','Cockpit','Hood','Chase']){
    await p.keyboard.press('c');await p.locator('#toast').filter({hasText:name}).waitFor();await screen(p,'player-'+name.replace(' ','-'),250);
  }
  await p.keyboard.press('m');await modal(p,'map');await click(p,'time:3');await click(p,'weather:2');await click(p,'travel:1');
  await p.locator('#surface').filter({hasText:/Redspan/i}).waitFor();
  await screen(p,'player-bridge-night');
  await realPhoto(p);
  await click(p,'map','#roadUI');await click(p,'time:0');await click(p,'weather:0');await click(p,'start-route:0');
  await p.locator('.route-summary').waitFor();await p.locator('#countdown').filter({hasText:'Go!'}).waitFor({timeout:5200});
  await p.keyboard.down('w');
  try{await p.locator('.route-summary b').filter({hasText:'1/'}).waitFor({timeout:8200})}finally{await p.keyboard.up('w')}
  await click(p,'garage');await modal(p,'confirm');await close(p);await click(p,'map','#roadUI');
  assert.ok(await button(p,'travel:2').isDisabled());await click(p,'cancel-route');
  await p.keyboard.press('g');await mode(p,'garage');
  console.log('PASS · keyboard drive, brake/reverse, pause, four cameras, recovery, weather, fast travel, photo download and route gate');
  await p.context().close();
}
async function padSuite(open){
  const p=await open({viewport:{width:1200,height:720}},undefined,page=>page.addInitScript(()=>{
    const mock={connected:true,id:'Synthetic standard pad',mapping:'standard',buttons:Array.from({length:17},()=>({value:0,pressed:false})),axes:[0,0,0,0]};
    Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[mock]});
    window.testButton=(n,v)=>{mock.buttons[n]={value:v,pressed:v>.5}};
  }));
  const pad=async(k,v)=>{await p.evaluate(([i,val])=>window.testButton(i,val),[k,v]);await wait(p,125)};
  const press=async k=>{await pad(k,1);await pad(k,0)};
  await press(5);assert.equal(await p.locator('#view').getAttribute('data-vehicle'),fleet[2].id);
  await press(9);await mode(p,'drive');
  await pad(7,.92);await speed(p);await pad(7,0);
  await press(3);await p.locator('#toast').filter({hasText:'Low chase'}).waitFor();
  await press(4);await modal(p,'signals');await press(13);await press(0);
  await p.locator('#sheet[open]').waitFor({state:'detached'});
  await press(9);await modal(p,'pause');await press(1);await press(1);await mode(p,'garage');
  await p.context().close();
  console.log('PASS · injected standard controller mapping, garage cycle, road, trigger, camera, D-pad menu, pause and back');
}
async function mobileSuite(open,server){
  const p=await open(mobile,offline);
  await tap(p,'crew');await p.locator('#sheetBody').filter({hasText:'plays offline'}).waitFor();
  assert.equal(await p.locator('#sheet [data-act=host]').count(),0);await close(p);
  await tap(p,'part:paint:#159f98');await tap(p,'tab:2');await tap(p,'part:wheel:2');
  await tap(p,'tab:3');await tap(p,'part:springs:3');await change(p,'lift',3);
  await tap(p,'tab:7');await p.fill('#presetName','Phone edition');await tap(p,'save');
  await button(p,'load:0').waitFor();
  assert.equal(server.club.rooms.size,0);assert.equal(server.club.sockets.size,0);
  const screenshot=async name=>{
    const data=await screen(p,engine+'-mobile-'+name,730);
    assert.ok(data.length>43500,engine+' blank '+name+' screen');
  };
  if(engine==='edge'){
    const cdp=await p.context().newCDPSession(p);
    const gesture=async(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y],i)=>({x,y,id:i+1,force:.9,radiusX:3,radiusY:3}))});
    await gesture('touchStart',[[152,216],[234,218]]);await gesture('touchMove',[[119,213],[264,217]]);await gesture('touchEnd',[]);
    await gesture('touchStart',[[176,219]]);await gesture('touchMove',[[281,231]]);await gesture('touchEnd',[]);
    await tap(p,'drive');await mode(p,'drive');await screenshot('drive');
    const gas=await p.locator('[data-hold=gas]').boundingBox(),wheel=await p.locator('#steering').boundingBox();
    const finger=[gas.x+20,gas.y+19];
    await gesture('touchStart',[finger,[wheel.x+wheel.width*.76,wheel.y+30]]);
    await p.locator('#steering.held').waitFor();await p.locator('[data-hold=gas].held').waitFor();await speed(p,12);
    await gesture('touchMove',[finger,[wheel.x+wheel.width*.13,wheel.y+30]]);
    await wait(p,220);
    const delta=await p.locator('#steering').evaluate(el=>parseFloat(el.style.getPropertyValue('--travel')));
    assert.ok(delta<0);
    await gesture('touchEnd',[]);await wait(p,150);
    assert.equal(await p.locator('.held').count(),0);
    await tap(p,'reset-road');await wait(p,130);await p.locator('#speed').filter({hasText:/^0$/}).waitFor();
    await tap(p,'pause');await tap(p,'settings');await tap(p,'toggle:lefty');await close(p);
    assert.ok((await p.locator('[data-hold=gas]').boundingBox()).x<(await p.locator('#steering').boundingBox()).x);
    console.log('PASS · two-finger zoom and orbit input, simultaneous gas and analog steer, release and swapped pedals');
  }else{
    await tap(p,'drive');await mode(p,'drive');await screenshot('drive');await p.keyboard.down('w');await speed(p);await p.keyboard.up('w');
  }
  await realPhoto(p,false);
  await p.setViewportSize({width:844,height:390});await screenshot('landscape');
  await tap(p,'garage','#roadUI');await mode(p,'garage');await screenshot('garage');
  await tap(p,'tab:7');await p.locator('.item strong').filter({hasText:'Phone edition'}).waitFor();
  await p.context().close();
  console.log('PASS · '+engine+' single-file touch, mobile-layout rotation and no room service');
}
await run(async({open,server})=>{
  if(engine==='edge'&&!process.argv.includes('--mobile')&&!process.argv.includes('--pad'))await desktopSuite(open,server);
  if(engine==='edge'&&!process.argv.includes('--mobile')&&!process.argv.includes('--desktop'))await padSuite(open);
  if(!process.argv.includes('--pad')&&!process.argv.includes('--desktop'))await mobileSuite(open,server);
},{engine});
