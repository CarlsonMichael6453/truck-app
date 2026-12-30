import {clamp,mix,random} from '../shared/roads.mjs';
const fx=['engine_idle','engine_mid','engine_high','door_clunk','tailgate','horn','thud_a','skid_a'];
const files=()=>globalThis.SY_MEDIA||{};
export class Sound{
  constructor(prefs){
    this.prefs=prefs;this.samples={};this.loops=[];this.cool={};this.ready=false;
    this.engineLevel=0;this.suspended=false;
    this.failed=!(window.AudioContext||window.webkitAudioContext);
    const unlock=e=>{if(e.isTrusted)this.start()};
    addEventListener('pointerdown',unlock,{passive:true});addEventListener('keydown',unlock);
  }
  async start(){
    if(!this.prefs.sound||this.failed)return;
    if(this.ctx){
      if(this.ctx.state==='suspended'&&!this.suspended)await this.ctx.resume().catch(()=>{});
      return;
    }
    try{
      const a=this.ctx=new (window.AudioContext||window.webkitAudioContext)();
      const master=this.master=a.createGain(),limiter=a.createDynamicsCompressor();
      limiter.threshold.value=-11;limiter.ratio.value=8;
      master.gain.value=0;master.connect(limiter);limiter.connect(a.destination);
      const noise=a.createBuffer(1,a.sampleRate*3,a.sampleRate),p=noise.getChannelData(0),rng=random(1019);
      let prev=0;
      for(let j=0;j<p.length;j++)p[j]=prev=prev*.75+(rng()*2-1)*.25;
      const wind=a.createBufferSource(),low=this.low=a.createBiquadFilter(),volume=this.wind=a.createGain();
      wind.buffer=noise;wind.loop=true;low.type='lowpass';low.frequency.value=480;volume.gain.value=0;
      wind.connect(low);low.connect(volume);volume.connect(master);wind.start();
      await Promise.all(fx.map(async key=>{
        const res=await fetch(files()[key]||'./audio/'+key+'.wav');
        if(!res.ok)throw Error('sample unavailable');
        this.samples[key]=await a.decodeAudioData(await res.arrayBuffer());
      }));
      for(const key of fx.slice(0,3)){
        const src=a.createBufferSource(),gain=a.createGain();src.buffer=this.samples[key];src.loop=true;
        gain.gain.value=0;src.connect(gain);gain.connect(master);src.start();
        this.loops.push({src,gain});
      }
      this.ready=true;this.volume();
    }catch{this.failed=true}
  }
  volume(){
    if(!this.ctx||!this.master)return;
    const p=this.prefs;
    this.master.gain.setTargetAtTime(p.sound&&!this.suspended?p.master*.009:0,this.ctx.currentTime,.035);
  }
  focus(on){
    this.suspended=!on;this.volume();if(!this.ctx)return;
    if(on&&this.prefs.sound)this.ctx.resume().catch(()=>{});
    else this.ctx.suspend().catch(()=>{});
  }
  play(key,gain=.38,rate=1,limit=.12){
    if(!this.ready||!this.prefs.sound||this.suspended)return;
    const a=this.ctx,now=a.currentTime;
    if(now<(this.cool[key]||0))return;
    this.cool[key]=now+limit;
    const src=a.createBufferSource(),amp=a.createGain();
    src.buffer=this.samples[key];src.playbackRate.value=rate;amp.gain.value=gain*this.prefs.effects/100;
    src.connect(amp);amp.connect(this.master);src.onended=()=>{src.disconnect();amp.disconnect()};
    src.start();
  }
  click(strong=false){
    if(!this.ready||this.suspended||!this.prefs.sound)return;
    const a=this.ctx,t=a.currentTime,src=a.createOscillator(),amp=a.createGain();
    src.type='sine';src.frequency.setValueAtTime(strong?381:682,t);src.frequency.exponentialRampToValueAtTime(strong?125:236,t+.048);
    amp.gain.setValueAtTime(this.prefs.effects*.00075,t);amp.gain.exponentialRampToValueAtTime(.0001,t+.056);
    src.connect(amp);amp.connect(this.master);src.start();src.stop(t+.063);
    src.onended=()=>{src.disconnect();amp.disconnect()};
  }
  tick(dt,s,drive,gas,rev,rain,engine){
    if(!this.ready||!this.prefs.sound||this.suspended)return;
    const time=this.ctx.currentTime,p=this.prefs;
    const speed=drive?Math.abs(s.speed):0;
    const ratio=clamp((speed%7.2)/9+speed*.008+gas*.094);
    const rpm=clamp(drive?ratio:rev);
    this.engineLevel=mix(this.engineLevel,rpm,1-Math.exp(-dt*9));
    const level=this.engineLevel,env=drive?1:clamp(rev*4);
    for(let i=0;i<this.loops.length;i++){
      const v=this.loops[i],amp=clamp(1-Math.abs(level*2-i));
      v.gain.gain.setTargetAtTime(env*amp*(.46+gas*.22)*p.engine/100,time,.064);
      v.src.playbackRate.setTargetAtTime((.845+.59*level)*[1,.87,1.134,.794][engine],time,.067);
    }
    this.low.frequency.setTargetAtTime((rain?2130:418)+speed*32,time,.178);
    this.wind.gain.setTargetAtTime((drive?.046+speed*.0053+(rain?.161:0):.014)*p.ambient/100,time,.241);
    if(drive&&s.impact>.21)this.play('thud_a',s.impact*.65,.87,.63);
    if(drive&&speed>6&&(Math.abs(s.slip)>.12||s.acc<-12))this.play('skid_a',.191,.887,.52);
  }
}
