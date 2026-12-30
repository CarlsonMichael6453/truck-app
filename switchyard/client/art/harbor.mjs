import {harborLights} from './lamps.mjs';
import * as T from 'three';
import {PI,TAU,Kit,std,basic,group,xyz,signMat,canvasTexture,gradientTexture,AX,RX,FLOOR,AZ} from './kit.mjs';
import {land,terrain,ground,shore,objects,structures,random,mix,clamp} from '../../shared/roads.mjs';
import {crane} from './coast.mjs';
import {mark} from './graphics.mjs';
import {warehouse,plazaDetails} from './shoreline.mjs';
const amber=0xe07437,teal=0x325367,ivory=0xf8ebcf,red=0xad412e;
function build(k,m,p,rng,index){
  const [x,z,w,d,name]=p,y=land(x,z)-.19;
  if(name==='Containers')return;
  if(name==='Lighthouse'){
    k.cyl(m.concrete,x,y+.416,z,6.863,1.72,23);
    for(let i=0;i<6;i++)k.cyl(m.house,x,y+2.905+i*3.4,z,3.938-i*.26,3.414,26,undefined,i%2===1?red:ivory,1-.26/(3.938-i*.26));
    for(let j=0;j<8;j++){
      const a=j*PI*.25;
      for(const h of [6.42,15.52])k.box(m.iron,x+Math.sin(a)*(4.022-h*.074),y+h,z+Math.cos(a)*(4.022-h*.074),.69,1.353,.312,.116,[0,a,0]);
    }
    k.cyl(m.iron,x,y+21.664,z,3.387,.615,26);
    k.cyl(m.glow,x,y+23.211,z,2.12,2.874,22);
    k.cyl(m.house,x,y+25.252,z,2.977,1.762,22,undefined,red,.076);
    k.cyl(m.iron,x,y+26.832,z,.11,2.116,8);
    for(let i=0;i<16;i++){
      const a=TAU*i/16;
      k.cyl(m.iron,x+Math.sin(a)*3.184,y+22.39,z+Math.cos(a)*3.184,.041,1.174,5);
      if(!(i%2))k.cyl(m.iron,x+Math.sin(a)*2.118,y+23.201,z+Math.cos(a)*2.118,.083,2.758,5);
    }
    k.ring(m.iron,x,y+22.921,z,3.201,.058,26,FLOOR);
    return;
  }
  if(name==='Silo'){
    for(const s of [-1,1]){
      k.cyl(m.concrete,x+s*4,y+7.525,z,3.76,16.772,19);
      k.cyl(m.iron,x+s*4,y+16.331,z,4.012,1.726,19,undefined,0xffffff,.14);
      for(let j=1;j<6;j++)k.ring(m.iron,x+s*4,y+j*2.701,z,3.78,.053,20,FLOOR);
    }
    return;
  }
  const workshop=name==='Workshop',small=['Cabin','Market','Keeper'].includes(name);
  const h=workshop?8.266:small?4.86:8.32+rng()*5.778;
  const tint=workshop?teal:small?[red,0x627350,0xb17841,0xc6baa1][index%4]:[0x4f7379,0x9e7555,0x69737b,0xb5a580][index%4];
  k.box(m.house,x,y+(h-2)/2,z,w*2,h+2,d*2,0,undefined,tint);
  k.box(m.concrete,x,y-.115,z,w*2+.256,1.916,d*2+.256);
  k.box(m.iron,x,y+h-.128,z,w*2+.757,.454,d*2+.757);
  const gable=Math.min(3.643,d*.39);
  for(const s of [-1,1]){
    const x1=x-w-.52,x2=x+w+.52,z1=z+(d+.633)*s;
    k.quad(m.sheet,[x1,y+h,z1],[x2,y+h,z1],[x2,y+h+gable,z],[x1,y+h+gable,z],small?0x573e32:0x3e4c52);
    const count=Math.max(2,Math.round(w/3.5));
    for(let j=0;j<count;j++){
      const ax=mix(x-w,x+w,(j+.5)/count);
      k.box(m.iron,ax,y+h*.58,z+s*(d+.039),1.912,1.878,.129);
      for(const side of [-1,1])k.box(m.window,ax+side*.448,y+h*.58,z+s*(d+.118),.794,1.694,.046,0,undefined,(j+index)%3?0xbfe3ee:0xffcd84);
      if(!small){
        k.box(m.iron,ax,y+h*.859,z+s*(d+.042),2.726,1.133,.122);
        k.box(m.window,ax,y+h*.859,z+s*(d+.119),2.492,.899,.068,0,undefined,0x7d9fab);
      }
    }
    k.quad(m.sheet,[x+w*s,y+h,z-d],[x+w*s,y+h,z+d],[x+w*s,y+h+gable,z],[x+w*s,y+h+gable,z],tint);
    if(s===-1&&workshop)continue;
    for(let j=0;j<3;j++)k.box(m.window,x+s*(w+.031),y+h*.575,z+d*(j-1)*.57,.073,1.693,d*.31,0,undefined,j%2?0xf1b66d:0x799ca4);
  }
  if(workshop){
    const front=x-w;
    for(let i=-2;i<=2;i++){
      const az=z+i*9.18;
      k.box(m.iron,front-.132,y+2.738,az,.282,5.992,7.69);
      for(let j=0;j<17;j++)k.box(m.house,front-.272,y+.389+j*.293,az,.044,.265,7.377,0,undefined,0x627980);
      k.box(m.iron,front-.326,y+3.754,az,.066,1.1,7.352);
      for(let j=-3;j<=3;j++)k.box(m.window,front-.363,y+3.754,az+j*1.024,.053,.891,.897,0,undefined,i%2?0xf3b878:0x94b3b9);
      k.box(m.glow,front-.519,y+5.921,az,.317,.123,4.38);
      for(const side of [-1,1]){
        k.box(m.house,front-.281,y+3.563,az+4.184*side,.519,7.459,.249,0,undefined,0xd75f31);
        k.cyl(m.house,front-1.029,y+.867,az+3.63*side,.147,1.457,9,undefined,amber);
      }
    }
    k.box(m.iron,front-.143,y+7.441,z,.613,1.927,d*2+.288);
    k.plane(signMat('SWITCHYARD     /     TRUCK CLUB',{fg:'#ffe2ab',tracking:9,ratio:12,size:1024},true),
      front-.475,y+7.402,z,20.62,1.65,[0,-PI/2,0]);
    k.box(m.house,x,y+4.74,z-d-.266,w*1.922,.501,.299,0,undefined,amber);
    k.plane(signMat('06',{ratio:1,fg:'#ffe5bd'}),x,y+4.939,z-d-.428,5.284,5.177,[0,PI,0]);
  }else if(name==='Market'){
    k.box(m.house,x,y+2.174,z+d+.217,w*1.906,3.143,.485,0,undefined,0x462c20);
    const count=Math.floor(w*2);
    for(let i=0;i<count;i++){
      const xx=x-w+i+.5;
      k.box(m.house,xx,y+3.901,z+d+1.279,1.013,.13,2.561,0,[.316,0,0],i%2?ivory:red);
      k.box(m.house,xx,y+3.289,z+d+2.453,1.009,.447,.124,0,undefined,i%2?ivory:red);
      k.box(m.house,xx,y+.998,z+d+1.281,1.003,.643,1.46,0,undefined,0x98714c);
      for(let j=0;j<3;j++)k.sphere(m.house,xx-.313+j*.32,y+1.313,z+d+1.55,.205,.175,.224,6,[amber,0x779245,red][i%3]);
    }
    if(w>14)k.plane(signMat('SALT MARKET',{bg:'#234b49',fg:'#ffdeb0',tracking:7,ratio:6},true),x,y+5.168,z+d+.23,12,2.042);
  }else if(!small){
    warehouse(k,m,x,y,z,w,d,h,tint,index,name);
    const nameMat=signMat(name==='Mill'?'MILL   04':name==='Cannery'?'CANNERY':name==='Fish market'?'COLD STORAGE':'FREIGHT',{fg:'#e6d1a5',tracking:7,ratio:5.1});
    k.plane(nameMat,x-w-.183,y+h*.755,z,Math.min(13,d*1.43),2.143,[0,-PI/2,0]);
  }
  if(!small)for(let j=-1;j<=1;j++){
    const x0=x+w*j*.636;
    k.cyl(m.iron,x0,y+h+gable+.292,z-.311,.424,2.37,10);
    k.cyl(m.house,x0,y+h+gable+.066,z-.311,.581,.342,10,undefined,0x777f7f);
    k.cyl(m.house,x0,y+h+gable+1.536,z-.311,.576,.178,10,undefined,0x787d74);
    k.cyl(m.iron,x0,y+h+gable+1.322,z-.311,.479,.103,10);
  }
}
function port(k,m){
  const rng=random(7611);
  // Deep water cranes, freight pier and a row of corrugated containers.
  for(const z of [-74,62,108,166]){
    const cx=shore(z)-2;
    k.box(m.concrete,cx,-1.34,z,18,2.632,29);
    crane(k,cx+1,-.147,z,1.363,m.house,m.iron,z===108?teal:red);
    for(let i=-3;i<=3;i++)k.cyl(m.iron,cx-8.97,-1.377,z+i*4,.443,4.93,9);
  }
  for(let i=0;i<19;i++){
    const x=53+i%4*3.338,z=68+Math.floor(i/4)*9.462,h=ground(x,z);
    const col=[0xbc5132,0x41606c,0xc68b34,0x54684f,0xbbada1][i%5];
    for(let tier=0;tier<1+i%3;tier++){
      const y=h+1.218+tier*2.476;
      k.box(m.house,x,y,z,2.99,2.477,8.988,0,undefined,col);
      for(let r=-6;r<=6;r++)k.box(m.house,x-1.537,y,z+r*.646,.126,2.429,.123,0,undefined,col);
      for(const s of [-1,1])k.box(m.iron,x+s*.758,y,z-4.504,1.42,2.307,.09,0,undefined,0xd1c7b3);
    }
  }
  for(const side of [-1,1]){
    const x=-26.59,z=side*35;
    k.box(m.concrete,x,-.97,z,2.17,2.122,70.36);
    for(let i=-8;i<=8;i++)k.cyl(m.iron,x-.363,.527,z+i*4,.153,1.192,8);
    for(const h of [.492,.993])k.box(m.iron,x-.363,h,z,.106,.103,65.31);
  }
  for(let j=0;j<3;j++){
    const z=238+55*j,x=-102-j*72;
    k.box(m.house,x,.773,z,51.61,4.722,12.213,0,undefined,0x27384c);
    k.box(m.house,x,3.083,z,51.93,.77,12.373,0,undefined,red);
    for(let t=0;t<5;t++)for(const d of [-1,1])k.box(m.house,x-17+t*7.1,4.873,z+2.7*d,6.98,2.971,4.84,0,undefined,[teal,red,amber][t%3]);
    k.box(m.house,x+18.4,7.222,z,7.99,8.471,11.015,0,undefined,ivory);
    k.box(m.iron,x+18.4,10.379,z,8.249,1.437,11.474);
    k.cyl(m.iron,x+18.4,14.373,z,.274,9,6);
  }
  // Subdued silhouette across the water gives the night drive a horizon.
  const windows=new Kit('Across the bay');
  const night=basic(0xffe69e,{fog:false});
  const stamp=random(651);
  for(let i=0;i<46;i++){
    const z=-128+rng()*409,x=-212-rng()*57;
    const height=6+rng()**2*38;
    k.box(m.house,x,height*.5-1,z,13.113,height+1,12.224,0,undefined,0x4f6271);
    if(i%3){
      k.box(m.house,x,height-.113,z,9.73,3.48,8.64,0,undefined,0x607681);
      if(i%2)k.box(m.house,x+.91,height+.684,z-1.743,4.044,4.167,3.772,0,undefined,0x82898b);
      if(i%7===0)k.cyl(m.iron,x,height+4.39,z,.118,9.3,5);
    }
    for(let v=2.4;v<height-1;v+=3.128){
      for(let j=-2;j<=2;j++){
        const hue=stamp(),lit=hue<.48;
        const view=lit?windows:k,mat=lit?night:m.house;
        view.plane(mat,x+6.573,v,z+j*2.173,1.414,1.565,[0,Math.PI/2,0],hue<.167?0xffc272:lit?0xc0def0:0x1a3747);
      }
    }
  }
  k.box(m.concrete,-240,-1.982,75,81,4.1,440);
  return {lights:windows,mat:night};
}
function roadside(k,m,glows){
  const lamps=new Kit('Street lamp pools');
  const pool=basic(0xffbf69,{map:gradientTexture(.74),blending:T.AdditiveBlending,depthWrite:false,transparent:true,opacity:.39});
  for(const {type,x,z,h,yaw} of objects){
    if(type==='lamp'||type==='pole'){
      const pole=type==='pole',height=pole?6.4:5.8;
      const dx=Math.cos(yaw)*(x>0?-1:1),dz=-Math.sin(yaw)*(x>0?-1:1);
      k.cyl(m.iron,x,h+height/2-.051,z,.091,height+.311,7,undefined,0xffffff,.57);
      k.cyl(m.concrete,x,h+.291,z,.207,.611,8);
      k.rod(m.iron,[x,h+height-.41,z],[x+dx*1.374,h+height+.094,z+dz*1.374],.065,7);
      const xx=x+dx*1.571,zz=z+dz*1.571;
      k.box(m.iron,xx,h+height+.013,zz,.946,.168,.353,0,[0,yaw,0]);
      k.box(m.glow,xx,h+height-.089,zz,.779,.058,.296,0,[0,yaw,0]);
      lamps.plane(pool,xx,ground(xx,zz)+.083,zz,8,8,FLOOR);
      glows.push([xx,h+height-.148,zz]);
    }else if(type==='arrow'){
      k.cyl(m.iron,x,h+.927,z,.063,2.219,6);
      k.box(m.house,x,h+1.84,z,1.033,1.018,.117,0,[0,yaw+.18,PI/4],0xf2aa36);
      for(const d of [-1,1])k.box(m.iron,x-Math.sin(yaw+.18)*.085,h+1.84+d*.159,z-Math.cos(yaw+.18)*.085,.538,.123,.079,0,[0,yaw+.18,d*.67]);
    }
  }
  const sign=signMat('PIER 06',{ratio:4.48,fg:'#ffdda1',bg:'#22474c',tracking:9},true);
  for(const x of [-6.92,6.92]){
    k.cyl(m.iron,x,3.292,42,.274,6.778,10);
    k.cyl(m.house,x,1.15,42,.374,2.306,10,undefined,amber);
    for(let j=0;j<3;j++)k.cyl(m.iron,x,.651+j*.476,42,.389,.136,10);
    k.cyl(m.glow,x,6.99,42,.166,.325,9);
  }
  k.box(m.iron,0,6.34,42,14.333,.717,.556);
  k.box(m.iron,0,6.801,42,7.981,2.312,.446);
  for(const d of [-1,1]){
    k.plane(sign,0,6.818,42+.31*d,7.717,1.944,[0,d<0?PI:0,0]);
    k.box(m.glow,d*5.36,6.241,41.693,2.342,.101,.046);
  }
  for(const d of [-1,1]){
    // Overhead string lamps along the meet apron, never across the lane.
    let last=[d*17,5.946,-18];
    for(let j=0;j<=26;j++){
      const point=[d*17,5.861-.949*Math.abs(Math.sin(PI*j/13)),j*1.971-18];
      k.rod(m.iron,last,point,.019,4);
      if(j%13===0)k.cyl(m.iron,d*17,2.967,point[2],.101,6.003,6);
      k.sphere(m.glow,point[0],point[1]-.097,point[2],.093,.158,.093,7);
      last=point;
    }
  }
  return lamps;
}
export function harbor(scene,m){
  const k=new Kit('Breakwater • landmarks and yard'),rng=random(344);
  const glows=[];
  for(const [i,structure] of structures.entries())build(k,m,structure,rng,i);
  const city=port(k,m);plazaDetails(k,m);
  const windows=city.lights.finish(scene,{receive:false,cast:false});
  const lamps=roadside(k,m,glows);
  const lightGround=lamps.finish(scene,{receive:false,cast:false});
  const glow=harborLights(scene,glows);
  k.finish(scene,{cast:false,receive:true});
  const bob=[];
  for(let j=0;j<13;j++){
    const boat=new Kit('Dinghy');
    boat.sphere(m.house,0,.021,0,1.424,.61,3.003,11,j%2?ivory:0x664531);
    boat.cyl(m.iron,0,3.488,0,.056,7.362,7);
    boat.quad(m.sheet,[0,.91,-2.197],[0,.91,-.073],[0,6.941,-.073],[0,6.941,-.073],ivory);
    boat.quad(m.sheet,[0,1,.121],[0,1,2.692],[0,5.069,.121],[0,5.069,.121],j%3?amber:teal);
    const hull=boat.finish(scene,{cast:false,receive:false});
    hull.position.set(-51-rng()*48,-1.438,-108+rng()*325);hull.rotation.y=rng()*TAU;bob.push(hull);
  }
  const rotor=group('Light sweep',scene);
  rotor.position.set(264,land(264,218)+23.056,218);
  const cone=new T.Mesh(new T.ConeGeometry(4.2,46,22,1,true),new T.MeshBasicMaterial({transparent:true,color:0xffe7ae,opacity:.045,side:T.DoubleSide,depthWrite:false,blending:T.AdditiveBlending}));
  cone.rotation.x=-PI/2;cone.position.z=23;rotor.add(cone);
  const birds=[];
  for(let i=0;i<9;i++){
    const bird=new Kit('Gull');
    for(const d of [-1,1]){
      bird.quad(m.sheet,[0,.04,-.19],[0,.086,.31],[d*.944,.307,.144],[d*1.87,-.035,-.273],0xf0e8ce);
    }
    const b=bird.finish(scene,{cast:false,receive:false});birds.push(b);
  }
  function update(clock,hour,tier,x,z){
    windows.visible=hour>1&&x<92&&tier>0;
    city.mat.color.set(hour===3?0xffd289:0x80716c).multiplyScalar(hour===3?.68:.39);
    glow(hour,tier);lightGround.visible=hour>1;rotor.visible=hour>0;
    rotor.rotation.y=clock*.52;
    bob.forEach((h,i)=>{h.position.y=-1.412+.136*Math.sin(clock*1.15+i);h.rotation.z=.076*Math.sin(i+clock)});
    birds.forEach((b,i)=>{
      const t=clock*(.079+i*.0031)+i*.437;
      b.position.set(-12+Math.sin(t)*41,13+i%4*2.71+Math.sin(t*4),52+i*9.74+Math.cos(t)*33);
      b.rotation.set(Math.sin(t*6)*.097,t+PI/2,Math.cos(t*2.3)*.189);
    });
  }
  return update;
}
