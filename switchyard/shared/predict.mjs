// Client-side prediction against an authoritative truck. No DOM, no sockets:
// the browser player and the network fixtures in test/ run this same code.
//
// Every fixed step the driver simulates is numbered and reported to the room
// once. The authority integrates those steps in order and returns its pose
// with the number of the last step it has accounted for. Replaying the steps
// it has not reached yet, on top of that pose, gives the present position the
// authority will agree with. When the replay matches the local truck (the
// normal case, because both sides run shared/drive.mjs on identical numbers)
// nothing is touched, so online steering is exactly solo steering. A real
// difference is eased in over a few frames instead of being pulled toward a
// stale position.
import {drive,DT} from './drive.mjs';
import {wrap} from './roads.mjs';
import {packInput,unpackInput,STREAM} from './wire.mjs';

const BODY=['x','z','yaw','speed','travel','angle','turn','slip','acc','lat','gear','impact','surface','reverse'];
const EASED=['x','z','speed','travel','angle','turn','slip','acc','lat','reverse'];
// Poses arrive in millimetres and 1e-4 rad. Anything inside this band is
// rounding, not disagreement.
export const TOLERANCE=Object.freeze({position:.03,yaw:.003,speed:.04});
// Past this many metres the truck is placed rather than eased.
export const SNAP=6;
// Share of an outstanding correction applied per fixed step (90 ms constant).
export const EASE=1-Math.exp(-DT/.09);
// Unacknowledged steps kept for replay: four seconds.
export const PENDING=240;
// A parked truck with centred controls stops reporting steps, so a meet at
// the pier costs no upstream traffic. The residual motion below this band
// is far inside TOLERANCE.
export const settled=(v,u)=>v.speed===0&&v.impact===0&&!u.gas&&!u.brake&&!u.steer&&!u.hand&&
  Math.abs(v.turn)<1e-3&&Math.abs(v.angle)<1e-3&&Math.abs(v.slip)<1e-3;
export const bodyOf=pose=>{const s={};for(const k of BODY)s[k]=pose[k];return s};
const sameInput=(step,p)=>step[0]===p[0]&&step[1]===p[1]&&step[2]===p[2]&&step[3]===p[3];

export class Predictor{
  constructor(){
    this.tick=0;          // number of the last step reported or waiting to be
    this.epoch=-1;        // authority reset counter this truck has adopted
    this.pending=[];      // steps the authority has not accounted for yet
    this.out=[];this.outTicks=0;this.resting=false;
    this.fix=null;
    this.stats={steps:0,replayed:0,eased:0,snapped:0,resets:0,lost:0,worst:0};
  }
  // Controls as both sides will integrate them.
  input(u){return unpackInput(packInput(u))}
  // One fixed step of the local truck. `u` must come from input().
  step(v,u,tune,wet=false){
    // Until the authority has placed this truck there is nothing to predict
    // from. Holding for that one round trip avoids driving off and being
    // put back.
    if(this.epoch<0)return false;
    const live=!settled(v,u);
    if(live){
      const p=packInput(u),last=this.out.at(-1);
      this.tick++;this.stats.steps++;
      this.pending.push({n:this.tick,u});
      if(this.pending.length>PENDING)this.pending.shift();
      if(last&&sameInput(last,p)&&last[4]<STREAM.maxRun)last[4]++;else this.out.push([...p,1]);
      this.outTicks++;
    }
    this.resting=!live;
    drive(v,u,tune,wet);
    if(this.fix)this.ease(v);
    return live;
  }
  ease(v){
    const f=this.fix;
    for(const k of EASED){const part=f[k]*EASE;v[k]+=part;f[k]-=part}
    const turn=f.yaw*EASE;v.yaw=wrap(v.yaw+turn);f.yaw-=turn;
    if(Math.hypot(f.x,f.z)<1e-3&&Math.abs(f.yaw)<1e-4&&Math.abs(f.speed)<1e-3)this.fix=null;
  }
  // The next `drive` body for the wire, or null when a batch is not ready.
  // `force` sends whatever is waiting, for example before a pause.
  flush(force=false){
    if(!this.outTicks||!(force||this.resting||this.outTicks>=STREAM.batch||this.out.length>=STREAM.maxSteps))return null;
    const steps=this.out,seq=this.tick,waiting=this.outTicks;
    let ticks=waiting;
    this.out=[];this.outTicks=0;
    // A long hitch can exceed one message. Report the newest steps and treat
    // the oldest as never driven.
    while(steps.length>STREAM.maxSteps||ticks>STREAM.maxTicks)ticks-=steps.shift()[4];
    if(ticks<waiting){
      const from=seq-waiting+1,first=seq-ticks+1;
      this.forget(n=>n>=from&&n<first);
    }
    return {seq,e:this.epoch,steps,ticks};
  }
  // Steps the transport could not deliver never reach the authority, so the
  // replay must not count them either.
  lost(message){
    const first=message.seq-message.ticks+1;
    this.forget(n=>n>=first&&n<=message.seq);
  }
  forget(match){
    const before=this.pending.length;
    this.pending=this.pending.filter(q=>!match(q.n));
    this.stats.lost+=before-this.pending.length;
  }
  // Authoritative pose for this truck. Returns what changed so the view can
  // decide whether to cut the camera.
  reconcile(v,me,tune,wet=false){
    if(me.reset!==this.epoch){
      this.epoch=me.reset;this.pending=[];this.out=[];this.outTicks=0;this.fix=null;
      Object.assign(v,bodyOf(me));this.stats.resets++;
      return {reset:true,snapped:true,error:0,replayed:0};
    }
    let done=0;
    while(done<this.pending.length&&this.pending[done].n<=me.ack)done++;
    if(done)this.pending.splice(0,done);
    const now=bodyOf(me);
    for(const q of this.pending)drive(now,q.u,tune,wet);
    this.stats.replayed+=this.pending.length;
    const dx=now.x-v.x,dz=now.z-v.z,error=Math.hypot(dx,dz),yaw=wrap(now.yaw-v.yaw);
    if(error>this.stats.worst)this.stats.worst=error;
    if(now.impact>v.impact)v.impact=now.impact;
    if(error>SNAP){
      Object.assign(v,now);this.fix=null;this.stats.snapped++;
      return {reset:false,snapped:true,error,replayed:this.pending.length};
    }
    if(error<TOLERANCE.position&&Math.abs(yaw)<TOLERANCE.yaw&&Math.abs(now.speed-v.speed)<TOLERANCE.speed){
      this.fix=null;
      return {reset:false,snapped:false,error,replayed:this.pending.length};
    }
    const fix={yaw};
    for(const k of EASED)fix[k]=now[k]-v[k];
    this.fix=fix;this.stats.eased++;
    return {reset:false,snapped:false,eased:true,error,replayed:this.pending.length};
  }
}
