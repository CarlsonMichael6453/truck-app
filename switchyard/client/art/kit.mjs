// Small indexed mesh builder. Geometry is batched by material when a model is
// finished. A grille with dozens of individual bars still takes one draw.
import * as T from 'three';
export const PI=Math.PI,TAU=Math.PI*2;
export const xyz=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const X=xyz(1,0,0),Y=xyz(0,1,0);
export const RX=[0,PI/2,0],AX=[0,0,-PI/2],AZ=[PI/2,0,0],FLOOR=[-PI/2,0,0];
export const group=(name,parent)=>{const o=new T.Group();o.name=name;parent?.add(o);return o};
export const std=(color,roughness=.55,metalness=0,extra={})=>new T.MeshStandardMaterial({color,roughness,metalness,vertexColors:true,...extra});
export const basic=(color,extra={})=>new T.MeshBasicMaterial({color,vertexColors:true,...extra});
export const colorHex=(color,scale)=>'#'+new T.Color(color).multiplyScalar(scale).getHexString();
export function paintMaterial(b,mat=new T.MeshPhysicalMaterial({vertexColors:true,side:T.DoubleSide,iridescenceIOR:1.45,iridescenceThicknessRange:[145,480]})){
  const finishes=[[.22,.25,.88,.13],[.25,.62,.82,.16],[.45,.38,.24,.38],[.79,.04,0,.64],[.24,.45,.9,.11],[.13,.93,.68,.11]];
  const [roughness,metalness,clearcoat,clearcoatRoughness]=finishes[b.finish];
  mat.color.set(b.paint);
  if(b.finish===5)mat.color.lerp(new T.Color('#eeeeee'),.35);
  // PhysicalMaterial setters invalidate the program only when a shader
  // feature changes. Ordinary color previews only touch uniform values.
  return Object.assign(mat,{roughness,metalness,clearcoat,clearcoatRoughness,
    iridescence:b.finish===4?.85:0,envMapIntensity:b.finish===5?1.3:1.08});
}
export function canvasTexture(w,h,draw,linear=false){
  const c=document.createElement('canvas');c.width=w;c.height=h;
  const ctx=c.getContext('2d');draw(ctx,w,h);
  const tex=new T.CanvasTexture(c);tex.colorSpace=linear?T.NoColorSpace:T.SRGBColorSpace;
  tex.anisotropy=4;return tex;
}
export function lettering(text,{fg='#fff3d5',bg=null,face='Anton',weight='',ratio=4,size=512,tracking=1,round=0,draw=null}={}){
  const h=Math.round(size/ratio);
  const tex=canvasTexture(size,h,(c,w,h)=>{
    if(bg){c.fillStyle=bg;c.beginPath();c.roundRect(0,0,w,h,round);c.fill()}
    c.textAlign='center';c.textBaseline='middle';c.fillStyle=fg;
    const height=h*.77;
    c.font=weight+' '+height+'px "'+face+'",sans-serif';c.letterSpacing=tracking+'px';
    const met=c.measureText(text);
    c.fillText(text,w/2,h/2+(met.actualBoundingBoxAscent-met.actualBoundingBoxDescent)/2,w*.94);
    if(draw)draw(c,w,h);
  });
  return tex;
}
export function signMat(text,opts={},glow=false){
  const map=lettering(text,opts);
  return glow?basic(0xffffff,{map,alphaTest:.35,side:T.DoubleSide}):std(0xffffff,.52,.05,{map,alphaTest:.35,side:T.DoubleSide});
}
export function gradientTexture(strength=.75,square=2){
  return canvasTexture(128,128,(c,w,h)=>{
    const data=c.createImageData(w,h),px=data.data;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const r=(Math.abs(x/64-1)**square+Math.abs(y/64-1)**square)**(1/square),j=4*(y*w+x);
      px[j]=px[j+1]=px[j+2]=255;px[j+3]=Math.round(255*strength*Math.max(0,1-r*r)**2);
    }
    c.putImageData(data,0,0);
  });
}
export function shadowBlob(parent,w,d,y=.018,strength=.73,shape=3){
  const m=basic(0x090c13,{map:gradientTexture(strength,shape),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetUnits:-3,polygonOffsetFactor:-1});
  const mesh=new T.Mesh(new T.PlaneGeometry(w,d),m);mesh.rotation.x=-PI/2;mesh.position.y=y;mesh.renderOrder=1;
  parent.add(mesh);return mesh;
}
const primitives=new Map();
function shared(key,create){if(!primitives.has(key))primitives.set(key,create());return primitives.get(key)}
const plane=new T.PlaneGeometry(1,1),cube=new T.BoxGeometry(1,1,1);
const zero=[0,0,0],one=[1,1,1],white=0xffffff;
const col=new T.Color(),point=xyz(),normal=xyz(),quat=new T.Quaternion(),euler=new T.Euler(),m4=new T.Matrix4(),m3=new T.Matrix3();
const setRotation=rot=>rot?.isQuaternion?rot:quat.setFromEuler(euler.set(...(rot||zero)));
export class Kit{
  constructor(name='Assembly'){this.name=name;this.batches=new Map()}
  batch(mat){
    if(!this.batches.has(mat))this.batches.set(mat,{p:[],n:[],uv:[],c:[],i:[]});
    return this.batches.get(mat);
  }
  geom(geo,mat,pos=zero,rot=zero,scale=one,tint=white){
    const a=this.batch(mat),offset=a.p.length/3;
    const {position:p,normal:n,uv}=geo.attributes;
    m4.compose(point.fromArray(pos),setRotation(rot),normal.fromArray(scale));m3.getNormalMatrix(m4);col.set(tint);
    for(let k=0;k<p.count;k++){
      point.fromBufferAttribute(p,k).applyMatrix4(m4);normal.fromBufferAttribute(n,k).applyMatrix3(m3).normalize();
      a.p.push(point.x,point.y,point.z);a.n.push(normal.x,normal.y,normal.z);
      a.uv.push(uv?.getX(k)??0,uv?.getY(k)??0);a.c.push(col.r,col.g,col.b);
    }
    if(geo.index){const ix=geo.index.array;for(let k=0;k<ix.length;k++)a.i.push(offset+ix[k])}
    else for(let k=0;k<p.count;k++)a.i.push(offset+k);
    return this;
  }
  box(mat,x,y,z,w,h,d,bevel=0,rot=zero,tint=white){
    if(!bevel)return this.geom(cube,mat,[x,y,z],rot,[w,h,d],tint);
    const r=Math.min(bevel,Math.min(w,h,d)*.48),half=[w*.5,h*.5,d*.5];
    const a=this.batch(mat);col.set(tint);
    const q=setRotation(rot);
    // Three segments per box face. Rounded corner normals stay smooth,
    // but large flat panels retain straight reflections.
    for(let axis=0;axis<3;axis++)for(const side of [-1,1]){
      const u=(axis+1)%3,v=(axis+2)%3,o=a.p.length/3;
      const ax=[half[u],half[v]];
      for(let j=0;j<4;j++)for(let i=0;i<4;i++){
        const du=i===0?-ax[0]:i===1?r-ax[0]:i===2?ax[0]-r:ax[0];
        const dv=j===0?-ax[1]:j===1?r-ax[1]:j===2?ax[1]-r:ax[1];
        point.setComponent(axis,side*(half[axis]-r));point.setComponent(u,Math.max(r-ax[0],Math.min(du,ax[0]-r)));point.setComponent(v,Math.max(r-ax[1],Math.min(dv,ax[1]-r)));
        normal.setComponent(axis,side);normal.setComponent(u,i===0?-1:i===3?1:0);normal.setComponent(v,j===0?-1:j===3?1:0);
        normal.normalize();point.addScaledVector(normal,r);point.applyQuaternion(q);normal.applyQuaternion(q);
        a.p.push(point.x+x,point.y+y,point.z+z);a.n.push(normal.x,normal.y,normal.z);
        a.uv.push(.5+.5*du/ax[0],.5+.5*dv/ax[1]);a.c.push(col.r,col.g,col.b);
        if(i&&j){
          const k=o+j*4+i;
          if(side>0)a.i.push(k-5,k-4,k,k-5,k,k-1);else a.i.push(k-5,k,k-4,k-5,k-1,k);
        }
      }
    }
    return this;
  }
  plane(mat,x,y,z,w,h,rot=zero,tint=white){return this.geom(plane,mat,[x,y,z],rot,[w,h,1],tint)}
  cyl(mat,x,y,z,r,h,n=16,rot=zero,tint=white,top=1){
    const geo=shared('c'+n+','+top,()=>new T.CylinderGeometry(top,1,1,n,1));
    return this.geom(geo,mat,[x,y,z],rot,[r,h,r],tint);
  }
  sphere(mat,x,y,z,rx,ry=rx,rz=rx,n=12,tint=white){
    const geo=shared('s'+n,()=>new T.SphereGeometry(1,n,Math.ceil(n*.65)));
    return this.geom(geo,mat,[x,y,z],zero,[rx,ry,rz],tint);
  }
  ring(mat,x,y,z,r,tube,n=32,rot=RX,tint=white,radial=6){
    const ratio=Number((tube/r).toFixed(4));
    const g=shared('r'+n+','+ratio+','+radial,()=>new T.TorusGeometry(1,ratio,radial,n));
    return this.geom(g,mat,[x,y,z],rot,[r,r,r],tint);
  }
  rod(mat,p1,p2,r,n=8,tint=white,top=1){
    const dir=xyz(...p2).sub(xyz(...p1)),len=dir.length();if(len<.00001)return this;
    const q=new T.Quaternion().setFromUnitVectors(Y,dir.normalize());
    return this.cyl(mat,(p1[0]+p2[0])/2,(p1[1]+p2[1])/2,(p1[2]+p2[2])/2,r,len,n,q,tint,top);
  }
  line(mat,points,r,n=6,tint=white){
    for(let j=1;j<points.length;j++)this.rod(mat,points[j-1],points[j],r,n,tint);return this;
  }
  // Smooth parametric panel. The callback returns [x,y,z,optional shade].
  patch(mat,cols,rows,fn,flip=false,tint=white){
    const a=this.batch(mat),o=a.p.length/3,base=a.i.length;
    col.set(tint);
    for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
      const p=fn(i/cols,j/rows,i,j),shade=p[3]??1;
      a.p.push(p[0],p[1],p[2]);a.n.push(0,0,0);a.uv.push(p[4]??i/cols,p[5]??j/rows);
      a.c.push(col.r*shade,col.g*shade,col.b*shade);
      if(i&&j){
        const k=o+j*(cols+1)+i,L=k-cols-2;
        if(!flip)a.i.push(L,L+1,k,L,k,k-1);else a.i.push(L,k,L+1,L,k-1,k);
      }
    }
    const edge=xyz(),other=xyz(),origin=xyz();
    for(let k=base;k<a.i.length;k+=3){
      const i=a.i[k]*3,j=a.i[k+1]*3,l=a.i[k+2]*3;
      origin.fromArray(a.p,i);edge.fromArray(a.p,j).sub(origin);other.fromArray(a.p,l).sub(origin);
      edge.cross(other).normalize();
      for(const v of [i,j,l]){a.n[v]+=edge.x;a.n[v+1]+=edge.y;a.n[v+2]+=edge.z}
    }
    for(let k=o*3;k<a.n.length;k+=3)normal.fromArray(a.n,k).normalize().toArray(a.n,k);
    return this;
  }
  quad(mat,a,b,c,d,tint=white){return this.patch(mat,1,1,(u,v)=>v?(u?c:d):(u?b:a),false,tint)}
  finish(parent,{cast=true,receive=true}={}){
    const g=group(this.name,parent);
    for(const [mat,b] of this.batches){
      if(!b.p.length)continue;
      const geo=new T.BufferGeometry();
      for(const [name,k,size] of [['position','p',3],['normal','n',3],['color','c',3],['uv','uv',2]])geo.setAttribute(name,new T.Float32BufferAttribute(b[k],size));
      geo.setIndex(b.i);
      const obj=new T.Mesh(geo,mat);obj.name=this.name+' / '+(mat.name||mat.type);
      obj.castShadow=cast&&!mat.transparent&&!mat.isMeshBasicMaterial;obj.receiveShadow=receive&&!mat.isMeshBasicMaterial;
      if(mat.transparent)obj.renderOrder=2;
      g.add(obj);
    }
    this.batches.clear();
    return g;
  }
}
export function dispose(root){
  if(!root)return;
  const geos=new Set(),materials=new Set(),maps=new Set();
  root.traverse(o=>{
    if(o.geometry)geos.add(o.geometry);
    if(o.isInstancedMesh)o.dispose();
    if(o.material)for(const m of [].concat(o.material))if(!m.userData.persistent)materials.add(m);
  });
  for(const m of materials){
    for(const t of [m.map,m.bumpMap,m.normalMap,m.alphaMap,m.emissiveMap,m.roughnessMap,m.metalnessMap])if(t&&!t.userData.persistent)maps.add(t);
    m.dispose();
  }
  for(const g of geos)g.dispose();for(const t of maps)t.dispose();root.removeFromParent();
}
export function metrics(root){
  let calls=0,tris=0;
  root.traverse(o=>{if(o.isMesh){calls++;tris+=(o.geometry.index?.count??o.geometry.attributes.position.count)*(o.isInstancedMesh?o.count:1)/3}});
  return {calls,tris:Math.round(tris)};
}
