import {clamp,terrain,inPlaza} from '../../shared/roads.mjs';

// Static 2D broad phase over the actual paving triangles. Matching the
// renderer's diagonals matters on the bridge, rutted shoulders and inclines.
// The authority only needs the 2D track and uses no rendering state.
export function contactProbe(groundAt,...batches){
  const cells=new Map(),key=(x,z)=>x+1024*z,index=x=>Math.floor(x/7);
  for(const {p,i} of batches)for(let j=0;j<i.length;j+=3){
    const a=i[j]*3,b=i[j+1]*3,c=i[j+2]*3;
    const x=p[a],y=p[a+1],z=p[a+2];
    const ux=p[b]-x,uz=p[b+2]-z,vx=p[c]-x,vz=p[c+2]-z;
    const det=ux*vz-uz*vx;
    if(Math.abs(det)<1e-8)continue;
    const triangle={x,z,y,ax:vz/det,az:-vx/det,bx:-uz/det,bz:ux/det,uy:p[b+1]-y,vy:p[c+1]-y};
    const west=index(Math.min(x,p[b],p[c])),east=index(Math.max(x,p[b],p[c]));
    const north=index(Math.min(z,p[b+2],p[c+2])),south=index(Math.max(z,p[b+2],p[c+2]));
    for(let u=west;u<=east;u++)for(let v=north;v<=south;v++){
      const id=key(u,v);
      if(!cells.has(id))cells.set(id,[]);
      cells.get(id).push(triangle);
    }
  }
  return function height(x,z){
    if(inPlaza(x,z))return .041;
    let y=groundAt(x,z);
    const triangles=cells.get(key(index(x),index(z)));
    if(triangles)for(const t of triangles){
      const dx=x-t.x,dz=z-t.z,u=dx*t.ax+dz*t.az;
      if(u<-.00001||u>1.00001)continue;
      const v=dx*t.bx+dz*t.bz;
      if(v>=-.00001&&u+v<=1.00001)y=Math.max(y,t.y+t.uy*u+t.vy*v);
    }
    // Do not let a tire hanging over a quay pull the truck into the water.
    const h=terrain(x,z);
    return clamp(y,h-.435,h+.327);
  };
}
