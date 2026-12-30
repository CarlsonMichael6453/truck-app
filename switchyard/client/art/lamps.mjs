import * as T from 'three';
import {ground} from '../../shared/roads.mjs';

// A small ground-space light pass inside each existing road material.
// Projecting into the ribbon preserves the contour of the bridge deck
// and avoids a transparent decal hovering above a grade.
export function roadLights(road){
  const state={
    syEye:{value:new T.Vector4()},syColor:{value:new T.Color()},
    syPower:{value:new T.Vector4()},syDimensions:{value:new T.Vector2()}
  };
  const source=`
    varying vec3 syRoad;
    uniform vec4 syEye, syPower;
    uniform vec2 syDimensions;
    uniform vec3 syColor;
    float sq(float n){return n*n;}
    vec3 syWash(vec3 albedo){
      vec2 p=syRoad.xz;
      vec2 delta=p-syEye.xy;
      float front=dot(delta,syEye.zw);
      float lateral=abs(dot(delta,vec2(syEye.w,-syEye.z)));
      float beam=front-syDimensions.x;
      float spread=1.+.26*max(beam,0.);
      float footprint=exp(-sq((lateral-.74-.034*beam)/spread));
      float taper=smoothstep(-.11,.87,beam)*(1.-smoothstep(3.,27.,beam));
      float core=exp(-sq((lateral-.71)/.309)-sq((beam-.72)/1.97));
      float wet=syPower.y;
      vec3 paint=mix(vec3(1.),albedo,0.903);
      vec3 result=paint*syColor*syPower.x*footprint*taper*(1.168+core*wet);
      float back=syDimensions.y-front;
      float stop=exp(-sq((lateral-.879)/(.475+wet*.22))-sq((back-.45)/(1.16+wet*1.34)));
      result+=syPower.z*stop*vec3(.173,.008,.0032)*smoothstep(-.85,.1,back);
      float dusk=syPower.w;
      if(p.x>69.&&p.x<187.&&abs(p.y-162.)<8.2){
        float ramp=smoothstep(69.,78.,p.x)*(1.-smoothstep(178.,187.,p.x));
        float along=mod(p.x-73.,10.)-5.;
        float side=abs(p.y-162.);
        float pool=exp(-sq(along/4.21)-sq((side-4.63)/3.11));
        float rays=exp(-sq((side-5.58)/.35)-sq(along/4.57));
        float center=exp(-sq(along/4.2)-sq(side/2.14));
        result+=ramp*dusk*paint*(vec3(.67,.374,.139)*(pool+wet*rays*.77)+vec3(.16,.21,.34)*center);
      }
      if(wet>.01){
        float graze=1.-clamp(normalize(cameraPosition-syRoad).y,0.,1.);
        vec2 ripple=p*.23;
        float oily=.55+.17*sin(ripple.x*4.+cos(ripple.y*6.))+.21*sin(ripple.y*3.+sin(ripple.x*8.));
        result+=wet*vec3(.041,.069,.138)*oily*pow(graze,3.);
      }
      return result;
    }
  `;
  for(const mat of [road.pavement,road.lot,road.gravel]){
    mat.onBeforeCompile=shader=>{
      Object.assign(shader.uniforms,state);
      shader.vertexShader='varying vec3 syRoad;\n'+shader.vertexShader.replace('#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nsyRoad=(modelMatrix*vec4(transformed,1.)).xyz;');
      shader.fragmentShader=source+shader.fragmentShader.replace('#include <opaque_fragment>',
        'outgoingLight+=syWash(diffuseColor.rgb);\n#include <opaque_fragment>');
    };
    mat.customProgramCacheKey=()=>'sy-road-v2';
  }
  return (truck,s,time,weather,color)=>{
    const dusk=time===3?1:time===2?.638:weather===2?.21:0;
    state.syEye.value.set(s.x,s.z,Math.sin(s.yaw),Math.cos(s.yaw));
    state.syDimensions.value.set(truck.g.front,truck.g.rear);
    state.syColor.value.set(color);
    state.syPower.value.set(truck.lights?dusk:0,weather===2?1:0,(.35+dusk)*truck.m.brake.emissiveIntensity*.73,dusk);
  };
}

// One billboard batch for every actual harbor lamp. Size is in metres.
// Soft falloff is analytical, so it works even on the battery preset.
function glints(scene,points,name){
  const indices=[],xyz=[],sizes=[],colors=[],uv=[];
  const color=new T.Color();
  for(const [i,[x,y,z,size=2.93,tint=0xffc878,energy=.41]] of points.entries()){
    const j=i*4;
    for(const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
      xyz.push(x,y,z);sizes.push(size);uv.push(a,b);
      color.set(tint).multiplyScalar(energy);
      colors.push(color.r,color.g,color.b);
    }
    indices.push(j,j+1,j+2,j,j+2,j+3);
  }
  const geo=new T.BufferGeometry();
  for(const [key,data,dim] of [['position',xyz,3],['extent',sizes,1],['ink',colors,3],['uv',uv,2]])geo.setAttribute(key,new T.Float32BufferAttribute(data,dim));
  geo.setIndex(indices);
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{gain:{value:1}},
    vertexShader:`
      attribute float extent;
      attribute vec3 ink;
      uniform float gain;
      varying vec2 st;
      varying vec3 power;
      void main(){
        st=uv;
        vec4 pos=modelViewMatrix*vec4(position,1.);
        float alpha=smoothstep(.32,2.,-pos.z)*(1.-smoothstep(77.,169.,-pos.z));
        pos.xy+=uv*.5*extent;
        pos.z+=min(.156,extent*.121);
        power=ink*alpha*gain;
        gl_Position=projectionMatrix*pos;
      }`,
    fragmentShader:`
      varying vec2 st;
      varying vec3 power;
      void main(){
        float d=dot(st,st);
        if(d>1.)discard;
        float glow=exp(-d*5.8)*.51+exp(-d*36.)*.67+exp(-d*415.)*1.63;
        glow+=exp(-abs(st.y)*64.-abs(st.x)*4.5)*.286;
        gl_FragColor=vec4(power*glow,1.);
      }`
  });
  const o=new T.Mesh(geo,material);o.name=name;o.renderOrder=3;scene.add(o);return o;
}
export function harborLights(scene,points){
  for(const sign of [-1,1]){
    for(let j=0;j<=26;j++)points.push([sign*17,5.764-.949*Math.abs(Math.sin(Math.PI*j/13)),j*1.971-18,1.317,0xffcc81,.42]);
    for(let k=1;k<26;k++){
      const x=63+5*k,z=162+sign*7.46,h=19.2*Math.sin((x-63)*Math.PI/130)**.824+.76;
      points.push([x,h+.49,z,1.945,0xff9459,.43]);
      if(k%2===1&&k>=3&&k<=23)points.push([x,ground(x,162)+5.648,z-sign*1.814,4.59,0xffce85,.622]);
      if(k%2===0)points.push([x,ground(x,162)+.958,z-sign*.255,.964,0xff7f32,.43]);
    }
    points.push([sign*6.92,6.99,42,2.51,0xffad61,.78]);
  }
  points.push([264,ground(264,218)+23.056,218,16,0xffd281,1.6]);
  const mesh=glints(scene,points,'Harbor and bridge lanterns');
  return (hour,tier)=>{
    mesh.visible=hour>0;
    mesh.material.uniforms.gain.value=[0,.23,.793,1][hour]*(tier===0?.78:1);
  };
}
export function vehicleLights(body,g,color){
  const points=[];
  for(const sign of [-1,1]){
    points.push([sign*g.half*.724,g.shoulder(g.front)-.169,g.front+.151,.935,color,.767]);
    points.push([sign*(g.half-.083),g.sw-.209,g.rear-.095,.773,0xff2315,.83]);
  }
  const front=glints(body,[points[0],points[2]],'Headlight scatter');
  const rear=glints(body,[points[1],points[3]],'Brake scatter');
  return (on,brake,dim)=>{
    front.visible=on&&dim>.1;rear.visible=brake>.11&&dim>.1||brake>1;
    front.material.uniforms.gain.value=dim;
    rear.material.uniforms.gain.value=brake*(.23+dim*.76);
  };
}
