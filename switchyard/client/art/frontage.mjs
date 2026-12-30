// Bespoke shore landmarks. The roofs and storefronts use the same static
// batches as the rest of the wharf, with no per-house texture downloads.
import {PI,AX,AZ,signMat} from './kit.mjs';
import {mix,random} from '../../shared/roads.mjs';
const ochre=0xd99949,iron=0x293e44,sea=0x315e5b,linen=0xf0deba,wood=0x925332;

export function cottage(k,m,x,y,z,w,d,h,gable,keeper){
  const wall=m.house,trim=keeper?linen:0xd6bd8c,post=keeper?iron:0x5d382a;
  const count=Math.max(2,Math.round(w/3.5)),door=Math.floor((count-1)/2);
  const dx=x-w+2*w*(door+.5)/count;
  k.box(m.iron,x,y+h+gable+.046,z,2*w+1.511,.144,.284);
  for(const dir of [-1,1]){
    const f=z+dir*d,side=x+dir*w;
    const pitch=Math.atan(gable/(d+.633));
    k.box(wall,x,y+h-.149,f+dir*.554,2*w+1.324,.386,.213,0,undefined,trim);
    k.box(m.iron,x,y+h-.267,f+dir*.683,2*w+1.442,.116,.172);
    k.box(wall,x,y+.858,f+dir*.096,2*w,.214,.195,0,undefined,trim);
    for(let j=0;j<14;j++)k.plane(wall,x,y+1.026+j*.263,f+dir*.016,2*w,.044,[0,dir<0?PI:0,0],post);
    for(let j=0;j<count;j++){
      if(dir<0&&j===door)continue;
      const u=mix(x-w,x+w,(j+.5)/count);
      for(const s of [-1,1]){
        k.box(wall,u+s*.923,y+h*.58,f+dir*.144,.121,1.894,.094,0,undefined,trim);
        k.box(wall,u+s*1.237,y+h*.58,f+dir*.118,.442,1.883,.114,0,undefined,post);
        for(let t=-1;t<=1;t++)k.plane(wall,u+s*1.237,y+h*.58+t*.607,f+dir*.188,.433,.058,[0,dir<0?PI:0,0],trim);
        k.box(wall,u,y+h*.58+s*.942,f+dir*.145,2.317,.13,.317,0,undefined,trim);
      }
      k.box(wall,u,y+h*.58+.194,f+dir*.158,1.821,.056,.056,0,undefined,trim);
      k.box(wall,u,y+h*.58-.971,f+dir*.341,2.162,.312,.361,0,undefined,wood);
      for(let j=0;j<7;j++)k.cyl(wall,u-.918+j*.308,y+h*.58-.763,f+dir*.345,.191,.177+(j%3)*.066,4,undefined,j%2?0x557536:0x708945,.72);
    }
    for(const s of [-1,1]){
      const cornerX=x+s*(w-.072);
      k.box(wall,cornerX,y+h*.562,f+dir*.04,.246,h-.567,.298,0,undefined,trim);
      k.cyl(m.iron,cornerX,y+h*.503,f+dir*.497,.074,h-.306,7);
      k.box(wall,side+dir*.516,y+h+gable*.5,z+s*(d+.633)*.5,.153,.248,Math.hypot(d+.71,gable),0,[s*pitch,0,0],trim);
      for(let v=0;v<Math.round(w/1.57);v++){
        const xx=x-2*w*.5+v*3.14+.71;
        k.box(m.iron,xx,y+h+gable*.5+.049,z+s*(d+.633)*.5,.091,.085,Math.hypot(d+.67,gable),0,[s*pitch,0,0]);
      }
    }
    k.box(wall,side+dir*.082,y+h-.149,z,.195,.36,d*2+.71,0,undefined,trim);
    for(let j=-1;j<=1;j++){
      const cz=z+d*j*.57,ww=d*.31;
      for(const s of [-1,1]){
        k.box(wall,side+dir*.136,y+h*.575+s*.888,cz,.22,.148,ww+.353,0,undefined,trim);
        k.box(wall,side+dir*.153,y+h*.575,cz+s*(ww*.5+.031),.213,1.733,.141,0,undefined,post);
      }
      k.box(m.iron,side+dir*.142,y+h*.575,cz,.12,.098,ww);
      k.box(m.iron,side+dir*.142,y+h*.575,cz,.12,1.698,.094);
    }
    k.cyl(m.iron,side+dir*.082,y+h+gable*.374,z,.874,.196,10,AX);
    k.cyl(m.window,side+dir*.201,y+h+gable*.374,z,.675,.094,10,AX,0x9ac2ca);
    k.box(wall,side+dir*.254,y+h+gable*.374,z,.112,1.376,.097,0,undefined,trim);
    k.box(wall,side+dir*.254,y+h+gable*.374,z,.112,.098,1.376,0,undefined,trim);
  }
  const doorZ=z-d;
  k.box(wall,dx,y+2.296,doorZ-.196,2.296,3.067,.17,0,undefined,trim);
  k.box(wall,dx,y+2.272,doorZ-.316,1.891,2.761,.176,0,undefined,keeper?sea:wood);
  k.box(m.iron,dx,y+2.851,doorZ-.427,1.321,1.064,.086);
  k.box(m.window,dx,y+2.851,doorZ-.476,1.118,.893,.08);
  k.box(wall,dx,y+1.596,doorZ-.432,1.477,.818,.06,0,undefined,post);
  k.cyl(wall,dx+.79,y+2.09,doorZ-.466,.082,.183,7,AZ,ochre);
  k.box(wall,dx,y+.705,doorZ-.9,4.363,.303,1.981,0,undefined,wood);
  k.box(m.iron,dx,y+3.928,doorZ-1.021,4.867,.214,2.545,0,[-.148,0,0]);
  k.box(wall,dx,y+3.713,doorZ-2.269,4.986,.307,.212,0,undefined,trim);
  for(let i=0;i<3;i++)k.box(wall,dx,y+.597-i*.234,doorZ-1.949-i*.302,2.594,.234,.48,0,undefined,wood);
  for(const s of [-1,1]){
    const xx=dx+s*1.896;
    k.box(wall,xx,y+1.728,doorZ-1.784,.218,4.03,.218,0,undefined,post);
    k.box(wall,xx,y+1.626,doorZ-.902,.128,.128,1.841,0,undefined,trim);
    for(let j=0;j<3;j++)k.box(wall,xx,y+1.215,doorZ-.508-j*.444,.079,.776,.079,0,undefined,trim);
    k.box(m.iron,dx+s*1.329,y+2.836,doorZ-.301,.344,.738,.346);
    k.box(m.glow,dx+s*1.329,y+2.824,doorZ-.403,.238,.456,.23);
  }
  const stackX=x+w*.687;
  k.box(wall,stackX,y+h+gable+.089,z+.994,1.275,3.988,1.23,0,undefined,0x9c5539);
  for(let j=0;j<4;j++)k.box(wall,stackX,y+h+gable+.624+j*.413,z+.994,1.349,.077,1.302,0,undefined,trim);
  k.box(m.iron,stackX,y+h+gable+2.161,z+.994,1.519,.21,1.487);
  k.cyl(m.iron,stackX,y+h+gable+2.539,z+.994,.301,.613,9);
  if(keeper){
    // Dockside rope and life ring at the keeper's cottage.
    k.ring(wall,dx-2.492,y+2.637,doorZ-.312,.513,.091,19,[0,0,0],0xeb752a);
  }
}
export function market(k,m,x,y,z,w,d,h){
  const face=m.house,front=z+d,span=2*w,rng=random(853+x);
  const light=w>14?0xab3e35:w>10?0x326660:0xdc8c31;
  const title=w>14?'SALT MARKET':w>10?'ORCHARD':'CIDER';
  const boardWidth=w>14?11.381:7.28,boardY=y+h+1.117;
  k.box(m.iron,x,boardY,front+.726,boardWidth+.613,2.256,.291);
  k.box(face,x,boardY,front+.897,boardWidth+.318,2.011,.13,0,undefined,linen);
  k.plane(signMat(title,{bg:'#234b49',fg:'#ffdeb0',tracking:7,ratio:boardWidth/1.806},true),x,boardY,front+.98,boardWidth,1.806);
  for(const s of [-1,1]){
    k.box(m.iron,x+s*boardWidth*.422,y+h+.266,front+.573,.218,1.743,.294);
    k.box(face,x+s*(w-.17),y+h*.48,front+.08,.359,h+.456,.465,0,undefined,wood);
  }
  const stalls=Math.round(w/3.14),size=span/stalls;
  k.box(m.iron,x,y+2.32,front+.241,span-.149,3.521,.515);
  k.box(face,x,y+.613,front+1.123,span,.629,2.188,0,undefined,wood);
  k.box(face,x,y-.462,front+1.828,span,1.846,.882,0,undefined,0x755439);
  const fruits=[0xdb502b,0xffa738,0xe0b035,0x86ac48,0xce3c32,0x83aa59];
  for(let i=0;i<stalls;i++){
    const u=x-w+size*(i+.5);
    for(let t=0;t<8;t++){
      const xx=u+size*((t+.5)/8-.5),c=t%2?linen:light;
      k.box(face,xx,y+3.978,front+1.291,size/8+.002,.122,2.769,0,[.316,0,0],c);
      k.box(face,xx,y+3.37,front+2.593,size/8+.002,.435,.118,0,undefined,c);
    }
    k.box(face,u,y+2.264,front+.584,size-.325,2.123,.154,0,undefined,0x624533);
    k.box(m.window,u,y+2.706,front+.673,size-.557,.893,.056,0,undefined,i%2?0x73a1ab:0xf2bb6b);
    k.box(face,u,y+2.69,front+.724,.164,1.39,.134,0,undefined,wood);
    for(const side of [-1,1]){
      k.box(face,u+side*(size*.5-.158),y+1.288,front+2.222,.153,4.981,.171,0,undefined,wood);
      k.box(face,u+side*(size*.5-.158),y+2.927,front+1.876,.128,.125,1.312,0,[.954,0,0],linen);
    }
    for(let j=-3;j<=3;j++){
      const xx=u+j*size/8;
      const yy=y+2.754+.371*(j/3)**2;
      k.cyl(m.iron,xx,yy+.169,front+2.294,.039,.168,4);
      k.cyl(m.glow,xx,yy+.036,front+2.294,.091,.178,6,undefined,0xffbc6a,.714);
      k.box(m.iron,xx,yy+.239,front+2.294,size/7.872,.039,.05,0,[0,0,.227*j]);
    }
    for(let j=0;j<4;j++){
      const cx=u+size*((j+.5)/4-.5),ww=size*.219;
      k.box(face,cx,y+1.095,front+1.534,ww,.783,1.232,0,undefined,0x85512d);
      for(let t=0;t<3;t++){
        k.box(face,cx,y+.864+t*.249,front+2.167,ww+.056,.175,.111,0,undefined,t===1?0xab7646:0xc19056);
      }
      k.box(face,cx,y+1.686,front+1.571,ww,.254,.938,0,[.202,0,0],0x58412d);
      for(let t=0;t<8;t++){
        const value=fruits[(i*3+j)%6];
        k.sphere(face,cx+ww*(t%4-1.5)*.224,y+1.752+.171*Math.floor(t/4)+.09*rng(),front+1.869-Math.floor(t/4)*.411,.205,.177,.197,5,value);
      }
      k.box(face,cx,y+1.545,front+2.155,ww*.507,.243,.067,0,undefined,linen);
      k.plane(m.house,cx,y+1.553,front+2.193,ww*.39,.054,[0,0,0],sea);
    }
  }
  k.box(m.iron,x,y+3.112,front+2.275,span,.067,.088);
}
