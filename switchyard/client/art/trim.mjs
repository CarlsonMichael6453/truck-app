import {Kit,PI,TAU,AX,AZ,RX,FLOOR,std,signMat} from './kit.mjs';
import {mix} from '../../shared/roads.mjs';
const rearward=[0,PI,0];
export function nose(k,b,g,m,detail){
  const {s,index,classic,retro,front:f,half:w,sw,deck,shoulder,hoodY}=g;
  const top=shoulder(f),lampY=top-.173,fy=Math.min(top-.24,deck+.341),grilleY=top-.25;
  const fine=detail===2;
  const metal=classic||b.grille===2?m.chrome:b.grille===3?m.dark:m.steel;
  const fac=b.grille===3?m.dark:metal;
  const glW=w*(retro?.43:classic?.485:b.grille===1?.567:.53);
  const base=deck-.012;
  const h=top-base;
  // Capped nose follows the rounded sides instead of floating in front.
  k.patch(m.paint,detail?30:14,12,(u,v)=>{
    const a=Math.abs(u*2-1),edge=g.side(f,top),q=Math.max(0,Math.min(1,(a-.89)/.11));
    const y=mix(base,mix(hoodY((u*2-1)*edge,f),top,q*q*(3-2*q))+.002,v);
    return [(u*2-1)*mix(g.side(f,y),edge,v**8),y,f+.023*(1-a**4)*(1-v**12)];
  });
  k.box(m.dark,0,grilleY,f+.025,glW*2+.12,.481,.117,.056);
  k.box(fac,0,grilleY,f+.055,glW*2+.094,.455,.089,.041);
  k.box(m.dark,0,grilleY,f+.078,glW*2+.012,.398,.064,.027);
  if(retro){
    for(let i=-6;i<=6;i++)k.box(m.chrome,i*glW/7,grilleY,f+.132,.027,.346,.035,.012);
  }else if(b.grille===1||b.grille===3){
    if(detail){
      const n=fine?12:8,dx=glW*1.77/(n-.5);
      for(let row=-2;row<=2;row++)for(let i=0;i<n;i++){
        const x=(i-(n-1)*.5)*dx+((row+2)%2?dx*.22:-dx*.22);
        const p=[];
        for(let j=0;j<=3;j++){
          const a=j*TAU/6+PI/6;
          p.push([x+Math.cos(a)*dx*.566,grilleY+row*.064+Math.sin(a)*.042,f+.118]);
        }
        k.line(m.steel,p,.0055,4,b.grille===1?0x787e83:0x505254);
      }
    }
    k.box(fac,0,grilleY,f+.133,glW*1.976,.088,.034,.012);
  }else{
    for(let j=-3;j<=3;j++){
      k.box(b.grille===0?m.steel:m.chrome,0,grilleY+j*.048,f+.124,glW*1.87,.013,.027,detail?.005:0,undefined,b.grille===0?0x777c7e:0xffffff);
    }
    if(!b.grille){
      k.box(m.chrome,0,grilleY,f+.139,glW*1.978,.065,.025,.009);
      for(const d of [-1,1])k.box(m.steel,d*glW*.79,grilleY,f+.135,.023,.331,.025);
    }
  }
  k.box(m.dark,0,grilleY,f+.164,.235,.12,.025,.012);
  for(let i=-1;i<=1;i++)k.box(i===0?m.indicator:m.chrome,i*.051,grilleY,f+.183,.033,.081,.012,.004,[0,0,-.395]);
  for(const d of [-1,1]){
    const center=d*w*(retro?.683:classic?.715:.753),width=w*(classic?.343:.324);
    if(classic){
      const r=retro?.156:.132;
      k.cyl(m.chrome,center,lampY,f+.052,r+.032,.12,detail?28:14,AZ);
      k.cyl(m.rubber,center,lampY,f+.115,r+.008,.018,26,AZ);
      k.cyl(m.lamp,center,lampY,f+.131,r*.89,.021,26,AZ);
      k.ring(m.chrome,center,lampY,f+.146,r*.93,.009,24,[0,0,0]);
      if(detail)for(let j=-2;j<=2;j++)k.box(m.steel,center+j*.036,lampY,f+.144,.004,r*1.38,.003);
      k.box(m.indicator,center,lampY-.208,f+.084,.148,.054,.048,.021);
    }else{
      k.box(m.dark,center,lampY,f+.027,width+.053,.235,.133,.041);
      k.box(m.steel,center,lampY,f+.076,width+.012,.193,.038,.018,undefined,0x697076);
      k.box(m.dark,center,lampY,f+.096,width-.014,.155,.018,.007);
      for(const i of [-1,1]){
        const x=center+d*(width*.187*i-.011);
        k.cyl(m.chrome,x,lampY+.003,f+.107,.053,.027,17,AZ);
        k.cyl(m.dark,x,lampY+.003,f+.124,.042,.016,16,AZ);
        k.cyl(m.lamp,x,lampY+.003,f+.137,.029,.014,14,AZ);
        if(fine)k.ring(m.lamp,x,lampY+.003,f+.146,.045,.004,18,[0,0,0]);
      }
      const tilt=g.sport?.089:.016;
      k.box(m.lamp,center,lampY+.091,f+.121,width+.006,.019,.025,.007,[0,0,tilt*d]);
      k.box(m.lamp,center+d*(width*.47),lampY,f+.118,.018,.18,.024,.006);
      k.box(m.lamp,center+d*width*.161,lampY-.083,f+.12,width*.656,.017,.021,.006);
      k.box(m.indicator,center+d*(width*.5+.021),lampY,f+.096,.024,.129,.048,.009);
    }
    // Side marker, bumper cheek, lower fog pocket and tow point.
    k.box(m.indicator,d*(g.side(f-.171,lampY)+.014),lampY-.068,f-.171,.024,.051,.113,.011);
    k.box(m.paint,d*w*.777,grilleY-.192,f+.014,w*.36,.125,.105,.033);
    k.box(m.dark,d*w*.738,base+.14,f+.118,w*.247,.097,.035,.017);
    k.box(m.lamp,d*w*.746,base+.14,f+.143,w*.152,.024,.019,.006);
  }
  const bumper=b.bumper===0?(classic?m.chrome:m.steel):m.rubber;
  k.box(m.dark,0,base+.105,f-.01,w*1.921,.244,.266,.075);
  k.box(bumper,0,base+.16,f+.037,w*1.983,.15,.195,.052);
  k.box(m.dark,0,base+.135,f+.141,w*1.124,.128,.061,.021);
  k.box(m.steel,0,base+.002,f+.12,w*.978,.107,.097,.013,[.37,0,0]);
  for(const d of [-1,1])k.ring(m.trim,d*.35,base+.054,f+.197,.041,.012,12,[0,0,0],0xe15028);
  if(detail)k.plane(m.plate,0,base+.149,f+.185,.334,.096);
  if(b.bumper){
    const r=b.bumper===2?.033:.026,y=base+(b.bumper===3?.414:.603);
    const steel=b.bumper===3?m.chrome:m.dark;
    k.line(steel,[[-w*.76,base+.12,f+.142],[-w*.57,base+.15,f+.304],[-w*.46,y,f+.264],[w*.46,y,f+.264],[w*.57,base+.15,f+.304],[w*.76,base+.12,f+.142]],r,10);
    if(b.bumper===1)for(const d of [-1,1]){
      k.line(m.dark,[[d*w*.47,y-.037,f+.242],[d*w*.928,y-.062,f+.169],[d*w*.922,base+.232,f+.192],[d*w*.54,base+.225,f+.27]],.019,8);
    }
    if(b.bumper===2){
      k.box(m.dark,0,base+.176,f+.278,.601,.181,.18,.022);
      k.cyl(m.steel,0,base+.183,f+.367,.043,.313,14,AX);
      for(let i=-4;i<=4;i++)k.ring(m.dark,i*.033,base+.183,f+.37,.044,.006,12);
      k.ring(m.trim,0,base+.123,f+.416,.047,.012,12,[0,0,0],0xee5c23);
      k.box(m.trim,.207,base+.203,f+.368,.074,.093,.028,.006,undefined,0xe35324);
    }
  }
  if(b.lamps===1)for(const d of [-1,1]){
    k.cyl(m.dark,d*.341,base+.351,f+.216,.087,.109,16,AZ);
    k.cyl(m.lamp,d*.341,base+.351,f+.279,.07,.021,16,AZ);
    k.rod(m.dark,[d*.341,base+.25,f+.133],[d*.341,base+.31,f+.215],.019);
  }
  if(b.lamps>=2){
    const y=g.top+.165,z=g.roofFront-.123;
    for(const d of [-1,1])k.box(m.dark,d*w*.63,y-.061,z,.043,.161,.112,.019);
    k.box(m.dark,0,y,z,w*1.43,.08,.112,.02);
    if(b.lamps===2){
      for(let i=-10;i<=10;i++)k.box(m.lamp,i*w*.064,y,z+.058,w*.051,.042,.019,.003);
    }else for(const x of [-.46,-.154,.154,.46]){
      k.cyl(m.dark,x,y+.079,z,.106,.121,16,AZ);
      k.cyl(m.lamp,x,y+.079,z+.066,.086,.019,16,AZ);
      k.ring(m.chrome,x,y+.079,z+.077,.094,.006,16,[0,0,0]);
    }
  }
}
export function tail(k,b,g,m,detail){
  const {rear:z,front:f,half:w,sw,deck,cabBack:c0,classic,bedY,bedBack,bedFront,s}=g;
  const rearMat=classic?m.chrome:m.steel;
  k.box(m.dark,0,deck+.058,z+.044,w*1.94,.227,.282,.055);
  k.box(rearMat,0,deck+.088,z-.018,w*2.02,.157,.234,.041);
  k.box(m.dark,0,deck+.123,z-.148,.458,.147,.031,.014);
  k.box(m.dark,0,deck-.072,z-.115,.117,.118,.151,.02);
  k.sphere(m.chrome,0,deck-.043,z-.206,.035,.035,.035,8);
  for(const d of [-1,1]){
    const x=d*(w-.083);
    k.box(m.paint,x,sw-.256,z+.059,.203,.541,.196,.036);
    k.box(m.dark,x,sw-.202,z-.026,.159,.39,.089,.033);
    for(const q of [-1,1]){
      k.box(m.brake,x,sw-.209+q*.104,z-.067,.13,.145,.036,.014);
      if(detail===2)for(let i=-1;i<=1;i++)k.box(m.red,x,sw-.209+q*.104+.031*i,z-.086,.108,.011,.006);
    }
    k.box(m.reverse,x,sw-.209,z-.071,.128,.044,.041,.009);
    k.box(m.brake,d*(w+.007),sw-.229,z+.052,.031,.263,.105,.014);
    k.box(m.dark,d*w*.699,deck+.174,z-.078,.374,.031,.134,.013);
    k.box(m.red,d*w*.735,deck+.082,z-.138,.216,.032,.012);
  }
  k.box(m.brake,0,g.top-.04,g.roofBack-.104,.318,.043,.021,.009);
  if(detail)k.plane(m.plate,0,deck+.124,z-.166,.342,.111,rearward);
  const gate=new Kit('Drop tailgate');
  const h=sw-bedY+.088;
  gate.box(m.paint,0,h*.5,.016,w*1.686,h,.131,.039);
  gate.box(m.paint,0,h*.519,-.049,w*1.451,h*.476,.026,.012);
  gate.box(m.dark,0,h-.011,.012,w*1.696,.029,.146,.012);
  gate.box(m.dark,0,h-.089,-.071,.238,.055,.028,.013);
  gate.box(m.chrome,0,h-.087,-.086,.179,.015,.012,.004);
  gate.box(m.rubber,0,h*.494,.092,w*1.642,h*.917,.023,.009);
  if(detail)gate.plane(m.brand,0,h*.469,-.069,w*.951,.115,rearward);
  else gate.box(m.steel,0,h*.482,-.07,w*.65,.059,.012);
  g.gatePos=[0,bedY-.069,z+.01];
  const sideExit=b.exhaust===2;
  for(const d of b.exhaust===0?[-1]:[-1,1]){
    if(b.exhaust===3){
      const y=g.top+.161;
      k.cyl(m.chrome,d*w*.681,(bedY+y)*.5,c0-.212,.056,y-bedY,16);
      k.cyl(m.dark,d*w*.681,y+.002,c0-.212,.043,.006,16);
      k.cyl(m.steel,d*w*.681,bedY+.36,c0-.212,.072,.673,16);
      for(const gap of [.127,.636])k.ring(m.dark,d*w*.681,bedY+gap,c0-.212,.074,.009,14,FLOOR);
    }else{
      const x=sideExit?d*(w-.18):d*w*.67,y=deck-.082,pz=sideExit?c0+.01:z+.102;
      const rot=sideExit?AX:AZ;
      k.cyl(m.chrome,x,y,pz,.056,.512,16,rot);
      k.cyl(m.dark,x+(sideExit?d*.26:0),y,pz-(sideExit?0:.26),.043,.01,16,rot);
    }
  }
  const center=(bedBack+bedFront)/2,len=bedFront-bedBack;
  if(b.bed===1){
    k.box(m.rubber,0,sw+.049,center,w*1.788,.052,len,.022);
    for(let j=0;j<14;j++)k.box(m.dark,0,sw+.081,bedBack+(j+.5)*len/14,w*1.794,.014,.021);
  }
  if(b.bed===2||b.bed===3||b.bed===4){
    const height=g.top+(b.bed===3?.061:b.bed===4?.14:-.072);
    for(const d of [-1,1]){
      const xx=d*(w-.176),x=d*(w-.288);
      k.rod(m.dark,[xx,sw,bedFront-.261],[x,height,bedFront-.37],.046,12);
      k.rod(m.dark,[xx,sw,bedBack+.24],[x,height-.087,bedFront-.356],.041,12);
      k.box(m.dark,xx,sw+.048,center,.118,.083,len-.12,.021);
      if(b.bed===3||b.bed===4){
        k.rod(m.dark,[xx,sw,bedBack+.192],[x,height,bedBack+.266],.043,12);
        k.rod(m.dark,[x,height,bedBack+.266],[x,height,bedFront-.37],.037,12);
      }
    }
    k.rod(m.dark,[-w+.28,height,bedFront-.37],[w-.28,height,bedFront-.37],.049,12);
    if(b.bed===2){
      for(const d of [-1,1])k.cyl(m.chrome,d*w*.617,height,bedFront-.37,.055,.15,12,AX);
    }else k.rod(m.dark,[-w+.28,height,bedBack+.266],[w-.28,height,bedBack+.266],.049,12);
    if(b.bed===3){
      k.box(m.rubber,0,height+.054,center,w*1.74,.091,len*.97,.027);
      k.box(m.trim,0,height+.169,center,w*1.653,.221,len*.91,.074,undefined,0x9a7753);
      for(const d of [-1,1])k.box(m.dark,d*.41,height+.285,center,.071,.023,len*.881,.011);
      for(const d of [-1,1])k.box(m.trim,d*w*.427,bedY+.158,center,w*.706,.321,len*.592,.033,undefined,d>0?0xc74d29:0x53635c);
      k.box(m.dark,0,bedY+.334,center,w*1.66,.055,len*.643,.018);
    }
    if(b.bed===4){
      for(const d of [-1,1]){
        k.sphere(m.trim,d*.313,height+.095,center+.195,.237,.063,1.26,detail?30:12,d<0?0xe49a42:0x93dfc6);
        k.box(m.ivory,d*.313,height+.159,center+.195,.042,.006,1.614);
        k.box(m.dark,d*.313,height+.204,center-.62,.016,.134,.112,.007,[.25,0,0]);
      }
    }
  }
  if(b.bed===5||g.index===13){
    k.box(m.steel,0,sw-.041,bedFront-.264,w*1.76,.323,.479,.032);
    k.box(m.chrome,0,sw+.117,bedFront-.264,w*1.782,.027,.494,.01);
    k.box(m.dark,0,sw+.06,bedFront-.507,.105,.051,.021,.005);
  }
  if(g.index===9||b.body===2){
    k.rod(m.rubber,[-w-.025,sw-.04,g.cabFront+.224],[-w-.025,sw+.122,g.cabFront+.143],.059,10);
    k.rod(m.rubber,[-w-.025,sw+.096,g.cabFront+.156],[-g.roofWidth-.092,g.top+.049,g.roofFront+.109],.055,10);
    k.box(m.rubber,-g.roofWidth-.088,g.top+.082,g.roofFront+.145,.139,.135,.173,.029);
  }
  return gate;
}
