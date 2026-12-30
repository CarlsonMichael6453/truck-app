import {RearView} from './mirrors.mjs';
import {roadLights} from './lamps.mjs';
import * as T from 'three';
import {PI,TAU,Kit,std,basic,group,xyz,signMat,gradientTexture,FLOOR,AX,AZ} from './kit.mjs';
import {random,mix,clamp,wrap,ground,terrain,roads,routes,nearRoad,closeObjects,structures,inPlaza} from '../../shared/roads.mjs';
import {coast,times} from './coast.mjs';
import {lightRig} from './light.mjs';
import {landscape,paving,span,woodland} from './land.mjs';
import {harbor} from './harbor.mjs';
import {coastTiles} from './tiles.mjs';
import {lightColors} from './truck.mjs';
const up=xyz(0,1,0);
function markers(scene){
  const k=new Kit('Crew gate'),edge=basic(0xffb141),caseMat=std(0x28333a,.49,.38);
  for(const d of [-1,1]){
    const x=5.15*d;
    k.box(caseMat,x,.432,0,.391,.841,.382);
    k.box(edge,x,1.831,0,.195,3.542,.203);
    for(let i=0;i<3;i++)k.box(caseMat,x,.269+i*.357,0,.294,.165,.305);
    k.box(edge,x-d*.654,3.554,0,1.513,.186,.187);
    for(const q of [-1,1])k.box(edge,x-d*.73,2.348+q*.373,0,.897,.23,.128,0,[0,0,d*q*.761]);
  }
  k.box(edge,0,.153,0,10.48,.045,.264);
  const gate=k.finish(scene,{cast:false,receive:false});
  // Always face the viewer. A numbered badge stays legible when the driver
  // approaches from a bend or turns back for a missed gate.
  const board=document.createElement('canvas');board.width=144;board.height=166;
  const ctx=board.getContext('2d'),texture=new T.CanvasTexture(board);
  texture.colorSpace=T.SRGBColorSpace;
  const tag=new T.Sprite(new T.SpriteMaterial({map:texture,depthWrite:false,toneMapped:false}));
  tag.scale.set(2.271,2.619,1);tag.name='Next gate';tag.renderOrder=4;gate.add(tag);
  let painted='';
  function badge(index,route){
    if(painted===route.name+' '+index)return;
    painted=route.name+' '+index;
    ctx.clearRect(0,0,144,166);
    ctx.fillStyle=route.color;
    ctx.beginPath();ctx.moveTo(48,108);ctx.lineTo(96,108);ctx.lineTo(72,164);ctx.fill();
    ctx.beginPath();ctx.arc(72,66,64,0,TAU);ctx.fill();
    ctx.fillStyle='#11212b';ctx.beginPath();ctx.arc(72,66,55,0,TAU);ctx.fill();
    ctx.fillStyle=route.color;
    const final=index===route.gates.length;
    if(final){
      for(let j=0;j<3;j++)for(let i=0;i<6;i++){
        ctx.fillStyle=(i+j)%2?'#fff4dd':'#354858';
        ctx.fillRect(33+13*i,38+13*j,13,13);
      }
      ctx.fillStyle=route.color;ctx.font='23px Anton, sans-serif';
      ctx.textAlign='center';ctx.fillText('FINISH',72,106);
    }else{
      ctx.font='69px Anton, sans-serif';ctx.textAlign='center';ctx.fillText(String(index).padStart(2,'0'),72,95);
    }
    texture.needsUpdate=true;
  }
  gate.visible=false;
  return (run,clock,show)=>{
    const p=run&&routes[run.route]?.gates[run.gate];
    gate.visible=!!p&&show;
    if(!gate.visible)return;
    edge.color.set(routes[run.route].color);
    gate.position.set(p.x,p.h+.041,p.z);gate.rotation.y=p.yaw;
    badge(run.gate+1,routes[run.route]);tag.position.y=5.248+Math.sin(clock*2.5)*.111;
  };
}
class Spray{
  constructor(scene){
    const cloud=new T.BufferGeometry(),line=new T.BufferGeometry();
    this.dust=new Float32Array(80*3);this.rain=new Float32Array(420*6);this.vfx=[];
    this.dust.fill(-900);this.j=0;this.since=0;this.rng=random(87);
    cloud.setAttribute('position',new T.BufferAttribute(this.dust,3).setUsage(T.DynamicDrawUsage));
    line.setAttribute('position',new T.BufferAttribute(this.rain,3).setUsage(T.DynamicDrawUsage));
    const map=gradientTexture(.92,2);
    this.points=new T.Points(cloud,new T.PointsMaterial({map,color:0xdab277,size:1.041,transparent:true,opacity:.45,depthWrite:false}));
    this.points.frustumCulled=false;
    this.rays=new T.LineSegments(line,new T.LineBasicMaterial({color:0xc4ddef,transparent:true,opacity:.356,depthWrite:false}));
    this.rays.frustumCulled=false;this.rays.visible=false;
    scene.add(this.points,this.rays);
    this.drops=Array.from({length:420},()=>[this.rng()*30-15,this.rng()*19,this.rng()*30-15]);
  }
  animate(dt,clock,camera,s,wet,tier){
    this.rays.visible=wet;
    if(wet){
      const a=this.rain;
      for(let j=0;j<(tier?420:174);j++){
        const [x,y,z]=this.drops[j],k=j*6;
        const h=(y+clock*21)%19;
        a[k]=x+camera.position.x;a[k+1]=camera.position.y+12-h;a[k+2]=camera.position.z+z;
        a[k+3]=a[k]+.056;a[k+4]=a[k+1]-.647;a[k+5]=a[k+2]+.062;
      }
      this.rays.geometry.setDrawRange(0,tier?840:348);this.rays.geometry.attributes.position.needsUpdate=true;
    }
    this.since+=dt;
    const hard=Math.abs(s.lat)>6&&Math.abs(s.slip)>.072||s.acc<-10;
    const active=Math.abs(s.speed)>4&&(s.surface||wet||hard);
    this.points.material.color.set(wet?0xb7d3dd:s.surface?0xd9b277:0xb0b2b0);
    this.points.material.opacity=wet?.262:hard?.48:.361;
    if(active&&this.since>.018){
      this.since=0;
      for(const d of [-1,1]){
        const fx=Math.sin(s.yaw),fz=Math.cos(s.yaw);
        const x=s.x-fx*1.589+fz*d*.821,z=s.z-fz*1.589-fx*d*.821;
        this.vfx[this.j]={x,z,y:ground(x,z)+.214,life:0,side:(this.rng()-.5)*1.4};
        this.j=(this.j+1)%80;
      }
    }
    for(let i=0;i<this.vfx.length;i++){
      const v=this.vfx[i];v.life+=dt;
      this.dust[3*i]=v.x+v.side*v.life;this.dust[3*i+1]=v.life>.75?-900:v.y+v.life*.686;this.dust[3*i+2]=v.z-v.life*1.428;
    }
    this.points.geometry.attributes.position.needsUpdate=true;
  }
}
function cameraCut(s,desired,groundY){
  let result=1;
  const dx=desired.x-s.x,dz=desired.z-s.z;
  // Keep the chase camera on the correct side of an opaque building.
  for(const [x,z,w,d] of structures){
    if(Math.abs(x-s.x)>w+18||Math.abs(z-s.z)>d+18)continue;
    for(let j=1;j<=12;j++){
      const p=j/12;
      if(Math.abs(s.x+dx*p-x)<w+.54&&Math.abs(s.z+dz*p-z)<d+.54){
        result=Math.min(result,Math.max(.29,(j-1)/12));break;
      }
    }
  }
  if(result<1){desired.x=s.x+result*dx;desired.z=s.z+result*dz;desired.y+=3.5*(1-result)}
  desired.y=Math.max(desired.y,terrain(desired.x,desired.z)+.799);
}
export class Cruise{
  constructor(renderer,tier){
    this.scene=new T.Scene();
    this.scene.background=new T.Color(0x8099a7);
    this.rig=lightRig(this.scene,renderer,false,tier);this.sky=coast(this.scene,{radius:769});
    this.aim=xyz();this.pos=xyz();this.forward=xyz();this.heading=0;this.snap=true;
    this.orbit=0;this.tilt=.12;this.zoom=1;this.since=0;this.tier=tier;
    this.weather=-1;this.hour=-1;this.current=-1;this.playTime=0;
    this.m={house:std(0xffffff,.76,.093),iron:std(0x303e45,.468,.537),concrete:std(0xa09f91,.83,.045),
      sheet:std(0xffffff,.606,.253,{side:T.DoubleSide}),window:basic(0xffdfa3),glow:basic(0xffedbb),
      foliage:std(0xffffff,.88,.004,{side:T.DoubleSide})};
    this.beam=new T.SpotLight(0xfff0db,0,43,.481,.64,1.46);this.scene.add(this.beam,this.beam.target);
    this.gates=markers(this.scene);this.fx=new Spray(this.scene);
    this.mirrors=new RearView();
    this.ready=false;this.phase=0;
  }
  prepare(){
    const s=this.scene,m=this.m;
    switch(this.phase++){
      case 0:this.heightAt=landscape(s);break;
      case 1:this.road=paving(s,m,this.heightAt);this.illuminate=roadLights(this.road);span(s,m);break;
      case 2:this.forest=woodland(s,m,this.heightAt);break;
      case 3:this.village=harbor(s,m);break;
      case 4:this.tiles=coastTiles(s);this.ready=true;break;
    }
    return this.ready;
  }
  setTier(tier){this.tier=tier;this.rig.preset(tier);this.hour=-1}
  environment(h,w){
    if(h===this.hour&&w===this.weather)return;
    this.hour=h;this.weather=w;this.scene.userData.hour=h;this.scene.userData.wet=w===2;
    const f=times[h],cloud=[1,.783,.435][w];
    this.sky.change(h,w);
    this.rig.sun.color.set(f.sun);this.rig.sun.intensity=f.strength*cloud;
    this.rig.sky.color.set(h===3?0xb2d9ff:0xe3f2ff);
    this.rig.sky.groundColor.set(h===3?0x4a4161:0xffcf9e);
    this.rig.sky.intensity=f.ambient*(w===2?.78:1);
    this.rig.rim.intensity=h===3?.687:.49;
    this.rig.rim.color.set(h===3?0x618dc4:0xadc9f9);
    this.rig.setNight(h===3);
    this.scene.environmentIntensity=(h===3?1.08:h===2?.596:.55)*(.51+.49*cloud);
    const fog=new T.Color(f.fog).lerp(new T.Color(h===3?0x4c5870:0xa7b9c9),w===2?.59:w===1?.28:0);
    const far=Math.min([246,381,535][this.tier],f.far)*[1,.61,.71][w];
    this.scene.fog=new T.Fog(fog,far*.078,far);
    this.road.pavement.roughness=w===2?.197:.82;this.road.lot.roughness=w===2?.254:.76;
    this.road.pavement.envMapIntensity=w===2?.85:.276;
    this.road.pavement.color.set(w===2?0xaaaaaa:0xffffff);
    this.m.glow.color.set(h>1?0xffd08e:0xf2ece0).multiplyScalar(h>1?2.916:.856);
    this.m.window.color.set(h>1?0xffd699:0xb0cdde).multiplyScalar(h>1?1.644:.61);
  }
  reset(){this.orbit=0;this.tilt=.12;this.zoom=1;this.snap=true;this.since=0}
  rotate(dx,dy,photo){
    this.orbit=wrap(this.orbit-dx*.007);
    this.tilt=clamp(this.tilt+dy*.004,photo?-.039:-.084,photo?1.241:.672);this.since=2.5;
  }
  update(camera,truck,s,dt,clock,{time,weather,camera:mode=0,motion=true,photo=false,run=null,hide=false,back=false}){
    this.environment(time,weather);
    const t=times[time],g=truck.g,y=truck.root.position.y,x=s.x,z=s.z;
    this.playTime=motion?clock:0;
    this.rig.sun.target.position.set(x,y,z);
    this.rig.sun.position.set(x+t.pos[0]*56,y+Math.max(.25,t.pos[1])*56,z+t.pos[2]*56);
    this.rig.sun.shadow.needsUpdate=true;
    this.forest(x,z,this.tier);this.village(this.playTime,time,this.tier,x,z);
    this.gates(run,this.playTime,!hide);
    const fwd=this.forward.set(Math.sin(s.yaw),0,Math.cos(s.yaw));
    const r=Math.abs(s.speed),ratio=camera.aspect;
    if(this.current!==mode){this.current=mode;this.snap=true}
    this.since-=dt;
    if(!photo&&this.since<0&&r>.8){
      this.orbit*=Math.exp(-dt*2.55);this.tilt=mix(this.tilt,.12,1-Math.exp(-dt*2.55));
    }
    const ahead=s.speed<-.6||!!back;
    if(this.ahead!==ahead||this.rearLook!==back)this.snap=true;
    this.ahead=ahead;this.rearLook=back;
    const f=this.snap||!motion?1:1-Math.exp(-dt*9.5);
    this.heading+=wrap(s.yaw-this.heading)*(photo||!motion?1:f);
    this.heading=wrap(this.heading);
    if(mode===2&&!photo&&!back){
      camera.fov=clamp(72/Math.min(1,ratio*.89),69,84);
      truck.lookFromCab(camera,clamp(this.orbit,-1.67,1.67),this.tilt-.11);
    }else if(mode===3&&!photo&&!back){
      camera.fov=clamp(68/Math.min(1,ratio),62,94);
      const eye=xyz(0,g.sw+.343,g.cabFront+.081);
      truck.body.updateWorldMatrix(true,false);truck.body.localToWorld(eye);
      camera.position.copy(eye);
      const yaw=s.yaw+this.orbit;
      camera.lookAt(eye.x+Math.sin(yaw)*10,eye.y-1+(this.tilt-.12)*8,eye.z+Math.cos(yaw)*10);
    }else{
      const dir=this.heading+this.orbit+(ahead&&!photo?PI:0);
      const length=g.front-g.rear,portrait=ratio<.92;
      const p=photo?this.tilt+.084:this.tilt+(mode===1?.025:.164);
      const photoFov=clamp(43/Math.pow(ratio,.612),32.4,72);
      const side=Math.abs(Math.sin(this.orbit)),front=Math.abs(Math.cos(this.orbit));
      const halfLength=length*.5+.204,width=g.half+.17;
      const halfHeight=(g.top+g.t.sprung+.303)*.5;
      const fovTan=Math.tan(photoFov*PI/360);
      const radius=front*halfLength+side*width;
      const fitWidth=(side*halfLength+front*width)/(fovTan*ratio*.913)+radius*.61;
      const fitHeight=(halfHeight+Math.sin(p)*radius)/(fovTan*.819)+radius*.735;
      let d=photo?Math.max(length*1.306,fitWidth,fitHeight):length*(mode===1?1.074:1.259)+(portrait?1.554:1.049);
      if(!photo)d+=motion?Math.min(r/22,1.25):0;
      d/=this.zoom;
      const target=xyz(x,y+(photo?(g.top+g.t.sprung)*.46:mode===1?.97:.94),z);
      if(!photo)target.addScaledVector(fwd,(ahead?-1:1)*(mode===1?2.09:3.04+Math.min(2,r*.061)));
      const pos=xyz(x-Math.sin(dir)*Math.cos(p)*d,y+(photo?1:.96)+Math.sin(p)*d,z-Math.cos(dir)*Math.cos(p)*d);
      cameraCut(s,pos,y);this.pos.lerp(pos,f);this.aim.lerp(target,f);
      camera.position.copy(this.pos);camera.lookAt(this.aim);
      camera.fov=photo?photoFov:(portrait?69:mode===1?54:56)+(motion?Math.min(r*.179,7.113):0);
    }
    this.snap=false;camera.updateProjectionMatrix();
    // A stable light count keeps shader variants warm across weather,
    // time-of-day and lamp toggles. Zero intensity turns the beam off.
    this.beam.intensity=0;
    if(truck.lights&&(time>1||weather===2)){
      this.beam.position.set(x,y+1.16+g.t.sprung,z).addScaledVector(fwd,g.front+.55);
      this.beam.target.position.set(x,y+.156,z).addScaledVector(fwd,16.41);
      this.beam.intensity=time===3?473:285;this.beam.color.set(lightColors[truck.build.light]);
    }
    this.illuminate(truck,s,time,weather,lightColors[truck.build.light]);
    this.tiles(camera,this.tier);
    this.sky.update(camera,this.playTime);
    this.fx.animate(dt,this.playTime,camera,s,weather===2,this.tier);
  }
}
