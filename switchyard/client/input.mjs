import {idle} from '../shared/drive.mjs';
import {clamp} from '../shared/roads.mjs';

const navigation={ArrowLeft:'left',ArrowRight:'right',ArrowUp:'up',ArrowDown:'down'};
const actions={KeyG:'garage',KeyC:'camera',KeyH:'horn',KeyF:'lights',KeyV:'photo',KeyR:'reset-road',KeyE:'rev',
  KeyQ:'signals',KeyM:'map',KeyP:'pause',KeyT:'gate',KeyJ:'crew',Escape:'escape',Home:'home-view'};
const controls=new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowLeft','ArrowRight','ArrowDown','Space','ShiftLeft','ShiftRight','KeyZ','KeyX','KeyB']);
const typing=el=>el?.matches('input,textarea,select,[contenteditable=true]');
export const deadzone=(v,gate=.145)=>Math.sign(v)*clamp((Math.abs(v)-gate)/(1-gate));
export function readPad(g){
  const value=i=>g?.buttons?.[i]?.value||0;
  return {gas:clamp(value(7)),brake:clamp(value(6)),steer:deadzone(g?.axes?.[0]||0),
    hand:value(0)>.49,x:deadzone(g?.axes?.[2]||0),y:deadzone(g?.axes?.[3]||0),back:value(10)>.49};
}
export function moveFocus(direction,scope=document){
  const el=document.activeElement;
  if(el?.matches('input[type=range]')&&['left','right'].includes(direction)){
    if(direction==='right')el.stepUp();else el.stepDown();
    el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));return;
  }
  const candidates=[...scope.querySelectorAll('button:not(:disabled), input:not(:disabled):not([type=hidden]),select,[tabindex="0"]')]
    .filter(node=>node.offsetWidth>0&&node.offsetHeight>0&&!node.closest('[hidden],[inert]'));
  if(!candidates.length)return;
  if(!candidates.includes(el)){candidates[0].focus();return}
  const rect=el.getBoundingClientRect(),x=rect.x+rect.width*.5,y=rect.y+rect.height*.5;
  const [a,b]=({up:[0,-1],down:[0,1],left:[-1,0],right:[1,0]})[direction];
  let best=null,score=Infinity;
  for(const node of candidates){
    if(node===el)continue;
    const r=node.getBoundingClientRect(),dx=r.x+r.width*.5-x,dy=r.y+r.height*.5-y;
    const along=dx*a+dy*b,side=Math.abs(dy*a-dx*b);
    if(along<=2)continue;
    const distance=along+side*2.9+side*side/Math.max(30,along);
    if(distance<score){score=distance;best=node}
  }
  if(best){best.focus({preventScroll:true});best.scrollIntoView({block:'nearest',inline:'nearest'})}
}
export class Input{
  constructor(canvas,action,orbit,zoom,change){
    this.canvas=canvas;this.action=action;this.orbit=orbit;this.zoom=zoom;this.mode=change;
    this.keys=new Set();this.touches=new Map();this.drag=new Map();this.pad={};this.lastPad=[];
    this.coarse=matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>0;
    const clear=()=>this.clear();
    addEventListener('blur',clear);document.addEventListener('visibilitychange',clear);
    addEventListener('keydown',e=>{
      if(e.metaKey||e.altKey||e.ctrlKey||typing(e.target)||e.isComposing)return;
      const mode=this.mode(),key=e.code;
      if(mode==='modal')return;
      if(key==='Space'&&mode!=='drive'&&e.target.matches('button'))return;
      if(mode==='garage'&&key in navigation&&e.target.matches('button')){
        e.preventDefault();moveFocus(navigation[key]);return;
      }
      if(controls.has(key)){e.preventDefault();this.keys.add(key)}
      if(e.repeat)return;
      if(key==='Enter'&&!e.target.matches('button')&&mode==='garage'){e.preventDefault();this.action('drive');return}
      if(actions[key]){
        e.preventDefault();this.action(actions[key]);
      }else if(key==='Equal'||key==='NumpadAdd'||key==='Minus'||key==='NumpadSubtract'){
        e.preventDefault();this.zoom(key==='Equal'||key==='NumpadAdd'?1.11:1/1.11);
      }else if(key==='BracketLeft'||key==='BracketRight')this.action(key==='BracketLeft'?'prev':'next');
    });
    addEventListener('keyup',e=>this.keys.delete(e.code));
    const fingers=this.drag;
    const spacing=()=>{const p=[...fingers.values()];return Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y)};
    // Consume the native swipe on the 3D canvas. Otherwise a high-velocity
    // orbit can make Chromium swallow the next tap as a scroll brake.
    canvas.addEventListener('touchstart',e=>{if(e.cancelable)e.preventDefault()},{passive:false});
    canvas.addEventListener('pointerdown',e=>{
      if(e.button>0||this.mode()==='modal')return;
      canvas.focus({preventScroll:true});canvas.setPointerCapture(e.pointerId);
      fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});canvas.classList.add('grabbing');
    });
    canvas.addEventListener('pointermove',e=>{
      const p=fingers.get(e.pointerId);if(!p)return;
      const gap=fingers.size===2?spacing():0;
      const dx=e.clientX-p.x,dy=e.clientY-p.y;p.x=e.clientX;p.y=e.clientY;
      if(fingers.size===2&&gap>4)this.zoom(clamp(spacing()/gap,.74,1.32));
      else if(fingers.size===1)this.orbit(dx,dy);
    });
    canvas.addEventListener('wheel',e=>{e.preventDefault();this.zoom(Math.exp(-clamp(e.deltaY,-300,300)*.0013))},{passive:false});
    for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,e=>{
      fingers.delete(e.pointerId);if(!fingers.size)canvas.classList.remove('grabbing');
    });
    canvas.addEventListener('contextmenu',e=>e.preventDefault());
    const update=(e,el)=>{
      const kind=el.dataset.hold;let value=1;
      if(kind==='turn'){
        const r=el.getBoundingClientRect();value=deadzone(clamp((e.clientX-r.left)/r.width*2-1,-1,1),.06);
        el.style.setProperty('--travel',(value*35)+'%');
      }
      this.touches.set(e.pointerId,{kind,value,el});el.classList.add('held');
    };
    document.addEventListener('pointerdown',e=>{
      const el=e.target.closest('[data-hold]');
      if(!el||this.mode()!=='drive')return;
      e.preventDefault();el.setPointerCapture(e.pointerId);update(e,el);
    });
    document.addEventListener('pointermove',e=>{const t=this.touches.get(e.pointerId);if(t)update(e,t.el)});
    for(const event of ['pointerup','pointercancel','lostpointercapture'])document.addEventListener(event,e=>{
      const t=this.touches.get(e.pointerId);
      if(!t)return;
      this.touches.delete(e.pointerId);
      if(![...this.touches.values()].some(q=>q.el===t.el)){t.el.classList.remove('held');t.el.style.removeProperty('--travel')}
    });
  }
  clear(){
    this.keys.clear();this.drag.clear();this.canvas.classList.remove('grabbing');
    for(const {el} of this.touches.values()){el.classList.remove('held');el.style.removeProperty('--travel')}
    this.touches.clear();this.pad={};
  }
  get lookBack(){return !!(this.pad.back||this.keys.has('KeyB'))}
  sample(sensitivity=50){
    const u=idle(),k=code=>this.keys.has(code);
    u.gas=Math.max(+(k('KeyW')||k('ArrowUp')),this.pad.gas||0);
    u.brake=Math.max(+(k('KeyS')||k('ArrowDown')),this.pad.brake||0);
    u.steer=Number(k('KeyD')||k('ArrowRight'))-Number(k('KeyA')||k('ArrowLeft'))||this.pad.steer||0;
    u.hand=!!(k('Space')||k('ShiftLeft')||k('ShiftRight')||this.pad.hand);
    for(const {kind,value} of this.touches.values()){
      if(kind==='turn')u.steer=value;
      else if(kind==='hand')u.hand=true;
      else if(kind==='gas'||kind==='brake')u[kind]=value;
    }
    u.steer=clamp(u.steer*(.55+sensitivity*.009),-1,1);
    return u;
  }
  poll(dt){
    const mode=this.mode(),k=key=>+this.keys.has(key);
    if(mode==='garage'||mode==='photo'){
      const dx=k('ArrowRight')-k('ArrowLeft')+k('KeyD')-k('KeyA');
      const dy=k('ArrowUp')-k('ArrowDown')+k('KeyW')-k('KeyS');
      if(dx||dy)this.orbit(dx*dt*170,dy*dt*120);
      if(k('KeyZ')||k('KeyX'))this.zoom(Math.exp((k('KeyZ')-k('KeyX'))*dt*1.12));
    }
    let pad;
    try{pad=Array.from(navigator.getGamepads?.()||[]).find(p=>p?.connected)}catch{}
    if(!pad||document.hidden){this.pad={};this.lastPad=[];return}
    const data=readPad(pad),btn=pad.buttons.map(b=>!!b.pressed);
    this.pad=data;
    const pressed=i=>btn[i]&&!this.lastPad[i];
    if(mode!=='modal'&&(data.x||data.y))this.orbit(data.x*dt*230,-data.y*dt*180);
    if(mode==='drive'){
      for(const [key,act] of [[1,'garage'],[2,'horn'],[3,'camera'],[4,'signals'],[5,'lights'],[8,'map'],[9,'pause'],[11,'reset-road']])if(pressed(key))this.action(act);
    }else{
      if(mode!=='modal'&&(data.gas||data.brake))this.zoom(Math.exp((data.gas-data.brake)*dt*1.28));
      if(pressed(1)||pressed(9)&&mode==='modal')this.action('escape');
      if(pressed(9)&&mode==='garage')this.action('drive');
      if(pressed(3)&&mode!=='modal')this.action(mode==='photo'?'capture':'photo');
      if(pressed(4)&&mode==='garage')this.action('prev');if(pressed(5)&&mode==='garage')this.action('next');
      const scope=document.querySelector('dialog[open]')||document;
      const now=performance.now(),axis=pad.axes||[];
      const direction=btn[12]||axis[1]<-.56?'up':btn[13]||axis[1]>.56?'down':btn[14]||axis[0]<-.56?'left':btn[15]||axis[0]>.56?'right':'';
      if(direction&&(direction!==this.lastDir||now>this.repeat)){
        moveFocus(direction,scope);this.repeat=now+(this.lastDir===direction?180:357);
      }
      this.lastDir=direction;
      if(pressed(0)){
        const el=document.activeElement;
        if(el?.matches('button,input[type=checkbox]')&&scope.contains(el))el.click();
        else moveFocus('down',scope);
      }
    }
    this.lastPad=btn;
  }
}
