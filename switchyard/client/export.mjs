import * as T from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {Truck} from './art/truck.mjs';
import {cleanBuild,validBuild,specOf} from '../shared/catalog.mjs';

// All project textures are standard sRGB canvases. WebKit attaches a
// redundant ICC chunk to every PNG. glTF assigns color space by material
// slot and the glTF validator flags that chunk. Preserve each original
// sample, IDAT, dimensions and chunk checksum.
async function textureBlob(blob){
  if(blob.type!=='image/png')return blob;
  const bytes=await blob.arrayBuffer(),v=new DataView(bytes);
  if(v.byteLength<20||v.getUint32(0)!==0x89504e47)return blob;
  const chunks=[bytes.slice(0,8)];
  let modified=false;
  for(let at=8;at<v.byteLength;){
    if(at+12>v.byteLength)return blob;
    const end=at+v.getUint32(at)+12;
    if(end>v.byteLength)return blob;
    const type=v.getUint32(at+4);
    if(type===0x69434350||type===0x73424954)modified=true; // iCCP, sBIT
    else chunks.push(bytes.slice(at,end));
    at=end;
  }
  return modified?new Blob(chunks,{type:blob.type}):blob;
}
function standardTextures(writer){
  const original=writer.processBufferViewImage.bind(writer);
  writer.processBufferViewImage=async blob=>original(await textureBlob(blob));
  return {name:'SwitchyardTexturePacking'};
}
// The editable copy is built from the chosen parts. It never contains room
// members, driver identity, a captured scene, a camera or the workshop.
export async function exportTruck(value){
  if(!validBuild(value))throw Error('Invalid setup');
  const build=cleanBuild(value),spec=specOf(build);
  const truck=new Truck(build,2,{instance:false}),root=truck.root;
  try{
    root.name=spec.brand+' '+spec.model;
    root.userData={build,model:spec.id,scale:'metres',up:'+Y',forward:'+Z',version:1};
    for(const o of root.children)if(o.isMesh)o.visible=false; // contact patches
    for(const [j,h] of truck.hubs.entries()){
      const name='axle_'+(h.i+1)+(h.sign>0?'_left':'_right')+'_'+(j+1);
      h.pivot.name='knuckle_'+name;h.spin.name='wheel_'+name;h.brake.name='caliper_'+name;
      h.pivot.rotation.y=h.sign<0?Math.PI:0;h.spin.rotation.x=0;
    }
    truck.gate.name='Tailgate';
    const animations=[];
    if(build.bed!==1){
      const track=new T.QuaternionKeyframeTrack('Tailgate.quaternion',[0,.17,.43,.78,1.02,1.13],
        [0,.058,.33,.743,.976,1].flatMap(t=>new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),-Math.PI*t*.5).toArray()));
      animations.push(new T.AnimationClip('Open tailgate',-1,[track]));
    }
    const cleaned=new Set();
    root.traverseVisible(o=>{
      if(!o.isMesh||cleaned.has(o.geometry))return;
      cleaned.add(o.geometry);
      const geo=o.geometry,n=geo.attributes.normal;
      const unit=new T.Vector3();
      for(let i=0;i<n.count;i++){
        unit.fromBufferAttribute(n,i);
        if(!Number.isFinite(unit.lengthSq()))throw Error('Invalid normal');
        if(unit.lengthSq()<1e-9)unit.set(0,1,0);
        unit.normalize();n.setXYZ(i,unit.x,unit.y,unit.z);
      }
      if(!o.material.map)geo.deleteAttribute('uv');
      if(!o.material.vertexColors)geo.deleteAttribute('color');
    });
    root.updateMatrixWorld(true);
    const exporter=new GLTFExporter();
    exporter.register(standardTextures);
    return await exporter.parseAsync(root,{binary:true,animations,trs:true,onlyVisible:true});
  }finally{truck.destroy()}
}
