import * as T from 'three';
import {Reflector} from 'three/examples/jsm/objects/Reflector.js';
import {Kit,PI,TAU,paintMaterial,RX,AX,AZ,FLOOR,canvasTexture,std,basic,signMat,gradientTexture,shadowBlob,dispose,group,xyz} from './kit.mjs';
import {mark} from './graphics.mjs';
import {coast,grain,crane} from './coast.mjs';
import {lightRig} from './light.mjs';
import {random,clamp,mix} from '../../shared/roads.mjs';
const vermilion=0xe66130,slate=0x25363d,deep=0x152029,cream=0xe9dfc5;
const noCast={cast:false,receive:false};
function wallSign(){
  const map=canvasTexture(1536,426,(c,w,h)=>{
    c.fillStyle='#17272d';c.fillRect(0,0,w,h);
    c.strokeStyle='#62685b';c.lineWidth=6;c.strokeRect(16,16,w-32,h-32);
    mark(c,203,180,235,'#ff763c');
    c.fillStyle='#f3e7d2';c.font='232px Anton';c.textBaseline='middle';
    c.fillText('SWITCHYARD',361,173,1080);
    c.fillStyle='#fc8748';c.font='bold 44px Figtree';c.letterSpacing='14px';
    c.fillText('KOIFLAME    /    TRUCK CLUB',368,345,1060);
    c.fillRect(70,334,220,8);
  });
  return basic(0xffffff,{map});
}
function platform(scene){
  const mat=std(0xffffff,.48,.35),steel=std(0x858b89,.32,.89);
  const k=new Kit('Indexed turntable');
  k.cyl(mat,0,-.098,0,4.38,.155,112,undefined,0x20272e);
  k.cyl(mat,0,-.049,0,4.16,.086,112,undefined,0x4d5357);
  const tex=grain(777,'#454f57');tex.repeat.set(2.3,2.3);
  const center=std(0xffffff,.385,.28,{map:tex,bumpMap:tex,bumpScale:.005,envMapIntensity:.415});
  const disc=new T.Mesh(new T.CircleGeometry(4.08,112),center);disc.rotation.x=-PI/2;disc.position.y=.001;disc.receiveShadow=true;scene.add(disc);
  k.ring(steel,0,-.013,0,4.135,.042,112,FLOOR);
  k.ring(mat,0,-.021,0,4.32,.027,112,FLOOR,0x89918f);
  k.ring(mat,0,.002,0,3.92,.0095,112,FLOOR,0xa9aa9c,4);
  const luminous=basic(0xff7b35);
  for(let i=0;i<104;i++){
    const a=TAU*i/104,r=4.227;
    k.box(i%26<12?luminous:steel,Math.cos(a)*r,-.002,Math.sin(a)*r,.056,.016,.235,0,[0,-a,0]);
    if(i%4===0)k.cyl(steel,Math.cos(a)*4.052,.006,Math.sin(a)*4.052,.021,.014,6);
    if(i%26>7&&i%26<17){
      k.box(mat,Math.cos(a)*3.794,.006,Math.sin(a)*3.794,.12,.006,.029,0,[0,-a,0],cream);
    }
  }
  const emblem=signMat('PIER   /   06',{tracking:6,ratio:6.2,fg:'#e8e3cb'});
  for(let i=0;i<4;i++){
    const a=TAU*i/4+.18;
    k.plane(emblem,3.61*Math.sin(a),.009,3.61*Math.cos(a),1.006,.162,[-PI/2,a,0,'YXZ']);
  }
  k.finish(scene,{cast:false,receive:true});
}
function workshopFloor(){
  const map=canvasTexture(1024,1024,(c,w,h)=>{
    const rng=random(2108);
    c.translate(512,512);c.scale(32,32);
    const shade=c.createRadialGradient(0,0,3.9,0,0,18);
    for(const [t,col] of [[0,'#475159'],[.18,'#333c42'],[.5,'#212a30'],[1,'#10151b']])shade.addColorStop(t,col);
    c.fillStyle=shade;c.fillRect(-16,-16,32,32);
    c.globalCompositeOperation='screen';
    for(let i=-3;i<=3;i++){
      const u=i*1.59;
      const g=c.createLinearGradient(-16,0,-3,0);
      g.addColorStop(0,'#a87d57');g.addColorStop(1,'#000000');
      c.fillStyle=g;c.beginPath();c.moveTo(-15,u-1);c.lineTo(-15,u+.4);c.lineTo(-3,u+6.4);c.lineTo(-3,u+5);c.fill();
    }
    for(let j=0;j<4;j++){
      c.rotate(PI/2);
      for(const x of [-10.7,-6.3,6.5,10.72]){
        c.translate(x,12.3);c.scale(1.56,1);
        const g=c.createRadialGradient(0,0,.12,0,0,2.7);
        g.addColorStop(0,'#594633');g.addColorStop(1,'#000000');
        c.fillStyle=g;c.fillRect(-3,-3,6,6);c.scale(1/1.56,1);c.translate(-x,-12.3);
      }
    }
    c.globalCompositeOperation='source-over';
    c.fillStyle='rgba(2,4,7,.22)';
    for(let i=-6;i<=6;i++){
      c.fillRect(-16,2.66*i,32,.036);c.fillRect(2.66*i,-16,.036,32);
    }
    function shadeBox(x,z,dx,dz){
      for(let i=0;i<16;i++){
        c.fillStyle='rgba(3,7,10,.117)';
        c.fillRect(x-dx-i*.049,z-dz-i*.038,dx*2+i*.098,dz*2+i*.076);
      }
    }
    for(const d of [-1,1]){
      for(const x of [-10.7,-6.3,6.5,10.72])shadeBox(x,12.9*d,1.38,.412);
      for(const x of [8.17,12.04])for(const s of [-1,1])shadeBox(d*x,s*4.63,.41,.538);
      for(const z of [6.611,9.4])shadeBox(12.91,z*d,.52,1.45);
      shadeBox(-11.87,9.53*d,.98,1.61);shadeBox(-14,0,.28,7.23);
    }
    for(let i=0;i<19000;i++){
      c.fillStyle=i%3?'rgba(3,4,6,.15)':'rgba(238,218,187,.08)';
      c.fillRect(rng()*32-16,rng()*32-16,rng()*.17,.027);
    }
  });
  map.anisotropy=4;
  return std(0xffffff,.87,.04,{map,envMapIntensity:.22});
}
function workshop(scene){
  const k=new Kit('Pier 06 • service hall');
  const paint=std(0xffffff,.74,.048),iron=std(0x243038,.47,.43),brushed=std(0xacb0aa,.37,.79);
  const glow=basic(0xffedcf),skyLight=basic(0xc5e2eb),ember=basic(0xff7f39);
  const tint=std(0xffffff,.38,.34);
  const rng=random(205169);
  const shell=14.5,roof=8.8;
  const floorMat=workshopFloor();
  k.plane(floorMat,0,-.037,0,32,32,FLOOR);
  for(let j=0;j<4;j++){
    const a=j*PI/2;
    for(const d of [-1,1]){
      const lane=new Kit('Stall markings');
      lane.box(paint,d*1.994,-.032,-9.35,.049,.005,6.73,0,undefined,0xb7ae8b);
      for(let i=-5;i<6;i++)lane.box(paint,d*2.25,-.031,-8.87+i*.42,.361,.006,.147,0,[0,-.62,0],i%2?0xb85f28:0x232b2b);
      const mark=lane.finish(scene,noCast);mark.rotation.y=a;
    }
    const wall=new Kit('Ribbed wall '+j);
    const z=-shell,open=j===1;
    if(open){
      for(const s of [-1,1])wall.box(paint,s*10.69,3.32,z,7.82,7.1,.27,0,undefined,slate);
      wall.box(paint,0,7.6,z,30,3.42,.29,0,undefined,deep);
      for(let i=0;i<13;i++)wall.box(iron,0,5.61+i*.135,z+.154,13.5,.111,.119);
      for(const side of [-1,1]){
        wall.box(iron,side*6.907,3.06,z+.121,.39,6.18,.38);
        wall.box(tint,side*6.9,1.12,z+.337,.306,2.34,.068,0,undefined,vermilion);
        wall.box(glow,side*6.9,3.98,z+.339,.076,2.895,.055);
      }
      wall.box(ember,0,5.52,z+.267,13.66,.056,.053);
    }else wall.box(paint,0,4.282,z,29.27,9.31,.29,0,undefined,j===0?0x314047:slate);
    for(let section=-3;section<=3;section++){
      if(open&&Math.abs(section)<=1)continue;
      const cx=section*4.1;
      wall.box(paint,cx,.698,z+.176,4.134,1.478,.142,0,undefined,deep);
      wall.box(tint,cx,1.52,z+.212,4.134,.125,.114,0,undefined,vermilion);
      wall.box(tint,cx,1.714,z+.209,4.134,.032,.109,0,undefined,cream);
      for(let j=0;j<15;j++)wall.box(iron,cx-1.925+j*.267,5.06,z+.153,.032,6.8,.068);
      wall.box(iron,cx-2.008,4.33,z+.29,.159,8.635,.307);
      wall.box(iron,cx-2.008,.811,z+.311,.318,1.664,.417);
      wall.box(tint,cx-2.008,.923,z+.539,.287,1.364,.049,0,undefined,0xc68735);
      for(let i=0;i<5;i++)wall.box(iron,cx-2.008,.462+i*.235,z+.57,.306,.105,.027,0,[0,0,-.339]);
      if(!open||Math.abs(section)===3){
        wall.box(iron,cx,6.35,z+.245,3.87,2.052,.112);
        for(let col=-2;col<=2;col++)for(let row=0;row<3;row++){
          wall.plane(skyLight,cx+col*.737,5.773+row*.568,z+.313,.699,.524,undefined,row===2?0xd5ecf2:row===1?0x89a9ba:0x6b808a);
        }
      }
      wall.box(iron,cx,4.81,z+.464,4.151,.13,.37);
      if(section%2===0){
        wall.box(iron,cx,4.588,z+.775,2.984,.14,.533);
        wall.box(glow,cx,4.511,z+.943,2.821,.063,.212);
      }
    }
    for(const y of [7.74,7.95,8.16])wall.cyl(y===7.95?tint:brushed,0,y,z+.543,.076,29,8,AX,y===7.95?vermilion:0xffffff);
    if(!open){
      const number=signMat(j===0?'06':j===2?'07':'05',{fg:'#dfdcbe',ratio:1.16,size:512});
      wall.plane(number,-4.04,3.24,z+.393,2.91,2.637);
      wall.box(tint,-4.105,1.264,z+.323,3.711,.421,.12,0,undefined,vermilion);
      for(let j=-3;j<=3;j++)wall.box(iron,-4.091+j*.476,1.253,z+.39,.201,.434,.066,0,[0,0,-.37]);
      wall.box(tint,2.09,2.992,z+.31,6.804,3.013,.177,0,undefined,deep);
      for(let row=0;row<17;row++)wall.box(iron,2.09,1.667+row*.165,z+.442,6.67,.141,.045);
      for(const d of [-1,1])wall.box(tint,2.09+d*3.418,2.179,z+.469,.147,4.404,.131,0,undefined,vermilion);
    }
    const o=wall.finish(scene,noCast);o.rotation.y=a;
  }
  const sign=wallSign();
  k.plane(sign,2.09,3.116,-13.964,5.84,1.643);
  k.plane(sign,-.624,3.761,13.866,4.56,1.26,[0,PI,0]);
  const poster=signMat('SERVICE   /   06',{fg:'#ebdeba',bg:'#af4d29',tracking:4,ratio:5});
  k.plane(poster,14.187,3.06,4.312,4.22,.86,[0,-PI/2,0]);
  k.box(iron,0,roof+.104,0,29.3,.18,29.32);
  for(let i=-3;i<=3;i++){
    const z=i*4.105;
    k.box(iron,0,7.694,z,29,.31,.211);
    k.box(iron,0,8.504,z,29,.147,.199);
    for(let t=-7;t<7;t++)k.rod(iron,[t*2,7.74,z],[t*2+1,8.587,z],.069,5).rod(iron,[t*2+1,8.587,z],[t*2+2,7.74,z],.069,5);
    for(const x of [-10,-5,0,5,10]){
      const y=i%2===0?6.56:6.89;
      k.cyl(iron,x,(y+7.66)*.5,z,.028,7.66-y,6);
      k.box(iron,x,y,z,3.729,.153,.472);
      for(const d of [-1,1])k.box(glow,x,y-.09,z+d*.124,3.544,.069,.068);
    }
  }
  // Scissor lifts, drawer units, pegboards and tire racks leave space for
  // guests to display their own vehicles on the perimeter pads.
  for(const line of [-1,1]){
    const z=line*12.9;
    for(const x of [-10.7,-6.3,6.5,10.72]){
      const c=x<0?x<-9?0x374851:0x973820:x>9?0x296072:0x864028;
      k.box(tint,x,.599,z,2.72,1.19,.83,.037,undefined,c);
      k.box(iron,x,1.198,z,2.93,.115,.98);
      for(let row=0;row<6;row++){
        k.box(iron,x,.155+row*.176,z-line*.428,2.563,.04,.034);
        for(const s of [-1,1])k.box(brushed,x+.622*s,.216+row*.176,z-line*.456,.862,.027,.036);
      }
      k.box(iron,x,2.229,z+line*.482,2.771,1.852,.068);
      if(Math.abs(x)>9){
        for(let d=-1;d<=1;d++)k.ring(iron,x+d*.765,1.712,z,.298,.118,25,[0,0,0]);
        for(let d=-1;d<=1;d++)k.ring(brushed,x+d*.765,1.712,z-line*.071,.171,.024,22,[0,0,0]);
        k.box(tint,x,2.367,z,2.814,.101,.743,0,undefined,0xb3412b);
        for(let d=0;d<5;d++)k.box(tint,x-1.026+d*.496,2.694,z,.438,.551,.587,0,undefined,d%2?0x77432b:0xe0b572);
        continue;
      }
      for(let j=0;j<9;j++){
        const h=.24+rng()*.339;
        k.box(j%3===2?tint:brushed,x-1.149+j*.245,2.483-h/2,z+line*.42,.045,h,.041,0,undefined,j%3===2?vermilion:0xffffff);
        k.ring(brushed,x-1.149+j*.245,2.529,z+line*.42,.054,.011,10,[0,0,0]);
        if(j%2)k.cyl(tint,x-1.11+j*.221,1.416,z-.02,.091,.358,9,undefined,j%3?cream:vermilion);
      }
      k.box(iron,x,3.209,z+.19*line,2.824,.123,.719);
      k.box(glow,x,3.134,z-.11*line,2.596,.051,.042);
    }
    for(const xx of [8.17,12.04]){
      const p=xx*line;
      for(const s of [-1,1]){
        k.box(tint,p,1.972,4.63*s,.317,3.98,.446,.016,undefined,0x345065);
        k.box(tint,p,.712,4.63*s,.405,1.472,.5,.016,undefined,0xbd5026);
        k.box(iron,p,.127,4.63*s,.728,.255,.657);
        k.box(iron,p,.297,3.636*s,.278,.166,1.87);
        k.box(glow,p-line*.169,2.615,4.63*s,.031,1.53,.096);
      }
    }
  }
  for(const z of [-9.4,-5.53,6.611,9.84]){
    k.box(iron,12.91,.11,z,.939,.2,2.88);
    for(const y of [.26,1.37,2.48]){
      k.box(tint,12.91,y,z,.783,.091,2.792,0,undefined,vermilion);
      for(let j=-3;j<=3;j++)k.ring(iron,12.92,y+.478,z+j*.369,.301,.137,20,[0,0,0],0xaaaeb4,7);
    }
    for(const s of [-1,1])k.box(iron,12.93,1.97,z+s*1.437,.523,3.819,.136);
  }
  for(let j=0;j<11;j++){
    const x=-12.641+rng()*1.44,z=rng()*(j%2?3:-3)+(j%2?7.84:-8.18);
    k.cyl(tint,x,.527,z,.333,1.121,16,undefined,j%2?0xad4627:0x315669);
    for(const y of [.097,.357,.765,1.019])k.cyl(iron,x,y,z,.351,.026,16);
    k.cyl(tint,x,.591,z,.336,.22,16,undefined,cream);
  }
  for(const d of [-1,1])for(let j=0;j<4;j++){
    const z=d*(3.253+j*.79);
    k.cyl(tint,-13.763,.508,z,.089,1.025,10,undefined,vermilion);
    k.cyl(tint,-13.763,.799,z,.091,.132,10,undefined,cream);
  }
  k.finish(scene,{cast:false,receive:true});
  const outside=new Kit('Harbor apron');
  outside.box(paint,-19.259,-.183,0,10.81,.201,33,0,undefined,0x7d817d);
  for(const j of [-1,1])crane(outside,-29,-1,9*j,1.41,paint,iron,j>0?0x923d22:0xda6434);
  for(let j=0;j<8;j++){
    const z=-14+j*4;
    outside.cyl(iron,-23.421,.45,z,.06,1.119,6);
    outside.box(brushed,-23.421,.901,z,.075,.068,4.04);
    outside.box(brushed,-23.421,.541,z,.049,.041,4.04);
  }
  outside.finish(scene,noCast);
  // Baked pools of light on the service walls and on the apron.
  const pool=gradientTexture(.62,2),glowMat=basic(0xfecf92,{map:pool,transparent:true,opacity:.329,blending:T.AdditiveBlending,depthWrite:false});
  const pools=new Kit('Work lights');
  for(const x of [-10.742,-6.3,6.5,10.712]){
    for(const d of [-1,1])pools.plane(glowMat,x,2.36,d*12.39,3.463,2.447,[0,d>0?PI:0,0]);
  }
  pools.plane(glowMat,-9,-.019,-.01,15.6,19.3,FLOOR);
  pools.finish(scene,noCast);
}
function polished(){
  const shader={
    ...Reflector.ReflectorShader,
    fragmentShader:`uniform sampler2D tDiffuse;
    varying vec4 vUv;
    void main(){
      vec2 uv=vUv.xy/vUv.w;
      vec2 b=vec2(.003,.005);
      vec3 base=texture2D(tDiffuse,uv).rgb*.25;
      base+=texture2D(tDiffuse,uv+vec2( b.x, b.y)).rgb*.1875;
      base+=texture2D(tDiffuse,uv+vec2(-b.x, b.y)).rgb*.1875;
      base+=texture2D(tDiffuse,uv+vec2( b.x,-b.y)).rgb*.1875;
      base+=texture2D(tDiffuse,uv+vec2(-b.x,-b.y)).rgb*.1875;
      gl_FragColor=vec4(base*.69,.155);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
  };
  const surface=new Reflector(new T.CircleGeometry(4.076,94),{textureWidth:480,textureHeight:320,clipBias:.001,multisample:0,shader});
  surface.material.transparent=true;surface.material.depthWrite=false;surface.position.y=.004;
  surface.rotation.x=-Math.PI/2;surface.renderOrder=-2;
  return surface;
}
export const workshopPads=[[-6.37,0,-6.82,.36],[.53,0,-8.321,.33],[6.69,0,-6.774,-.27],[5.179,0,7.891,-2.633],[-5.841,0,7.849,2.643]];
export class Workshop{
  constructor(renderer,tier){
    this.scene=new T.Scene();this.scene.background=new T.Color('#6f8a9e');
    this.light=lightRig(this.scene,renderer,true,tier);
    this.sea=coast(this.scene,{seed:18,radius:260});
    this.scene.fog=new T.FogExp2(0x324454,.013);
    workshop(this.scene);platform(this.scene);
    this.mirror=polished();this.scene.add(this.mirror);
    this.fancy=renderer.extensions.has('EXT_color_buffer_float');
    this.setTier(tier);
    this.angle=.848;this.pitch=.186;this.zoom=1;this.focus=0;this.d=8;this.target=new T.Vector3();
    this.time=0;this.angleNow=this.angle;this.pitchNow=this.pitch;this.dragSpeed=0;
    this.auto=false;this.snap=true;
  }
  setTier(tier){this.tier=tier;this.light.preset(tier);this.mirror.visible=tier===2&&this.fancy}
  prepPaint(renderer,camera){
    if(!renderer.extensions.has('KHR_parallel_shader_compile'))return;
    // Hold the three distinct workshop paint programs across truck swaps.
    // Nothing is added to the scene or rendered during warmup.
    const group=this.samples??=new T.Group();
    if(!group.children.length){
      const geo=new T.PlaneGeometry();
      geo.setAttribute('color',new T.Float32BufferAttribute(Array(12).fill(1),3));
      for(const finish of [0,3,4]){
        const panel=new T.Mesh(geo,paintMaterial({paint:'#ffffff',finish}));
        panel.receiveShadow=true;group.add(panel);
      }
    }
    renderer.compileAsync(group,camera,this.scene).catch(()=>{});
  }
  view(id=0){
    this.focus=id;this.dragSpeed=0;this.auto=false;
    const [a,p,z]=[[.848,.186,1],[1.572,.094,1.02],[2.357,.245,1],[.825,.179,1],[2.777,.641,1],[-.066,-.352,1],[.036,.18,1]][id];
    this.angle=a;this.pitch=p;this.zoom=z;if(id===5)this.snap=true;
  }
  orbit(dx,dy){
    this.auto=false;
    const cab=this.focus===5;
    this.angle=clamp(this.angle-dx*.008,cab?-1.265:-1e6,cab?1.265:1e6);
    this.pitch=clamp(this.pitch+dy*.006,cab?-.45:.022,cab?.35:1.26);
  }
  update(camera,truck,dt,clock,motion=true){
    const g=truck.g,ratio=camera.aspect;
    if(motion&&this.auto&&this.focus!==5)this.angle+=dt*.242;
    if(motion&&Math.abs(this.dragSpeed)>.007){this.angle+=this.dragSpeed*dt;this.dragSpeed*=Math.exp(-dt*5.1)}
    const f=this.snap||!motion?1:1-Math.exp(-dt*12);
    this.angleNow+=Math.atan2(Math.sin(this.angle-this.angleNow),Math.cos(this.angle-this.angleNow))*f;
    this.pitchNow=mix(this.pitchNow,this.pitch,f);
    const yaw=this.angleNow,pitch=this.pitchNow;
    const front=Math.cos(yaw),side=Math.sin(yaw),up=Math.sin(pitch),flat=Math.cos(pitch);
    if(this.focus===5){
      camera.fov=clamp(81/Math.max(.9,ratio*.78)/this.zoom,59,97);
      truck.lookFromCab(camera,yaw,pitch);this.snap=true;
      this.mirror.visible=false;
    }else{
      this.mirror.visible=this.tier===2&&this.fancy;
      const center=(g.front+g.rear)/2+.04;
      const height=g.top+g.t.sprung+(truck.build.bed===3?.42:truck.build.lamps>=2?.32:.122);
      let target=xyz(0,height*.488,center);
      let radius=(g.front-g.rear)*.5+.225;
      const width=g.half+.17;
      const fov=clamp(31/Math.min(1,ratio*.763),29,69);
      camera.fov=fov;
      const tan=Math.tan(fov*PI/360);let distance=0;
      for(const x of [-width,width])for(const z of [-radius,radius])for(const y of [-height*.5,height*.5]){
        const along=x*side+z*front;
        const depth=flat*along+up*y;
        const horizontal=Math.abs(x*front-z*side);
        const vertical=Math.abs(y*flat-along*up);
        distance=Math.max(distance,horizontal/(tan*ratio*.962)+depth*.86,vertical/(tan*.923)+depth*.84);
      }
      if(this.focus===3){target=xyz(g.half-.111,g.t.radius+.106,g.axles[0]);distance=Math.max(2.52,1.054/(tan*Math.min(1,ratio)))}
      if(this.focus===4){target=xyz(0,g.bedY+g.t.sprung+.12,(g.bedBack+g.bedFront)*.5);distance=Math.max(4.28,1.57/(tan*Math.min(1,ratio)))}
      this.d=mix(this.d,Math.min(15.3,distance*(this.focus===3?1:ratio>1.49?1.072:1.01)/this.zoom),f);this.target.lerp(target,f);
      camera.position.set(flat*side,up,flat*front).multiplyScalar(this.d).add(this.target);
      camera.lookAt(this.target);this.snap=false;
    }
    camera.updateProjectionMatrix();
    this.sea.update(camera,clock);this.light.sun.shadow.needsUpdate=true;
  }
}
