import * as T from 'three';
import {Kit,std,canvasTexture,PI,TAU} from './kit.mjs';
import {mix,clamp} from '../../shared/roads.mjs';
export function mark(c,x,y,s,color){
  c.save();c.translate(x,y);c.scale(s,s);c.fillStyle=color;
  for(let j=0;j<3;j++){
    c.beginPath();c.moveTo(-.57+j*.31,.38);c.lineTo(-.25+j*.31,-.38);
    c.lineTo(-.02+j*.31,-.38);c.lineTo(-.34+j*.31,.38);c.closePath();c.fill();
  }
  c.restore();
}
function stripeMap(b){
  return canvasTexture(1024,128,(c,w,h)=>{
    const accent=b.accent,dark='#172933';
    function bar(x,y,width,height,color){c.fillStyle=color;c.fillRect(x,y,width,height)}
    function poly(color,...pts){c.fillStyle=color;c.beginPath();pts.forEach(([x,y])=>c.lineTo(x,y));c.closePath();c.fill()}
    switch(b.stripe){
      case 1:bar(0,6,w,10,accent);bar(0,23,w,79,accent);bar(0,111,w,5,dark);break;
      case 2:bar(0,9,w,41,accent);bar(0,58,w,23,accent);break;
      case 3:
        for(const [i,color] of [accent,'#f9ad3d','#c9462e','#4d2728'].entries()){
          const y=7+i*24;
          poly(color,[0,y+25],[258,y+25],[336,y],[w,y],[w,y+21],[342,y+21],[264,y+46],[0,y+46]);
        }
        break;
      case 4:
        for(let x=0;x<w;x+=32)for(let y=14;y<108;y+=32)bar(x,y,32,32,((x+y-14)/32)%2?dark:accent);
        break;
      case 5:
        bar(0,12,w,5,accent);bar(0,104,w,5,accent);
        for(let x=-40;x<w;x+=72)poly(accent,[x,23],[x+26,23],[x+55,60],[x+26,98],[x,98],[x+27,60]);
        break;
      case 6:
        c.strokeStyle=accent;c.lineWidth=2.6;
        for(let j=0;j<16;j++){
          c.beginPath();for(let x=0;x<w;x+=2)c.lineTo(x,7+j*7+Math.sin(x*.022+j*.17)*15+Math.cos(x*.05)*4.5);
          c.stroke();
        }
        break;
      case 7:
        poly(dark,[0,6],[w,78],[w,118],[200,42]);poly(accent,[0,19],[w,5],[w,68],[180,31]);break;
    }
  });
}
const cards=new Map();
export function decalCard(b,decal){
  const id=[decal,b.accent,decal===1?b.number:0].join('/');
  if(!cards.has(id)){
    const tile=badgeMap({...b,decal},96);
    const url=tile.image.toDataURL('image/png');tile.dispose();
    if(cards.size>=18)cards.delete(cards.keys().next().value);
    cards.set(id,url);
  }
  return cards.get(id);
}
function badgeMap(b,size=384){
  return canvasTexture(size,size,(c,w,h)=>{
    const ink='#142431',a=b.accent;
    c.translate(w*.5,h*.5);c.scale(w/384,h/384);
    const circle=(r,fill,line=0)=>{c.beginPath();c.arc(0,0,r,0,TAU);if(line){c.lineWidth=line;c.strokeStyle=fill;c.stroke()}else{c.fillStyle=fill;c.fill()}};
    const txt=(text,y,size,col,max=291)=>{
      c.font=size+'px Anton,sans-serif';c.fillStyle=col;c.textAlign='center';c.textBaseline='middle';c.fillText(text,0,y,max)
    };
    const polygon=(color,...pts)=>{c.fillStyle=color;c.beginPath();pts.forEach(([x,y])=>c.lineTo(x,y));c.closePath();c.fill()};
    switch(b.decal){
      case 1:
        circle(180,a);circle(165,ink,7);txt(String(b.number).padStart(2,'0'),9,207,ink,250);break;
      case 2:
        circle(151,a);
        polygon(ink,[-168,85],[-61,-83],[-15,-38],[29,-117],[178,85]);
        polygon(a,[-9,-40],[29,-99],[86,-28],[39,-52],[27,-31],[21,-57]);txt('CEDAR RIDGE',53,50,a);break;
      case 3:
        for(const s of [-1,1])for(let j=0;j<4;j++)polygon(a,[s*45,-91+j*33],[s*(190-j*21),-91+j*33],[s*(168-j*21),-65+j*33],[s*45,-65+j*33]);
        circle(79,ink);circle(72,a,8);mark(c,0,1,80,a);break;
      case 4:
        circle(178,ink);circle(166,a,8);circle(151,a,2);mark(c,0,-71,83,a);
        txt('PIER 06',23,80,a);txt('TRUCK CLUB',94,31,a);break;
      case 5:polygon(a,[31,-175],[161,-175],[43,-26],[143,-26],[-97,179],[-36,41],[-143,41]);break;
      case 6:
        circle(132,a,9);circle(118,a,3);
        for(let i=0;i<8;i++){const d=i%2===0?171:114;polygon(a,[0,-d],[-36,0],[36,0]);polygon(ink,[0,-d+20],[0,0],[26,0]);c.rotate(PI/4)}
        circle(25,a);circle(14,ink);break;
    }
  });
}
export function livery(kit,b,g){
  const {front,rear,cabBack,cabFront,shoulder,side,low}=g;
  const ink=map=>std(0xffffff,.39,.09,{map,alphaTest:.39,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  if(b.stripe){
    const mat=ink(stripeMap(b)),band=.225;
    for(const s of [-1,1]){
      kit.patch(mat,104,5,(u,v)=>{
        const z=mix(rear+.056,front-.055,s===1?1-u:u),center=shoulder(z)-.218+b.stripeHeight*.0065;
        const y=Math.max(low(z)+.006,center+(v-.5)*band);
        return [s*(side(z,y)+.007),y,z,1,s===1?1-u:u,v];
      });
    }
  }
  if(b.decal){
    const mat=ink(badgeMap(b)),size=.389*b.badgeSize/100;
    for(const s of [-1,1])kit.patch(mat,12,8,(u,v)=>{
      const z=mix(cabBack,cabFront,.55)+b.badgeX*.01+(s===1?.5-u:u-.5)*size;
      const y=shoulder(z)-.405+b.badgeY*.0068+(v-.5)*size;
      return [s*(side(z,y)+.011),y,z];
    });
  }
}
