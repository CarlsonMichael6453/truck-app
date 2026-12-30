import * as T from 'three';
import {Kit} from './kit.mjs';

// Shared rear camera for the center mirror and two cropped side views.
// It uses the scene's actual interpolated crew, road and weather. No second
// shadow pass, readback or extra full-size screen texture is needed.
const W=320,H=96;
const point=new T.Vector3(),view=new T.Vector4(),clip=new T.Vector4();
function screens(truck,material){
  const {g,build:b}=truck;
  const kit=new Kit('Mirror glass');
  const panels=[];
  function glass(x,y,z,w,h,angle,u0,u1){
    const cs=Math.cos(angle),sn=Math.sin(angle);
    panels.push(new T.Vector3(x,y,z));
    kit.patch(material,1,1,(u,v)=>[
      x+(u-.5)*w*cs,y+(v-.5)*h,z-(u-.5)*w*sn,1,u0+u*(u1-u0),v
    ],true);
  }
  glass(.005,g.top-.164,g.cabFront-.464,.242,.075,-.21,.055,.945);
  const h=b.mirrors===1?.205:b.mirrors===2?.096:.134;
  const span=.178/(h*.77)*H/W;
  for(const d of [-1,1]){
    const x=d*(g.half+(b.mirrors===1?.294:.189));
    const start=d===1?1-span:0;
    glass(x,g.sw+.188,g.cabFront-.2505,.178,h*.748,d*.109,start,start+span);
  }
  const group=kit.finish(null,{cast:false,receive:false});
  group.matrixAutoUpdate=false;
  return {group,panels};
}
export class RearView {
  constructor(){
    this.rear=new T.PerspectiveCamera(32,W/H,.12,1700);
    const map=this.texture=new T.FramebufferTexture(W,H);
    map.minFilter=map.magFilter=T.LinearFilter;
    // The default framebuffer already contains a display-referred image.
    // Keep its encoding on copy and suppress another tone conversion.
    this.material=new T.MeshBasicMaterial({map,side:T.DoubleSide,toneMapped:false,fog:false});
    this.material.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <colorspace_fragment>',
        'gl_FragColor.rgb *= vec3(.884, .944, .963);');
    };
    this.last=-1e6;
  }
  update(world,renderer,camera,truck,now,active){
    const {scene,tier}=world;
    const canvas=renderer.domElement;
    if(this.glass)this.glass.group.visible=false;
    if(!active||!tier||canvas.width<W||canvas.height<H)return;
    if(this.subject!==truck.root.uuid){
      if(this.glass){
        this.glass.group.removeFromParent();
        for(const o of this.glass.group.children)o.geometry.dispose();
      }
      this.glass=screens(truck,this.material);this.subject=truck.root.uuid;
      scene.add(this.glass.group);this.last=-1e6;
    }
    const {group,panels}=this.glass;
    truck.body.updateWorldMatrix(true,false);camera.updateMatrixWorld(true);
    group.matrix.copy(truck.body.matrixWorld);group.matrixWorldNeedsUpdate=true;
    // Most portrait cockpit views do not see any mirror. Skip the pass.
    if(!panels.some(v=>{
      point.copy(v).applyMatrix4(group.matrix).project(camera);
      return point.z<1&&point.z>0&&Math.abs(point.x)<1.3&&Math.abs(point.y)<1.16;
    }))return;
    if(now-this.last>=(tier===2?39:76)){
      this.last=now;
      const rear=this.rear;
      rear.position.set(0,truck.g.sw+.48,truck.g.rear+.173).applyMatrix4(group.matrix);
      point.set(0,truck.g.sw-1.376,truck.g.rear-14).applyMatrix4(group.matrix);
      rear.lookAt(point);
      const shadows=renderer.shadowMap,auto=shadows.autoUpdate,pending=shadows.needsUpdate;
      const scissor=renderer.getScissorTest();
      renderer.getViewport(view);renderer.getScissor(clip);
      truck.root.visible=false;
      try{
        shadows.autoUpdate=false;shadows.needsUpdate=false;
        renderer.setViewport(0,0,W,H);renderer.setScissor(0,0,W,H);renderer.setScissorTest(true);
        world.sky.update(rear,world.playTime);
        renderer.render(scene,rear);renderer.copyFramebufferToTexture(this.texture);
      }finally{
        truck.root.visible=true;
        world.sky.update(camera,world.playTime);
        renderer.setViewport(view);renderer.setScissor(clip);renderer.setScissorTest(scissor);
        shadows.autoUpdate=auto;shadows.needsUpdate=pending;
      }
    }
    group.visible=true;
  }
}
