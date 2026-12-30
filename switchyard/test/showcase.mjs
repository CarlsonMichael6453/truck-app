// Validate a finished, extracted showcase, then enter the included game by
// the same link that a driver uses. Only local files are allowed here.
import {chromium} from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const folder=path.resolve(process.argv[2]||'out/Switchyard/Switchyard-Showcase');
const report=path.resolve(process.env.SY_OUTPUT||'qa-output');
fs.mkdirSync(report,{recursive:true});
const start=pathToFileURL(path.join(folder,'START HERE.html')).href;
const listed=new Set();
const hash=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex');
for(const line of fs.readFileSync(path.join(folder,'SHA256SUMS.txt'),'utf8').trim().split('\n')){
  const [sha,file]=line.trimEnd().split('  ');
  assert.ok(file&&!file.includes('..')&&!path.isAbsolute(file)&&!listed.has(file));
  assert.equal(hash(path.join(folder,file)),sha,file);
  listed.add(file);
}
assert.equal(hash(path.join(folder,'Switchyard-offline.html')),hash('dist/Switchyard-offline.html'));
console.log('Verified',listed.size,'showcase assets including identical offline build.');
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-gpu','--disable-background-networking','--mute-audio']});
const local=url=>{
  const u=new URL(url);
  if(['data:','blob:'].includes(u.protocol))return true;
  if(u.protocol!=='file:')return false;
  const p=path.relative(folder,fileURLToPath(u)).replaceAll('\\','/');
  return listed.has(p);
};
const errors=[];
try{
  const c=await browser.newContext({viewport:{width:1440,height:900}});
  await c.route('**/*',r=>{
    const url=r.request().url();
    if(local(url))return r.continue();
    errors.push('Unavailable or external '+new URL(url).protocol);return r.abort();
  });
  const p=await c.newPage();
  p.setDefaultTimeout(14000);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,120))});
  await p.goto(start);
  const links=await p.locator('[href],[src],[poster]').evaluateAll(nodes=>nodes.flatMap(e=>[e.href,e.src,e.poster].filter(Boolean)));
  assert.ok(links.length>36&&links.every(local));
  const sizes=await p.evaluate(async()=>{
    const imgs=Array.from(document.images);
    for(const img of imgs)img.loading='eager';
    await Promise.all(imgs.map(img=>img.decode()));
    await document.fonts.ready;
    if(!Array.from(document.fonts).every(f=>f.status==='loaded'))throw Error('Typography did not load');
    return imgs.map(i=>i.naturalWidth);
  });
  assert.equal(sizes.length,22);assert.ok(sizes.every(x=>x>300));
  for(const [w,h] of [[1440,900],[820,970],[393,852],[320,568]]){
    await p.setViewportSize({width:w,height:h});await p.waitForTimeout(110);
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow at '+w);
    await p.screenshot({path:path.join(report,'showcase-'+w+'.jpg'),type:'jpeg',quality:92});
  }
  const book=await c.newPage();
  book.on('pageerror',e=>errors.push(e.message));
  book.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,120))});
  await book.goto(pathToFileURL(path.join(folder,'Switchyard-Guide.html')).href);
  const anchors=await book.evaluate(async()=>{
    await document.fonts.ready;
    await Promise.all(Array.from(document.images).map(img=>img.decode()));
    if(!Array.from(document.fonts).every(f=>f.status==='loaded'))throw Error('Missing guide font');
    const targets=Array.from(document.links).map(link=>link.getAttribute('href'));
    if(!targets.every(h=>h.startsWith('#')?!!document.getElementById(h.slice(1)):h.startsWith('https://')))throw Error('Unresolved guide link');
    if(document.querySelectorAll('section').length!==4||document.querySelectorAll('table').length<9)throw Error('Incomplete chapters');
    return targets.length;
  });
  assert.ok(anchors>37);
  for(const [w,h] of [[1440,900],[820,970],[393,852],[320,568]]){
    await book.setViewportSize({width:w,height:h});
    assert.ok(await book.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Guide overflow at '+w);
    await book.screenshot({path:path.join(report,'guide-'+w+'.jpg'),type:'jpeg',quality:93});
  }
  await book.locator('.tabs [href="#qa"]').click();
  assert.ok(await book.locator('#qa').innerText().then(s=>s.includes(hash('dist/Switchyard-offline.html'))));
  await book.close();
  console.log('Checked all four guide chapters, links, fonts, cover, sizes and current fingerprint.');
  const films=await p.locator('video').all();
  assert.equal(films.length,6);
  const feature=await p.evaluateHandle(()=>{const v=document.createElement('video');v.src=document.querySelector('.hero a.line').href;v.preload='none';document.body.append(v);return v});
  films.push(feature.asElement());
  for(const film of films){
    const info=await film.evaluate(async video=>{
      video.muted=true;
      await video.play();
      await new Promise(resolve=>setTimeout(resolve,380));
      video.pause();
      return [video.videoWidth,video.videoHeight,video.currentTime,video.duration];
    });
    console.log('Clip',info.join(' / '));
    assert.ok(info[0]>=390&&info[1]>500&&info[2]>.04&&info[3]>10);
  }
  await p.setViewportSize({width:393,height:852});
  await p.locator('.play').click();
  await p.locator('#game[data-ready=true]').waitFor();
  await p.locator('[data-act=skip]').first().click();
  await p.locator('[data-act="tab:7"]').click();
  await p.locator('#import').setInputFiles(path.join(folder,'cards/sunset.png'));
  await p.locator('[data-act=take]').click();
  await p.locator('#view[data-vehicle=marigold-sundial]').waitFor();
  await p.locator('#nav [data-act=drive]').click();
  await p.locator('#game[data-mode=drive]').waitFor();
  await p.keyboard.down('w');
  await p.waitForFunction(()=>+document.getElementById('speed').textContent>10);
  await p.keyboard.up('w');
  await p.screenshot({path:path.join(report,'showcase-play.jpg'),type:'jpeg',quality:93});
  assert.deepEqual(errors,[]);
  console.log('PASS — local links, images, fonts, four sizes, seven clips, launch, included picture card and acceleration');
}finally{await browser.close()}
