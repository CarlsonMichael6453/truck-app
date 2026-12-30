import * as T from 'three';
import {Cruise} from '../client/art/cruise.mjs';
import {vehicle} from '../shared/drive.mjs';
import {pointsOfInterest} from '../shared/roads.mjs';
import {Workshop} from '../client/art/workshop.mjs';
import {Truck} from '../client/art/truck.mjs';
import {metrics} from '../client/art/kit.mjs';
import {rendererFor,lightRig} from '../client/art/light.mjs';
import {factory,fleet} from '../shared/catalog.mjs';
async function init(){
  await Promise.all([document.fonts.load('48px Anton'),document.fonts.load('24px Figtree')]);
  const renderer=rendererFor(document.querySelector('canvas'));renderer.setSize(1120,680);
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(32,1120/680,.027,180);
  scene.background=new T.Color('#61727a');
  lightRig(scene,renderer,true,2);
  const ground=new T.Mesh(new T.PlaneGeometry(80,80),new T.MeshStandardMaterial({color:0x5d6365,roughness:.58}));ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;scene.add(ground);
  let truck,shop,world;
  window.stage=async token=>{
    const [id,view='front',detail='2',variant='0']=token.split('-');
    const data=factory(fleet[Number(id)].id);
    if(variant==='1')Object.assign(data,{body:1,paint:'#388c8e',lift:4,bed:3,decal:1,lamps:2,bumper:2,tire:2});
    const t0=performance.now();
    truck?.destroy();
    truck=new Truck(data,Number(detail));scene.add(truck.root);const t1=performance.now();
    const g=truck.g;
    const yaw=({front:.92,rear:2.27,side:1.57,nose:.15,bed:2.99,top:1,inspect:.91,cab:1})[view];
    const d=(g.front-g.rear)*1.53;
    cam.position.set(Math.sin(yaw)*d,view==='bed'?5.6:view==='side'?1.47:3.1,Math.cos(yaw)*d);
    cam.lookAt(0,1,(g.front+g.rear)*.5);
    if(view==='cab')truck.lookFromCab(cam);
    if(view==='inspect'){cam.position.set(2.48,.84,g.axles[0]+1.35);cam.lookAt(g.half-.05,.61,g.axles[0])}
    cam.fov=view==='cab'?77:32;cam.updateProjectionMatrix();
    if(view.startsWith('road')){
      world??=new Cruise(renderer,2);while(!world.ready)world.prepare();
      const i=Number(view.slice(4)||0);
      const p=pointsOfInterest[i]??pointsOfInterest[0];
      world.setTier(Number(detail));world.reset();
      world.scene.add(truck.root);
      const pose={...vehicle(),x:p.x,z:p.z,yaw:p.heading};
      if(i===6)Object.assign(pose,{x:100,z:162,yaw:Math.PI/2});
      if(i===7)Object.assign(pose,{x:0,z:56,yaw:Math.PI});
      if(i===8)Object.assign(pose,{x:590,z:92,yaw:Math.PI/2});
      if(i===9)Object.assign(pose,{x:0,z:-9,yaw:-Math.PI/2});
      if(i===10)Object.assign(pose,{x:99,z:-75,yaw:Math.PI});
      if(i===11)Object.assign(pose,{x:234,z:189,yaw:0});
      if(i===12)Object.assign(pose,{x:678,z:224,yaw:.66});
      truck.pose(1/60,pose);cam.far=1800;
      world.update(cam,truck,pose,.016,1,{time:Number(variant[0]),weather:Number(variant[1]||0),camera:Number(variant[2]||0)});
      renderer.render(world.scene,cam);
      world.mirrors.update(world,renderer,cam,truck,performance.now(),variant[2]==='2');
      renderer.render(world.scene,cam);
    }else if(view.startsWith('shop')){
      shop??=new Workshop(renderer,2);
      shop.setTier(Number(detail));
      shop.view(Number(view.slice(4)||0));shop.scene.add(truck.root);shop.snap=true;
      const portrait=variant==='p';
      renderer.setSize(portrait?666:1120,680);cam.aspect=(portrait?666:1120)/680;cam.far=800;
      shop.update(cam,truck,1/60,4);
      renderer.render(shop.scene,cam);
    }else renderer.render(scene,cam);
    await new Promise(requestAnimationFrame);
    const invalid=[];
    truck.root.traverse(o=>{
      for(const [name,attr] of Object.entries(o.geometry?.attributes??{}))if(!attr.array.every(Number.isFinite))invalid.push(o.name+' / '+name);
    });
    if(invalid.length)throw Error(invalid.join(','));
    return {ms:Math.round(t1-t0),...metrics(truck.root),callsDrawn:renderer.info.render.calls,trisDrawn:renderer.info.render.triangles};
  };
}
init();
