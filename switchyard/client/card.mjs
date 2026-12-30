import {punch,unpackCard,cardImage} from '../shared/card-code.mjs';
import {specOf,options,tune} from '../shared/catalog.mjs';

const w=1080,h=1350,stripX=60,stripY=1210,step=20;
const ink='#10191f',cream='#f6f1de',orange='#ff8644',gray='#9db0ba';
function portrait(g,ctx){
  // Borrow the renderer for a single frame. The temporary camera can see
  // the owner's truck only. No player tags or room contacts are in the card.
  const {shop,local,renderer}=g,canvas=renderer.domElement;
  const camera=g.camera.clone(),stage=Object.create(shop);
  const width=canvas.width,height=canvas.height,mirror=shop.mirror.visible;
  const spare=[...g.others.values()].map(q=>[q.model.root,q.model.root.visible]);
  const viewHeight=684;
  camera.clearViewOffset();camera.aspect=w/viewHeight;camera.updateProjectionMatrix();
  Object.assign(stage,{target:shop.target.clone(),angle:.974,pitch:.186,zoom:1.038,focus:0,auto:false,snap:true});
  try{
    for(const [o] of spare)o.visible=false;
    renderer.setSize(w,viewHeight,false);
    stage.update(camera,local,0,g.animation,false);renderer.render(shop.scene,camera);
    ctx.drawImage(canvas,0,130,w,viewHeight);
  }finally{
    renderer.setSize(width,height,false);
    for(const [o,visible] of spare)o.visible=visible;
    shop.mirror.visible=mirror;shop.sea.update(g.camera,g.prefs.motion?0:g.animation);
    shop.light.sun.shadow.needsUpdate=true;
    renderer.render(shop.scene,g.camera);
  }
}
export async function makeCard(g){
  if(g.mode!=='garage'||g.inspect||g.draft||g.compare||g.photo||g.preview)throw Error('Finish the edit first');
  const b={...g.data.build},spec=specOf(b),data=punch(b),t=tune(b);
  const c=document.createElement('canvas');c.width=w;c.height=h;
  const ctx=c.getContext('2d',{alpha:false});
  const fill=(x,y,w,h,color)=>{ctx.fillStyle=color;ctx.fillRect(x,y,w,h)};
  function text(str,x,y,size,color=cream,face='Figtree',align='left',limit=w){
    ctx.font=(face==='Anton'?'':'760 ')+size+'px '+face+', sans-serif';
    ctx.textAlign=align;ctx.fillStyle=color;ctx.fillText(str,x,y,limit);
  }
  function swatch(color,x,y){
    ctx.beginPath();ctx.arc(x,y,32,0,2*Math.PI);ctx.fillStyle=color;ctx.fill();
    ctx.lineWidth=3;ctx.strokeStyle=cream;ctx.stroke();
  }
  fill(0,0,w,h,ink);
  portrait(g,ctx);
  ctx.save();ctx.transform(1,0,-.37,1,0,0);
  for(const x of [94,123,152])fill(x,42,20,50,orange);
  text('SWITCHYARD',192,93,58,cream,'Anton');ctx.restore();
  text('BUILD CARD    /    01',1020,79,28,gray,'Figtree','right');
  const grad=ctx.createLinearGradient(0,697,0,815);
  grad.addColorStop(0,'#10191f00');grad.addColorStop(1,ink);
  fill(0,697,w,118,grad);
  text(spec.brand.toUpperCase(),60,826,32,orange);
  text(spec.model.toUpperCase(),58,936,110,cream,'Anton','left',665);
  swatch(b.paint,902,863);swatch(b.accent,982,863);
  text(options.finish[b.finish].toUpperCase(),1019,938,29,cream,'Figtree','right');
  fill(60,973,960,2,'#42525b');
  const specs=[
    [60,'POWER',t.hp+' HP',186],
    [271,'STANCE',b.lift===0?'STOCK':(b.lift>0?'+':'')+b.lift+' IN',150],
    [469,'WHEELS',b.diameter+'″ '+options.wheel[b.wheel].toUpperCase(),291],
    [795,'TIRES',options.tire[b.tire].toUpperCase(),230]
  ];
  for(const [x,label,value,max] of specs){
    text(label,x,1022,25,gray);
    text(value,x,1079,42,cream,'Anton','left',max);
  }
  fill(60,1117,960,2,'#42525b');
  text('LOAD THIS PHOTO',60,1173,27,orange);
  text('GARAGE    /    BUILDS    /    IMPORT',1020,1173,27,cream,'Figtree','right');
  const pad=10;
  fill(stripX-pad,stripY-pad,960+2*pad,80+2*pad,'#24343e');
  for(let i=0;i<data.length;i++){
    const x=stripX+(i%48)*step,y=stripY+Math.floor(i/48)*step;
    fill(x+1,y+1,step-2,step-2,data[i]?cream:ink);
  }
  const blob=await new Promise(resolve=>c.toBlob(resolve,'image/png'));
  c.width=c.height=1;
  if(!blob)throw Error('Card unavailable');
  const file=new File([blob],'Switchyard-'+b.id+'-card.png',{type:'image/png'});
  let share=false;
  try{share=!!(navigator.share&&navigator.canShare?.({files:[file]}))}catch{}
  return {file,share,url:URL.createObjectURL(file),name:spec.brand+' '+spec.model};
}
export async function readCard(file){
  if(!file||file.size>8388608)return null;
  const bytes=new Uint8Array(await file.arrayBuffer()),frame=cardImage(bytes);
  if(!frame)return null;
  const url=URL.createObjectURL(new Blob([bytes],{type:frame.mime}));
  const c=document.createElement('canvas'),img=new Image();
  try{
    img.src=url;await img.decode();
    if(img.naturalWidth!==frame.width||img.naturalHeight!==frame.height)return null;
    c.width=960;c.height=80;
    const ctx=c.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(img,-stripX,-stripY,w,h);
    const rgba=ctx.getImageData(0,0,c.width,c.height).data,bits=new Uint8Array(192);
    for(let i=0;i<bits.length;i++){
      const x=(i%48)*step+step/2,y=Math.floor(i/48)*step+step/2;
      let level=0;
      for(let j=-3;j<=3;j++)for(let k=-3;k<=3;k++){
        const base=((y+j)*c.width+x+k)*4;
        level+=(rgba[base]+2*rgba[base+1]+rgba[base+2])*.25;
        if(rgba[base+3]<248)return null;
      }
      level/=49;
      if(level>94&&level<158)return null;
      bits[i]=level>=158?1:0;
    }
    return unpackCard(bits);
  }catch{return null}
  finally{URL.revokeObjectURL(url);c.width=c.height=1}
}
