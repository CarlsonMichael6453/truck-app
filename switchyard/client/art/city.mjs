import * as T from 'three';
import {Kit,PI,canvasTexture} from './kit.mjs';
import {clamp,random} from '../../shared/roads.mjs';

// Two maps shared by the entire skyline. Windows are painted into a facade,
// so a four-pixel window at the end of the bay never fights the wall for depth.
function blockMap(night){
  const seed=random(326);
  const t=canvasTexture(256,256,(c,w,h)=>{
    c.fillStyle=night?'#000':'#f2f2eb';c.fillRect(0,0,w,h);
    for(let j=0;j<16;j++)for(let i=0;i<16;i++){
      const a=i*16,b=j*16,chance=seed(),g=seed();
      if(!night){
        c.fillStyle='#b0a997';c.fillRect(a,b,16,2);
        c.fillStyle='#2f3a4c';c.fillRect(a+1,b+2,14,11);
        c.fillStyle=g<.31?'#94afbb':g<.65?'#577885':'#415063';c.fillRect(a+2,b+3,12,8);
        c.fillStyle='#bdb9aa';c.fillRect(a+7,b+2,1,11);
        c.fillStyle='#708392';c.fillRect(a+2,b+11,12,1);
      }else if(chance<.394){
        c.fillStyle=chance<.056?'#94cdeb':chance<.218?'#ffa24e':'#ffdd98';
        c.fillRect(a+2,b+3,5,8);c.fillRect(a+8,b+3,6,g<.28?4:8);
      }
    }
  });
  t.wrapS=t.wrapT=T.RepeatWrapping;return t;
}
export function cityscape(scene){
  const k=new Kit('East ferry landing'),rng=random(179);
  const uniforms={
    uDay:{value:blockMap(false)},uNight:{value:blockMap(true)},uHaze:{value:new T.Color()},
    uLight:{value:new T.Color()},uDusk:{value:0},uFog:{value:0}
  };
  const mat=new T.ShaderMaterial({uniforms,vertexColors:true,side:T.DoubleSide,
    vertexShader:`
      varying vec2 vPane;
      varying vec3 vPaint;
      varying float vDist;
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);
        vDist=length(cameraPosition.xz-p.xz);
        p.y-=smoothstep(429.,516.,vDist)*64.;
        vPane=uv;
        vPaint=color*(.762+dot(normal,vec3(.18,.21,.10)));
        gl_Position=projectionMatrix*viewMatrix*p;
      }
    `,
    fragmentShader:`
      uniform sampler2D uDay,uNight;
      uniform vec3 uLight,uHaze;
      uniform float uDusk,uFog;
      varying vec2 vPane;
      varying vec3 vPaint;
      varying float vDist;
      void main(){
        vec3 wall=vPaint*uLight;
        if(vPane.x>1.05){
          wall*=texture2D(uDay,vPane).rgb;
          wall+=texture2D(uNight,vPane).rgb*uDusk*1.43;
        }
        float haze=clamp(.193+.685*smoothstep(156.,493.,vDist)+.34*uFog,0.,.891);
        gl_FragColor=vec4(mix(wall,uHaze,haze),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `});
  const slate=0x354b58,sand=0xc9b083,quay=0x80725f;
  const glass=[0x597d87,0x70888e,0x718392,0x9a948b,0x976b51,0x618092,0x826e5c];
  const solid=(x,y,z,w,h,d,tint)=>k.box(mat,x,y,z,w,h,d,0,undefined,tint);
  function block(x,z,w,d,floors,base,tint){
    const h=floors*3.025;
    const wall=(cx,cz,sx,sz)=>{
      const count=Math.round(Math.hypot(sx,sz)/2.49);
      const a=2+Math.floor(rng()*16)/16,b=Math.floor(rng()*16)/16;
      k.patch(mat,1,1,(u,v)=>[cx+(u-.5)*sx,base+h*v,cz+(u-.5)*sz,.694+.306*v,a+u*count/16,b+v*floors/16],false,tint);
    };
    for(const dir of [-1,1]){
      wall(x+dir*w*.5,z,0,-dir*d);
      wall(x,z+dir*d*.5,dir*w,0);
    }
    const roof=base+h;
    solid(x,roof,z,w+.51,.528,d+.66,slate);
    if(floors>4){
      solid(x,roof+.734,z,w*.653,1.108,d*.669,quay);
      for(const dir of [-1,1])solid(x+w*.51,base+h*.5,z+dir*d*.446,.49,h,.437,sand);
      for(let j=3;j<floors-1;j+=4)solid(x,base+j*3.025,z,w+.417,.56,d+.843,slate);
    }
    return roof;
  }
  for(let lane=0;lane<3;lane++){
    let z=-137-lane*7;
    while(z<291){
      const w=11+rng()*5,d=10+rng()*11,x=-216-lane*23-rng()*4;
      const peak=Math.exp(-((z-39)**2)/5137)+.81*Math.exp(-((z-162)**2)/2264);
      const floors=lane===0?1+Math.floor(rng()*3):Math.floor((2+rng()*5+peak*rng()*10)*(lane===2?1.05:.85));
      const tint=glass[Math.floor(rng()*glass.length)];
      const roof=block(x,z,w,d,floors,.239,tint);
      if(floors>=8){
        const top=block(x-.511,z+.222,w*.732,d*.748,2,roof,tint);
        solid(x,top+1.297,z,w*.48,2.292,d*.394,slate);
        if(rng()>.51){
          k.cyl(mat,x,top+6.381,z,.253,8.326,5,undefined,slate);
          solid(x,top+10.527,z,.62,.69,.62,0xd63d2e);
        }
      }else if(lane===0){
        // Front row of stepped brick boathouses and pitched metal roofs.
        const rise=2.141+rng()*.864;
        for(const dir of [-1,1]){
          const xx=x+dir*(w*.5+.349);
          k.quad(mat,[xx,roof,z-d*.511],[xx,roof,z+d*.511],[x,roof+rise,z+d*.511],[x,roof+rise,z-d*.511],dir>0?0x8e5743:slate);
          k.quad(mat,[x-w*.51,roof,z+dir*d*.5],[x+w*.51,roof,z+dir*d*.5],[x,roof+rise,z+dir*d*.5],[x,roof+rise,z+dir*d*.5],quay);
        }
        solid(x+w*.5+.517,3.186,z,2.671,.461,d*.932,0x994929);
        solid(x+w*.5+.066,1.487,z,1.04,2.878,4.883,slate);
      }
      z+=d+3+rng()*7.01;
    }
  }
  solid(-241,-1.147,75,83,2.791,459,quay);
  solid(-199.5,-.436,75,1.044,1.821,459,slate);
  for(let t=0;t<63;t++){
    const z=-152+7.194*t;
    solid(-198.881,-.748,z,.736,3.528,.761,slate);
    if(t%2===0){
      k.cyl(mat,-202,1.504,z,.284,2.729,4,undefined,0x554936);
      const canopy=new T.IcosahedronGeometry(1);
      k.geom(canopy,mat,[-202,3.534,z],[0,rng()*PI,.423],[2.816,2.624+rng()*1.459,2.476],t%8===0?0xad833a:0x3e654e);canopy.dispose();
    }
    if(t%9===0){
      solid(-189,-.427,z,22.974,1.017,6.931,quay);
      for(let n=0;n<5;n++)solid(-179-n*4,-.457,z-3.551,.618,2.873,.608,slate);
    }
  }
  const town=k.finish(scene,{cast:false,receive:false});
  return (hour,x)=>{
    town.visible=x<339;
    if(!town.visible)return;
    uniforms.uHaze.value.copy(scene.fog.color).multiplyScalar(.76);
    uniforms.uLight.value.set([0xfff6d8,0xffce93,0xe9a298,0x7593c7][hour]).multiplyScalar([1.066,.837,.553,.42][hour]);
    uniforms.uDusk.value=[0,.043,.65,1][hour];
    uniforms.uFog.value=clamp((388-scene.fog.far)/232);
  };
}
