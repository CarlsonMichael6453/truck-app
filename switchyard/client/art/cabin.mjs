import {Kit,PI,TAU,AX,AZ,FLOOR,RX,std,signMat,canvasTexture} from './kit.mjs';
import * as T from 'three';
import {mix} from '../../shared/roads.mjs';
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
    // A dashboard navigation display with a tiny hand-drawn waterfront map.
    const screen=canvasTexture(240,119,(c,w,h)=>{
      c.fillStyle='#122836';c.fillRect(0,0,w,h);c.fillStyle='#155071';c.fillRect(0,0,38,h);
      c.strokeStyle='#44535b';c.lineWidth=4;
      for(let i=0;i<10;i++){c.beginPath();c.moveTo(44+i*30,0);c.lineTo(2+i*30,h);c.stroke()}
      c.strokeStyle='#ffab52';c.lineWidth=6;c.beginPath();c.moveTo(95,h);c.lineTo(111,66);c.lineTo(80,52);c.lineTo(89,0);c.stroke();
      c.fillStyle='#fcf6df';c.font='bold 18px Figtree';c.fillText('PIER 06',148,37);c.fillText('✦',100,80);
    });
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
      k.rod(m.trim,[driver+x,dashY-.052,dashZ-.245],[driver+x+(x>0?.032:-.023),dashY-.013,dashZ-.245],.003,5,0xff6f37);
      for(let i=0;i<11;i++){
        const a=TAU*(i/14-.355);
        k.box(m.trim,driver+x+Math.sin(a)*.049,dashY-.052+Math.cos(a)*.049,dashZ-.244,.004,.011,.005,0,[0,0,-a],0xf3e6c7);
      }
    }
  }
  k.rod(m.dark,[driver,wy-.095,dashZ],[driver,wy,wz],.038,10);
  const grip=[0x302622,0xad7542,0x252730][b.wheelGrip];
  k.ring(m.trim,driver,wy,wz,.167,b.wheelGrip===2?.02:.015,detail===2?40:16,[.39,0,0],grip);
  for(const a of [PI,1.42,-1.42]){
    k.rod(m.steel,[driver,wy,wz],[driver+Math.sin(a)*.163,wy+Math.cos(a)*.15,wz+Math.cos(a)*.06],.022,7);
  }
  k.cyl(m.dark,driver,wy,wz,.061,.05,12,AZ);
  k.cyl(m.chrome,driver,wy,wz-.028,.026,.01,12,AZ);
  if(b.wheelGrip===2)k.box(m.trim,driver,wy+.155,wz+.06,.03,.035,.04,.006,undefined,b.paint);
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
    k.box(m.dark,0,top-.123,c1-.419,.258,.084,.035,.012);
    k.box(m.steel,0,top-.123,c1-.439,.231,.069,.006);
    k.rod(m.dark,[0,top-.123,c1-.4],[0,top-.03,c1-.437],.012);
  }
  g.eye=[driver,mix(sw,top,.5),seatZ+.033];
}
