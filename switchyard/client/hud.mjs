import {convoy} from './crew.mjs';
import {button,icon,esc,round} from './icons.mjs';
import {byId,active} from './garage.mjs';
import {pointsOfInterest,roads,routes,wrap,clamp,inlet,shore,south} from '../shared/roads.mjs';
import {aliasName,TIMES,WEATHER} from '../shared/catalog.mjs';
export const fmt=(ms,precise=false)=>{
  const n=Math.max(0,Math.floor(ms/1000));
  return Math.floor(n/60)+':'+String(n%60).padStart(2,'0')+(precise?'.'+String(Math.floor(ms%1000/10)).padStart(2,'0'):'');
};
export const miles=(d,units=0)=>units?(d/1609.344).toFixed(2)+' mi':d>=1000?(d/1000).toFixed(2)+' km':Math.round(d)+' m';
export const cameras=['Chase','Low chase','Cockpit','Hood'];
import {filters,fxFilters} from './photo.mjs';
const names=['Harbor','Redspan','Beacon','Cedar Ridge','Market','Mill'];
export function paintMap(canvas,g,large=false){
  if(!canvas)return;
  const c=canvas.getContext('2d'),w=canvas.width,h=canvas.height;
  const scale=large?Math.min(w/999,h/487):w/168;
  const x=large?389:g.v.x,z=large?64:g.v.z;
  const xy=(a,b)=>[w*.5-(a-x)*scale,h*.5-(b-z)*scale];
  c.clearRect(0,0,w,h);c.fillStyle='#173849';c.fillRect(0,0,w,h);
  c.fillStyle='#29413d';c.beginPath();
  const to=(a,b)=>c.lineTo(...xy(a,b));
  for(let a=-35;a<926;a+=8)to(a,south(a));
  to(929,375);to(389,375);to(388,245);
  for(let a=389;a>=-32;a-=3)to(a,Math.min(245,inlet(a)));
  for(let b=245;b>=-130;b-=4)to(shore(b),b);
  c.closePath();c.fill();
  c.lineJoin='round';c.lineCap='round';
  const line=(path,color,width)=>{
    c.beginPath();let jump=true;
    for(const p of path){
      if(!large&&(Math.abs(p.x-x)>113||Math.abs(p.z-z)>113)){jump=true;continue}
      if(jump){c.moveTo(...xy(p.x,p.z));jump=false}else to(p.x,p.z);
    }
    c.lineWidth=width;c.strokeStyle=color;c.stroke();
  };
  for(const r of roads)line(r.line,r.dirt?'#7e7162':'#758489',large?7:18);
  const run=g.run,route=run&&routes[run.route];
  if(route&&!run.finish)line(route.line,route.color,large?5:9);
  function dot(p,col,r){
    const [px,py]=xy(p.x,p.z);c.beginPath();c.arc(px,py,r,0,Math.PI*2);
    c.fillStyle=col;c.fill();c.lineWidth=3;c.strokeStyle='#10212a';c.stroke();
  }
  for(const [i,p] of pointsOfInterest.entries()){
    if(!large&&Math.hypot(g.v.x-p.x,g.v.z-p.z)<9)continue;
    dot(p,'#f5dab2',large?9:7);
    if(large){
      const [px,py]=xy(p.x,p.z);
      c.font='bold 23px Figtree, sans-serif';c.textAlign='center';c.lineWidth=6;c.strokeStyle='#193130';c.fillStyle='#f5edd8';
      const text=names[i];c.strokeText(text,px,py+(i===1||i===4?34:-19));c.fillText(text,px,py+(i===1||i===4?34:-19));
    }
  }
  if(route&&!run.finish&&route.gates[run.gate])dot(route.gates[run.gate],route.color,large?11:13);
  if(g.pin>=0&&pointsOfInterest[g.pin]){
    const p=pointsOfInterest[g.pin],[px,py]=xy(p.x,p.z);
    c.beginPath();c.arc(px,py,large?17:21,0,Math.PI*2);c.strokeStyle='#6ff4ce';c.lineWidth=5;c.stroke();
    dot(p,'#6ff4ce',large?8:10);
  }
  if(g.room.active)for(const [id,buf] of g.room.slots)if(buf.length){
    const lead=g.follow===id;
    dot(buf.at(-1),lead?'#fae063':'#62ecdc',lead?14:large?9:10);
  }
  const [px,py]=xy(g.v.x,g.v.z);c.save();c.translate(px,py);c.rotate(-g.v.yaw);
  const sz=large?16:19;c.beginPath();c.moveTo(0,-sz);c.lineTo(.78*sz,sz*.88);c.lineTo(0,sz*.48);c.lineTo(-.78*sz,sz*.88);c.closePath();
  c.strokeStyle='#111e24';c.lineWidth=5;c.stroke();c.fillStyle='#ff7f42';c.fill();c.restore();
  if(!large){c.fillStyle='#fff';c.font='bold 21px Figtree';c.textAlign='center';c.fillText('N',w/2,29)}
}
export function roadUI(g){
  const touch=g.touch;
  const key=(action,symbol,label,hotkey)=>button(action,symbol,label,'glass','data-shortcut="'+hotkey+'"');
  byId('roadUI').innerHTML=`
    <div class="top-left row">${round('garage','garage','Back to garage','glass')}${button('map','map','Map','glass')}</div>
    <div class="top-right row">${round('crew','crew','Crew','glass'+(g.room.active?' connected':''))}${round('camera','eye','Switch camera','glass')}${round('photo','shutter','Photo mode','glass')}${round('pause','pause','Pause and options','glass')}</div>
    <button id="minimap" aria-label="Open routes and map" data-act="map"><canvas width="284" height="284" id="radar"></canvas></button>
    <aside id="runInfo"></aside>
    <div class="driver-actions row">
      ${round('signals','signal','Quick signals','glass')}
      ${round('horn','horn','Horn','glass')}
      ${round('lights','light',g.local.lights?'Lights off':'Lights on','glass'+(g.local.lights?' hot':''))}
      ${round('reset-road','reset','Return to road','glass')}
    </div>
    <div id="dash"><div class="dial"><span id="gear">N</span><strong id="speed">0</strong><span id="units">${g.prefs.units?'mph':'km/h'}</span></div><div class="revline"><i></i></div><div id="surface">Pier 06</div></div>
    ${touch?`<div class="touch-pack">
      <div id="steering" class="glass" data-hold="turn" role="group" aria-label="Slide left or right to steer"><span>${icon('prev',29)}</span><i>${icon('wheel',36)}</i><span>${icon('next',29)}</span></div>
      <div id="pedals"><button type="button" class="glass" data-hold="hand" aria-label="Handbrake">Drift</button>
      <button type="button" data-hold="brake" aria-label="Brake and reverse">${icon('rain',28)}<span>Brake</span></button>
      <button type="button" data-hold="gas" aria-label="Accelerate">${icon('bolt',29)}<span>Gas</span></button></div></div>`:
    `<div class="hotkeys"><span><kbd>WASD</kbd> Drive</span><span><kbd>Space</kbd> Drift</span><span><kbd>H</kbd> Horn</span><span><kbd>C</kbd> Camera</span><span><kbd>Q</kbd> Signals</span></div>`}
    <div id="countdown" role="status"></div>`;
  g.lastMap=0;g.lastText='';
}
export function updateHUD(g,now){
  const v=g.v;const r=g.run,friend=convoy(g);
  if(!byId('speed'))return;
  if(now-g.lastMap>96){
    paintMap(byId('radar'),g);g.lastMap=now;
    const nearby=pointsOfInterest.find(p=>Math.hypot(v.x-p.x,v.z-p.z)<35);
    const surface=nearby?.name??(v.surface===2?'Off road':v.surface===1?'Gravel':'Coast road');
    byId('surface').textContent=surface;
  }
  byId('speed').textContent=Math.round(Math.abs(v.speed)*(g.prefs.units?2.236936:3.6));
  byId('gear').textContent=Math.abs(v.speed)<.15?'N':v.speed<0?'R':'D'+Math.min(6,1+Math.floor(v.speed/7.2));
  byId('dash').style.setProperty('--rpm',Math.floor(8+clamp((Math.abs(v.speed)%7.2)/8.4+g.u.gas*.15)*92)+'%');
  let msg='',counter='';
  if(r){
    const route=routes[r.route],p=route.gates[r.gate],elapsed=g.now-r.start;
    if(elapsed<0)counter=String(Math.ceil(-elapsed/1000));else if(elapsed<715)counter='Go!';
    if(r.finish){
      msg=`<button class="glass finished" data-act="route-result">${icon('trophy')} ${r.mode?'Crew finish':'Finish'} · ${fmt(r.finish,true)} ${icon('next',15)}</button>`;
    }else if(p){
      const angle=-wrap(Math.atan2(p.x-v.x,p.z-v.z)-v.yaw);
      msg=`<button class="glass route-summary" data-act="map"><i style="transform:rotate(${Math.round(angle*57.296)-90}deg)">${icon('arrow',23)}</i><span><b>${route.short} · ${r.gate}/${route.gates.length}</b>
      <small>${fmt(elapsed)} &nbsp; ${miles(Math.hypot(p.x-v.x,p.z-v.z),g.prefs.units)}</small></span></button>`;
    }
  }else if(g.room.state==='retry')msg='<div class="chip">Reconnecting…</div>';
  else if(friend){
    const {o,position:p,name}=friend,distance=Math.hypot(p.x-v.x,p.z-v.z);
    const angle=-wrap(Math.atan2(p.x-v.x,p.z-v.z)-v.yaw);
    const arrow='<i style="transform:rotate('+(Math.round(angle*57.296)-90)+'deg)">'+icon('arrow',19)+'</i>';
    const speed=Math.round(Math.abs(p.speed)*(g.prefs.units?2.236936:3.6))+(g.prefs.units?' mph':' km/h');
    msg='<button class="glass route-summary convoy" data-act="follow:'+o.id+'" aria-label="Stop following '+esc(name)+'">'+arrow+'<span><b>'+esc(name)+'</b><small>'+miles(distance,g.prefs.units)+' · '+speed+'</small></span></button>';
  }
  else if(g.pin>=0&&pointsOfInterest[g.pin]){
    const point=pointsOfInterest[g.pin],distance=Math.hypot(point.x-v.x,point.z-v.z);
    const angle=-wrap(Math.atan2(point.x-v.x,point.z-v.z)-v.yaw);
    const arrow=distance<36?icon('check',20):'<i style="transform:rotate('+(Math.round(angle*57.296)-90)+'deg)">'+icon('arrow',19)+'</i>';
    msg='<button class="glass route-summary meetup" data-act="map">'+arrow+'<span><b>'+point.name+'</b><small>'+(distance<36?'Arrived':miles(distance,g.prefs.units))+'</small></span></button>';
  }
  else if(g.offer&&g.passStart!==g.offer.start&&!g.prefs.muted)
    msg='<button class="glass" data-act="map">'+icon('flag',17)+' Relay open</button>';
  else if(g.room.active)msg=`<button class="glass" data-act="crew">${icon('crew')}${g.room.room?.crew.filter(x=>x.online).length??1} in meet</button>`;
  if(msg!==g.lastText){
    const bar=byId('runInfo'),pending=bar.contains(document.activeElement);
    if(!bar.matches(':active')){
      bar.innerHTML=msg;g.lastText=msg;
      if(pending)bar.querySelector('button')?.focus({preventScroll:true});
    }
  }
  if(byId('countdown').textContent!==counter)byId('countdown').textContent=counter;
}
export function cameraUI(g){
  const root=byId('cameraUI');
  byId('view').style.filter=g.photo?fxFilters[g.filter]:'none';
  if(!g.photo){root.innerHTML='';return}
  root.innerHTML=`<div class="photo-head row">${round('photo','close','Exit photo mode','glass')}<span class="chip">Photo mode</span>
    ${g.room.active?round('lineup','crew',g.lineup.enabled?'Solo frame':'Group photo','glass'+(g.lineup.enabled?' active':'')):''}
    ${round('grid','grid','Toggle guides','glass'+(g.grid?' active':''))}${round('home-view','reset','Reset camera','glass')}</div>
    ${g.grid?'<div class="guides"></div>':''}
    <div class="photo-foot"><div class="looks row">${filters.map((name,i)=>button('filter:'+i,'',name,'glass'+(i===g.filter?' active':''))).join('')}</div>
    <div class="row photo-actions">${round('zoom-out','minus','Zoom out','glass')}${round('capture','shutter','Save photo','capture')}${round('zoom-in','plus','Zoom in','glass')}</div></div>`;
}
