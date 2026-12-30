import {vehicleLights} from './lamps.mjs';
import * as T from 'three';
import {Kit,PI,TAU,AX,RX,std,basic,group,signMat,paintMaterial,shadowBlob,dispose,metrics} from './kit.mjs';
import {proportions,shell} from './shell.mjs';
import {instruments,wipers} from './cabin.mjs';
import {nose,tail} from './trim.mjs';
import {rollingStock,brakeKit} from './wheels.mjs';
import {clamp,mix,terrain,inPlaza,nearRoad} from '../../shared/roads.mjs';
import {suspension} from '../../shared/drive.mjs';
export const lightColors=[0xffefd1,0xb3e6ff,0xffb044,0x85ffce,0xe0aaff];
const both={side:T.DoubleSide};
function materials(b,g,detail){
  const m={
    paint:paintMaterial(b),dark:std(0x20252a,.52,.26,both),rubber:std(0x26272a,.76,.02,both),
    chrome:std(0xe1e7eb,.137,.94,both),steel:std(0xa5afb4,.287,.81,both),
    trim:std(0xffffff,.54,.089,both),ivory:std(0xeee7ce,.26,.28,both),
    glass:std([0x466982,0x2d455b,0x102436][b.tint],.11,.36,{...both,transparent:true,opacity:[.46,.62,.83][b.tint],depthWrite:false,envMapIntensity:1.55}),
    lamp:std(0xb4c4cd,.16,.49,{emissive:lightColors[b.light]}),indicator:std(0xec6815,.27,.24,{emissive:0xe9690f,emissiveIntensity:.64}),
    brake:std(0xa6120b,.21,.21,{emissive:0xff180b}),reverse:std(0xa6acaa,.24,.29,{emissive:0xfaf6da}),
    red:basic(0xff532f)
  };
  if(detail){
    m.plate=signMat('SY   '+String(b.number).padStart(2,'0')+'   •   06',{bg:'#f7e9c8',fg:'#162533',size:256,ratio:3.5,tracking:2});
    m.brand=signMat(g.s.brand.toUpperCase(),{fg:'#f2e6cf',tracking:14,ratio:7.8});
  }
  for(const [k,mat] of Object.entries(m))mat.name=k;
  return m;
}
// A knuckle turns, the rim spins inside it, and the caliper stays still.
// Batch the four or six identical sets without losing their independent motion.
const scratch=new T.Matrix4();
function wheelInstances(root,hubs){
  const first=hubs[0],sets=[];
  for(const {part,kind} of [
    ...first.spin.children.map(part=>({part,kind:'spin'})),
    ...first.brake.children.map(part=>({part,kind:'brake'})),
    {part:first.shade,kind:'shade'}
  ]){
    const mesh=new T.InstancedMesh(part.geometry,part.material,hubs.length);
    mesh.name=part.name||'Tire contact';mesh.castShadow=part.castShadow;
    mesh.receiveShadow=part.receiveShadow;mesh.renderOrder=part.renderOrder;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    // One conservative local bound covers full lock and axle articulation.
    mesh.boundingSphere=new T.Sphere(new T.Vector3(0,.51,0),4.8);root.add(mesh);sets.push({mesh,kind});
  }
  for(const h of hubs){h.pivot.removeFromParent();h.shade.removeFromParent()}
  return ()=>{
    for(const [j,h] of hubs.entries()){
      h.pivot.updateMatrix();h.spin.updateMatrix();h.shade.updateMatrix();
      scratch.multiplyMatrices(h.pivot.matrix,h.spin.matrix);
      for(const {mesh,kind} of sets)mesh.setMatrixAt(j,kind==='spin'?scratch:kind==='brake'?h.pivot.matrix:h.shade.matrix);
    }
    for(const {mesh} of sets)mesh.instanceMatrix.needsUpdate=true;
  };
}
export class Truck{
  constructor(b,detail=2,{instance=true}={}){
    this.build={...b};this.detail=detail;
    const root=this.root=group(b.id),g=this.g=proportions(b),m=this.m=materials(b,g,detail);
    const body=this.body=group('Suspended chassis',root),kit=new Kit('Body & interior');
    shell(kit,b,g,m,detail);nose(kit,b,g,m,detail);
    const door=tail(kit,b,g,m,detail);
    kit.finish(body);
    if(detail){this.dials=instruments(body,b,g,m,detail);this.wipe=wipers(body,g,m)}
    this.gate=door.finish(body);this.gate.position.fromArray(g.gatePos);
    this.hubs=[];
    const {wheel,width,rim,half}=rollingStock(b,g.t,m,detail,!!g.s.dual_gap);
    const brake=brakeKit(m,rim,half,detail);
    const blob=shadowBlob(root,2*g.half+1.78,g.front-g.rear+1.94,.023,.91,3.3);
    blob.position.z=(g.front+g.rear)/2;this.blob=blob;
    if(b.neon){
      const aura=shadowBlob(root,2*g.half+2.2,g.front-g.rear+2.01,.031,.79,3.3);
      aura.material.color.set(lightColors[b.neon-1]);aura.material.blending=T.AdditiveBlending;aura.renderOrder=2;
    }
    let first=true;
    for(const [i,z] of g.axles.entries())for(const sign of [-1,1]){
      const gap=i&&g.s.dual_gap?g.s.dual_gap:0;
      for(const off of gap?[-gap*.5,gap*.5]:[0]){
        const x=sign*(g.t.axle+off),pivot=group('Steering knuckle',root);
        const spin=first?wheel:wheel.clone();const caliper=first?brake:brake.clone();pivot.add(spin,caliper);
        pivot.position.set(x,g.t.radius,z);pivot.rotation.y=sign<0?PI:0;
        const shade=first?shadowBlob(root,width*2.87,g.t.radius*2.19,.024,.99,2.42):this.hubs[0].shade.clone();
        if(!first)root.add(shade);
        shade.position.set(x,.026,z);
        this.hubs.push({x,z,sign,i,pivot,spin,shade,brake:caliper});first=false;
      }
    }
    if(instance){this.syncWheels=wheelInstances(root,this.hubs);this.scatter=vehicleLights(body,g,lightColors[b.light])}
    this.travel=0;this.roll=0;this.pitch=0;this.bounce=0;this.velocity=0;this.height=0;this.initial=true;
    this.gateOpen=false;this.rev=0;this.flex=0;this.nod=0;this.settling=false;this.lights=true;
    this.pose(1/60);
  }
  repaint(b,detail){
    if(detail!==this.detail)return false;
    if(b.paint!==this.build.paint&&(b.trim===2||b.rim===5||b.wheelGrip===2))return false;
    for(const k in this.build)if(k!=='paint'&&k!=='finish'&&b[k]!==this.build[k])return false;
    paintMaterial(b,this.m.paint);
    this.build={...b};
    return true;
  }
  pose(dt,s=null,motion=true,hang=0,interior=false){
    const {g,body,root,m,hubs}=this,t=g.t;
    const moving=!!s;
    const frame=moving?suspension(s,t):{pitch:0,roll:0,y:0};
    const accel=moving?s.acc??0:0,lat=moving?s.lat??0:0;
    const damping=t.damping;
    const response=1-Math.exp(-dt*9);
    const rev=motion?this.rev:0;
    const bodyFlex=motion?this.flex:0;
    const groundOffset=frame.y;
    if(moving){
      const road=nearRoad(s.x,s.z);
      const offset=inPlaza(s.x,s.z)?.042:road.p&&road.d<road.p.width+.5?.02:-.104;
      root.position.set(s.x,groundOffset+offset,s.z);root.rotation.y=s.yaw;
      this.travel+=(s.speed||0)*dt;
    }
    if(this.initial||Math.abs(this.height-groundOffset)>.55){
      this.height=groundOffset;this.initial=false;this.velocity=0;this.roll=frame.roll;this.pitch=frame.pitch;
    }
    this.velocity+=((groundOffset-this.height)*t.stiff-this.velocity*damping)*dt;
    this.height=clamp(this.height+this.velocity*dt,groundOffset-t.travel,groundOffset+t.travel);
    this.pitch=mix(this.pitch,frame.pitch-(motion?accel*.0035:0),response);
    this.roll=mix(this.roll,frame.roll+(motion?lat*.0046:0)+bodyFlex*.072+rev*.011*Math.sin(hang*42),response);
    const bounce=clamp(this.height-groundOffset,-.098,.098);
    const dip=motion&&this.nod>0?Math.sin(this.nod*TAU)*Math.sin(this.nod*PI):0;
    this.nod=Math.max(0,this.nod-dt*1.06);this.settling=dip!==0;
    body.position.y=t.sprung+bounce+.011*rev-.025*dip;
    body.rotation.set(this.pitch+.039*dip,rev*.003,this.roll,'YXZ');
    this.blob.rotation.set(-PI/2+frame.pitch,0,frame.roll,'ZXY');
    const sn=Math.sin(root.rotation.y),cs=Math.cos(root.rotation.y);
    for(const {x,z,pivot,spin,shade,sign,i} of hubs){
      const ground=moving?terrain(s.x+x*cs+z*sn,s.z-x*sn+z*cs)-groundOffset:(i===0&&sign>0?bodyFlex*.174:0);
      pivot.position.y=t.radius+ground;
      pivot.rotation.y=(sign<0?PI:0)+(i===0?(moving?-(s.angle||0):-.132):0);
      spin.rotation.x=sign*(this.travel/t.radius);
      shade.position.y=ground+.032;shade.rotation.set(-PI/2+frame.pitch,0,frame.roll,'ZXY');
    }
    if(moving||this.wasMoving||this.lastFlex!==bodyFlex)this.syncWheels?.();
    this.wasMoving=moving;this.lastFlex=bodyFlex;
    this.gate.rotation.x=mix(this.gate.rotation.x,this.gateOpen?-PI*.5:0,motion?response:1);
    this.dials?.(s,rev,hang,interior);
    this.wipe?.(hang,moving&&root.parent?.userData?.wet,motion);
    this.rev=Math.max(0,this.rev-dt*1.44);
    m.lamp.emissiveIntensity=this.lights?1.66:.02;
    m.brake.emissiveIntensity=moving&&(accel<-2.5||s.braking)?2.5:this.lights?.39:.093;
    this.scatter?.(this.lights,m.brake.emissiveIntensity,s?[.074,.232,.672,1][root.parent?.userData?.hour??1]:0);
    m.reverse.emissiveIntensity=moving&&s.speed<-.06?2:0;
    m.red.color.set(m.brake.emissiveIntensity>1?0xffbbb1:0xe23f25);
  }
  lookFromCab(camera,angle=0,pitch=0){
    this.body.updateWorldMatrix(true,false);
    const eye=new T.Vector3(...this.g.eye);
    const phone=clamp((.98-camera.aspect)/.56);
    eye.z=mix(eye.z,Math.max(eye.z,Math.min(this.g.cabFront-.745,this.g.roofFront-.364)),phone);
    eye.y-=phone*.017;
    camera.position.copy(eye);this.body.localToWorld(camera.position);
    const point=eye.add(new T.Vector3(Math.sin(angle),pitch-.079-phone*.044,Math.cos(angle)).multiplyScalar(15));
    this.body.localToWorld(point);camera.lookAt(point);
  }
  destroy(){dispose(this.root)}
}
