// End-to-end route test and recording driver. Test observers may read the
// local authority's position. The sole inputs are two ordinary virtual pads.
import {clamp,wrap,nearRoad} from '../shared/roads.mjs';
export async function virtualPad(p){
  await p.addInitScript(()=>{
    const pad={connected:true,id:'Synthetic standard pad',mapping:'standard',buttons:Array.from({length:17},()=>({value:0,pressed:false})),axes:[0,0,0,0]};
    Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[pad]});
    window.driver=([steer,gas,brake,hand=0])=>{
      pad.axes[0]=steer;
      for(const [i,value] of [[6,brake],[7,gas],[0,hand]])pad.buttons[i]={value,pressed:value>.5};
    };
  });
}
export const dispatch=(p,controls)=>p.evaluate(u=>window.driver(u),controls);
export function wheelman(p,route){
  let cursor=0,peak=0,hits=0,peakSpeed=0,ticks=0;
  const {line}=route;
  return {
    get stats(){return {cursor,peak:+peak.toFixed(2),peakSpeed:+peakSpeed.toFixed(2),hits,ticks}},
    sample(v,offset=0){
      let best=Infinity,next=cursor;
      for(let j=cursor;j<Math.min(line.length,cursor+10);j++){
        const d=(v.x-line[j].x)**2+(v.z-line[j].z)**2;
        if(d<best){best=d;next=j}
      }
      cursor=next;
      const look=line[Math.min(cursor+5,line.length-1)];
      const far=line[Math.min(cursor+11,line.length-1)];
      const error=wrap(Math.atan2(look.x-v.x,look.z-v.z)-v.yaw);
      const curve=Math.abs(wrap(far.yaw-line[cursor].yaw));
      const goal=Math.max(7,17.8+offset-curve*10.2);
      const steer=clamp(-error*1.737,-1,1);
      const gas=clamp((goal-v.speed)*.51+.167),brake=clamp((v.speed-goal)*.36);
      const axis=Math.sign(steer)*(.145+Math.abs(steer)*.855);
      peak=Math.max(peak,nearRoad(v.x,v.z).d);peakSpeed=Math.max(peakSpeed,v.speed);
      if(v.impact>.18)hits++;
      ticks++;
      return dispatch(p,[axis,gas,brake]);
    },
    stop(){return dispatch(p,[0,0,0,1])}
  };
}
