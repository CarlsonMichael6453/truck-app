import * as T from 'three';

// Static scenery is generated once and sliced at triangle boundaries. Each
// chunk shares vertex buffers with its neighbors. No seams, no streaming IO.
export function coastTiles(scene){
  const chunks=[];
  const meshes=[];
  scene.traverse(obj=>{
    if(!obj.isMesh||obj.isInstancedMesh||!obj.geometry.index||obj.geometry.index.count<12000||obj.material.transparent)return;
    if(obj.name==='Coastal foothills'||obj.name.startsWith('Breakwater')||obj.name.startsWith('Continuous road'))meshes.push(obj);
  });
  const point=new T.Vector3();
  for(const source of meshes){
    const geo=source.geometry,index=geo.index.array,position=geo.attributes.position;
    const terrain=source.name==='Coastal foothills';
    const size=terrain?160:source.name.startsWith('Breakwater')?139:242;
    const tiles=new Map();
    const at=(i,component)=>(component.getX(index[i])+component.getX(index[i+1])+component.getX(index[i+2]))/3;
    for(let i=0;i<index.length;i+=3){
      const x=at(i,position);
      const z=(position.getZ(index[i])+position.getZ(index[i+1])+position.getZ(index[i+2]))/3;
      const key=512*Math.floor((z+64)/size)+Math.floor((x+43)/size);
      if(!tiles.has(key))tiles.set(key,{indices:[],box:new T.Box3()});
      const bucket=tiles.get(key);
      for(let j=0;j<3;j++){
        const v=index[i+j];bucket.indices.push(v);
        bucket.box.expandByPoint(point.fromBufferAttribute(position,v));
      }
    }
    if(tiles.size<2)continue;
    for(const [key,{indices,box}] of tiles){
      const chunk=new T.BufferGeometry();
      for(const [k,a] of Object.entries(geo.attributes))chunk.setAttribute(k,a);
      chunk.setIndex(indices);
      chunk.boundingBox=box;
      chunk.boundingSphere=box.getBoundingSphere(new T.Sphere());
      const mesh=new T.Mesh(chunk,source.material);
      mesh.name=source.name+' · '+key;mesh.castShadow=source.castShadow;mesh.receiveShadow=source.receiveShadow;
      mesh.matrixAutoUpdate=false;source.parent.add(mesh);
      chunks.push({mesh,box,terrain});
    }
    source.removeFromParent();
  }
  return (camera,tier)=>{
    const x=camera.position.x,z=camera.position.z;
    const far=scene.fog?.far??600;
    for(const q of chunks){
      const a=q.box;
      const dx=Math.max(0,a.min.x-x,x-a.max.x),dz=Math.max(0,a.min.z-z,z-a.max.z);
      const limit=far+(q.terrain?88:12);
      q.mesh.visible=dx*dx+dz*dz<limit*limit;
      // Nearby pier roofs and walls shade the ground without adding a
      // world-sized shadow pass for buildings across the bay.
      if(q.mesh.name.startsWith('Breakwater'))q.mesh.castShadow=tier>0&&dx*dx+dz*dz<1800;
    }
  };
}
