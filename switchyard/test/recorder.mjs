// Record the player tab and only its own Web Audio master. This deliberately
// never requests a display, microphone, webcam or desktop audio capture.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {spawn,spawnSync} from 'node:child_process';
import {reports,wait} from './browser.mjs';
const encoder=process.env.FFMPEG_BINARY||'ffmpeg';
const out=path.resolve('dist/Switchyard-Clips');
fs.mkdirSync(out,{recursive:true});
const work=path.join(reports,'capture');
fs.mkdirSync(work,{recursive:true});
export async function tapGameAudio(p){
  await p.addInitScript(()=>{
    const connect=AudioNode.prototype.connect;
    AudioNode.prototype.connect=function(target,...args){
      if(target===this.context.destination&&!window.takeMaster){
        const take=this.context.createMediaStreamDestination();
        connect.call(this,take);
        window.takeMaster=take;
      }
      return connect.call(this,target,...args);
    };
  });
}
export async function record(page,name,performanceFn,{w=1600,h=900,quality=90,nth=1}={}){
  assert.match(name,/^[a-z0-9-]+$/);
  const root=fs.mkdtempSync(path.join(work,name+'-'));
  await page.waitForFunction(()=>window.takeMaster?.context.state==='running');
  const cdp=await page.context().newCDPSession(page);
  const frames=[];
  cdp.on('Page.screencastFrame',({data,metadata,sessionId})=>{
    cdp.send('Page.screencastFrameAck',{sessionId}).catch(()=>{});
    const file=frames.length+'.jpg';
    frames.push({file,t:metadata.timestamp*1000});
    fs.writeFileSync(path.join(root,file),Buffer.from(data,'base64'));
  });
  await cdp.send('Page.startScreencast',{format:'jpeg',quality,maxWidth:w,maxHeight:h,everyNthFrame:nth});
  await wait(page,490);
  const start=await page.evaluate(()=>{
    const chunks=[];
    const recorder=new MediaRecorder(window.takeMaster.stream,{mimeType:'audio/webm;codecs=opus',audioBitsPerSecond:160000});
    recorder.ondataavailable=e=>chunks.push(e.data);
    const start=Date.now();
    recorder.start(500);
    window.closeAudioTake=async()=>{
      const end=Date.now();
      const done=new Promise(resolve=>recorder.onstop=resolve);
      recorder.stop();await done;
      const all=new Blob(chunks,{type:'audio/webm'});
      const blob=await new Promise(resolve=>{
        const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.readAsDataURL(all);
      });
      return {end,blob};
    };
    return start;
  });
  console.log('Recording',name);
  let result;
  try{await performanceFn(cdp)}
  finally{
    result=await page.evaluate(()=>window.closeAudioTake());
    await cdp.send('Page.stopScreencast');await cdp.detach();
  }
  const {end,blob}=result;
  fs.writeFileSync(path.join(root,'master.webm'),Buffer.from(blob,'base64'));
  const info={name,start,end,w,h,quality,nth,frames};
  fs.writeFileSync(path.join(root,'frames.json'),JSON.stringify(info));
  console.log('Capture',path.basename(root),frames.length,'frames',((end-start)/1000).toFixed(3),'s');
  return root;
}
function probe(files,opts=[]){
  const r=spawnSync(encoder,['-hide_banner','-nostdin',...files.flatMap(f=>['-i',f]),...opts,'-f','null','-'],{encoding:'utf8',windowsHide:true,maxBuffer:4000000});
  if(r.status!==0)throw Error(r.stderr?.slice(-820)||'FFmpeg unavailable');
  return r.stderr;
}
const db=(text,key)=>Number(text.match(new RegExp(key+'_volume: ([-.0-9]+) dB'))?.[1]);
export async function encode(root){
  assert.equal(path.dirname(path.resolve(root)),path.resolve(work));
  const {name,frames,start,end}=JSON.parse(fs.readFileSync(path.join(root,'frames.json'),'utf8'));
  assert.match(name,/^[a-z0-9-]+$/);
  assert.ok(frames.length>10&&frames[0].t<=start+640&&frames.at(-1).t>=end-870,'frame clock mismatch');
  const audio=path.join(root,'master.webm');
  const analyze=probe([audio],['-af','volumedetect']);
  const peak=db(analyze,'max'),avg=db(analyze,'mean');
  assert.ok(peak>-80&&avg>-88,'No game audio recorded');
  const gain=Math.min(18,-1.7-peak,-19-avg);
  const file=path.join(out,'Switchyard-'+name+'.mp4');
  const fps=30,total=Math.floor((end-start)/1000*fps);
  const args=['-loglevel','warning','-nostats','-y','-f','image2pipe','-framerate',String(fps),'-vcodec','mjpeg','-i','pipe:0',
    '-i',audio,'-map','0:v','-map','1:a','-af','volume='+gain.toFixed(3)+'dB,apad','-vf','scale=trunc(iw/2)*2:trunc(ih/2)*2:in_range=full:out_range=tv,format=yuv420p',
    '-c:v','libx264','-crf',['relay','cruise'].includes(name)?'22':'18','-threads','3','-preset','fast','-t',(total/fps).toFixed(5),'-c:a','aac','-b:a','160k',
    '-movflags','+faststart','-metadata','title=Switchyard Truck Club · '+name,'-metadata','comment=Local candidate gameplay. Game audio only.',file];
  const task=spawn(encoder,args,{stdio:['pipe','ignore','pipe'],windowsHide:true});
  let warnings='';
  task.stderr.on('data',s=>warnings=(warnings+s).slice(-1200));
  task.stdin.on('error',e=>{warnings+=e.message});
  const closed=once(task,'close');
  let j=0,prior=-1,pic,distinct=0;
  for(let i=0;i<total;i++){
    const time=start+i*1000/fps;
    while(j+1<frames.length&&frames[j+1].t<=time)j++;
    if(j!==prior){
      assert.match(frames[j].file,/^\d+\.jpg$/);
      pic=fs.readFileSync(path.join(root,frames[j].file));prior=j;distinct++;
    }
    if(!task.stdin.write(pic))await once(task.stdin,'drain');
  }
  task.stdin.end();const [status]=await closed;
  if(status)throw Error(warnings);
  const decoded=probe([file],['-af','volumedetect']);
  const dim=decoded.match(/Video: h264[^\n]*?, (\d+x\d+)[, ]/)?.[1];
  assert.ok(dim&&decoded.includes('Audio: aac')&&db(decoded,'max')>-58);
  const gaps=frames.slice(1).map((q,i)=>q.t-frames[i].t).sort((a,b)=>a-b);
  const receipt={clip:name,size:fs.statSync(file).size,dimensions:dim,seconds:+(total/fps).toFixed(2),
    captured:frames.length,frames:total,distinct,maxGapMs:Math.round(gaps.at(-1)),p95GapMs:Math.round(gaps[Math.floor(gaps.length*.95)]),
    gameAudioPeakDb:peak,gainDb:+gain.toFixed(2),encodedPeakDb:db(decoded,'max'),encodedMeanDb:db(decoded,'mean')};
  fs.writeFileSync(path.join(reports,'capture-'+name+'.json'),JSON.stringify(receipt,null,2));
  console.log('PASS · decoded H.264 and game audio',JSON.stringify(receipt));
  return receipt;
}
export function recover(name){
  if(!/^[a-zA-Z0-9_-]+$/.test(name))throw Error('Invalid recording');
  return encode(path.join(work,name));
}

export async function pairedTake(roots){
  assert.equal(roots.length,2);
  const sources=roots.map(root=>{
    assert.equal(path.dirname(path.resolve(root)),path.resolve(work));
    const {frames,start,end,name}=JSON.parse(fs.readFileSync(path.join(root,'frames.json'),'utf8'));
    assert.ok(frames.length>100&&frames[0].t<start+420&&frames.at(-1).t>=end-1470);
    const track=path.join(root,'master.webm');
    const levels=probe([track],['-af','volumedetect']);
    const peak=db(levels,'max'),avg=db(levels,'mean');
    assert.ok(peak>-80&&avg>-88,'Missing game audio');
    const gain=Math.min(18,-1.75-peak,-19.5-avg);
    return {name,root,start,end,track,gain,frames,distinct:0,frame:0,last:-1};
  });
  assert.deepEqual(sources.map(q=>q.name),['stylist','driver']);
  const start=Math.max(...sources.map(q=>q.start)),end=Math.min(...sources.map(q=>q.end));
  const fps=30,total=Math.floor((end-start)/1000*fps);
  assert.ok(total>270&&total<1800);
  const file=path.join(out,'Switchyard-design.mp4');
  // A single FIFO carries an alternating frame pair. Both use the same
  // capture time. Tile pairs, preserve real elapsed time and mix both games.
  const mix=sources.map((s,i)=>`[${i+1}:a]atrim=start=${(start-s.start)/1000},asetpts=PTS-STARTPTS,volume=${s.gain.toFixed(3)}dB,apad[a${i}]`).join(';');
  const args=['-loglevel','warning','-nostats','-y','-f','image2pipe','-framerate',String(fps*2),'-vcodec','mjpeg','-i','pipe:0',
    ...sources.flatMap(s=>['-i',s.track]),'-filter_complex',mix+';[a0][a1]amix=inputs=2:normalize=1[a]','-map','0:v','-map','[a]',
    '-vf','scale=trunc(iw/2)*2:trunc(ih/2)*2:in_range=full:out_range=tv,format=yuv420p,tile=2x1:padding=8:color=0x0c151c',
    '-c:v','libx264','-crf','17','-threads','3','-preset','fast','-t',(total/fps).toFixed(5),'-c:a','aac','-b:a','160k','-movflags','+faststart',
    '-metadata','title=Switchyard Truck Club · Design for a friend','-metadata','comment=Two synchronized local game clients. Stylist on the left and owner on the right.',file];
  const task=spawn(encoder,args,{stdio:['pipe','ignore','pipe'],windowsHide:true});
  let warnings='';
  task.stderr.on('data',s=>warnings=(warnings+s).slice(-1440));task.stdin.on('error',e=>{warnings+=e.message});
  const closed=once(task,'close');
  try{
    for(let i=0;i<total;i++){
      const time=start+i*1000/fps;
      for(const item of sources){
        while(item.frame+1<item.frames.length&&item.frames[item.frame+1].t<=time)item.frame++;
        if(item.frame!==item.last){
          const fn=item.frames[item.frame].file;assert.match(fn,/^\d+\.jpg$/);
          item.pic=fs.readFileSync(path.join(item.root,fn));item.last=item.frame;item.distinct++;
        }
        if(!task.stdin.write(item.pic))await once(task.stdin,'drain');
      }
    }
  }finally{task.stdin.end()}
  const [status]=await closed;if(status)throw Error(warnings);
  const decoded=probe([file],['-af','volumedetect']);
  const dim=decoded.match(/Video: h264[^\n]*?, (\d+x\d+)[, ]/)?.[1];
  assert.ok(dim&&decoded.includes('Audio: aac')&&db(decoded,'max')>-58);
  const receipt={clip:'design',size:fs.statSync(file).size,dimensions:dim,seconds:+(total/fps).toFixed(2),frames:total,
    encodedPeakDb:db(decoded,'max'),encodedMeanDb:db(decoded,'mean'),panels:sources.map(s=>({
      role:s.name,captured:s.frames.length,distinct:s.distinct,trimMs:start-s.start
    }))};
  fs.writeFileSync(path.join(reports,'capture-design.json'),JSON.stringify(receipt,null,2));
  console.log('PASS · paired game clients, H.264 and game audio',JSON.stringify(receipt));
}
