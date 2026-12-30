// An optional, locally edited cut of the verified player recordings.
// All chapter lettering is rendered with the same two shipped fonts.
// The video panels keep the entire captured view and the original speed.
import assert from 'node:assert/strict';
import {chromium} from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
process.chdir(fileURLToPath(new URL('../',import.meta.url)));
const reports=path.resolve(process.env.SY_OUTPUT||'qa-output');
const root=fs.mkdtempSync(path.join(reports,'highlights-'));
const encoder=process.env.FFMPEG_BINARY||'ffmpeg';
const clips=path.resolve('dist/Switchyard-Clips');
const chapters=[
  ['touch',.1,6.15,'PHONE LAYOUT',['PICK YOUR','TRUCK.'],'Try any of the 15 models.|Drag to orbit. Tap to paint.'],
  ['workshop',5.45,8.9,'WORKSHOP',['BUILT TO YOUR TASTE.'],'Swap rims, try the suspension and fit a roof bar.'],
  ['design',9.9,9.6,'DESIGN TOGETHER',['A PRIVATE OFFER.'],'Left  /  Designer                            Right  /  Owner'],
  ['crew',11.48,6.5,'PHOTO MODE',['MEET AT PIER 06.'],'Six connected test drivers line up on the waterfront.'],
  ['cruise',18.20,7.35,'FREE DRIVE',['ROLL WITH THE CREW.'],'Six drivers cruise the coast at their own pace.'],
  ['relay',6.16,8.6,'CREW RELAY',['TAKE THE NEXT GATE.'],'Both drivers can score toward one shared finish.'],
  ['touch',12.42,7.3,'NIGHT DRIVE',['AFTER','DARK.'],'Cross Redspan in the rain.|Switch to the driver’s seat.']
].map(([id,start,length,label,heading,copy],index)=>({
  id,index,start,seconds:Math.round(length*30)/30,label,heading,copy,
  png:path.join(root,'frame-'+index+'.png'),movie:path.join(clips,'Switchyard-'+id+'.mp4'),
  box:id==='touch'?[578,66,438,950]:id==='design'?[174,165,732,788]:[0,218,1080,608]
}));
const font=name=>fs.readFileSync('media/fonts/'+name+'.ttf').toString('base64');
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--disable-background-networking','--mute-audio']});
try{
  const p=await browser.newPage({viewport:{width:1080,height:1080}});
  await p.route('**/*',r=>r.abort());
  await p.setContent(`<style>
  @font-face{font-family:Anton;src:url("data:font/ttf;base64,${font('Anton-Regular')}")}
  @font-face{font-family:Figtree;src:url("data:font/ttf;base64,${font('Figtree')}");font-weight:100 900}
  body{margin:0;background:#10191f}canvas{display:block}
  </style><canvas width=1080 height=1080></canvas>`);
  for(const q of chapters){
    const receipt=JSON.parse(fs.readFileSync(path.join(reports,'capture-'+q.id+'.json'),'utf8'));
    assert.ok(q.start+q.seconds<=receipt.seconds,'Adjust edit to available footage for '+q.id);
    assert.equal(fs.statSync(q.movie).size,receipt.size);
    await p.evaluate(async data=>{
      await Promise.all([document.fonts.load('85px Anton'),document.fonts.load('700 32px Figtree')]);
      const ctx=document.querySelector('canvas').getContext('2d');
      const cream='#f8f0df',orange='#ff8747',blue='#7ce1cb',gray='#b3c7d2';
      function fill(x,y,w,h,c){
        ctx.fillStyle=c;ctx.fillRect(x,y,w,h);
      }
      function label(content,x,y,size,color=cream,face='Figtree',limit=1000,anchor='left'){
        ctx.font=(face==='Anton'?'':'730 ')+size+'px '+face;
        ctx.textAlign=anchor;ctx.fillStyle=color;ctx.fillText(content,x,y,limit);
      }
      function logo(x,y){
        ctx.save();ctx.translate(x,y);ctx.transform(1,0,-.255,1,0,0);
        for(let i=0;i<3;i++)fill(18*i,-35,12,35,orange);
        label('SWITCHYARD',64,0,42,cream,'Anton');ctx.restore();
      }
      const paint=ctx.createLinearGradient(50,0,1080,1080);
      paint.addColorStop(0,'#192e39');paint.addColorStop(.58,'#111c23');paint.addColorStop(1,'#0a1319');
      fill(0,0,1080,1080,paint);
      ctx.save();ctx.transform(1,0,-.422,1,0,0);
      for(let s=0;s<18;s++)fill(s*109,0,1.25,1080,'#d2dcea0d');
      ctx.restore();
      const [x,y,w,h]=data.box,isTouch=data.id==='touch',dual=data.id==='design',n=data.index;
      const section='0'+(n+1)+'   /   '+data.label;
      if(isTouch){
        logo(53,104);
        label(section,53,293,26,blue);
        data.heading.forEach((s,i)=>label(s,53,430+i*134,128,i?orange:cream,'Anton',478));
        data.copy.split('|').forEach((s,i)=>label(s,54,684+i*43,31,gray,'Figtree',480));
        fill(53,864,462,2,'#495962');
        label('PC CAPTURE    /    0.9',54,926,24,orange);
        label('Simulated touch controls',54,969,28,gray);
      }else if(dual){
        logo(56,72);label(section,1020,71,26,blue,'Figtree',580,'right');
        label(data.heading[0],540,141,55,cream,'Anton',860,'center');
        label('DESIGNER',352,1003,29,orange,'Figtree',280,'center');
        label('OWNER',728,1003,29,blue,'Figtree',280,'center');
        label('TWO LOCAL CLIENTS   /   SIMULATED PHONE LAYOUTS',540,1051,21,gray,'Figtree',940,'center');
      }else{
        logo(55,79);
        label(section,1025,79,26,blue,'Figtree',560,'right');
        label(data.heading[0],54,186,87,cream,'Anton',965);
        label(data.copy,54,913,35,cream,'Figtree',966);
        label(data.id==='workshop'?'PC CAPTURE   /   ORIGINAL GAME SOUND':'LOCAL MULTIPLAYER   /   SYNTHETIC DRIVERS',54,990,24,orange,'Figtree',958);
      }
      fill(x-3,y-3,w+6,h+6,'#526571');fill(x,y,w,h,'#0f171b');
      for(let i=0;i<7;i++)fill(i*155,1071,150,9,i<=n?orange:'#33414c');
    },q);
    await p.screenshot({path:q.png});
  }
}finally{await browser.close()}
const args=['-hide_banner','-nostats','-loglevel','error','-filter_complex_threads','2','-y'],chains=[];
const parts=[];
let seconds=0;
for(const q of chapters){
  const i=q.index,[x,y,w,h]=q.box,duration=q.seconds.toFixed(6),tail=(q.seconds-.12).toFixed(6);
  seconds+=q.seconds;
  args.push('-loop','1','-framerate','30','-threads','1','-t',duration,'-i',q.png,
    '-ss',q.start.toString(),'-t',duration,'-threads','2','-i',q.movie);
  chains.push(`[${2*i}:v]format=yuv420p,setpts=PTS-STARTPTS[bg${i}]`,
    `[${2*i+1}:v]fps=30,scale=${w}:${h}:flags=lanczos,setsar=1,format=yuv420p,setpts=PTS-STARTPTS[play${i}]`,
    `[bg${i}][play${i}]overlay=${x}:${y}:shortest=1,format=yuv420p[scene${i}]`,
    `[${2*i+1}:a]aresample=48000,apad,atrim=duration=${duration},asetpts=PTS-STARTPTS,volume=-2dB,afade=t=in:d=0.07,afade=t=out:st=${tail}:d=0.12[a${i}]`);
  parts.push(`[scene${i}][a${i}]`);
}
chains.push(parts.join('')+'concat=n='+chapters.length+':v=1:a=1[outv][outa]');
const file=path.join(clips,'Switchyard-Highlights.mp4');
args.push('-filter_complex',chains.join(';'),'-map','[outv]','-map','[outa]','-metadata','title=Switchyard Truck Club',
  '-metadata','comment=Gameplay excerpts from the local candidate. Game sound only. Touch layouts simulated on PC.',
  '-movflags','+faststart','-r','30','-c:v','libx264','-threads','3','-crf','20','-preset','fast','-c:a','aac','-b:a','160k',file);
console.log('Editing',seconds.toFixed(2),'seconds of verified local captures');
const render=spawnSync(encoder,args,{windowsHide:true,encoding:'utf8',maxBuffer:4e6});
if(render.status!==0)throw Error(render.stderr?.slice(-650)||render.error?.message||'Missing FFmpeg');
const review=spawnSync(encoder,['-hide_banner','-nostdin','-threads','2','-i',file,'-af','volumedetect','-f','null','-'],{windowsHide:true,encoding:'utf8',maxBuffer:4e6});
assert.equal(review.status,0);
const {stderr:log}=review;
const peak=Number(log.match(/max_volume:\s*([-\d.]+)/)?.[1]);
const duration=Number(log.match(/Duration: 00:00:([\d.]+)/)?.[1]);
assert.ok(log.includes('Video: h264')&&log.includes('1080x1080')&&log.includes('Audio: aac')&&peak<0&&peak>-27);
assert.ok(Math.abs(duration-seconds)<.2,'Timeline length differs from edit');
const receipt={clip:'Highlights',seconds:duration,size:fs.statSync(file).size,dimensions:'1080x1080',encodedPeakDb:peak,
  excerpts:chapters.map(({id,start,seconds})=>({source:id,from:start,seconds:+seconds.toFixed(3)}))};
fs.writeFileSync(path.join(reports,'capture-Highlights.json'),JSON.stringify(receipt,null,2));
console.log('PASS highlights',JSON.stringify(receipt));
