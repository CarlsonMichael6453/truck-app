import * as T from 'three';
import {Kit,PI,TAU,AX,RX,std,canvasTexture,group} from './kit.mjs';
import {options} from '../../shared/catalog.mjs';
const rubberNames=['H / T','A / T','M / T','CLASSIC','SPORT','SAND'];
function sidewall(b,t,rim,bright){
  const map=canvasTexture(512,512,(c,w,h)=>{
    c.translate(256,256);
    const ratio=rim/t.radius;
    c.strokeStyle=bright?'#efe7d6':'#343539';
    c.lineWidth=b.tire===3?Math.min(53,145*(1-ratio)):2;
    c.beginPath();c.arc(0,0,256*(ratio+(1-ratio)*(b.tire===3?.55:.29)),0,TAU);c.stroke();
    if(b.tire===3)return;
    c.font='bold '+Math.min(25,Math.round(112*(1-ratio)))+'px Figtree,sans-serif';
    c.textAlign='center';c.textBaseline='middle';
    c.fillStyle=bright?'#f7f1dd':'#545756';
    const r=256*(ratio+(1-ratio)*.599);
    function arc(text,theta){
      const delta=16/r;
      for(let i=0;i<text.length;i++){
        c.save();c.rotate(theta+(i-(text.length-1)/2)*delta);c.fillText(text[i],0,-r);c.restore();
      }
    }
    arc('S W I T C H Y A R D',0);
    arc(rubberNames[b.tire]+'   •   '+Math.round(t.radius*78.74)+'  ×  '+b.diameter,PI);
    for(const s of [-1,1])for(let j=-4;j<=4;j++){
      c.save();c.rotate(PI/2*s+j*.048);c.fillRect(-2,-r-5,4,10);c.restore();
    }
  });
  return std(0xffffff,.68,.03,{map,alphaTest:.42,polygonOffset:true,polygonOffsetFactor:-1});
}
export function rollingStock(b,t,m,detail=2,dual=false){
  const kit=new Kit('Tread & rim'),r=t.radius;
  const width=dual?.225:Math.min(.375,.243+b.rubber*.014+(b.tire===2?.039:b.tire===4?.052:0));
  const rim=Math.min(b.diameter*.0127,r*.77);
  const half=width*.5,n=detail===0?20:detail===1?32:56;
  const mud=b.tire===2,all=b.tire===1;
  const tr=detail?mud?.019:all?.012:b.tire===5?.014:.006:0;
  const tread=r-tr;
  const outer=half*1.018,face=half+.006;
  const profile=[
    [-half*.94,rim*.93,.73],[-half*1.02,(rim+tread)*.5,.91],[-half*.99,tread*.92,1],[-half*.85,tread*.986,.9],
    [-half*.63,tread,.93],[0,tread,.89],[half*.63,tread,.93],[half*.85,tread*.986,.96],[half*.99,tread*.92,.96],
    [outer,rim+(tread-rim)*.56,1],[half*1.01,rim+.017,.85],[half*.98,rim*.96,.75]
  ];
  kit.patch(m.rubber,n,profile.length-1,(u,v,i,j)=>{const [x,y,k]=profile[j];return [x,y*Math.cos(u*TAU),y*Math.sin(u*TAU),k]});
  if(detail){
    for(const rr of [rim+.012,tread*.911])kit.ring(m.rubber,outer-.002,0,0,rr,.004,n,RX,0xc4c4c4,4);
    if(detail===2||b.tire===3){
      const lettering=sidewall(b,t,rim,all||mud||b.tire===3);
      kit.plane(lettering,outer+.003,0,0,r*2,r*2,RX);
    }
    const count=mud?32:all?39:b.tire===5?27:48;
    const layers=detail===1?2:mud||all?4:3;
    const band=width*.92/layers;
    for(let i=0;i<count;i++)for(let j=0;j<layers;j++){
      const theta=(i+(j%2)*.34)*TAU/count,x=(j-(layers-1)*.5)*band;
      const radius=tread+tr*.28-(j===0||j===layers-1?.005:0);
      const treadAngle=(j<layers*.5?-1:1)*(mud?.32:all?.19:b.tire===5?.44:.085);
      const q=new T.Quaternion().setFromEuler(new T.Euler(theta,treadAngle,0,'XYZ'));
      kit.box(m.rubber,x,Math.cos(theta)*radius,Math.sin(theta)*radius,band*.94,tr*1.4+.005,TAU*r/count*(mud?.64:all?.75:.89),0,q,(i+j)%3===1?0xeeeeee:0xffffff);
    }
  }
  const finish=[0xdce1e6,0x393e45,0xad7945,0xffefd2,0xcb703c,b.paint][b.rim];
  const alloy=std(finish,b.rim===1?.31:.22,b.rim===3||b.rim===5?.45:.81,{side:T.DoubleSide});
  kit.cyl(m.dark,-half*.32,0,0,rim*1.02,width*.514,n,AX,0x989ca1);
  kit.cyl(m.steel,half*.315,0,0,rim*.8,.017,n,AX,0x8b8782);
  kit.ring(m.chrome,face-.004,0,0,rim*.99,.013,n,RX,0xd5d8d6,detail?7:4);
  kit.ring(alloy,face-.021,0,0,rim*.90,.014,n,RX,0xffffff,5);
  if(detail){
    kit.ring(m.dark,face-.03,0,0,rim*.83,.008,n,RX,0x999999,4);
    for(let i=0;i<(detail===1?10:20);i++){
      const a=i*TAU/(detail===1?10:20);
      kit.cyl(m.dark,half*.315+.0095,Math.cos(a)*rim*.695,Math.sin(a)*rim*.695,.006,.003,5,AX);
    }
  }
  const spokes=[5,5,10,8,9,12,6,5,7,12,6,8][b.wheel],deep=b.wheel===6,fan=[4,9,11].includes(b.wheel);
  const depth=deep?.054:b.wheel===2?.028:.02,style=b.wheel;
  const thickness=[.17,.084,.1,.165,.145,.041,.15,.3,.16,.12,.21,.12][style]*rim;
  const point=(a,k,x)=>[x,Math.cos(a)*rim*k,Math.sin(a)*rim*k];
  if(style===2||style===7||style===9){
    // Form actual recessed apertures. The fixed caliper and rotor can
    // be seen through the wheel as the face rotates around the hub.
    const a0=style===2?.565:.514,a1=style===7?.807:style===2?.805:.832,plane=face-depth;
    const slices=detail?12:6,bands=detail?6:3;
    const disc=(u,v,r0,r1,d)=>point(u*TAU,mixRadius(r0,r1,v),d);
    const mixRadius=(a,b,v)=>a+(b-a)*v;
    kit.patch(alloy,spokes*bands,1,(u,v)=>disc(u,v,.279,a0,plane));
    kit.patch(alloy,spokes*bands,1,(u,v)=>disc(u,v,a1,.926,plane));
    for(let i=0;i<spokes;i++){
      const step=TAU/spokes,a=i*step;
      function cut(u,v,back=0){
        const freq=v*PI;
        const radius=mixRadius(a0,a1,.5-.5*Math.cos(freq));
        const opening=style===2?.117*Math.sin(freq)/radius:style===7?.292*Math.pow(Math.sin(freq),.303):.077*Math.sin(freq);
        const bias=style===9?.128*(v-.5)*Math.sin(freq):0;
        return point(a+bias+mixRadius(opening,step-opening,u),radius,plane-back);
      }
      kit.patch(alloy,bands,slices,(u,v)=>cut(u,v));
      for(const d of [0,1])kit.patch(alloy,1,slices,(u,v)=>[...cut(d,v,u*.017),1-u*.58],d>0);
    }
  }else{
    for(let i=0;i<spokes;i++){
      const a=i*TAU/spokes;
      const pair=style===1||style===5;
      for(const s of pair?[-1,1]:[1]){
        const start=a+(pair?s*.014:0),end=a+(pair?s*(style===5?.32:.19):fan?.33:0);
        const w=thickness/rim;
        const pts=[point(start-w*(fan?1.6:1.1),.24,face-depth),point(end-w*.61,.926,face-.009),
          point(end+w*(style===10?.68:.45),.926,face-.009),point(start+w*1.15,.24,face-depth)];
        const rear=pts.map(([x,y,z])=>[x-.025,y,z]);
        kit.quad(alloy,...pts);
        for(let j=0;j<4;j++)kit.quad(alloy,pts[j],rear[j],rear[(j+1)%4],pts[(j+1)%4],0xa9abad);
        if(detail&&[0,1,4,6,8].includes(style))kit.rod(m.chrome,pts[0],pts[1],.0028,4);
      }
    }
  }
  if(style===3){
    kit.ring(alloy,face+.008,0,0,rim*.94,.023,n,RX,0xaaaaaa);
    const bolts=detail?22:12;
    for(let i=0;i<bolts;i++)kit.cyl(m.chrome,...point(i*TAU/bolts,.94,face+.032),.007,.008,6,AX);
  }
  const hub=face-depth+.006;
  kit.cyl(alloy,hub,0,0,rim*.33,.028,16,AX);
  kit.cyl(m.dark,hub+.018,0,0,rim*.166,.021,16,AX);
  kit.cyl(m.chrome,hub+.032,0,0,rim*.123,.01,14,AX);
  if(detail){
    for(let i=0;i<6;i++)kit.cyl(m.chrome,...point(i*TAU/6,.247,hub+.02),.009,.018,6,AX);
    kit.cyl(m.dark,face+.018,rim*.92,0,.005,.021,6,AX);
  }
  const wheel=kit.finish(null,{cast:detail>0});
  return {wheel,width,rim,half};
}
export function brakeKit(m,rim,half,detail){
  const k=new Kit('Brake caliper');
  k.box(m.trim,half*.386,0,-rim*.67,.034,rim*.63,rim*.19,detail===2?.014:0,undefined,0xd13624);
  if(detail>0)for(const y of [-1,0,1])k.box(m.trim,half*.386+.018,y*.035,-rim*.67,.004,.007,.028,0,undefined,0xfad8ae);
  return k.finish(null,{cast:false});
}
