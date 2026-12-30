import * as T from 'three';
import {PI,TAU,Kit,std,basic,canvasTexture,xyz} from './kit.mjs';
import {random,clamp,mix} from '../../shared/roads.mjs';
function noiseMap(){
  const rng=random(4422),w=256,a=new Uint8Array(w*w);
  for(let i=0;i<w*w;i++)a[i]=Math.floor(rng()*256);
  const tex=new T.DataTexture(a,w,w,T.RedFormat);
  tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipMapLinearFilter;tex.generateMipmaps=true;
  tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.needsUpdate=true;return tex;
}
export function grain(seed,base,style='floor'){
  const rng=random(seed),size=512;
  const tex=canvasTexture(size,size,(c,w,h)=>{
    c.fillStyle=base;c.fillRect(0,0,w,h);
    const px=c.getImageData(0,0,w,h);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const t=(y*w+x)*4,coarse=Math.sin(x*.06136+Math.cos(y*.03682)*2)*Math.cos(y*.02454)*4+Math.sin((x+y)*.02454)*3;
      const speckle=(rng()-.5)*(style==='floor'?26:style==='road'?39:41);
      for(let j=0;j<3;j++)px.data[t+j]+=coarse+speckle;
    }
    c.putImageData(px,0,0);c.globalAlpha=.065;
    for(let i=0;i<110;i++){
      const x=rng()*w,y=rng()*h,size=4+rng()*60;
      const g=c.createRadialGradient(x,y,0,x,y,size);
      const color=i%3?'24,20,20':'224,213,184';
      g.addColorStop(0,'rgba('+color+',.62)');g.addColorStop(1,'rgba('+color+',0)');
      c.fillStyle=g;c.fillRect(x-size,y-size,size*2,size*2);
    }
    c.globalAlpha=.14;c.fillStyle='#141419';
    if(style==='road'){
      for(const x of [.162,.337,.653,.845]){
        const xx=x*w;const g=c.createLinearGradient(xx-36,0,xx+36,0);
        g.addColorStop(0,'rgba(6,9,11,0)');g.addColorStop(.5,'rgba(6,9,11,.86)');g.addColorStop(1,'rgba(6,9,11,0)');
        c.fillStyle=g;c.fillRect(xx-36,0,72,h);
      }
    }
    if(style==='floor'){
      c.globalAlpha=.5;c.fillRect(0,0,w,2);c.fillRect(0,0,2,h);
      c.fillStyle='#b5bfc2';c.globalAlpha=.16;c.fillRect(2,2,w,1);c.fillRect(2,2,1,h);
      for(let j=0;j<110;j++){
        c.fillStyle=j%3===0?'#22272e':'#b2ae93';
        c.fillRect(rng()*w,rng()*h,rng()*14,.67);
      }
    }
  });
  tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.anisotropy=8;return tex;
}
export const times=[
  {top:0x509eda,mid:0xfff2d5,low:0xffd89e,sea:0x237e94,sun:0xfff2cd,pos:[-.64,.68,.46],strength:2.45,ambient:1.41,fog:0xc8d7d8,far:548},
  {top:0x396aa2,mid:0xff9f59,low:0xff5c37,sea:0x28758a,sun:0xffca85,pos:[-.78,.245,.585],strength:2.93,ambient:1.11,fog:0xf7bd91,far:523},
  {top:0x263968,mid:0xcf8192,low:0xff9861,sea:0x284065,sun:0xffb280,pos:[-.82,.086,.545],strength:1.67,ambient:.86,fog:0x977d92,far:450},
  {top:0x0f1533,mid:0x32446c,low:0x625278,sea:0x122a49,sun:0xb5d4ff,pos:[-.35,.62,.695],strength:.87,ambient:.58,fog:0x213253,far:360}
];
const vertex=`
varying vec3 vWorld;
void main(){
  vec4 pos=modelMatrix*vec4(position,1.0);vWorld=pos.xyz;
  gl_Position=projectionMatrix*viewMatrix*pos;
}`;
const uniforms=`
uniform vec3 sunDir, sunColor, topColor, horizon, lowColor, seaColor;
uniform float clockTime, cloud, night;
uniform sampler2D noiseTex;
varying vec3 vWorld;
float noise2(vec2 p){return texture2D(noiseTex,p).r;}
float fbm(vec2 p){
  return noise2(p)*.51+noise2(p*2.12)*.261+noise2(p*4.19)*.143+noise2(p*8.36)*.086;
}`;
const skyFragment=uniforms+`
void main(){
  vec3 d=normalize(vWorld-cameraPosition);
  float y=max(0.,d.y);
  float a=clamp(dot(d,sunDir),0.,1.);
  vec3 col=mix(horizon,topColor,smoothstep(.012,.62,pow(y,.74)));
  col=mix(lowColor,col,smoothstep(-.085,.09,d.y));
  vec2 plane=d.xz/(y+.063);
  vec2 uv=plane*vec2(.021,.037)+vec2(clockTime*.000021,0.);
  float c=fbm(uv);
  float mask=smoothstep(.553-cloud*.14,.716,c)*smoothstep(.011,.108,y);
  vec3 cloudColor=mix(mix(horizon,vec3(.98),.51),mix(topColor,vec3(.064),.33),cloud);
  col=mix(col,cloudColor*(.78+.44*fbm(uv-vec2(.0012,0.))),mask*(.69-night*.55));
  col+=sunColor*(pow(a,12.)*.198+pow(a,156.)*.51+pow(a,1506.)*.96)*(1.-cloud*.58);
  col+=sunColor*smoothstep(.99944,.99962,a)*(1.-cloud*.78)*4.4;
  vec2 star=vec2(atan(d.x,d.z),asin(clamp(d.y,-1.,1.)))*163.;
  float s=step(.991,noise2((floor(star)+.5)/256.))*(1.-smoothstep(.006,.19,length(fract(star)-.5)));
  col+=vec3(s)*smoothstep(.05,.35,y)*night*(1.-cloud);
  col=mix(col,mix(vec3(.27,.355,.41),vec3(.024,.043,.094),night),cloud*.562);
  gl_FragColor=vec4(col,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const seaFragment=uniforms+`
void main(){
  // Two opposing swells and three ripple scales. Use long wavelengths at
  // grazing angles, where a fine normal map loses contrast in its mip chain.
  vec2 p=vWorld.xz;
  float dist=length(cameraPosition-vWorld);
  float t=clockTime;
  vec2 a=p*vec2(.00079,.00265)+t*vec2(.00021,.00061);
  vec2 b=p.yx*vec2(.00179,.00056)-t*vec2(.00065,.00023);
  float low=noise2(a)*.58+noise2(b)*.42;
  float wave=noise2(a*3.41+b*.24)*.52+noise2(b*4.66-a*.69)*.48;
  float ripples=noise2(a*9.7+vec2(0.,t*.0027));
  float ripple2=noise2(b*5.41-vec2(t*.0027,0.));
  float chop=(.076+.087*cloud);
  vec3 eye=normalize(cameraPosition-vWorld);
  vec3 n=normalize(vec3((low-.5)*.33+chop*(ripples-.5),1.,
        (wave-.5)*.37+chop*(ripple2-.5)));
  float fres=pow(max(0.,1.-abs(dot(n,eye))),3.);
  vec3 env=reflect(-eye,n);
  float shine=max(0.,dot(sunDir,env));
  vec3 sky=mix(horizon,topColor,smoothstep(-.02,.491,env.y));
  vec3 reflection=mix(seaColor,sky,.32+.46*smoothstep(-.064,.293,env.y));
  vec3 water=seaColor*(.44+low*.43+wave*.51);
  water=mix(water,reflection,(.14+.483*fres)*(1.-.31*cloud));
  water+=sunColor*(.33*pow(shine,20.)+.85*pow(shine,97.)+2.67*pow(shine,427.))*(1.-cloud*.936);
  float fleck=smoothstep(.759,.951,wave*.414+ripples*.586);
  water+=vec3(.162,.22,.264)*fleck*(1.-night*.835);
  // Distant windows and warm light lanes where the ferry channel faces town.
  float coast=smoothstep(-.15,.92,eye.x)*(1.-smoothstep(-196.,-26.,p.x));
  float refZ=p.y+env.z*(-228.-p.x)/min(-.1,env.x);
  float band=pow(max(0.,noise2(vec2(refZ*.0011, .552))),6.);
  water+=vec3(1.,.53,.22)*band*night*coast*(1.-cloud*.35);
  vec3 haze=mix(horizon,mix(vec3(.274,.37,.42),vec3(.053,.082,.147),night),cloud*.58);
  water=mix(water,haze,smoothstep(182.,617.,dist)*.591);
  gl_FragColor=vec4(water,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
export function coast(scene,{seed=777,radius=600,base=-1.35,water=true}={}){
  const values={sunDir:xyz(),sunColor:new T.Color(),topColor:new T.Color(),horizon:new T.Color(),lowColor:new T.Color(),seaColor:new T.Color(),clockTime:0,cloud:0,night:0,noiseTex:noiseMap()};
  const params=Object.fromEntries(Object.entries(values).map(([k,value])=>[k,{value}]));
  const sky=new T.Mesh(new T.SphereGeometry(radius*1.58,44,22),new T.ShaderMaterial({uniforms:params,vertexShader:vertex,fragmentShader:skyFragment,side:T.BackSide,depthWrite:false}));
  sky.name='Sky • cloud bands';sky.renderOrder=-9;sky.frustumCulled=false;scene.add(sky);
  let sea;
  if(water){
    sea=new T.Mesh(new T.PlaneGeometry(radius*2.48,radius*2.48),new T.ShaderMaterial({uniforms:params,vertexShader:vertex,fragmentShader:seaFragment}));
    sea.rotation.x=-PI/2;sea.position.y=base;sea.name='Salt water';scene.add(sea);
  }
  // Three ribbons with independent crest, ridges and gullies. Most of the
  // silhouette comes from a small number of long ridgelines. The lower
  // tree line uses a much finer edge. Bake the color into one draw call.
  const rng=random(seed),range=new Kit('Distant headlands'),silhouette=basic(0xffffff,{side:T.DoubleSide,fog:false});
  const stone=new T.Color(),pine=new T.Color(),sunlit=new T.Color();
  for(let layer=0;layer<3;layer++){
    const r=radius*[1.113,.928,.745][layer],n=[420,434,832][layer],rows=layer===2?3:5;
    const crest=[],phase=layer*2.918+rng()*.632;
    for(let i=0;i<n;i++){
      const a=i*TAU/n;
      const saddle=.63+.31*Math.sin(a*4+phase)+.19*Math.cos(7*a+phase);
      const spine=.64*Math.sin((11+layer)*a+phase-.38*Math.cos(7*a))+
        .31*Math.sin(21*a+phase)+.22*Math.sin(37*a+.7*phase)+.12*Math.cos(66*a+phase);
      const peak=(.117*saddle+.042*spine+.041)*[1.079,.733,.39][layer];
      const f=layer===2?rng()*.011:rng()*.0065;
      crest.push({h:Math.max(.019,peak)+f,rd:.976+.022*Math.sin(9*a+phase)+.009*spine,f});
    }
    const batch=range.batch(silhouette),start=batch.c.length;
    range.patch(silhouette,n,rows,(u,v,i,j)=>{
      i=i%n;
      const a=i*TAU/n,p=crest[i];
      const scour=.5+.31*Math.sin(a*68+phase+v*4)+.19*Math.cos(a*129+v*2);
      const pt=clampedRamp(v);
      const rd=r*(p.rd-(1-v)*(.106+scour*.043));
      const yaw=a+.016*(1-v)*Math.sin(19*a+phase);
      const height=j?mix(.003,p.h,pt)-scour*.014*Math.sin(PI*v):-.104;
      return [rd*Math.sin(yaw),r*height,rd*Math.cos(yaw)];
    });
    const draw=range.batch(silhouette);
    for(let j=0;j<=rows;j++)for(let i=0;i<=n;i++){
      const p=crest[i%n],next=crest[(i+1)%n],prev=crest[(i-1+n)%n],a=i*TAU/n;
      const v=j/rows;
      const slope=clamp(.5+(next.h-prev.h)*14+.18*Math.sin(a*41+v*2));
      const rim=.5+.5*Math.cos(a+1.18);
      const snow=layer===0?clamp((p.h*v-.176)*24+.37*rim-.56*slope):0;
      const wash=clamp(1-v*1.23);
      stone.set([0xbcb2b1,0x898498,0x546470][layer]);
      pine.set(0x63818a);
      sunlit.set(layer===2?0xa8a79d:0xffddb7);
      const facing=.53*rim+slope*.47;
      stone.lerp(pine,layer===2?.19:.07).lerp(sunlit,.05+facing*[.298,.234,.13][layer]);
      stone.multiplyScalar(1.011-.37*slope+.046*Math.sin(a*84+v*7));
      stone.lerp(pine.set(0xf4f4f0),snow*.84);
      stone.lerp(pine.set(0xe2e4eb),Math.min(.876,wash*[.648,.74,.756][layer]+[.04,.063,.104][layer]));
      if(layer===2&&j===rows)stone.multiplyScalar(.78+p.f*7);
      const offset=start+(j*(n+1)+i)*3;
      stone.toArray(draw.c,offset);
    }
  }
  function clampedRamp(v){return v===0?0:(v**1.274-.04)/.96}
  const hills=range.finish(scene,{cast:false,receive:false});
  function change(hour,weather){
    const f=times[hour],cloud=[0,.53,1][weather];
    values.sunDir.set(...f.pos).normalize();values.sunColor.set(f.sun).multiplyScalar(hour===3?.29:1.14);
    values.topColor.set(f.top);values.horizon.set(f.mid);values.lowColor.set(f.low);
    values.seaColor.set(f.sea);params.cloud.value=cloud;params.night.value=hour===3?1:0;
    silhouette.color.set(f.fog).lerp(new T.Color(hour===3?0x293d66:0xc8d3da),cloud*.51).multiplyScalar(hour===3?1.096:1.32);
  }
  function update(camera,clock){
    params.clockTime.value=clock;
    sky.position.copy(camera.position);
    hills.position.set(camera.position.x*.948,-base-4,camera.position.z*.948);
    if(sea){sea.position.x=camera.position.x;sea.position.z=camera.position.z}
  }
  change(1,0);
  return {change,update,noise:values.noiseTex,sky,sea,hills};
}
export function crane(k,x,y,z,scale,mat,cable,tint=0xd55a29){
  const v=(a,b,c)=>[x+a*scale,y+b*scale,z+c*scale];
  const pole=(a,b,r=.13)=>k.rod(mat,v(...a),v(...b),r*scale,6,tint);
  for(const s of [-1,1]){
    for(const dir of [-1,1])pole([s*2,0,dir*2],[s*.69,10,dir*.69],.21);
    pole([s*.69,10,-.69],[s*.69,15,.69],.15);
    pole([s*.69,10,.69],[s*.69,15,-.69],.15);
    pole([s*1.9,1,1.9],[s*-1.44,4,1.4],.105);
  }
  k.box(mat,...v(0,9.8,0),scale*3.1,scale*.57,scale*3.1,0,undefined,tint);
  k.box(cable,...v(0,10.77,.84),scale*1.7,scale*1.39,scale*1.56);
  for(const j of [0,1])pole([0,11.2+j,-4],[0,14+j,11],.153);
  for(let j=0;j<13;j++){
    const a=-4+15*j/13,h=11.2+2.8*j/13;
    pole([0,h+j%2,a],[0,h+.22+(j+1)%2,a+15/13],.075);
  }
  k.rod(cable,v(0,15,0),v(0,14.8,10),.039*scale,5);
  k.rod(cable,v(0,14,10),v(0,7.8,10),.045*scale,5);
  k.box(mat,...v(0,7.65,10),scale*.38,scale*.43,scale*.34,0,undefined,tint);
  k.box(mat,...v(0,11.4,-3.63),scale*2.6,scale*1.9,scale*2.6,0,undefined,tint);
}
