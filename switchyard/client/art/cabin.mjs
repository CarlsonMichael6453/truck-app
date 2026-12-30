import {Kit,PI,TAU,AX,AZ,FLOOR,RX,std,signMat,canvasTexture} from './kit.mjs';
import * as T from 'three';
import {mix,roads,pointsOfInterest} from '../../shared/roads.mjs';
export function cockpit(k,b,g,m,detail){
  const {cabBack:c0,cabFront:c1,top,sw,deck,crew}=g;
  const base=deck+.09,dashZ=c1-.168,dashY=sw-.014;
  const leather=['#a76136','#47494c','#7d2a29','#e3d3ab','#2e6175'][b.cabin];
  const lining=['#e1af7d','#999c9a','#ed9a73','#faf1d6','#61bccc'][b.cabin];
  const trim=[0x8f5b38,0xadb7b6,b.paint,0x262831][b.trim];
  const w=g.half*.785,seatZ=crew?c1-.995:mix(c0,c1,.365);
  k.box(m.dark,0,base-.04,(c0+c1)*.5,w*2.3,.14,c1-c0,0);
  k.box(m.dark,0,dashY+.024,dashZ+.057,w*2.26,.05,.366,.021);
  k.box(m.dark,0,dashY-.115,dashZ,w*2.15,.257,.339,.041);
  k.box(m.trim,0,dashY-.144,dashZ-.181,w*2.09,.085,.036,.009,undefined,trim);
  for(const x of [-w*.84,-w*.23,w*.23,w*.84]){
    k.box(m.dark,x,dashY-.141,dashZ-.205,.123,.071,.014,.005);
    if(detail===2)for(let j=-1;j<=1;j++)k.box(m.steel,x,dashY-.141+j*.017,dashZ-.216,.103,.004,.008);
  }
  if(detail){
    const knobs=[-.087,.087];
    k.box(m.dark,0,dashY-.149,dashZ-.198,.235,.23,.049,.012);
    k.box(m.trim,0,dashY-.19,dashZ-.237,.197,.047,.021,.009,undefined,0x32424b);
    for(const x of knobs)k.cyl(m.chrome,x,dashY-.19,dashZ-.26,.02,.036,10,AZ);
    const screen=g.navScreen=canvasTexture(240,119,()=>{});
    k.plane(new T.MeshBasicMaterial({map:screen}),0,dashY-.084,dashZ-.225,.202,.101,[0,PI,0]);
  }
  for(const s of [-1,1]){
    const x=s*g.half*.913;
    k.box(m.trim,x,sw-.307,(c0+c1)/2,.078,.46,c1-c0-.075,.017,undefined,leather);
    if(detail){
      k.box(m.trim,x-s*.044,sw-.21,(c0+c1)*.5,.024,.057,c1-c0-.153,.006,undefined,trim);
      k.box(m.dark,x-s*.071,sw-.3,seatZ+.19,.09,.06,.422,.017);
      k.box(m.steel,x-s*.079,sw-.182,seatZ+.24,.035,.023,.14,.007);
    }
  }
  k.box(m.dark,0,(base+dashY)/2,dashZ+.069,w*2.18,dashY-base,.123,.016);
  const driver=g.driverX,wy=dashY-.068,wz=c1-.512;
  k.box(m.dark,driver,dashY-.046,dashZ-.114,.41,.153,.16,.042);
  for(const x of [-.077,.077]){
    k.cyl(m.steel,driver+x,dashY-.052,dashZ-.215,.068,.02,22,AZ);
    k.cyl(m.dark,driver+x,dashY-.052,dashZ-.23,.059,.018,22,AZ);
    if(detail){
      for(let i=0;i<11;i++){
        const a=TAU*(i/14-.355);
        k.box(m.trim,driver+x+Math.sin(a)*.049,dashY-.052+Math.cos(a)*.049,dashZ-.244,.004,.011,.005,0,[0,0,-a],0xf3e6c7);
      }
    }
  }
  k.rod(m.dark,[driver,wy-.095,dashZ],[driver,wy,wz],.038,10);
  const grip=[0x302622,0xad7542,0x252730][b.wheelGrip];
  for(const sign of [-1,1]){
    k.rod(m.dark,[driver,wy-.017,wz+.091],[driver+sign*.163,wy+.011,wz+.085],.009,7);
    k.cyl(m.trim,driver+sign*.168,wy+.01,wz+.085,.013,.048,9,AX,0x343338);
    k.box(m.dark,driver+sign*.067,base+.133,c1-.252,sign===1?.106:.059,.137,.027,.009,[.52,0,0]);
    for(let i=0;i<4;i++)k.box(m.steel,driver+sign*.067,base+.086+i*.029,c1-.29+i*.014,sign===1?.084:.04,.007,.011,0,[.52,0,0]);
  }
  if(detail===2){
    for(let j=-2;j<=2;j++)k.cyl(m.steel,j*.024,dashY-.19,dashZ-.251,.006,.025,9,AZ);
    for(let j=0;j<8;j++)k.box(m.dark,-w*.55,dashY-.27+j*.011,dashZ-.182,w*.57,.006,.012);
    for(let j=-6;j<=6;j++)k.box(m.trim,driver+j*.04,base+.045,c1-.392,.015,.01,.338,0,undefined,0x22252a);
  }
  for(const row of crew?[seatZ,c0+.32]:[seatZ]){
    const bench=b.seat===0||row!==seatZ;
    for(const side of bench?[0]:[-1,1]){
      const x=side*driver,width=bench?w*1.93:w*.78;
      const bot=base+.142,backY=mix(bot,top-.15,.44),backH=(top-.194-bot)*.87;
      k.box(m.trim,x,bot,row+.025,width,.169,.562,.064,undefined,leather);
      k.box(m.trim,x,backY,row-.196,width,backH,.144,.061,[-.115,0,0],leather);
      if(detail)for(const s of [-1,1]){
        k.box(m.trim,x+s*(width/2-.05),backY,row-.124,.105,backH*.87,.104,.04,[-.115,0,0],leather);
        k.rod(m.trim,[x+s*(width/2-.07),backY-backH*.4,row-.043],[x+s*(width/2-.07),backY+backH*.4,row-.128],.004,4,lining);
      }
      const y=backY+backH*.5;
      for(const hx of bench?[-driver,driver]:[x]){
        k.box(m.trim,hx,Math.min(y+.118,top-.17),row-.236,.31,.207,.145,.057,undefined,leather);
        if(detail)for(const s of [-1,1])k.cyl(m.chrome,hx+s*.074,y,row-.215,.012,.16,7);
      }
      if(detail===2&&b.seat===2){
        for(let j=0;j<6;j++)for(const dir of [-1,1]){
          const y0=backY-backH*.3+j*(backH*.11);
          k.rod(m.trim,[x-.148,y0,row-.116-(y0-backY)*.115],[x+.148,y0+dir*.099,row-.116-(y0-backY+dir*.099)*.115],.0027,4,lining);
        }
      }
    }
  }
  if(detail){
    k.box(m.dark,0,base+.103,seatZ+.187,.26,.25,.82,.043);
    k.box(m.trim,0,base+.222,seatZ-.021,.234,.082,.356,.018,undefined,leather);
    for(const s of [-1,1])k.ring(m.chrome,s*.055,base+.235,seatZ+.263,.046,.005,14,FLOOR);
    k.rod(m.steel,[0,base+.224,seatZ+.439],[0,base+.366,seatZ+.387],.019);
    k.sphere(m.trim,0,base+.372,seatZ+.381,.04,.038,.04,10,grip);
    const y=top-.164,z=c1-.44;
    const align=[0,-.21,0];
    k.box(m.dark,0,y,z,.266,.095,.035,.01,align);
    k.box(m.steel,.004,y,z-.02,.244,.077,.006,.003,align,0xa7bbc2);
    k.box(m.dark,0,y-.046,z-.01,.042,.019,.034,.004,align);
    k.rod(m.dark,[0,y,z+.012],[0,top-.03,z-.013],.012);
  }
  g.eye=[driver,mix(sw,top,.5),seatZ+.033];
}

// Both arms sweep in the local plane of the raked windshield. Joint and
// blade lengths scale with the glass, including the short vintage cab.
export function wipers(body,g,m){
  const rise=g.top-g.sw-.081,slope=g.cabFront-g.roofFront;
  const diagonal=Math.hypot(rise,slope),arms=[];
  for(const sign of [-1,1]){
    const reach=Math.min(diagonal-.104,g.half*.676);
    const angle=-Math.atan2(slope,rise),hinge=new T.Group();
    hinge.name=sign>0?'Driver wiper pivot':'Passenger wiper pivot';
    hinge.rotation.x=angle;
    hinge.position.set(sign*g.half*.651,g.sw+.088,g.cabFront-.067*slope/rise+.053);
    body.add(hinge);
    const part=new Kit('Wiper arm'),d=-sign;
    part.cyl(m.dark,0,0,0,.017,.029,8,AZ);
    part.rod(m.dark,[0,0,.01],[d*reach*.552,.026,.033],.008,6);
    part.rod(m.dark,[d*reach*.19,.029,.012],[d*reach,.029,.024],.011,6);
    part.rod(m.steel,[d*reach*.314,.029,.015],[d*reach*.718,.028,.021],.004,5);
    arms.push({wiper:part.finish(hinge,{cast:false}),d});
  }
  return (time,wet,motion)=>{
    const phase=wet&&motion?Math.min(1,(time%1.432)/1.214):0;
    for(const {wiper,d} of arms)wiper.rotation.z=d*(.058+.592*(1-Math.cos(phase*TAU)));
  };
}

// The wheel and pointers rotate around local mechanical pivots. The map texture
// samples a small live portion of the same road data as the HUD and server.
export function instruments(body,b,g,m,detail){
  const {driverX:x,cabFront,sw}=g,y=sw-.082,z=cabFront-.512;
  const steering=new Kit('Steering wheel'),grip=[0x302622,0xad7542,0x252730][b.wheelGrip];
  const leather=b.wheelGrip===2,tube=leather?.021:.0156;
  steering.ring(m.trim,0,0,0,.167,tube,detail===2?48:28,[0,0,0],grip,7);
  for(const a of [PI,1.44,-1.44]){
    const sin=Math.sin(a),cos=Math.cos(a);
    steering.rod(m.steel,[0,0,0],[sin*.162,cos*.162,0],.022,8,0xc9d0d4,.63);
    if(detail===2){
      steering.rod(m.trim,[sin*.066,cos*.066,-.015],[sin*.148,cos*.148,-.009],.009,5,0x242832);
      for(let j=0;j<3;j++)steering.cyl(m.trim,sin*(.079+j*.02),cos*(.079+j*.02),-.022+j*.002,.0048,.003,7,AZ,0x868989);
    }
  }
  steering.cyl(m.trim,0,0,0,.058,.05,16,AZ,0x2a2b31);
  steering.cyl(m.steel,0,0,-.028,.029,.008,17,AZ);
  steering.cyl(m.trim,0,0,-.034,.024,.006,17,AZ,0x242531);
  for(const s of [-1,0,1])steering.box(m.trim,s*.009,0,-.038,.004,.021,.002,0,[0,0,.33],s===-1?0xfef4dc:0xff7834);
  if(leather){
    steering.box(m.trim,0,.167,0,.024,.043,.043,.008,undefined,b.paint);
    for(const side of [-1,1])steering.sphere(m.trim,.156*side,.054,0,.023,.041,.022,9,grip);
  }
  const wheel=steering.finish(body,{cast:false});wheel.position.set(x,y,z);wheel.rotation.x=.39;
  const needles=[];
  const pointerMaterial=new T.MeshBasicMaterial({color:0xff763a});
  for(const off of [-.077,.077]){
    const pointer=new Kit('Gauge hand');
    pointer.box(pointerMaterial,0,.019,0,.0036,.051,.004);
    pointer.cyl(pointerMaterial,0,0,0,.007,.004,8,AZ);
    const hand=pointer.finish(body,{cast:false,receive:false});
    hand.position.set(x+off,sw-.066,cabFront-.413);needles.push(hand);
  }
  const map=g.navScreen;
  let last=-Infinity;
  const updateMap=(s,stamp)=>{
    if(!map||stamp-last<.23)return;
    last=stamp;
    const t=map.image,c=t.getContext('2d'),w=t.width,h=t.height;
    const X=s?.x||0,Z=s?.z||0,heading=s?.yaw||0;
    const location=pointsOfInterest.find(q=>Math.hypot(q.x-X,q.z-Z)<44);
    c.fillStyle='#1a2a30';c.fillRect(0,0,w,h);c.save();
    c.translate(w*.345,h*.651);c.rotate(heading);c.scale(-1.5,-1.5);
    c.fillStyle='#194866';c.fillRect(-460-X,-200-Z,426,453);
    c.lineWidth=7;c.lineJoin='round';
    for(const road of roads){
      c.beginPath();let open=false;
      for(const q of road.line){
        if(Math.abs(q.x-X)+Math.abs(q.z-Z)>198){open=false;continue}
        if(!open)c.moveTo(q.x-X,q.z-Z);else c.lineTo(q.x-X,q.z-Z);open=true;
      }
      c.strokeStyle=road.dirt?'#9c7343':'#e99857';c.stroke();
    }
    c.restore();
    c.beginPath();c.moveTo(w*.345,h*.513);c.lineTo(w*.307,h*.733);
    c.lineTo(w*.345,h*.696);c.lineTo(w*.383,h*.733);c.closePath();
    c.lineWidth=4;c.strokeStyle='#18252e';c.stroke();c.fillStyle='#fefdeb';c.fill();
    c.fillStyle='#0e171cdd';c.fillRect(w*.624,0,w*.376,h);
    c.textAlign='center';c.fillStyle='#ffc384';c.font='bold 17px Figtree, sans-serif';
    c.fillText(location?.sign??'COAST',w*.816,28,w*.334);
    c.fillStyle='#ecf8f1';c.font='25px Anton, sans-serif';
    c.fillText(Math.round(Math.abs(s?.speed||0)*3.6)+'',w*.812,65);
    c.font='bold 14px Figtree, sans-serif';c.fillStyle='#c4d8e1';c.fillText('KM/H',w*.815,88);
    const gear=Math.abs(s?.speed||0)<.1?'N':s.speed<0?'R':'D'+Math.min(6,1+Math.floor(s.speed/7.2));
    c.fillStyle='#8ce7ce';c.fillText(gear,w*.812,108);
    map.needsUpdate=true;
  };
  const update=(s,rev,clock,interior)=>{
    wheel.rotation.z=s?(s.angle||0)*4.19:0;
    const speed=Math.abs(s?.speed||0);
    const rpm=s?Math.min(1,.094+(speed%7.2)*.077+speed*.005+Math.max(s?.acc||0,0)*.012):.055+rev*.884;
    needles[0].rotation.z=-2.235+Math.min(1,speed/50)*4.47;
    needles[1].rotation.z=-2.235+rpm*4.47;
    if(interior)updateMap(s,clock);
    m.glass.opacity=interior?[.096,.175,.237][b.tint]:[.46,.62,.83][b.tint];
  };
  updateMap(null,0);return update;
}
