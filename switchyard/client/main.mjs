import * as T from 'three';
import {receiveDesign,syncDesigns} from './design.mjs';
import {openGarage} from './save.mjs';
import {factory,validBuild,specOf,tune,aliasName,SIGNALS,fleet} from '../shared/catalog.mjs';
import {clamp,mix,wrap,routes,pointsOfInterest,nearRoad} from '../shared/roads.mjs';
import {vehicle,resetVehicle,drive,idle,DT,newRun,stepRun,samplePoses} from '../shared/drive.mjs';
import {isCode,cleanCode} from '../shared/wire.mjs';
import {rendererFor} from './art/light.mjs';
import {Workshop,workshopPads} from './art/workshop.mjs';
import {Cruise} from './art/cruise.mjs';
import {Truck} from './art/truck.mjs';
import {passing} from './art/passing.mjs';
import {Lineup} from './art/lineup.mjs';
import {Room} from './room.mjs';
import {crewChanged,crewName,radioSignal,drawRadio} from './crew.mjs';
import {Sound} from './audio.mjs';
import {Input} from './input.mjs';
import {byId,toolbar,hero,tools,panel,guide,categories} from './garage.mjs';
import {transferPhoto} from './photo.mjs';
import {cameraUI,roadUI,updateHUD,fmt} from './hud.mjs';
import {show,hide} from './sheets.mjs';
import {routeAction,attachUI} from './actions.mjs';
const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
const tabKey='switchyard.notes.v1';
const bootMsg=msg=>{byId('loadingText').textContent=msg;byId('loading').hidden=false};
function fail(error){
  console.error(error);
  bootMsg('Could not start the 3D view. Check that WebGL 2 and hardware acceleration are enabled, then reload.');
  if(!byId('retryLaunch')){
    const b=document.createElement('button');b.textContent='Reload';b.id='retryLaunch';b.onclick=()=>location.reload();byId('loading').append(b);
  }
}
export class Player{
  constructor(){
    this.store=openGarage();this.data=this.store.data;this.prefs=this.data.prefs;
    this.mode='garage';this.modal='';this.photo=false;this.tab=0;this.filter=0;this.grid=false;
    this.draft=null;this.designs=new Map();this.preview=null;this.inspect=null;this.compare=false;this.lights=true;this.settingsTab=0;
    this.v=vehicle();this.u=idle();this.run=null;this.offer=null;this.passStart=0;this.road=null;this.offscreen=false;
    this.room=new Room(this.data,m=>this.network(m));
    this.lineup=new Lineup(this);this.localPin=-1;this.lastSpot=-1;
    this.invite='';this.reveal=false;this.others=new Map();this.bubbles=new Map();this.signals=[];this.follow='';
    this.tickCarry=0;this.lastTick=0;this.lastSend=0;this.lastSnap=0;this.lastSaved=0;this.animation=0;
    this.lastDraw=0;this.schedule=0;this.average=0;this.fps=0;this.sampleStart=0;this.frameCount=0;
    this.epoch=0;this.changing=false;this.tier=1;this.lowCount=0;this.frozen=false;
    this.canvas=byId('view');this.root=byId('game');
    this.camera=new T.PerspectiveCamera(39,1,.035,1790);
    this.audio=new Sound(this.prefs);this.action=action=>routeAction(this,action).catch(e=>{console.error(e);this.toast('That action could not be completed.')});
    this.input=new Input(this.canvas,this.action,(x,y)=>this.orbit(x,y),d=>this.zoom(d),()=>this.modal?'modal':this.photo?'photo':this.mode);
    this.readInvite();
  }
  get editStore(){return this.draft?.store??this.store}
  get build(){return this.preview??this.inspect?.build??(this.compare?factory(this.editStore.data.build.id):this.editStore.data.build)}
  get pin(){return this.room.active?this.room.room?.pin??-1:this.localPin}
  get spot(){return this.mode==='drive'?pointsOfInterest.findIndex(p=>Math.hypot(p.x-this.v.x,p.z-this.v.z)<36):-1}
  get touch(){return this.prefs.touch||this.input.coarse}
  get now(){return this.room.active?this.room.now:Date.now()}
  get world(){return this.room.active&&this.room.room?this.room.room:this.data.world}
  get driving(){return this.mode==='drive'&&!this.modal&&!this.photo&&!this.changing&&!this.offscreen&&!this.frozen&&this.room.state!=='retry'}
  readInvite(){
    if(location.hash.startsWith('#join=')){
      const code=cleanCode(location.hash.slice(6));
      if(isCode(code))this.invite=code;
      if(location.protocol!=='file:')history.replaceState(null,'',location.pathname+location.search);
    }
  }
  async init(){
    await Promise.all([document.fonts.load('42px Anton'),document.fonts.load('16px Figtree'),document.fonts.load('750 16px Figtree')]);
    // Windows WebKit can stop compositing a resized WebGL canvas while it
    // still renders valid pixels. Keep a 2D presentation surface on that
    // specific port. Apple WebKit, Chromium and Firefox render directly.
    const indirect=/^Win/.test(navigator.platform)&&navigator.vendor==='Apple Computer, Inc.';
    const surface=indirect?document.createElement('canvas'):this.canvas;
    if(indirect)this.presentation=this.canvas.getContext('2d',{alpha:false});
    this.renderer=rendererFor(surface);
    this.autoTier=this.input.coarse||innerWidth<820?1:2;
    this.tier=this.prefs.tier?this.prefs.tier-1:this.autoTier;
    this.shop=new Workshop(this.renderer,this.tier);
    this.newTruck();this.updatePrefs(true);this.refresh(true);this.resize();
    const observer=new ResizeObserver(()=>this.resize());observer.observe(byId('stage'));
    addEventListener('resize',()=>this.resize());
    surface.addEventListener('webglcontextlost',e=>{
      e.preventDefault();this.stopForMenu();this.store.flush();this.frozen=true;
      bootMsg('Graphics paused. Restoring your saved garage…');
    });
    surface.addEventListener('webglcontextrestored',()=>location.reload());
    addEventListener('hashchange',()=>{this.readInvite();if(this.invite&&!this.room.active)show(this,'crew')});
    addEventListener('pagehide',()=>{this.store.flush();this.room.send('stop')});
    document.addEventListener('visibilitychange',()=>{
      this.offscreen=document.hidden;this.lastDraw=0;this.schedule=0;this.audio.focus(!document.hidden);
      if(document.hidden){this.input.clear();this.stopForMenu();this.store.flush();if(this.mode==='drive'&&!this.modal&&!this.photo)show(this,'pause')}
    });
    addEventListener('blur',()=>{
      if(this.mode==='drive'&&!this.photo&&!this.modal&&!this.changing)show(this,'pause');
    });
    attachUI(this);
    this.draw(1/60,performance.now());byId('loading').hidden=true;
    this.root.dataset.ready='true';
    requestAnimationFrame(()=>this.shop.prepPaint(this.renderer,this.camera));
    if(location.protocol==='https:'&&!globalThis.SY_OFFLINE&&'serviceWorker' in navigator){
      navigator.serviceWorker.register('./worker.js').catch(()=>this.toast('Offline caching is unavailable in this viewer.'));
    }
    if(this.invite&&!globalThis.SY_OFFLINE)show(this,'crew');
    else if(this.store.problem)this.toast(this.store.problem,5200);
    this.lastDraw=0;requestAnimationFrame(t=>this.tick(t));
  }
  newTruck(){
    const b=this.build;
    const id=JSON.stringify(b)+'|'+this.tier;
    if(this.modelKey===id)return;
    const old=this.local,previous=old?.build.id===b.id;
    const detail=this.tier===2?2:1;
    if(previous&&old.repaint(b,detail)){this.modelKey=id;return}
    const next=new Truck(b,detail);
    next.lights=this.lights;
    if(previous){
      next.gateOpen=old.gateOpen&&b.bed!==1;next.flex=old.flex;next.travel=old.travel;
      next.gate.rotation.x=old.gate.rotation.x;
    }
    if(this.mode==='drive')this.road.scene.add(next.root);
    else this.shop.scene.add(next.root);
    this.local=next;this.modelKey=id;
    this.canvas.dataset.vehicle=b.id;
    old?.destroy();
  }
  refresh(reset=false){
    this.root.classList.toggle('drive',this.mode==='drive');this.root.classList.toggle('garage',this.mode==='garage');
    this.root.classList.toggle('photo',this.photo);
    this.root.classList.toggle('designing',!!this.draft);
    this.root.classList.toggle('touch',this.touch);
    toolbar(this);
    if(this.mode==='garage'){
      hero(this);tools(this);panel(this,reset);guide(this);
      byId('workshop').inert=!!(this.inspect||this.compare);
    }else roadUI(this);
    cameraUI(this);
    this.root.dataset.mode=this.photo?'photo':this.mode;
    this.resize();
  }
  updatePrefs(initial=false){
    const p=this.prefs;
    const doc=document.documentElement;
    doc.classList.toggle('large',p.big);doc.classList.toggle('contrast',p.contrast);doc.classList.toggle('reduce',p.motion);
    this.root.classList.toggle('lefty',p.lefty);this.root.classList.toggle('touch',this.touch);
    if(p.motion)this.shop.auto=false;
    const tier=p.tier?p.tier-1:this.autoTier;
    if(!initial&&this.tier!==tier){
      this.tier=tier;
      this.shop.setTier(tier);this.road?.setTier(tier);
      this.newTruck();this.replicas();
    }
    let monitor=byId('monitor');
    if(p.stats&&!monitor){monitor=document.createElement('div');monitor.id='monitor';this.root.append(monitor)}
    if(monitor)monitor.hidden=!p.stats;
    this.audio.volume();this.resize();
    if(!initial){this.store.queue();toolbar(this);if(this.mode==='drive')roadUI(this)}
  }
  resize(){
    if(!this.renderer)return;
    const w=this.canvas.clientWidth,h=this.canvas.clientHeight;
    if(!w||!h)return;
    const target=[495000,1024000,2073600][this.tier];
    const scale=Math.min(devicePixelRatio||1,[1,1.58,2][this.tier],Math.sqrt(target/(w*h)));
    const bw=Math.max(1,Math.round(w*scale)),bh=Math.max(1,Math.round(h*scale));
    const resized=this.canvas.width!==bw||this.canvas.height!==bh||this.camera.aspect!==w/h;
    if(resized){
      this.renderer.setSize(bw,bh,false);
      if(this.presentation){this.canvas.width=bw;this.canvas.height=bh}
    }
    this.camera.clearViewOffset();this.camera.aspect=w/h;this.camera.updateProjectionMatrix();
    this.root.dataset.graphics=['Eco','Balanced','Showcase'][this.tier];
    if(resized){if(this.shop)this.shop.snap=true;if(this.road)this.road.snap=true}
  }
  orbit(x,y){
    if(this.lineup.enabled){this.lineup.orbit(x,y);return}
    if(this.mode==='garage'){
      const wasAuto=this.shop.auto;
      this.shop.orbit(x,y);
      if(wasAuto)tools(this);
      if(this.prefs.tutorial===0&&Math.abs(x)+Math.abs(y)>2){this.prefs.tutorial=1;guide(this);this.store.queue()}
    }else this.road?.rotate(x,y,this.photo);
  }
  zoom(factor){
    if(this.lineup.enabled){this.lineup.zoom=clamp(this.lineup.zoom*factor,.807,1.829);return}
    const stage=this.mode==='garage'?this.shop:this.road;if(!stage)return;
    stage.zoom=clamp(stage.zoom*factor,.735,this.mode==='garage'?this.shop.focus===3?1.5:2.334:this.photo?1.819:1.32);
    if(this.mode==='drive')stage.since=2;
  }
  toast(text,ms=2680){
    const el=byId(this.modal?'sheetToast':'toast');
    clearTimeout(this.toastTimer);
    for(const name of ['sheetToast','toast'])byId(name).classList.remove('visible');
    el.textContent=text;el.classList.add('visible');
    this.toastTimer=setTimeout(()=>el.classList.remove('visible'),ms);
  }
  refreshOffers(){toolbar(this)}
  refreshSheet(){if(this.modal)show(this,this.modal,this.modalArg,true)}
  stopForMenu(){
    this.u=idle();this.room.send('stop');
    if(this.mode==='drive'&&this.room.active){this.v.speed=0;this.v.turn=0;this.v.acc=0}
    this.tickCarry=0;
  }
  undoable(change){
    this.preview=null;this.inspect=null;this.compare=false;
    const ok=typeof change==='function'?change():this.editStore.apply(change);
    if(ok){
      this.audio.play('door_clunk',.162,1.4,.112);
      if(!this.draft){
        this.room.publish();syncDesigns(this);
        if(this.prefs.tutorial<2)this.prefs.tutorial=2;
      }
    }
    this.newTruck();this.refresh();
    return ok;
  }
  setPreview(build){
    if(!validBuild(build))return;
    this.preview=build;
    if(!this.previewRequest)this.previewRequest=requestAnimationFrame(()=>{this.previewRequest=0;this.newTruck()});
  }
  async changeMode(mode,network=true){
    if(this.changing||this.draft)return;
    hide(this);if(this.photo)this.setPhoto(false);
    if(this.mode===mode)return;
    this.changing=true;this.input.clear();this.stopForMenu();byId('toast').classList.remove('visible');
    try{
      if(mode==='drive'){
        this.inspect=null;this.compare=false;this.preview=null;this.newTruck();
        if(!this.road?.ready){
          bootMsg('Opening Pier 06…');await frame();await frame();
          this.road??=new Cruise(this.renderer,this.tier);
          while(!this.road.ready){this.road.prepare();await frame()}
        }
        if(network)this.room.commit();
        this.shop.auto=false;this.local.gateOpen=false;this.local.flex=0;this.road.reset();
        this.road.scene.add(this.local.root);
        if(!this.road.warmed){
          this.road.environment(this.world.time,this.world.weather);
          bootMsg('Warming up the coast.');
          await frame();
          await this.renderer.compileAsync(this.road.scene,this.camera);
          this.road.warmed=true;
        }
        this.local.initial=true;
        if(this.room.active&&!this.enteredDrive){this.v=vehicle(this.room.slot);this.enteredDrive=true}
        this.v.speed=0;this.v.turn=0;this.v.acc=0;this.v.angle=0;
        this.prefs.tutorial=4;this.store.flush();
        if(network)this.room.send('zone',{zone:'road'});
      }else{
        if(network)this.room.send('zone',{zone:'garage'});
        if(!this.room.active)this.run=null;
        this.follow='';this.shop.scene.add(this.local.root);this.shop.snap=true;this.local.root.position.set(0,0,0);
        this.local.root.rotation.set(0,0,0);this.local.initial=true;this.local.travel=0;
        this.v.speed=0;this.v.turn=0;
      }
      this.mode=mode;this.tickCarry=0;this.lastDraw=0;this.schedule=0;
      this.replicas();this.refresh();
      this.draw(1/60,performance.now());
      this.audio.play('door_clunk',.36);
      this.canvas.focus({preventScroll:true});byId('status').textContent=mode==='drive'?'Driving at the harbor':'Garage';
    }finally{this.changing=false;byId('loading').hidden=true}
  }
  setPhoto(value){
    hide(this);this.input.clear();this.stopForMenu();
    if(value){
      this.photoSpot=-1;this.photoAt=performance.now();this.filter=0;
      if(this.mode==='drive'){this.road.orbit=-2.224;this.road.tilt=.139;this.road.zoom=1;this.road.snap=true}
      else{this.shop.auto=false;if(this.shop.focus===5)this.shop.view(0)}
    }else{
      this.lineup.set(false);
      if(this.mode==='drive'&&this.run&&!this.room.active&&!this.run.finish)this.run.start+=performance.now()-this.photoAt;
      this.road?.reset();if(this.photoURL){URL.revokeObjectURL(this.photoURL);this.photoURL=''}
    }
    this.photo=value;this.refresh();this.canvas.focus({preventScroll:true});
  }
  async photoCapture(){
    if(!this.photo)return;
    this.draw(1/60,performance.now());
    const copy=document.createElement('canvas');copy.width=this.canvas.width;copy.height=this.canvas.height;
    transferPhoto(copy,this.canvas,this.filter);
    const blob=await new Promise(resolve=>copy.toBlob(resolve,'image/png'));
    if(!blob||!this.photo){this.toast('Could not capture this frame.');return}
    if(this.photoURL)URL.revokeObjectURL(this.photoURL);
    this.photoURL=URL.createObjectURL(blob);this.data.records.photos++;
    this.photoSpot=this.spot;
    if(this.photoSpot>=0)this.data.records.photoStops|=1<<this.photoSpot;
    this.store.queue();show(this,'photo-result');
  }
  async jump(to){
    await this.changeMode('drive');
    if(this.room.active)this.room.send('jump',{to});
    else resetVehicle(this.v,0,to);
    this.road.reset();this.u=idle();
  }
  async startRoute(index){
    await this.changeMode('drive');
    if(this.room.active)this.room.send('route',{index});
    else{resetVehicle(this.v,0,'start');this.run=newRun(index,this.now+3000)}
    this.road.reset();this.finishSeen=0;
  }
  soloTick(dt){
    if(!this.driving)return;
    this.u=this.input.sample(this.prefs.steer);
    const visit=this.spot;
    if(visit!==this.lastSpot&&visit>=0){
      this.data.records.discoveries|=1<<visit;this.store.queue();
    }
    this.lastSpot=visit;
    if(this.prefs.assist&&this.u.steer===0&&this.v.speed>2.4&&!this.u.hand){
      const {p,d}=nearRoad(this.v.x,this.v.z);
      if(p&&d<p.width&&(this.v.z>42||Math.abs(this.v.x)>20)){
        const err=wrap(p.yaw-this.v.yaw);
        if(Math.abs(err)<.461)this.u.steer=clamp(-err*.864,-.209,.209);
        else if(Math.abs(err)>2.683)this.u.steer=clamp(-wrap(err+Math.PI)*.864,-.209,.209);
      }
    }
    if(this.run&&!this.run.finish&&this.now<this.run.start)this.u=idle();
    this.tickCarry=Math.min(this.tickCarry+dt,.133);
    const t=this.local.g.t,s=this.v;
    while(this.tickCarry>=DT){
      const before=s.travel;
      drive(s,this.u,t,this.world.weather===2);
      if(!this.room.active)this.data.records.meters+=Math.max(0,s.travel-before);
      if(!this.room.active&&this.run&&!this.run.finish){
        if(stepRun(this.run,s,this.now))this.gateAward();
      }
      this.tickCarry-=DT;
    }
    if(this.room.active){
      const parked=!s.speed&&!this.u.gas&&!this.u.brake&&!this.u.hand&&!this.u.steer;
      if(performance.now()-this.lastSend>=(parked&&this.lastParked?690:47)){
        this.room.motion(this.u);this.lastSend=performance.now();this.lastParked=parked;
      }
    }
    if(performance.now()-this.lastSaved>6000){this.lastSaved=performance.now();this.store.queue()}
    if(s.impact>.24&&!this.hitTimer){
      if(this.prefs.vibrate)navigator.vibrate?.(43);
      this.hitTimer=setTimeout(()=>{this.hitTimer=0},540);
    }
  }
  gateAward(){
    this.audio.click(true);
    if(this.prefs.vibrate)navigator.vibrate?.(23);
    if(!this.run?.finish||this.finishSeen===this.run.start)return;
    this.finishSeen=this.run.start;const r=this.data.records;r.trips++;
    if(!this.run.mode){
      const i=this.run.route;r.best[i]=r.best[i]?Math.min(r.best[i],this.run.finish):this.run.finish;
    }
    this.toast((this.run.mode?'Crew finish · ':'Route complete · ')+fmt(this.run.finish,true),3200);
    this.store.flush();
  }
  bubble(id,index){
    let tag=this.bubbles.get(id);
    if(!tag){const el=document.createElement('span');el.className='name-tag speech';byId('labels').append(el);tag={el};this.bubbles.set(id,tag)}
    tag.el.textContent=SIGNALS[index];tag.until=performance.now()+2470;
    if(index===SIGNALS.length-1)this.audio.play('horn',id===this.room.self||id==='local'?.52:.327,1,.51);
    byId('status').textContent=SIGNALS[index];
  }
  signal(index){
    if(this.room.active)this.room.send('signal',{index});
    else this.bubble('local',index);
  }
  replicas(){
    const list=this.room.active?this.room.room?.crew??[]:[];
    const zone=this.mode==='drive'?'road':'garage';
    const live=list.filter(o=>o.id!==this.room.self&&o.zone===zone&&o.online);
    for(const [id,q] of this.others){
      if(!live.some(o=>o.id===id)){
        q.model.destroy();q.el.remove();this.others.delete(id);
      }
    }
    for(const [i,other] of live.entries()){
      const detail=zone==='garage'&&this.tier>0&&live.length<=2?1:0;
      const signature=JSON.stringify(other.build)+'|'+detail;
      let q=this.others.get(other.id);
      if(q&&q.signature!==signature&&q.model.repaint(other.build,detail))q.signature=signature;
      if(!q||q.signature!==signature){
        if(q){q.model.destroy();q.el.remove()}
        const model=new Truck(other.build,detail);
        const el=document.createElement('span');el.className='name-tag';byId('labels').append(el);
        q={model,el,signature,other};this.others.set(other.id,q);
        (zone==='road'?this.road:this.shop).scene.add(model.root);
      }
      const scene=zone==='road'?this.road.scene:this.shop.scene;
      if(q.model.root.parent!==scene)scene.add(q.model.root);
      q.other=other;q.model.lights=other.lights;
      q.el.textContent=aliasName(other.alias)+' · '+(other.slot+1);
      if(zone==='garage'){
        const [x,y,z,a]=workshopPads[i];q.model.root.position.set(x,y,z);q.model.root.rotation.y=a;
        q.model.pose(1/60);
      }
    }
    this.root.dataset.replicas=String(this.others.size);
    this.root.dataset.crew=String(list.filter(o=>o.online).length);
    crewChanged(this);
    if(this.photo)cameraUI(this);
  }
  network(m){
    switch(m.type){
      case 'status':
        this.root.dataset.connection=m.state;
        if(m.state==='solo'){
          this.roomTravel=null;
          if(this.run?.mode)this.run=null;
          this.offer=null;this.passStart=0;
          if(this.modal==='route-result'&&!this.run)hide(this);
          this.enteredDrive=false;this.lastReset=undefined;this.reveal=false;this.replicas();
          this.invite=this.room.active?'':this.invite;
          if(['member','report'].includes(this.modal))hide(this);
        }
        if(m.state==='retry')this.replicas();
        toolbar(this);if(this.modal==='crew')this.refreshSheet();
        if(m.message)this.toast(m.message,3450);
        break;
      case 'entered':
        if(!m.resumed)this.roomTravel=0;
        if(!m.resumed&&!this.lights)this.room.send('lights',{on:false});
        this.invite='';this.lastReset=undefined;this.root.dataset.connection='live';
        this.resuming=m.resumed;this.enteredDrive=m.zone==='road';
        if(!m.resumed)this.run=null;
        if(m.zone==='road'&&this.mode!=='drive')this.changeMode('drive',false);
        else if(m.zone==='garage'&&this.mode==='drive')this.changeMode('garage',false);
        this.toast(m.resumed?'Crew connection restored.':'Private meet connected.');
        break;
      case 'room':
        if(this.resuming&&this.room.me){
          this.resuming=false;
          if(this.room.me.zone==='garage')this.room.commit();
          else if(JSON.stringify(this.room.me.build)!==JSON.stringify(this.data.build)){this.store.apply(this.room.me.build);this.newTruck()}
          this.room.privacy();
        }
        this.replicas();toolbar(this);
        if(this.lastPin!==m.pin){
          if(m.pin>=0)this.toast('Meet at '+pointsOfInterest[m.pin].name+'.');
          this.lastPin=m.pin;
        }
        this.root.dataset.pin=String(m.pin??-1);
        if(['crew','member','map'].includes(this.modal))this.refreshSheet();
        if(this.mode==='drive'&&!this.photo)updateHUD(this,performance.now());
        break;
      case 'snap':{
        const me=m.poses.find(o=>o.id===this.room.self);
        if(me){
          // Odometer credit comes from accepted movement. Prediction,
          // corrections, travel jumps and a repeated snapshot earn nothing.
          if(this.roomTravel!=null)this.data.records.meters+=Math.max(0,me.travel-this.roomTravel);
          this.roomTravel=me.travel;
        }
        if(me&&this.room.me?.zone==='road'){
          const delta=Math.hypot(this.v.x-me.x,this.v.z-me.z);
          if(this.lastReset!==me.reset||delta>3.2){
            Object.assign(this.v,me);this.lastReset=me.reset;this.local.initial=true;
            if(this.road)this.road.snap=true;
          }else{
            const blend=delta>.62?.55:.24;
            for(const k of ['x','z','speed','angle','slip','turn','acc','lat','travel','reverse'])this.v[k]=mix(this.v[k],me[k],blend);
            this.v.yaw=wrap(this.v.yaw+wrap(me.yaw-this.v.yaw)*blend);
            this.v.impact=Math.max(this.v.impact,me.impact);
          }
        }
        const prev=this.run,prior=this.offer;
        this.run=m.run;this.offer=m.offer;
        if(this.run?.start===prev?.start&&this.run&&this.run.gate>prev.gate){
          this.gateAward();
          const who=this.room.room?.crew.find(o=>o.id===this.run.by);
          if(who&&!this.run.finish&&!this.prefs.muted&&!this.photo&&!this.modal){
            this.toast((who.id===this.room.self?'You':crewName(this,who))+' cleared gate '+this.run.gate+'.',1150);
          }
        }
        if(this.offer&&this.offer.start!==prior?.start&&this.offer.start!==this.passStart&&!this.prefs.muted&&!this.modal&&!this.photo){
          this.toast(routes[this.offer.route].name+' relay open. Join from Map or Crew.');
        }
        if(!this.run&&this.modal==='route-result')hide(this);
        if(['map','crew'].includes(this.modal)&&(this.run?.start!==prev?.start||this.run?.finish!==prev?.finish||
          this.offer?.start!==prior?.start||this.offer?.gate!==prior?.gate||this.run?.gate!==prev?.gate))this.refreshSheet();
        this.lastSnap=performance.now();break;
      }
      case 'design':receiveDesign(this,m);break;
      case 'offered':this.toast('Design sent for preview. Your own garage is unchanged.');break;
      case 'signal':
        radioSignal(this,m.id,m.index);
        break;
      case 'notice':this.toast(m.message);break;
      case 'receipt':hide(this);this.toast('Report held on this room server · '+m.receipt,5000);break;
    }
  }
  positionTag(el,model,offset=0){
    if(!model?.root.visible||this.photo){el.hidden=true;return}
    const pt=model.root.position.clone();pt.y+=model.g.top+model.g.t.sprung+.61+offset;pt.project(this.camera);
    if(Math.abs(pt.z)>1||Math.abs(pt.x)>1||Math.abs(pt.y)>1){el.hidden=true;return}
    const w=this.canvas.clientWidth,h=this.canvas.clientHeight;
    const side=offset?Math.min(w*.5,93):69;
    const x=Math.round(clamp((pt.x+1)*w/2,side,w-side)),y=Math.round((1-pt.y)*h/2);
    if(this.mode==='garage'){
      const hero=byId('hero'),top=hero.offsetTop+hero.offsetHeight;
      // Suppressed speech is still visible in the separate crew radio.
      if(y<top+(offset?43:35)&&(w<744||x<426||x>w-246)||y>h-64){el.hidden=true;return}
    }
    el.hidden=false;
    el.style.transform='translate(-50%, -100%) translate('+x+'px,'+clamp(y,47,h-18)+'px)';
  }
  draw(dt,now){
    const driveMode=this.mode==='drive',motion=!this.prefs.motion;
    this.animation+=dt;
    const s=driveMode?this.v:null;
    this.local.pose(dt,s,motion,this.animation,driveMode?this.prefs.camera===2&&!this.photo&&!this.input.lookBack:this.shop.focus===5);
    let scene;
    if(driveMode){
      this.road.update(this.camera,this.local,this.v,dt,this.animation,{time:this.world.time,weather:this.world.weather,camera:this.prefs.camera,motion,photo:this.photo,run:this.run,hide:this.photo,back:this.input.lookBack});
      scene=this.road.scene;
    }else{
      this.shop.update(this.camera,this.local,dt,motion?this.animation:0,motion);
      scene=this.shop.scene;
    }
    let fading=false;
    for(const [id,q] of this.others){
      if(driveMode){
        const p=samplePoses(this.room.slots.get(id)??[],this.room.now-113);
        if(p)q.model.pose(dt,p,motion,this.animation);
        q.model.root.visible=!!p&&Math.hypot(p.x-this.v.x,p.z-this.v.z)<[72,150,242][this.tier];
        if(q.model.root.visible){
          q.passing??=passing(q.model);
          if(q.passing(this.local,this.photo?null:this.camera.position)<.32)fading=true;
        }
      }else{
        if(q.passing)q.passing(null);
        if(q.model.nod>0||q.model.settling)q.model.pose(dt,null,motion,this.animation);
        q.model.root.visible=this.camera.position.distanceTo(q.model.root.position)>4.17;
      }
    }
    if(this.fading!==fading){
      this.fading=fading;this.root.dataset.passing=String(fading);
    }
    if(this.lineup.enabled){
      if(!this.lineup.frame(this.camera,dt)){
        this.lineup.set(false);cameraUI(this);this.toast('Back to a solo photo. No nearby crew.');
      }else if(driveMode)this.road.sky.update(this.camera,this.road.playTime);
      else this.shop.sea.update(this.camera,this.prefs.motion?0:this.animation);
    }
    // Keep the subject above the bottom controls, especially on smaller phones.
    const w=this.canvas.clientWidth,h=this.canvas.clientHeight;
    const offset=!this.photo&&h>0?Math.round(driveMode?
      (this.prefs.camera<2?(this.touch&&w<h?Math.max(15,Math.min(54,185-h*.174)):h<500?h*.076:0):0)
      :this.shop.focus===5?0:h<420?h*.052:h*.019):0;
    if(offset)this.camera.setViewOffset(w,h,0,offset,w,h);
    else if(this.camera.view?.enabled)this.camera.clearViewOffset();
    if(driveMode)this.road.mirrors.update(this.road,this.renderer,this.camera,this.local,now,
      this.prefs.camera===2&&!this.photo&&!this.input.lookBack);
    this.renderer.render(scene,this.camera);
    if(this.presentation)this.presentation.drawImage(this.renderer.domElement,0,0);
    for(const [id,q] of this.others){
      if(this.prefs.hideNames||this.bubbles.has(id))q.el.hidden=true;
      else this.positionTag(q.el,q.model);
    }
    for(const [id,p] of this.bubbles){
      if(p.until<now){p.el.remove();this.bubbles.delete(id);continue}
      this.positionTag(p.el,id==='local'||id===this.room.self?this.local:this.others.get(id)?.model,.08);
    }
    drawRadio(this,now);
    if(driveMode&&!this.photo)updateHUD(this,now);
    this.audio.tick(dt,this.v,this.driving,this.u.gas,this.local.rev,this.world.weather===2,this.build.engine);
    this.frameCount++;
    if(this.prefs.stats){
      if(this.sampleLast&&now>this.sampleLast)(this.frameTimes??=[]).push(now-this.sampleLast);
      this.sampleLast=now;
    }else{this.sampleLast=0;this.frameTimes=null}
    if(now-this.sampleStart>=1000){
      this.fps=1000*this.frameCount/(now-this.sampleStart);
      this.frameCount=0;this.sampleStart=now;
      const render=this.renderer.info.render;
      if(this.frameTimes?.length){
        this.frameTimes.sort((a,b)=>a-b);
        this.canvas.dataset.p95=String(Math.round(this.frameTimes[Math.floor(this.frameTimes.length*.95)]*10)/10);
        this.canvas.dataset.fps=String(Math.round(this.fps*10)/10);
        this.canvas.dataset.textures=String(this.renderer.info.memory.textures);
        this.canvas.dataset.geometry=String(this.renderer.info.memory.geometries);
        this.canvas.dataset.sample=String(Math.round(now));this.frameTimes=[];
      }
      this.canvas.dataset.calls=String(render.calls);this.canvas.dataset.triangles=String(render.triangles);
      if(this.prefs.stats&&byId('monitor'))byId('monitor').textContent=Math.round(this.fps)+' fps · '+this.canvas.width+'×'+this.canvas.height+' · '+this.root.dataset.graphics;
      if(this.prefs.tier===0&&this.tier>0&&now>5000){
        this.lowCount=this.fps<(this.prefs.frame===1?22:34)?this.lowCount+1:0;
        if(this.lowCount>=4){this.autoTier=this.tier-1;this.lowCount=0;this.updatePrefs()}
      }
    }
  }
  tick(now){
    if(this.offscreen||this.frozen||this.changing){requestAnimationFrame(t=>this.tick(t));return}
    const limit=[60,30,0][this.prefs.frame],interval=limit?1000/limit:0;
    if(this.schedule>now+.77){requestAnimationFrame(t=>this.tick(t));return}
    this.schedule=Math.max(now-interval*.51,this.schedule)+interval;
    const dt=this.lastDraw?clamp((now-this.lastDraw)*.001,.001,.11):1/60;
    this.lastDraw=now;
    this.input.poll(dt);this.soloTick(dt);
    this.draw(dt,now);
    requestAnimationFrame(t=>this.tick(t));
  }
}
if(typeof document!=='undefined')new Player().init().catch(fail);
