// Build-time catalog photographs taken directly from the procedural assets.
import * as T from 'three';
import {Truck} from '../client/art/truck.mjs';
import {lightRig} from '../client/art/light.mjs';
import {factory,fleet} from '../shared/catalog.mjs';
async function start(){
  await Promise.all([document.fonts.load('48px Anton'),document.fonts.load('20px Figtree')]);
  const canvas=document.createElement('canvas');
  const gl=new T.WebGLRenderer({canvas,antialias:true,alpha:true,preserveDrawingBuffer:true});
  gl.outputColorSpace=T.SRGBColorSpace;gl.toneMapping=T.ACESFilmicToneMapping;gl.toneMappingExposure=1.222;
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.01,40);
  lightRig(scene,gl,true,0);
  window.renderCard=(kind,index)=>{
    const stock=kind==='fleet';
    const b=stock?factory(fleet[index].id):{...factory(),wheel:index,rim:0,diameter:22,tire:0};
    const model=new Truck(b,2,{instance:false});
    scene.add(model.root);model.pose(1/60);
    model.blob.visible=false;
    for(const h of model.hubs)h.shade.visible=false;
    model.root.updateMatrixWorld(true);
    const g=model.g,mid=(g.front+g.rear)*.5;
    const w=stock?276:126,h=stock?140:126;
    gl.setSize(w,h,false);
    let span;
    if(stock){
      camera.position.set(-8.1,3.061,mid+5.082);
      camera.lookAt(0,(g.top+g.t.sprung)*.487,mid);
      camera.updateMatrixWorld();
      const bounds=new T.Box3(),p=new T.Vector3();
      model.root.traverseVisible(o=>{
        if(!o.geometry)return;
        const attr=o.geometry.attributes.position;
        for(let j=0;j<attr.count;j++){
          bounds.expandByPoint(p.fromBufferAttribute(attr,j).applyMatrix4(o.matrixWorld).applyMatrix4(camera.matrixWorldInverse));
        }
      });
      const center=bounds.getCenter(new T.Vector3());
      camera.translateX(center.x);camera.translateY(center.y);
      const size=bounds.getSize(new T.Vector3());
      span=Math.max(size.x*.523,size.y*.532*w/h);
    }else{
      model.body.visible=false;
      const focus=model.hubs.find(q=>q.i===0&&q.sign>0);
      for(const a of model.hubs)a.pivot.visible=focus===a;
      focus.pivot.rotation.y=0;
      const p=focus.pivot.position;
      camera.position.copy(p);camera.position.x+=3.294;camera.position.z+=.392;camera.position.y+=.129;
      camera.lookAt(p);
      span=g.t.radius*1.074;
    }
    Object.assign(camera,{left:-span,right:span,top:span*h/w,bottom:-span*h/w});
    camera.updateProjectionMatrix();gl.render(scene,camera);
    const url=canvas.toDataURL('image/webp',.926);
    model.destroy();
    return url;
  };
}
start();
