import * as T from 'three';
import {clamp,mix,wrap} from '../../shared/roads.mjs';
const center=new T.Vector3(),axis=new T.Vector3(),right=new T.Vector3(),up=new T.Vector3(),vertex=new T.Vector3();
const horizontal=new T.Vector3(0,1,0);
export class Lineup {
  constructor(game){this.game=game;this.enabled=false;this.reset()}
  reset(){
    this.angle=0;this.pitch=.197;this.zoom=1;this.snap=true;
    this.aim=new T.Vector3();this.span=8;
  }
  get studio(){return this.game.mode==='garage'}
  get available(){
    const g=this.game;
    if(!g.room.active||!g.others.size||g.draft||g.inspect||g.compare)return false;
    if(this.studio)return true;
    for(const q of g.others.values())if(q.model.root.visible&&q.model.root.position.distanceTo(g.local.root.position)<33)return true;
    return false;
  }
  set(value){
    const g=this.game;
    if(!value){
      const had=this.enabled;this.enabled=false;
      if(had&&this.studio){
        g.local.root.position.set(0,0,0);g.local.root.rotation.y=0;
        g.shop.snap=true;g.replicas();
      }
      if(had&&g.road)g.road.snap=true;
      return false;
    }
    if(!this.available){g.toast('Bring another truck to this garage or park close together.');return false}
    this.reset();this.enabled=true;return true;
  }
  orbit(dx,dy){
    this.angle=this.studio?clamp(this.angle-.005*dx,-.54,.54):wrap(this.angle-.005*dx);
    this.pitch=clamp(this.pitch+.003*dy,.024,this.studio?.507:1.19);
  }
  frame(camera,dt){
    const g=this.game,studio=this.studio;
    if(!this.available)return false;
    const crew=[{model:g.local,slot:g.room.slot}];
    for(const {model,other} of g.others.values()){
      if(studio||model.root.visible&&model.root.position.distanceTo(g.local.root.position)<33)crew.push({model,slot:other.slot});
    }
    crew.sort((a,b)=>a.slot-b.slot);
    const n=crew.length,portrait=camera.aspect<.96;
    if(studio){
      const columns=n<=4?n:3;
      crew.forEach(({model},i)=>{
        const row=Math.floor(i/columns),cols=row?n-columns:columns,order=i%columns-(cols-1)/2;
        const x=order*(n===2?4.038:n===3?3.963:3.558)+(row?.402:0),z=n<=4?.08:-7.087+row*7.587;
        model.root.position.set(x,0,z-.421*Math.abs(order));model.root.rotation.y=(n===2?.367:.047)-order*(n===2?.041:.106);
        model.root.visible=true;model.root.updateMatrixWorld();
      });
    }
    center.set(0,0,0);
    for(const {model} of crew)center.add(model.root.position);
    center.multiplyScalar(1/n);center.y+=n>4&&studio?.85:1.083;
    if(studio&&n>4)center.z+=2.17;
    const f=this.snap||g.prefs.motion?1:1-Math.exp(-6.9*dt);
    this.aim.lerp(center,f);
    const angle=this.angle+(studio?.055:g.local.root.rotation.y+.273);
    const pitch=this.pitch+(n>4&&studio?.18:0);
    axis.set(Math.sin(angle)*Math.cos(pitch),Math.sin(pitch),Math.cos(angle)*Math.cos(pitch));
    right.crossVectors(horizontal,axis).normalize();up.crossVectors(axis,right);
    const depth=studio?Math.min(12.96-this.aim.z,6.11/axis.y):Math.min(29,8.23+n*3.326);
    camera.position.copy(this.aim).addScaledVector(axis,depth);
    let extent=.21;
    // Fit the corners of each oriented body including tires, roof gear and
    // bumpers. In road photos these are their actual interpolated positions.
    for(const {model} of crew){
      const {g:q,root}=model;
      const width=q.half+.168;
      for(const x of [-width,width])for(const y of [0,q.top+q.t.sprung+.416])for(const z of [q.rear-.165,q.front+.21]){
        vertex.set(x,y,z).applyQuaternion(root.quaternion).add(root.position).sub(camera.position);
        const d=Math.max(.22,-vertex.dot(axis));
        extent=Math.max(extent,Math.abs(vertex.dot(right))/(d*camera.aspect*(studio?.904:.858)),Math.abs(vertex.dot(up))/(d*(portrait?.661:.783)));
      }
    }
    this.span=mix(this.span,extent,f);camera.fov=clamp(Math.atan(this.span/this.zoom)*360/Math.PI,18,133);
    camera.lookAt(this.aim);camera.updateProjectionMatrix();
    this.snap=false;return true;
  }
}
