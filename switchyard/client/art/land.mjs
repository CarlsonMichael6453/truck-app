import * as T from 'three';
import {PI,TAU,Kit,std,basic,canvasTexture,xyz,signMat,FLOOR,AX,AZ,RX} from './kit.mjs';
import {random,mix,clamp,smooth,south,shore,inlet,isWater,ground,land,terrain,roads,nearRoad,inPlaza,objects,pointsOfInterest} from '../../shared/roads.mjs';
import {grain} from './coast.mjs';
import {contactProbe} from './contact.mjs';
import {verge} from './shoreline.mjs';
const noCast={cast:false,receive:true};
const asphalt='#535963';
export function landscape(scene){
  const sand=new T.Color('#cbb785'),grass=new T.Color('#879353'),shade=new T.Color('#526743'),rock=new T.Color('#8e8774');
  const texture=grain(134,'#efe9d6','field');texture.repeat.set(100,70);
  const groundMat=std(0xffffff,.98,.012,{map:texture,side:T.DoubleSide});
  // Irregular shoreline rolls below the water. Low-frequency elevations use
  // exactly the same function as the suspension probes and the authority.
  const nx=242,nz=151,w=1032,d=689,geo=new T.PlaneGeometry(w,d,nx,nz);
  geo.rotateX(-PI/2);geo.translate(420,0,64);
  const pos=geo.attributes.position,colors=[],col=new T.Color();
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i),z=pos.getZ(i);
    const bank=Math.min(x-shore(z),z-south(x),inlet(x)-z,Math.max(245-z,x-388));
    const edge=clamp((bank+3)/5);
    const height=land(x,z)-.157;
    const soil=terrain(x,z);
    const y=bank<1?mix(-5,height,edge):height+(soil-ground(x,z))*.79;
    const avg=Math.sin(x*.092+Math.sin(z*.038)*2)*Math.cos(z*.076)*.41+Math.cos(x*.043+z*.035)*.33+.5;
    col.copy(grass).lerp(shade,clamp(avg)).lerp(rock,smooth(17,40,height)*.76);
    if(bank<14)col.lerp(sand,1-smooth(2,14,bank));
    const road=nearRoad(x,z);
    if(road.p&&road.d<road.p.width+3.3)col.lerp(rock,1-smooth(0,3.3,road.d-road.p.width));
    colors.push(col.r,col.g,col.b);pos.setY(i,y);
  }
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.computeVertexNormals();
  const landObj=new T.Mesh(geo,groundMat);landObj.name='Coastal foothills';landObj.receiveShadow=true;scene.add(landObj);
  const heightAt=(x,z)=>{
    const ux=clamp((x-420+w*.5)/w*nx,0,nx-.0001),uz=clamp((z-64+d*.5)/d*nz,0,nz-.0001);
    const i=Math.floor(ux),j=Math.floor(uz),a=ux-i,b=uz-j,n=i+j*(nx+1);
    return a+b<=1?pos.getY(n)*(1-a-b)+pos.getY(n+1)*a+pos.getY(n+nx+1)*b:
      pos.getY(n+nx+2)*(a+b-1)+pos.getY(n+1)*(1-b)+pos.getY(n+nx+1)*(1-a);
  };
  return heightAt;
}
function roadPoint(p,offset,height=.017){
  const x=p.x+Math.cos(p.yaw)*offset,z=p.z-Math.sin(p.yaw)*offset;
  return [x,ground(x,z)+height,z];
}
export function paving(scene,m,heightAt){
  const k=new Kit('Continuous road ribbons');
  const map=grain(737,asphalt,'road');
  const pavement=std(0xffffff,.82,.03,{map,side:T.DoubleSide,envMapIntensity:.29});
  const gravel=std(0xffffff,.97,.019,{map:grain(831,'#a58a65','dirt'),side:T.DoubleSide});
  const line=std(0xffffff,.66,.11,{side:T.DoubleSide});
  roads.forEach((road,ri)=>{
    const {line:path,width,dirt}=road;
    const y=.014+ri*.002;
    function strip(a,b,h,mat,tint=0xffffff,range=path,n=1,repeat=12){
      if(range.length<2)return;
      k.patch(mat,n,range.length-1,(u,v,i,j)=>{
        const p=range[j],o=mix(a,b,u);
        return [...roadPoint(p,o,y+h),1,u,p.d/repeat];
      },true,tint);
    }
    strip(-width,width,0,dirt?gravel:pavement,0xffffff,path,4);
    for(const dir of [-1,1]){
      strip(dir*width,dir*(width+(dirt?.68:1.06)),-.042,gravel,dirt?0xbaa879:0xbcc1bf,path,1,6);
      if(!dirt){
        const edge=dir*(width-.44);
        for(let j=1;j<path.length;j++){
          const p=path[j-1],q=path[j];if(inPlaza(p.x,p.z)||p.d<12&&ri!==0||road.distance-q.d<12)continue;
          if(ri===0&&p.d<49)continue;
          strip(edge,edge+dir*.145,.021,line,0xf2edd9,[p,q]);
          if((j%10<4||ri===6||ri===0&&p.x>47&&p.x<202)&&ri!==5){
            strip(dir*.097,dir*.186,.024,line,0xffb339,[p,q]);
          }else if(ri===5&&j%6<3&&dir===1)strip(-.078,.078,.024,line,0xf1e7c8,[p,q]);
        }
      }
    }
  });
  // Dockside hardstand, parking stalls, gratings and a double threshold.
  const lotMap=grain(318,'#65696c','floor');lotMap.repeat.set(10,13);
  const lot=std(0xffffff,.81,.04,{map:lotMap,envMapIntensity:.27});
  k.plane(lot,-1,.041,5,52,70,FLOOR);
  for(const side of [-1,1]){
    k.box(line,side*5.9,.051,5,.128,.01,68,0,undefined,0xe7d7ae);
    for(let i=0;i<7;i++){
      const z=2.5+i*5;
      k.box(line,side*13,.051,z,9.05,.01,.126,0,undefined,0xe6e2ce);
      if(i<6){
        k.box(line,side*16.72,.051,z+2.5,.113,.01,4.95,0,undefined,0xddceb1);
        k.box(m.concrete,side*16.22,.154,z+2.5,.293,.198,2.293,.042,undefined,0xc39749);
      }
    }
    for(let j=0;j<19;j++)k.box(line,side*21.7,.051,j*1.6-26,3.013,.014,.393,0,[0,-side*.566,0],0xdeaa50);
    for(let i=0;i<13;i++)k.box(line,side*.151,.057,-26+i*5.02,.107,.015,2.93,0,undefined,0xf0ba67);
    k.box(m.iron,side*7.475,.048,5,.406,.014,66);
    for(let j=0;j<133;j++)k.box(m.concrete,side*7.475,.057,j*.49-27,.391,.008,.046);
  }
  const apron=signMat('06   /   PIER',{fg:'#dfd1a4',ratio:4});
  k.plane(apron,-20.17,.062,17.61,17,4.15,[-PI/2,0,PI/2]);
  for(const poi of pointsOfInterest.slice(1)){
    const side=poi.name==='Salt Market'?1:-1;
    const x=poi.x+Math.cos(poi.heading)*8.71*side,z=poi.z-Math.sin(poi.heading)*8.71*side;
    const y=ground(x,z);
    const sign=signMat(poi.sign,{fg:'#ffeed2',bg:'#134a51',ratio:4.2,tracking:5,round:10});
    k.plane(sign,x,y+2.753,z,4.18,1.03,[0,poi.heading+PI,0]);
    const cx=Math.cos(poi.heading),cz=-Math.sin(poi.heading);
    for(const s of [-1,1])k.cyl(m.iron,x+s*cx*1.46,y+1.274,z+s*cz*1.46,.072,2.543,6);
  }
  scene.userData.contact=contactProbe(heightAt,k.batch(pavement),k.batch(gravel));
  k.finish(scene,noCast);
  return {pavement,lot,gravel};
}
export function span(scene,m){
  const k=new Kit('Redspan tied arch');
  const red=std(0xc5492c,.45,.38),white=std(0xddd2af,.53,.2);
  const z=162,lo=63,hi=193;
  const arc=x=>19.2*Math.sin((x-lo)*PI/(hi-lo))**.824+.76;
  for(const dir of [-1,1]){
    const side=z+dir*7.46;
    for(const foot of [lo,hi]){
      const sign=foot===lo?1:-1;
      k.box(m.concrete,foot,.221,side,2.82,.56,1.83,.084);
      k.box(m.iron,foot,.583,side,2.07,.148,1.39,.028);
      k.box(red,foot+sign*.188,.894,side,1.426,.548,1.069,.056);
      for(const d of [-1,1]){
        k.rod(red,[foot-sign*.411,.807,side+d*.491],[foot+sign*1.382,2.037,side+d*.321],.132,6);
        for(let j=-2;j<=2;j++)k.cyl(m.iron,foot+j*.414,.676,side+d*.601,.064,.146,6);
        for(let j=-1;j<=1;j++)k.cyl(white,foot+j*.397+sign*.174,.897,side+d*.536,.051,.057,6,AZ);
      }
    }
    for(let i=0;i<52;i++){
      const a=mix(lo,hi,i/52),b=mix(lo,hi,(i+1)/52),h=ground(a+.01,z),next=ground(b-.01,z);
      for(const kx of [.16,.79,1.23]){
        k.rod(kx===.16?m.concrete:white,[a,h+kx,side-dir*.28],[b,next+kx,side-dir*.28],kx===.16?.196:.061,6);
      }
      k.rod(red,[a,h-.558,side],[b,next-.558,side],.423,8);
      k.rod(red,[a,arc(a),side],[b,arc(b),side],.424,8);
      if(i%2===0){
        k.cyl(red,a,h+.714,side,.11,1.426,6);
        if(i>0){
          k.rod(white,[a,h+.31,side],[a,arc(a),side],.053,6);
          k.cyl(m.glow,a,arc(a)+.439,side,.119,.226,7);
        }
      }
      if(dir>0&&i%4===0&&i>=6&&i<=46){
        k.rod(red,[a,arc(a),z-7.46],[a,arc(a),z+7.46],.195,7);
        if(i<46)for(const s of [-1,1])k.rod(red,[a,arc(a)-.141,z+s*7.26],[a+10,arc(a+10)-.141,z-s*7.26],.105,7);
        k.box(m.glow,a,arc(a)-.297,z,.36,.112,2.65);
      }
      if(i%4===0){
        k.box(white,a,h+.71,side-dir*.134,.187,.866,.153);
        k.box(m.glow,a,h+.958,side-dir*.227,.191,.12,.052,0,undefined,0xff9132);
        k.box(m.glow,a,h+.502,side-dir*1.034,.124,.067,.12,0,undefined,0xffb64c);
      }
      if(i%4===2&&i>=6&&i<=46){
        const lampY=ground(a,z)+5.743;
        k.rod(m.iron,[a,h+.34,side],[a,lampY-.54,side],.096,7);
        k.rod(m.iron,[a,lampY-.54,side],[a,lampY,side-dir*1.611],.067,6);
        k.box(m.iron,a,lampY+.017,side-dir*1.814,.298,.114,.991,.026);
        k.box(m.glow,a,lampY-.061,side-dir*1.814,.243,.056,.823);
      }
      if(i%13===0)k.box(m.concrete,a,h-4.23,side,2.174,8.5,2.016);
    }
  }
  for(let i=0;i<26;i++){
    const a=lo+i*5;
    k.rod(m.iron,[a,ground(a+.01,z)-.302,z],[a+5,ground(a+4.99,z)-.302,z],.18,6);
    k.box(m.iron,a+2.5,ground(a+2.5,z)-.48,z,4.99,.34,14.96,0,[0,0,(ground(a+4.99,z)-ground(a+.01,z))/5]);
  }
  k.finish(scene,{cast:true,receive:true});
}
function tree(type,m,simple=false){
  const k=new Kit(type);
  if(type==='pine'){
    k.cyl(m.foliage,0,2.346,0,.286,4.723,simple?4:6,undefined,0x604c36,.53);
    for(let j=0;j<4;j++){
      const y=1.655+j*1.325,r=2.144-j*.335;
      if(simple){k.cyl(m.foliage,0,y+1.31,0,r,2.68,6,undefined,[0x244937,0x356040,0x4b7048,0x536e43][j],.018);continue}
      k.patch(m.foliage,16,3,(u,v,i,row)=>{
        const a=u*TAU+j*.983,fan=.911+.141*Math.sin(a*5+j)+.117*Math.cos(a*3+j*1.421);
        const radius=r*[1,.759,.473,.018][row]*(i%2?.814:1)*fan;
        return [radius*Math.sin(a),y+v*2.79+(1-v)*((i%2?.262:0)+Math.cos(a*3)*.14),radius*Math.cos(a),.483+.264*v+j*.073];
      },false,[0x275745,0x317050,0x49764d,0x607e45][j]);
    }
  }else if(type==='birch'){
    k.cyl(m.foliage,0,2.652,0,.202,5.306,6,undefined,0x937952,.68);
    for(let j=0;j<4;j++){
      const a=j*2.41;
      const shape=simple?new T.IcosahedronGeometry(1):new T.DodecahedronGeometry(1);
      k.geom(shape,m.foliage,[Math.cos(a),4.242+j*.596,Math.sin(a)],[0,a,a*.3],[1.708,1.74,1.717],[0x929d49,0xb48131,0xe8a43b,0xc3b74c][j]);shape.dispose();
    }
  }else{
    const shape=new T.DodecahedronGeometry(1);
    k.geom(shape,m.foliage,[0,.12,0],[.11,.39,.55],[1.65,1.27,1.113],0x958e77);shape.dispose();
  }
  return k.finish(null).children[0].geometry;
}
export function woodland(scene,m,heightAt){
  const cover=verge(scene,heightAt);
  const patches=new Map(),rng=random(82),groups=[];
  for(const o of objects){
    if(!['rock','pine','birch'].includes(o.type))continue;
    const key=[o.type,Math.floor(o.x/138),Math.floor(o.z/138)].join('/');
    if(!patches.has(key))patches.set(key,[]);
    patches.get(key).push(o);
  }
  const trees={};
  const dummy=new T.Object3D();
  for(const entries of patches.values()){
    const type=entries[0].type;
    trees[type]??=tree(type,m);
    trees['far'+type]??=type==='rock'?trees[type]:tree(type,m,true);
    const item=new T.InstancedMesh(trees[type],m.foliage,entries.length);
    item.name=type+' grove';
    let xc=0,zc=0;
    entries.forEach((o,i)=>{
      dummy.position.set(o.x,heightAt(o.x,o.z)-.177,o.z);dummy.rotation.set(0,o.yaw,0);dummy.scale.setScalar(o.scale);dummy.updateMatrix();
      item.setMatrixAt(i,dummy.matrix);item.setColorAt(i,new T.Color().setRGB(.77+rng()*.342,.75+rng()*.263,.71+rng()*.219));
      xc+=o.x;zc+=o.z;
    });
    item.instanceMatrix.needsUpdate=true;item.computeBoundingSphere();item.receiveShadow=true;
    scene.add(item);groups.push({item,x:xc/entries.length,z:zc/entries.length,full:trees[type],simple:trees['far'+type]});
  }
  return (x,z,tier)=>{
    cover(x,z,tier);
    for(const entry of groups){
      const dist=Math.hypot(x-entry.x,z-entry.z);
      entry.item.visible=dist<Math.min([287,393,545][tier],(scene.fog?.far??560)+91);
      entry.item.geometry=dist>[89,153,226][tier]?entry.simple:entry.full;
      entry.item.castShadow=tier>0&&dist<117;
    }
  };
}
