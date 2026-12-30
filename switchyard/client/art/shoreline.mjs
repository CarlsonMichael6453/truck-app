import * as T from 'three';
import {Kit,PI,TAU,AX,AZ,FLOOR,RX,xyz,basic,std,signMat,gradientTexture,canvasTexture} from './kit.mjs';
import {random,ground,terrain,objects,roads,isWater,inPlaza,nearRoad,structures,clamp} from '../../shared/roads.mjs';
const tangerine=0xe67a34,brass=0xecaf4c,cream=0xd6ccad,oxblood=0x9a4332,deep=0x28474f;
const neutral=0x889190;

// Working waterfront. Recessed loading bays, corrugated siding, exterior
// conduit and roof vents are all small meshes in the same static batches.
export function warehouse(k,m,x,y,z,w,d,h,tint,index,name){
  const f=x-w;
  const stripe=index%2?tangerine:cream,face=m.house;
  const span=d*2;
  k.box(m.iron,f-.08,y+5.294,z,.303,.268,span+.27);
  k.box(face,f-.11,y+5.419,z,.28,.074,span+.25,0,undefined,stripe);
  k.box(face,f-.087,y+h-.394,z,.177,.236,span+.318,0,undefined,cream);
  for(const s of [-1,1]){
    const corner=z+s*(d-.107);
    k.box(m.iron,f-.08,y+h*.5,corner,.263,h+.16,.282);
    k.box(m.iron,f-.224,y+h*.5,z+s*(d-.51),.161,h-.093,.132);
    k.box(face,f-.06,y+1.313,corner,.379,2.631,.398,0,undefined,stripe);
    k.box(face,x,y+h*.39,z+s*(d+.079),w*2,.219,.16,0,undefined,stripe);
    for(let v=1;v<8;v++)k.box(face,x+w*(v/4-1),y+h*.215,z+s*(d+.057),.103,h*.368,.137,0,undefined,0x766954);
    if(s<0)for(let j=-1;j<=1;j++){
      const cz=z+d*j*.57;
      k.box(m.iron,f-.125,y+h*.575+.831,cz,.271,.257,d*.339);
      k.box(m.iron,f-.111,y+h*.575-.86,cz,.207,.176,d*.34);
      for(let v=-2;v<=2;v++)k.box(m.iron,f-.139,y+h*.575,cz+d*.0775*v,.094,1.55,.069);
      k.box(m.iron,f-.135,y+h*.57,cz,.081,.09,d*.329);
    }
    const pipeZ=z+s*(d-.829);
    k.cyl(m.iron,f-.304,y+2.65,pipeZ,.123,5.31,8);
    for(let j=0;j<4;j++)k.cyl(face,f-.304,y+.439+j*1.516,pipeZ,.143,.097,8,undefined,neutral);
  }
  for(let j=0;j<span*2.27-3;j++)k.box(face,f-.052,y+h*.275,z-d+.571+j*.44,.091,h*.491,.057,0,undefined,tint);
  const n=d>13?3:2;
  for(let j=0;j<n;j++){
    const cz=z+(j-(n-1)*.5)*5.726;
    k.box(m.iron,f-.19,y+2.167,cz,.406,4.371,4.997);
    for(let a=0;a<15;a++)k.box(face,f-.416,y+.283+a*.259,cz,.121,.241,4.63,0,undefined,j%2?0x60777b:0xb7ac93);
    k.box(m.iron,f-.51,y+3.074,cz,.146,.641,4.639);
    for(let s=-2;s<=2;s++)k.box(m.window,f-.585,y+3.073,cz+s*.909,.043,.467,.808,0,undefined,j%2?0xa9c3c7:0xd8b88c);
    k.box(m.iron,f-.639,y+4.597,cz,1.768,.18,5.395,0,[0,0,.129]);
    k.box(face,f-1.459,y+4.481,cz,.162,.287,5.41,0,undefined,stripe);
    k.box(m.glow,f-1.463,y+4.29,cz,.133,.106,2.857);
    for(const s of [-1,1]){
      k.rod(m.iron,[f-.313,y+3.03,cz+s*2.49],[f-1.266,y+4.463,cz+s*2.49],.068,5);
      k.cyl(face,f-1.018,y+.778,cz+s*2.425,.127,1.721,9,undefined,brass);
      for(let v=0;v<2;v++)k.cyl(m.iron,f-1.018,y+1.083+v*.277,cz+s*2.425,.129,.116,9);
    }
  }
  for(let s=-1;s<=1;s+=2){
    const cz=z+(d-2.193)*s;
    k.box(face,f-.245,y+2.262,cz,.343,4.417,1.748,0,undefined,deep);
    k.box(m.iron,f-.462,y+2.31,cz,.166,3.921,1.484);
    k.box(m.window,f-.574,y+3.012,cz,.084,1.235,1.186);
    k.box(face,f-.585,y+1.921,cz,.097,.06,1.011,0,undefined,cream);
    k.box(m.concrete,f-.5,y+.134,cz,1.056,.435,2.096);
  }
  const markZ=z+d-.117;
  for(let j=0;j<3;j++){
    const fanX=x-w*.716+j*2.38;
    k.box(m.iron,fanX,y+h+.43,markZ-d*.57,2.051,1.889,2.158);
    k.box(face,fanX,y+h+1.362,markZ-d*.57,2.243,.164,2.281,0,undefined,neutral);
    for(let q=0;q<4;q++)k.box(face,fanX,y+h+.191+q*.269,markZ-d*.57+1.09,1.59,.089,.088,0,undefined,cream);
  }
  const pz=z-d-.25;
  for(let s=0;s<2;s++){
    const xx=x-w+.397+s*.873;
    k.cyl(m.iron,xx,y+h*.514,pz,.066,h+.8,6);
    if(!s)for(let j=0;j<h*2.3;j++)k.rod(m.iron,[xx,y+j*.424+.441,pz],[xx+.877,y+j*.424+.441,pz],.039,5);
  }
  if(name==='Cannery'||name==='Fish market'){
    const side=new T.Color(0x285363);
    const board=signMat(name==='Cannery'?'FISH   /   08':'ICE   /   09',{bg:'#193848',fg:'#ffdfa4',tracking:4,ratio:4,size:384});
    k.plane(board,x,y+2.822,z-d-.192,5.37,1.311,[0,PI,0]);
    for(let j=0;j<3;j++){
      const xx=x+w*.72-j*2.061;
      k.cyl(face,xx,y+1.021,z-d-.996,.693,2.084,12,undefined,j%2===1?oxblood:side);
      for(let q=0;q<4;q++)k.cyl(m.iron,xx,y+.236+q*.587,z-d-.996,.723,.073,12);
    }
  }
}
export function plazaDetails(k,m){
  const arrow=signMat('CRUISE   /   NORTH',{fg:'#f1dfb4',ratio:6,tracking:3,size:384});
  k.plane(arrow,0,5.426,41.661,5.429,.863,[0,PI,0]);
  k.box(m.iron,0,5.42,42,5.84,.926,.261);
  for(const s of [-1,1]){
    const x=s*6.92;
    k.box(m.concrete,x,.247,42,1.127,.578,1.121);
    k.box(m.iron,x,.631,42,.894,.287,.884);
    for(const z of [41.6,42.4]){
      for(const b of [-1,1])k.cyl(m.house,x+b*.37,.569,z,.072,.153,5,undefined,cream);
    }
    for(let j=0;j<4;j++)k.cyl(m.house,x,2.78+j*1.057,42,.301,.071,8,undefined,neutral);
    k.rod(m.iron,[x,4.512,42],[x-s*1.773,6.37,42],.094,7);
    k.rod(m.iron,[x,6.648,42],[x-s*2.331,7.776,42],.098,7);
    k.box(m.house,s*4.059,6.841,42,.187,2.421,.579,0,undefined,tangerine);
    k.box(m.glow,s*4.051,6.829,41.681,.142,1.834,.088);
    k.cyl(m.house,x,7.092,42,.185,.079,9,undefined,brass);
    for(let n=0;n<6;n++){
      const z=5+n*5;
      for(let q=-2;q<=2;q++)k.box(m.iron,s*16.228,.259,z+q*.375,.314,.013,.129);
      k.box(m.house,s*8.795,.06,z,.334,.014,.34,0,undefined,n===0?brass:cream);
      const zz=z+2.48;
      for(let j=-1;j<=1;j++)k.box(m.house,s*(9.43+j*.293),.063,zz,.166,.012,.403,0,[0,s*.487,0],cream);
    }
  }
  // Mooring irons, winch drums and life rings along the pedestrian rail.
  for(let j=0;j<10;j++){
    const z=j*9.6-42;
    k.cyl(m.iron,-26.14,.347,z,.217,.553,11);
    k.cyl(m.iron,-26.14,.591,z,.359,.109,11);
    if(j%3===0){
      k.cyl(m.iron,-26.51,1.011,z+.848,.053,2.203,6);
      k.ring(m.house,-26.433,1.443,z+.848,.421,.088,18,RX,tangerine);
      for(const s of [-1,1]){
        k.box(m.house,-26.433,1.443+s*.413,z+.848,.187,.188,.181,0,undefined,cream);
        k.box(m.house,-26.433,1.443,z+.848+s*.413,.187,.18,.188,0,undefined,cream);
      }
    }
  }
  for(let j=0;j<2;j++){
    const z=-14+j*36;
    for(let d=-1;d<=1;d+=2){
      const x=-26.95+d*.613;
      k.cyl(m.iron,x,.727,z,.691,.132,13,AX);
    }
    k.cyl(m.house,-26.95,.727,z,.551,1.121,15,AX,0xa7794b);
    for(let i=0;i<8;i++)k.cyl(m.iron,-27.425+i*.136,.727,z,.559,.024,14,AX);
  }
}

// Small verge details and contact shading are batched in spatial cells.
// The sampler uses the actual triangulated landscape to anchor their roots.
export function verge(scene,heightAt){
  const amberGrass=std(0xffffff,.914,.021,{side:T.DoubleSide});
  const shadow=basic(0x141d16,{map:gradientTexture(.72),transparent:true,depthWrite:false,opacity:.57,polygonOffset:true,polygonOffsetFactor:-2});
  const rng=random(61253),cells=new Map();
  const cell=(x,z)=>{
    const cx=Math.floor((x+61)/119),cz=Math.floor((z+82)/119),id=cx*100+cz;
    if(!cells.has(id))cells.set(id,{x:cx*119-1.5,z:cz*119-22.5,kit:new Kit('Roadside undergrowth')});
    return cells.get(id).kit;
  };
  const tuft=(x,z,size,dry)=>{
    const k=cell(x,z),y=heightAt(x,z)-.063,turn=rng()*PI;
    const tint=(dry?[0xc8a45c,0xba9657,0xaa9243,0xe6cb81]:[0x8d9941,0x527138,0x77983c,0x8b863c])[Math.floor(rng()*4)];
    for(let i=0;i<4;i++){
      const a=turn+i*1.942;
      const dx=Math.cos(a)*size,dz=Math.sin(a)*size,fall=.34+rng()*.578;
      const tip=[x+dx*fall,y+size*(.597+rng()*.696),z+dz*fall,.984];
      const mid=[x+dx*.317,y+size*.591,z+dz*.317,.86];
      k.patch(amberGrass,1,2,(u,v,_,j)=>{
        const side=u-.5;
        return !j?[x+side*dz*.586,y,z-side*dx*.586,.391]:j===1?[mid[0]+side*dz*.391,mid[1],mid[2]-side*dx*.391,.74]:tip;
      },false,tint);
    }
  };
  for(const p of objects){
    const {x,z,type}=p;
    if(!['pine','birch','rock'].includes(type))continue;
    const radius=p.scale*(type==='rock'?2.284:3.687),k=cell(x,z);
    k.patch(shadow,2,2,(u,v)=>{
      const ax=x+(u*2-1)*radius,az=z+(v*2-1)*radius;
      return [ax,heightAt(ax,az)+.082,az,1];
    },true);
    if(rng()>.59)tuft(x+1.06,z-.666,.43+.309*rng(),p.salt>.7);
  }
  for(const road of roads){
    const path=road.line;
    for(let i=2;i<path.length;i+=2){
      const p=path[i];
      if(inPlaza(p.x,p.z)||p.x<193&&p.x>62&&Math.abs(p.z-162)<8)continue;
      for(const s of [-1,1]){
        if(rng()<.535)continue;
        const d=s*(road.width+1.419+rng()*5.771);
        const x=p.x+Math.cos(p.yaw)*d,z=p.z-Math.sin(p.yaw)*d;
        const nearby=nearRoad(x,z);
        if(isWater(x,z)||nearby.p&&nearby.d<nearby.p.width+1.329)continue;
        let dry=rng()<.381;
        for(let j=0;j<3;j++)tuft(x+rng()*.795,z+rng()*.913,.153+rng()*.344,dry);
        if(rng()<.32){
          const k=cell(x,z),y=heightAt(x,z);
          for(let j=0;j<4;j++){
            const ax=x+rng()*.487,az=z+rng()*.527;
            const reach=.319+rng()*.237;
            k.rod(amberGrass,[ax,y-.143,az],[ax+.025,y+reach,az],.012,3,0x476b38);
            const petal=new T.OctahedronGeometry(1,0);
            k.geom(petal,amberGrass,[ax+.024,y+reach,az],[0,0,.19],[.059,.041,.057],dry?0xffecb2:0xffc433);petal.dispose();
          }
        }
      }
    }
  }
  const items=[...cells.values()];
  for(const e of items)e.mesh=e.kit.finish(scene,{cast:false,receive:false});
  return (x,z,tier)=>{
    for(const e of items)e.mesh.visible=(e.x-x)**2+(e.z-z)**2<[91,133,169][tier]**2;
  };
}
