// Deterministic room fixture. The real authority (server/club.mjs) and the
// real client transport (client/room.mjs with shared/predict.mjs) share one
// virtual clock and talk through a simulated network: latency, jitter,
// stalls, half-open sockets and clean drops. No ports, no wall-clock waits,
// and the same seed always produces the same run.
//
// Only the device-key handshake uses real asynchronous work (WebCrypto).
// Virtual time stands still while it completes.
import {Club} from '../server/club.mjs';
import {Room,generate} from '../client/room.mjs';
import {factory,tune} from '../shared/catalog.mjs';
import {vehicle,idle,DT} from '../shared/drive.mjs';
import {random,clamp,wrap} from '../shared/roads.mjs';

const ORIGIN='http://127.0.0.1:47321';
class Heap{
  constructor(){this.a=[]}
  get size(){return this.a.length}
  peek(){return this.a[0]}
  push(e){
    const a=this.a;a.push(e);
    for(let i=a.length-1;i>0;){
      const p=(i-1)>>1;
      if(a[p].time<a[i].time||(a[p].time===a[i].time&&a[p].order<a[i].order))break;
      [a[p],a[i]]=[a[i],a[p]];i=p;
    }
  }
  pop(){
    const a=this.a,top=a[0],last=a.pop();
    if(a.length){
      a[0]=last;
      for(let i=0;;){
        const l=2*i+1,r=l+1;let m=i;
        const less=(x,y)=>a[x].time<a[y].time||(a[x].time===a[y].time&&a[x].order<a[y].order);
        if(l<a.length&&less(l,m))m=l;
        if(r<a.length&&less(r,m))m=r;
        if(m===i)break;
        [a[m],a[i]]=[a[i],a[m]];i=m;
      }
    }
    return top;
  }
}
export class World{
  constructor({start=1_800_000_000_000,seed=7,...options}={}){
    this.t=start;this.heap=new Heap();this.order=0;this.seed=seed;this.rng=random(seed);
    this.origin=ORIGIN;this.up=true;this.options=options;this.drivers=[];
    this.boot();
    this.every(1000/60,()=>{if(this.up)this.club.step()});
    this.every(5000,()=>{if(this.up)this.club.keepAlive()});
  }
  boot(){
    // The authority's ids, codes and draws come from the seed as well, on a
    // stream of their own, so that a run can be replayed exactly.
    const draw=this.draw??=random(this.seed*7919+13);
    const entropy={bytes:n=>Buffer.from(Array.from({length:n},()=>Math.floor(draw()*256))),int:n=>Math.floor(draw()*n)};
    this.club=new Club({clock:{now:()=>Math.floor(this.t),mono:()=>this.t},entropy,...this.options});
  }
  at(time,fn){
    const e={time,order:this.order++,fn,dead:false};
    this.heap.push(e);return e;
  }
  after(ms,fn){return this.at(this.t+Math.max(0,ms),fn)}
  cancel(e){if(e)e.dead=true}
  every(ms,fn,phase=0){
    const origin=this.t+phase;let n=0;
    const fire=()=>{n++;this.at(origin+(n+1)*ms,fire);return fn()};
    this.at(origin+ms,fire);
  }
  // Advance virtual time, running everything due on the way.
  async run(ms){
    const end=this.t+ms;
    while(this.heap.size&&this.heap.peek().time<=end){
      const e=this.heap.pop();
      if(e.dead)continue;
      this.t=e.time;
      const r=e.fn();
      if(r&&typeof r.then==='function')await r;
    }
    this.t=end;
  }
  async until(test,limit=20000,step=10){
    for(let waited=0;waited<=limit;waited+=step){
      if(test())return true;
      await this.run(step);
    }
    throw Error('Timed out after '+limit+' virtual ms waiting for '+test);
  }
  // The authority's record of a driver, for assertions. Tests read it; the
  // drivers themselves only ever see what the wire gives them.
  member(driver){
    for(const r of this.club.rooms){const p=r.members.get(driver.room.self);if(p)return p}
    return null;
  }
  get room(){return [...this.club.rooms][0]??null}
  // Replace the authority process. A deploy shuts the old one down first; a
  // crash just takes every connection with it.
  restart({graceful=true}={}){
    if(graceful)this.club.shutdown();
    else for(const d of this.drivers)d.link?.sever();
    this.boot();
  }
}
// One TCP connection's worth of behaviour.
class Link{
  constructor(world,net,visitor){
    this.world=world;this.net=net;this.cut=false;this.closed=false;
    this.due={up:0,down:0};this.sent={up:0,down:0};
    const link=this,handlers={};
    this.handlers=handlers;
    this.client={readyState:0,bufferedAmount:0,onmessage:null,onclose:null,onerror:null,
      send(text){
        if(this.readyState!==1)return;
        // A black-holed socket keeps accepting writes into its buffer.
        if(link.cut){this.bufferedAmount+=text.length;return}
        link.sent.up+=text.length;
        link.carry('up',()=>link.emit('message',Buffer.from(text),false));
      },
      close(){
        if(this.readyState>=2)return;
        this.readyState=3;
        if(!link.cut)link.carry('up',()=>link.serverGone());
        world.after(0,()=>this.onclose?.({code:1000}));
      }};
    this.server={readyState:1,bufferedAmount:0,
      on(ev,fn){(handlers[ev]??=[]).push(fn)},
      send(text){
        if(this.readyState!==1||link.cut)return;
        link.sent.down+=text.length;
        link.carry('down',()=>link.client.readyState===1?link.client.onmessage?.({data:text}):undefined);
      },
      close(){
        if(this.readyState>=2)return;
        this.readyState=2;
        if(!link.cut)link.carry('down',()=>link.clientGone());
        // The closing handshake completes after a round trip, or never
        // arrives on a dead path and times out.
        world.after(link.cut?30000:net.up+net.down,()=>link.serverGone());
      },
      terminate(){world.after(0,()=>link.serverGone());if(!link.cut)link.carry('down',()=>link.clientGone())},
      ping(){if(!link.cut)world.after(net.up+net.down,()=>link.emit('pong'))}};
    // Nothing answers: the process is down, or this device has no network.
    if(!world.up||net.offline){this.closed=true;world.after(net.up+net.down+1,()=>this.clientGone());return}
    world.after(net.up,()=>{
      if(this.cut||this.closed)return;
      // The upgrade response reaches the client before anything sent after it.
      this.carry('down',()=>{if(!this.closed&&this.client.readyState===0)this.client.readyState=1});
      world.club.connect(this.server,world.origin,visitor);
    });
  }
  delay(direction){
    const n=this.net,base=direction==='up'?n.up:n.down;
    return Math.max(0,base+(n.jitter?(this.world.rng()*2-1)*n.jitter:0));
  }
  // In-order delivery: a held or slow packet delays the ones behind it.
  carry(direction,fn){
    const w=this.world,hold=this.net[direction==='up'?'holdUp':'holdDown']??0;
    const due=Math.max(this.due[direction],w.t+this.delay(direction),hold);
    this.due[direction]=due;
    w.at(due,()=>this.cut?undefined:fn());
  }
  emit(event,...args){
    const fns=this.handlers[event]??[];
    const results=fns.map(fn=>fn(...args));
    return results.some(r=>r&&typeof r.then==='function')?Promise.all(results):undefined;
  }
  serverGone(){
    if(this.server.readyState===3)return;
    this.server.readyState=3;this.emit('close');
  }
  clientGone(){
    const c=this.client;
    if(c.readyState===3)return;
    c.readyState=3;c.onclose?.({code:1006});
  }
  // The path dies without either end being told: a phone leaving Wi-Fi.
  blackhole(){this.cut=true}
  // Both ends learn the connection is over.
  sever(){
    if(this.closed)return;this.closed=true;
    this.world.after(0,()=>{this.serverGone();this.clientGone()});
  }
  refuse(){this.closed=true;this.world.after(1,()=>this.clientGone())}
}
const memoryStorage=()=>{
  const m=new Map();
  return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)};
};
// A headless player: the same loop client/main.mjs runs each frame, around
// the same Room, with scripted controls instead of a keyboard.
export class Driver{
  constructor(world,{up=0,down=0,jitter=0,fps=60,plain=false,build=factory(),alias=1,visitor='local',phase=0}={}){
    this.world=world;this.net={up,down,jitter,holdUp:0,holdDown:0};this.visitor=visitor;
    this.data={build,prefs:{alias},blocks:[],mutes:[],world:{time:1,weather:0}};
    this.storage=memoryStorage();
    this.v=vehicle();this.u=idle();this.t=tune(build);this.mode='garage';this.tickCarry=0;this.paused=false;
    this.control=()=>idle();this.inbox=[];this.notes=[];this.fixes=[];this.frames=0;this.state='solo';this.roster=null;
    this.room=new Room(this.data,m=>this.network(m),{
      socket:()=>(this.link=new Link(world,this.net,this.visitor)).client,
      origin:()=>world.origin,protocol:()=>'http:',secure:()=>true,offlineBuild:()=>false,
      storage:()=>this.storage,keys:async()=>this.keys??=await generate(),
      after:(fn,ms)=>world.after(ms,fn),cancel:e=>world.cancel(e),
      now:()=>Math.floor(world.t),mono:()=>world.t,online:()=>true,wake:fn=>{this.wake=fn}});
    this.room.plain=plain;
    this.lastFrame=0;this.skipUntil=0;this.steps=0;this.script=null;
    world.drivers.push(this);
    world.every(1000/fps,()=>this.frame(),phase);
  }
  get wet(){return (this.roster?.weather??this.data.world.weather)===2}
  get driving(){return this.mode==='drive'&&!this.paused&&this.room.active}
  network(m){
    switch(m.type){
      case 'status':this.state=m.state;if(m.message)this.notes.push(m.message);break;
      case 'entered':
        this.entered=m;this.resuming=m.resumed;this.enteredDrive=m.zone==='road';
        this.mode=m.zone==='road'?'drive':'garage';break;
      case 'room':
        this.roster=m;
        if(this.resuming&&this.room.me){
          this.resuming=false;
          if(this.room.me.zone==='garage')this.room.commit();
          this.room.privacy();
        }
        break;
      case 'snap':{
        const me=m.poses.find(o=>o.id===this.room.self);
        if(me&&this.room.me?.zone==='road'){
          const before={x:this.v.x,z:this.v.z,yaw:this.v.yaw};
          const fix=this.room.correct(this.v,me,this.t,this.wet);
          // What the player would have seen move without their input.
          const jump=Math.hypot(this.v.x-before.x,this.v.z-before.z);
          const along=(this.v.x-before.x)*Math.sin(before.yaw)+(this.v.z-before.z)*Math.cos(before.yaw);
          this.fixes.push({t:this.world.t,...fix,jump,along,turned:Math.abs(wrap(this.v.yaw-before.yaw))});
        }
        this.run=m.run;this.offer=m.offer;this.snap=m;break;
      }
      default:this.inbox.push(m);
    }
  }
  frame(){
    const now=this.world.t;
    if(now<this.skipUntil)return;
    // Same clamp as the player: a long frame loses simulation time.
    const dt=this.lastFrame?clamp((now-this.lastFrame)/1000,.001,.11):1/60;
    this.lastFrame=now;this.frames++;
    if(!this.driving)return;
    this.u=this.control(this)??idle();
    if(this.run&&!this.run.finish&&this.room.now<this.run.start)this.u=idle();
    this.tickCarry=Math.min(this.tickCarry+dt,.133);
    this.u=this.room.input(this.u);
    while(this.tickCarry>=DT-1e-9){
      // A recorded tape supplies the controls for each step it covers.
      if(this.script){
        const taped=this.script(this.steps);
        if(taped)this.u=this.room.input(taped);
      }
      this.room.tick(this.v,this.u,this.t,this.wet);
      this.tickCarry-=DT;this.steps++;
      this.onTick?.(this);
    }
    this.room.pump(this.v,this.u);
  }
  // The page freezes for `ms`: no frames, no input reported.
  hitch(ms){this.skipUntil=this.world.t+ms}
  // The device loses its network without either end being told, and stays
  // unreachable until `online()`.
  vanish(){this.net.offline=true;this.link?.blackhole()}
  online(){this.net.offline=false;return this.wake?.()}
  take(type,test=()=>true){
    const i=this.inbox.findIndex(m=>m.type===type&&test(m));
    return i<0?null:this.inbox.splice(i,1)[0];
  }
  async expect(type,test=()=>true,limit=5000){
    let found;
    await this.world.until(()=>!!(found=this.take(type,test)),limit);
    return found;
  }
  async host(){await this.room.start('host');await this.world.until(()=>this.room.active&&!!this.roster);return this}
  async join(code){await this.room.start('join',code);await this.world.until(()=>this.room.active&&!!this.roster);return this}
  send(type,body){return this.room.send(type,body)}
  async toRoad(){
    this.room.commit();
    if(!this.enteredDrive){this.v=vehicle(this.room.slot);this.enteredDrive=true}
    this.v.speed=0;this.v.turn=0;this.v.acc=0;this.v.angle=0;
    this.room.send('zone',{zone:'road'});this.mode='drive';this.tickCarry=0;
    await this.world.until(()=>this.room.me?.zone==='road');
  }
  async toGarage(){
    this.pause();this.paused=false;
    this.room.send('zone',{zone:'garage'});this.mode='garage';
    await this.world.until(()=>this.room.me?.zone==='garage');
  }
  // Opening a menu: finish reporting, then stop the truck on both sides.
  pause(){
    this.room.pump(this.v,this.u,true);
    this.u=idle();this.room.send('stop');
    this.v.speed=0;this.v.turn=0;this.v.acc=0;this.tickCarry=0;this.paused=true;
  }
  unpause(){this.paused=false}
}
// Controls that follow a line of road samples, like the route drivers in
// test/drive.test.mjs. `lane` is metres to the right of the centre line.
export function follow(line,{pace=17,lane=0,from=0}={}){
  let k=from;
  return d=>{
    const v=d.v;
    let best=Infinity,next=k;
    for(let j=k;j<Math.min(line.length,k+10);j++){
      const dist=(v.x-line[j].x)**2+(v.z-line[j].z)**2;
      if(dist<best){best=dist;next=j}
    }
    k=next;
    const aim=line[Math.min(k+5,line.length-1)],far=line[Math.min(k+11,line.length-1)];
    const error=wrap(Math.atan2(aim.x+lane*Math.cos(aim.yaw)-v.x,aim.z-lane*Math.sin(aim.yaw)-v.z)-v.yaw);
    const goal=Math.max(7,(typeof pace==='function'?pace(d):pace)-Math.abs(wrap(far.yaw-line[k].yaw))*10);
    return {gas:clamp((goal-v.speed)*.5+.15),brake:clamp((v.speed-goal)*.34),steer:clamp(-error*1.8,-1,1),hand:false};
  };
}
// A cellular link: every so often the path stalls one way for a moment and
// then delivers everything it was holding.
export function roughen(driver,{every=1800,ms=[120,320],until=Infinity}={}){
  const w=driver.world;
  const again=()=>{
    if(w.t>=until)return;
    const hold=ms[0]+w.rng()*(ms[1]-ms[0]);
    driver.net[w.rng()<.5?'holdUp':'holdDown']=w.t+hold;
    w.after(every*(.5+w.rng()),again);
  };
  w.after(every*w.rng(),again);
}
// Straight down the Redspan deck, the longest flat-out stretch on the map.
export const bridgeRun=d=>{
  const v=d.v,error=wrap(Math.atan2(16,162-v.z)-v.yaw);
  return {gas:1,brake:0,steer:clamp(-error*1.8,-1,1),hand:false};
};
export const meetup=async(world,count,options={})=>{
  const drivers=[];
  for(let i=0;i<count;i++){
    const d=new Driver(world,{alias:10+i,phase:i*2.7,...(typeof options==='function'?options(i):options)});
    if(i===0)await d.host();else await d.join(drivers[0].roster.code);
    drivers.push(d);
  }
  await world.until(()=>drivers.every(d=>d.roster?.crew.length===count));
  return drivers;
};
