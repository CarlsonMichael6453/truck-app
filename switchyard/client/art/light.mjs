import * as T from 'three';
import {PI,TAU,xyz} from './kit.mjs';
import {clamp,mix,smooth} from '../../shared/roads.mjs';
// Analytical HDR reflection environment. White roof strips, open doors, sky
// and dark flags give lacquer and machined edges readable highlights.
export function surround(renderer,studio=true,night=false){
  const w=512,h=256,data=new Uint16Array(w*h*4);
  const half=T.DataUtils.toHalfFloat;
  for(let j=0;j<h;j++){
    const e=(j/(h-1)-.5)*PI,y=Math.sin(e),cs=Math.cos(e);
    for(let i=0;i<w;i++){
      const a=(i/w-.5)*TAU,x=cs*Math.cos(a),z=cs*Math.sin(a);
      let r=.118,g=.121,b=.143;
      if(studio){
        const stripe=Math.abs((a/PI*8)%1);
        const wall=.14+.28*smooth(-.47,.6,y)+(Math.cos(a*11)*.11+.1)*smooth(-.52,.09,y);
        r=wall*.84;g=wall*.99;b=wall*1.17;
        if(y>.018&&y<.42&&stripe>.08&&stripe<.91){
          let value=x<-.35?2.18:.64;
          if(z<-.73)value=1.63;
          r+=value*.99;g+=value;b+=value*1.089;
        }
        if(y>.025&&y<.28&&z>.8){r+=1.72;g+=1.04;b+=.53}
        if(y>.41&&y<.66){r+=.76;g+=.89;b+=1.05}
        if(y>.62){
          const xw=x/y,zw=z/y;
          const panel=Math.abs(xw)>.33&&Math.abs(xw)<.53&&Math.abs(zw)<1.12||
            Math.abs(zw)>.76&&Math.abs(zw)<.91&&Math.abs(xw)<.72;
          if(panel){r+=7.2;g+=7.01;b+=6.48}
          if(Math.abs(xw)<.27&&Math.abs(zw)<.72){r+=.37;g+=.43;b+=.66}
        }
        if(z<-.48&&x>0&&y>-.08&&y<.112){r+=2.65;g+=.75;b+=.25}
        if(y<-.18){const floor=.126+.07*Math.sin(z*22+x*11);r=floor;g=floor*.98;b=floor*.94}
      }else{
        const slope=.055+.16*Math.abs(Math.sin(a*4)+Math.cos(a*2))+.027*Math.sin(a*31);
        if(y>slope){
          const t=Math.sqrt(clamp(y));
          r=mix(3.4,.44,t);g=mix(2.3,.875,t);b=mix(1.63,1.43,t);
          const sun=Math.pow(Math.max(0,x*-.82+y*.36+z*.44),85)*28;
          r+=sun;g+=sun*.78;b+=sun*.49;
        }else if(y>-.04){r=.153;g=.192;b=.164}
        else{r=.206;g=.184;b=.168}
        if(night){r*=.11;g*=.16;b*=.33;if(y>.017&&y<.062&&Math.abs(Math.sin(a*13))>.87){r+=3;g+=1.65;b+=.63}}
      }
      const p=(j*w+i)*4;data[p]=half(r);data[p+1]=half(g);data[p+2]=half(b);data[p+3]=half(1);
    }
  }
  const map=new T.DataTexture(data,w,h,T.RGBAFormat,T.HalfFloatType);
  map.mapping=T.EquirectangularReflectionMapping;map.needsUpdate=true;
  const pm=new T.PMREMGenerator(renderer);
  const result=pm.fromEquirectangular(map);map.dispose();pm.dispose();return result;
}
export function lightRig(scene,renderer,studio,quality){
  const env=surround(renderer,studio);
  scene.environment=env.texture;scene.environmentIntensity=studio?.67:.66;
  const sky=new T.HemisphereLight(0xeaf5ff,0xe5c8a5,studio?.93:1.22);
  const sun=new T.DirectionalLight(0xffebcd,studio?2.15:2.1);
  const rim=new T.DirectionalLight(0xb4daff,studio?1.48:.58);
  scene.add(sky,sun,sun.target,rim,rim.target);
  sun.position.set(4.9,8,5.65);rim.position.set(-5,3,-4);
  const span=studio?5.92:26;
  Object.assign(sun.shadow.camera,{left:-span,right:span,top:span,bottom:-span,near:.1,far:studio?36:148});
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias=studio?.016:.047;sun.shadow.bias=studio?-.00018:-.00025;
  sun.shadow.radius=2.4;
  function preset(tier){
    sun.castShadow=tier>0;
    const size=tier===2?2048:1024;
    if(sun.shadow.mapSize.x!==size){
      sun.shadow.mapSize.set(size,size);
      sun.shadow.map?.dispose();sun.shadow.map=null;
    }
    sun.shadow.needsUpdate=true;
  }
  preset(quality);
  let evening;
  return {sun,sky,rim,preset,setNight(enabled){
    if(enabled)evening??=surround(renderer,false,true);
    scene.environment=enabled?evening.texture:env.texture;
  },dispose(){env.dispose();evening?.dispose();sun.shadow.dispose()}};
}
export function rendererFor(canvas){
  const renderer=new T.WebGLRenderer({canvas,alpha:false,antialias:true,powerPreference:'high-performance',preserveDrawingBuffer:false});
  renderer.setPixelRatio(1);renderer.outputColorSpace=T.SRGBColorSpace;
  renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.03;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
  return renderer;
}
