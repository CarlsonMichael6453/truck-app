import * as T from 'three';
import {Kit,PI,TAU,AX,AZ,RX,std,signMat,colorHex} from './kit.mjs';
import {clamp,mix,smooth} from '../../shared/roads.mjs';
import {specOf,tune,fleet} from '../../shared/catalog.mjs';
import {livery} from './graphics.mjs';
import {cockpit} from './cabin.mjs';
export function proportions(b){
  const s=specOf(b),t=tune(b);
  const index=fleet.indexOf(s),classic=[5,6,12].includes(index),retro=index===12,crew=[7,9,11,14].includes(index),sport=[4,10].includes(index);
  const rear=-s.wheelbase*.5-s.rear_over,front=s.wheelbase*.5+s.front_over;
  const half=s.width*.5+.032,sw=Math.max(s.belt+.205+(classic?.018:0),t.radius-t.sprung+t.radius+.215);
  const top=Math.max(sw+.53,s.roof+.288+(classic?.035:0)),deck=Math.max(.3,s.clearance+.136);
  const cabFront=Math.min(s.wheelbase*.5-.27,s.cab_front+.1);
  const cabBack=Math.max(-s.wheelbase*.5+.45,cabFront-(crew?2.44:classic?1.45:index===8?1.35:index===3?1.89:sport?1.86:1.98));
  const slope=classic?.205:sport?.537:index===3?.279:.404;
  const roofBack=cabBack+(classic?.072:.138),roofFront=cabFront-slope,roofWidth=half*(classic?.924:sport?.814:.861);
  const driverX=half*.477;
  const axles=[s.wheelbase*.5];
  if(s.tandem)axles.push(-s.wheelbase*.5+s.tandem*.5,-s.wheelbase*.5-s.tandem*.5);
  else axles.push(-s.wheelbase*.5);
  const groups=s.tandem?[[axles[0],0],[-s.wheelbase*.5,s.tandem*.5]]:axles.map(a=>[a,0]);
  const rad=t.radius+(b.body===1?.11:.08);
  const lipY=t.radius-t.sprung+.031;
  const bulge=b.body===1?.097:b.body===2?.06:.038;
  const bottom=deck-(b.body===3?.073:0);
  const archDist=z=>Math.min(...groups.map(([a,separation])=>Math.max(0,Math.abs(a-z)-separation)));
  const low=z=>{
    const d=archDist(z);
    return d>rad?bottom:Math.max(bottom,lipY+rad*Math.pow(Math.max(0,1-(d/rad)**(retro?2:2.5)),retro?.5:.409));
  };
  const shoulder=z=>sw+.025*Math.sin((z-rear)/(front-rear)*Math.PI)-smooth(cabFront+.17,front,z)*(sport?.127:retro?.072:.038)
    +.02*(1-smooth(rad*.41,rad*1.4,archDist(z)));
  function side(z,y){
    const topY=shoulder(z);
    const u=clamp((y-bottom)/Math.max(.1,topY-bottom));
    const crown=Math.sin(PI*u)*.026-smooth(.91,1,u)*.036-(1-smooth(0,.16,u))*.035;
    const contour=1-smooth(rad*.63,rad+.281,archDist(z));
    return half+crown+contour*(bulge+.025*Math.cos(u*2.5))-(1-smooth(0,.18,z-rear))*.066-smooth(front-.204,front,z)*.105;
  }
  const window=(v)=>mix(half*.966,roofWidth,v)+.018*Math.sin(v*PI);
  return {s,t,index,classic,retro,crew,sport,rear,front,half,sw,deck,top,cabBack,cabFront,roofBack,roofFront,roofWidth,driverX,
    axles,groups,rad,lipY,bottom,low,shoulder,side,window};
}
export function shell(k,b,g,m,detail){
  const {s,classic,retro,crew,sport,rear,front,half:W,sw,deck,top,cabBack:c0,cabFront:c1,roofBack:r0,roofFront:r1,roofWidth:RW,axles,groups,rad,lipY,bottom,low,shoulder,side}=g;
  const body=m.paint,adhesive=m.dark,chrome=m.chrome;
  const fine=detail===2;
  const n=detail===0?54:104,bevel=detail?.024:0;
  const cuts=[rear,c0-.038,c0,c1,front];
  for(const [center,separation] of groups){
    for(const dir of [-1,1])for(let a=0;a<=10;a++){
      const z=center+dir*(separation+rad*Math.sin(a*PI/20));
      cuts.push(z);if(a===10)cuts.push(z+dir*.008);
    }
  }
  for(let i=1;i<n;i++)cuts.push(mix(rear,front,i/n));
  const sorted=[...new Set(cuts)].filter(z=>z>=rear&&z<=front).sort((a,b)=>a-b);
  const ySteps=[0,.035,.127,.25,.55,.71,.777,.816,.889,.956,1];
  for(const dir of [1,-1]){
    // Curved, continuous body skin with geometric arch cutouts.
    k.patch(body,sorted.length-1,ySteps.length-1,(u,v,i,j)=>{
      const z=sorted[i],y=mix(low(z),shoulder(z),ySteps[j]);
      const crease=j===6?-.007:j===7?.005:0;
      return [dir*(side(z,y)+crease),y,z,.61+.39*Math.min(1,.22+ySteps[j]*1.9)];
    },dir>0);
    // Arch returns, liners and flares.
    for(const [center,separation] of groups){
      const segments=detail?32:17;
      function arch(u,extra){
        const phi=(u-.5)*PI,dr=rad+extra;
        let z=center+Math.sign(phi)*separation+Math.sin(phi)*dr;
        if(separation&&Math.abs(phi)<.0001)z=center;
        const y=lipY+dr*Math.pow(Math.max(0,1-Math.abs(Math.sin(phi))**(retro?2:2.5)),retro?.5:.409);
        return [z,Math.max(y,bottom)];
      }
      const opening=b.body===1?.083:b.body===2?.063:.041;
      k.patch(m.dark,segments,1,(u,v)=>{
        const [z,y]=arch(u,.002);return [dir*(side(z,y)-v*.36),y-.002,z];
      },dir<0);
      const flare=b.body===2||retro||b.body===0&&!classic&&!sport?m.rubber:body;
      k.patch(flare,segments,4,(u,v,i,j)=>{
        const [z,y]=arch(u,v*opening);
        const raise=[.002,.021,.024,.018,.004][j]+(b.body===1?.033:0);
        return [dir*(side(z,y)+raise),y,z,.81+.19*Math.sin(v*PI)];
      },dir>0);
      if(fine&&[1,2].includes(b.body))for(let i=1;i<12;i++){
        const [z,y]=arch(i/12,opening*.52);
        k.cyl(m.steel,dir*(side(z,y)+(b.body===1?.059:.029)),y,z,.009,.007,6,AX);
      }
      if(detail)for(const q of [-1,1]){
        const z=center+q*(separation+rad);
        if(bottom<lipY)k.box(flare,dir*(side(z,bottom)+.009),(lipY+bottom)*.5,z+q*opening*.5,.043,lipY-bottom+.016,opening+.018,.008);
      }
    }
    const sillBack=axles[1]+rad+.053,sillFront=axles[0]-rad-.06;
    k.box(b.body===3?body:m.dark,dir*(W-.039),bottom+.012,(sillFront+sillBack)/2,.135,.087,sillFront-sillBack,bevel);
    if(!sport&&b.body!==3){
      k.box(m.steel,dir*(W+.035),bottom-.054,(sillFront+sillBack)/2,.147,.041,sillFront-sillBack-.055,detail?.016:0);
      k.box(m.rubber,dir*(W+.05),bottom-.027,(sillFront+sillBack)/2,.11,.028,sillFront-sillBack-.173,detail?.008:0);
      for(const z of [sillBack+.21,sillFront-.21])k.box(m.dark,dir*(W-.112),bottom-.043,z,.33,.074,.085);
    }
    // Bed separation and door shut lines follow the same curved panels.
    const mid=mix(c0,c1,crew?.48:.326);
    for(const z of [c0-.026,c0+.048,c1-.038,...(crew?[mid]:[])]){
      const seam=[];
      for(let j=0;j<11;j++){
        const y=mix(low(z)+.019,shoulder(z)-.012,j/10);
        seam.push([dir*(side(z,y)+.006),y,z]);
      }
      k.line(adhesive,seam,z<c0?.013:.0055,5,0x787878);
    }
    for(const z of crew?[c0+.255,mid+.241]:[c0+(classic?.283:.353)]){
      const y=shoulder(z)-.125;
      k.box(m.dark,dir*(side(z,y)+.012),y,z,.029,.056,.201,fine?.013:0);
      k.box(classic?chrome:m.steel,dir*(side(z,y)+.036),y+.011,z,.028,.026,.164,fine?.009:0);
    }
    if(fine){
      const z=c1+.172,y=shoulder(z)-.162;
      k.box(m.dark,dir*(side(z,y)+.01),y,z,.02,.068,.195,.01);
      for(let i=-1;i<=1;i++)k.box(chrome,dir*(side(z,y)+.022),y,z+i*.04,.013,.047,.018,0,[-.28,0,0]);
      if(dir===-1)k.cyl(m.dark,dir*(side(c0-.297,sw-.206)+.01),sw-.206,c0-.297,.064,.013,24,AX);
    }
  }
  // Tucked chassis rails, transfer case and axles.
  k.box(m.dark,0,deck+.084,(front+rear)*.5,W*1.38,.216,(front-rear)-.41,bevel);
  for(const dir of [-1,1])k.box(m.dark,dir*W*.453,deck-.032,(front+rear)/2,.113,.177,front-rear-.218);
  for(const z of axles){
    k.cyl(m.dark,0,.352,z,.06,W*1.68,12,AX);
    k.sphere(m.dark,0,.329,z,.185,.127,.154,10);
    for(const dir of [-1,1]){
      // Keep the arch backing behind the innermost sidewall, even on
      // the widest dually cab with negative offsets and full steering lock.
      const linerX=g.t.axle-.209-(z!==axles[0]?s.dual_gap*.5:0);
      const linerY=g.t.radius-g.t.sprung+.086;
      k.cyl(m.dark,dir*linerX,linerY,z,Math.min(rad,g.t.radius+.057),.047,detail?30:14,AX);
      k.cyl(m.trim,dir*(linerX+.033),linerY,z-.042,.042,.23,8,undefined,0xd65a2d);
      if(fine)for(let i=0;i<5;i++)k.ring(m.steel,dir*(linerX+.033),linerY-.089+i*.04,z-.042,.055,.008,12,[PI/2,0,0]);
    }
  }
  k.box(m.dark,0,deck+.154,(c0+c1)/2,W*1.89,.282,c1-c0+.08,bevel);
  // Raised center hood, separate shut lines and curved top shoulders.
  const hoodY=(x,z)=>{
    const u=Math.abs(x)/W,f=clamp((z-c1)/(front-c1));
    return shoulder(z)+.025+(.054+(retro?.064:.016))*(1-u*u)+.025*(1-smooth(.53,.65,u))-.055*f**7;
  };
  g.hoodY=hoodY;
  k.patch(body,detail?30:14,detail?22:10,(u,v)=>{
    const z=mix(c1-.054,front,v);
    const x=(u*2-1)*side(z,shoulder(z));
    return [x,mix(hoodY(x,z),shoulder(z),smooth(.89,1,Math.abs(u*2-1))),z];
  },true);
  for(const dir of [-1,1]){
    const line=[];
    for(let j=0;j<=18;j++){
      const z=mix(c1+.018,front-.022,j/18),x=W*(.711-j*.002);
      line.push([x*dir,hoodY(x,z)+.004,z]);
    }
    k.line(m.dark,line,.005,4);
    if(sport||b.engine===2||b.body===1)for(let j=0;j<5;j++){
      const z=c1+.301+j*.061;
      k.box(m.dark,dir*W*.439,hoodY(W*.439,z)+.009,z,.239,.02,.027,.007,[.038,0,-dir*.063]);
    }
  }
  const cowlZ=c1+.062;
  k.box(m.dark,0,hoodY(0,cowlZ)-.021,cowlZ,W*1.43,.048,.073,.014);
  // A continuous curved bulkhead seals the back of the hood against the
  // dashboard, including the high hood on the vintage body.
  k.patch(m.dark,28,3,(u,v)=>{
    const x=(u*2-1)*W*.94;
    return [x,mix(sw+.009,hoodY(x,c1-.054)-.004,v),mix(c1-.124,c1-.052,v)];
  },true);
  k.box(m.dark,0,sw-.032,c1-.081,W*1.91,.096,.158,.009);
  if(fine)for(let j=-7;j<=7;j++){
    const x=j*W*.093;
    k.box(m.trim,x,sw+.048,c1-.113,W*.064,.009,.019,.002,undefined,0x151d21);
  }
  // Sail panels, sloped glass, roof gutters and weatherstripping.
  const y0=sw+.021,y1=top-.06;
  const frontZ=(u,v)=>mix(c1,r1,v)+.047*Math.sin(u*PI)+.014*Math.sin(v*PI);
  const rearZ=(u,v)=>mix(c0,r0,v)-.019*Math.sin(u*PI);
  const glass=m.glass;
  for(const face of [1,-1]){
    const zz=face>0?frontZ:rearZ;
    k.patch(glass,detail?14:5,4,(u,v)=>[(u*2-1)*g.window(v),mix(y0,y1,v),zz(u,v)],face<0);
    for(const v of [0,1]){
      const pts=[];
      for(let i=0;i<=12;i++)pts.push([(i/6-1)*g.window(v),mix(y0,y1,v),zz(i/12,v)]);
      k.line(m.dark,pts,.025,7);
    }
    if(face<0)k.box(body,0,mix(deck+.17,sw,.61),c0,W*1.91,sw-deck+.12,.075,bevel);
  }
  for(const dir of [-1,1]){
    const pos=(v,f,offset=0)=>[dir*(g.window(v)+offset),mix(y0,y1,v),mix(mix(c0,r0,v),mix(c1,r1,v),f)];
    k.patch(glass,6,5,(u,v)=>pos(v,u,-.012),dir>0);
    k.patch(body,16,4,(u,v)=>{
      const z=mix(c0,c1,u),y=shoulder(z);
      return [dir*mix(side(z,y),g.window(0),v),mix(y-.005,y0+.008,v),z];
    },dir>0);
    for(const [a,end,mat] of [[0,classic?.097:.135,body],[.965,1,body],...(crew?[[.439,.512,m.dark]]:!classic&&!sport?[[.288,.325,m.dark]]:[])]){
      k.patch(mat,2,5,(u,v)=>pos(v,mix(a,end,u),.009),dir>0);
      for(const e of [a,end])k.rod(mat,pos(0,e,.01),pos(1,e,.01),mat===body?.027:.014,8);
    }
    for(const v of [0,1]){
      k.rod(m.dark,pos(v,0),pos(v,1),.032,8);
      k.rod(classic?chrome:m.steel,pos(v,0,.026),pos(v,1,.026),.011,6);
    }
    k.rod(body,[dir*W*.963,y0-.033,c1+.016],[dir*RW,y1+.007,r1],.057,10);
    k.rod(body,[dir*W*.96,y0-.041,c0],[dir*RW,y1+.015,r0],.063,10);
    const mirrorZ=c1-.192,mirrorY=sw+.188,mirrorX=W+(b.mirrors===1?.294:.189);
    const h=b.mirrors===1?.205:b.mirrors===2?.096:.134;
    k.rod(m.dark,[dir*(W-.085),sw+.08,mirrorZ+.04],[dir*mirrorX,mirrorY-.047,mirrorZ],.026,8);
    if(b.mirrors===1)k.rod(m.dark,[dir*(W-.04),sw+.19,mirrorZ+.018],[dir*mirrorX,mirrorY+.047,mirrorZ],.021,7);
    k.box(m.dark,dir*mirrorX,mirrorY,mirrorZ,.219,h,.092,.036,[0,dir*.109,0]);
    k.box(m.steel,dir*mirrorX,mirrorY,mirrorZ-.051,.182,h*.77,.012,.005,[0,dir*.109,0],0xa5b8c1);
    k.box(classic?chrome:body,dir*mirrorX,mirrorY+.014,mirrorZ+.023,.214,h*.79,.071,.033,[0,dir*.109,0]);
    if(detail)k.box(m.indicator,dir*(mirrorX+.046),mirrorY-.018,mirrorZ+.062,.109,.011,.01);
  }
  const roof=[body,m.ivory,m.rubber,m.steel][b.roof];
  k.box(m.dark,0,y1-.043,(r0+r1)/2,RW*2,.024,r1-r0+.047,.011);
  k.box(roof,0,y1+.017,(r0+r1)/2,RW*2+.15,.113,r1-r0+.183,.055);
  k.patch(roof,18,10,(u,v)=>[(u*2-1)*(RW+.013),y1+.071+.047*Math.sin(u*PI)*Math.sin(v*PI),mix(r0-.041,r1+.045,v)],true);
  for(const dir of [-1,1])k.box(classic?chrome:m.dark,dir*(RW-.063),y1+.079,(r0+r1)/2,.031,.018,r1-r0+.01,.008);
  if(detail){
    const visorTint=[0x674834,0x4c4d4e,0x623330,0x94876f,0x2e4959][b.cabin];
    k.box(m.trim,0,y1-.053,(r0+r1)*.5,RW*1.914,.019,r1-r0-.02,.009,undefined,0x52524c);
    for(const dir of [-1,1]){
      const x=dir*RW*.51;
      k.box(m.trim,x,y1-.071,r1-.151,RW*.647,.029,.158,.013,[.046,0,0],visorTint);
      k.rod(m.steel,[x-dir*RW*.267,y1-.071,r1-.047],[x+dir*RW*.271,y1-.071,r1-.047],.009,7);
      for(const p of [-1,1])k.box(m.dark,x+p*RW*.289,y1-.066,r1-.051,.04,.034,.031,.007);
      k.box(m.trim,x-dir*RW*.146,y1-.085,r1-.167,RW*.203,.004,.073,0,[.046,0,0],0xd1c4ac);
      for(let i=-1;i<=1;i++)k.box(m.dark,x-dir*RW*.146,y1-.089,r1-.167+i*.013,RW*(i===1?.097:.16),.003,.006);
    }
  }
  // Hollow bed. Rails and flutes stay inside the painted outer body.
  const bedBack=rear+.094,bedFront=c0-.038,bedY=Math.max(deck+.29,sw-.459);
  g.bedY=bedY;g.bedBack=bedBack;g.bedFront=bedFront;
  const bedMid=(bedBack+bedFront)/2,bedLen=bedFront-bedBack;
  k.box(m.rubber,0,bedY-.058,bedMid,W*1.884,.108,bedLen,bevel);
  k.box(m.rubber,0,(sw+bedY)*.5,bedFront-.015,W*1.9,sw-bedY,.046,bevel);
  for(let j=-6;j<=6;j++)k.box(m.dark,j*W*.121,bedY,bedMid,.054,.025,bedLen-.064,detail?.006:0);
  for(const dir of [-1,1]){
    k.box(m.rubber,dir*(W-.133),(sw+bedY)/2,bedMid,.112,sw-bedY,bedLen,bevel);
    k.patch(body,26,2,(u,v)=>{
      const z=mix(rear+.017,c0-.027,u),y=shoulder(z);
      return [dir*mix(side(z,y),W-.166,v),y-.015*v,z];
    },dir<0);
    k.box(m.dark,dir*(W-.112),sw+.031,bedMid,.127,.032,bedLen+.025,.014);
    k.box(m.rubber,dir*(W-.239),bedY+.049,axles[1],.312,.186,rad*1.69,.077);
  }
  if(detail||b.stripe||b.decal)livery(k,b,g);
  if(detail)cockpit(k,b,g,m,detail);
  else {
    g.eye=[g.driverX,sw+.331,mix(c0,c1,.385)];
    k.box(m.dark,0,sw-.11,(c1+c0)*.5,W*1.85,.24,c1-c0);
    const leather=[0xa76136,0x47494c,0x7d2a29,0xe3d3ab,0x2e6175][b.cabin];
    const seatZ=g.crew?c1-1.106:mix(c0,c1,.278);
    for(const a of [-1,1]){
      k.box(m.trim,a*g.driverX,sw-.094,seatZ,.485,.571,.156,0,[-.127,0,0],leather);
      k.box(m.trim,a*g.driverX,sw+.222,seatZ-.023,.29,.189,.147,.039,undefined,leather);
      for(const q of [-1,1])k.box(m.steel,a*g.driverX+q*.079,sw+.186,seatZ-.027,.017,.146,.017);
      k.box(m.dark,a*W*.91,sw-.016,(c0+c1)*.5,.051,.081,c1-c0-.094);
    }
    k.box(m.dark,0,sw+.012,c1-.166,W*1.74,.076,.296,.022);
    k.ring(m.dark,g.driverX,sw-.005,c1-.514,.178,.021,16,[-.24,0,0],0xaaaaaa,4);
    k.box(m.dark,0,g.top-.119,c1-.376,.307,.068,.024);
    k.box(m.dark,0,g.top-.069,c1-.357,.019,.102,.02);
  }
}
