import {syncDesigns} from './design.mjs';
import {SIGNALS,aliasName} from '../shared/catalog.mjs';
import {byId} from './garage.mjs';
import {esc} from './icons.mjs';

// Convoy guidance is local. It uses the same authorized poses as the
// minimap, and selection never sends an instruction to another truck.
export const crewName=(g,o)=>g.prefs.hideNames?'Driver '+(o.slot+1):aliasName(o.alias);
export function convoy(g){
  if(!g.follow||!g.room.active)return;
  const o=g.room.room?.crew.find(o=>o.id===g.follow);
  const position=g.room.slots.get(g.follow)?.at(-1);
  if(!position||!o?.online||o.zone!=='road'||g.data.blocks.includes(o.tag))return;
  return {o,position,name:crewName(g,o)};
}
export function crewChanged(g){
  syncDesigns(g);
  const active=g.room.active,crew=active?g.room.room?.crew??[]:[];
  const member=id=>crew.find(o=>o.id===id&&o.online&&!g.data.blocks.includes(o.tag));
  if(g.follow&&member(g.follow)?.zone!=='road'&&g.room.state!=='retry'){
    if(active)g.toast('Convoy marker ended. That driver left the road.');
    g.follow='';
  }
  if(g.inspect?.watch){
    const other=member(g.inspect.watch);
    if(!other){
      g.inspect=null;g.newTruck();g.refresh();
    }else if(JSON.stringify(g.inspect.build)!==JSON.stringify(other.build)||g.inspect.name!==crewName(g,other)){
      g.inspect={name:crewName(g,other),build:other.build,watch:other.id};
      g.newTruck();g.refresh();
    }
  }
  for(const [id,q] of g.bubbles){
    if(id==='local'||id===g.room.self)continue;
    const o=member(id);
    if(!o||g.prefs.muted||g.data.mutes.includes(o.tag)){q.el.remove();g.bubbles.delete(id)}
  }
  if(!active){g.signals=[];g.lastPin=-1}
  else g.signals=g.signals.filter(q=>member(q.id)&&performance.now()-q.at<30000);
}
export function radioSignal(g,id,index){
  const o=g.room.room?.crew.find(q=>q.id===id);
  if(!g.room.active||!o?.online||!SIGNALS[index])return;
  if(id!==g.room.self&&(g.prefs.muted||g.data.mutes.includes(o.tag)||g.data.blocks.includes(o.tag)))return;
  g.signals=[{id,index,at:performance.now()},...g.signals.slice(0,3)];
  g.bubble(id,index);
  const model=id===g.room.self?g.local:g.others.get(id)?.model;
  if(model&&[1,7,10].includes(index)&&!g.prefs.motion)model.nod=1;
  byId('status').textContent=(id===g.room.self?'You':crewName(g,o))+' · '+SIGNALS[index];
}
export function drawRadio(g,now){
  const el=byId('radio'),q=g.signals[0];
  let text='';
  if(q&&now-q.at<3100&&!g.photo&&!g.prefs.muted&&q.id!==g.room.self&&g.bubbles.get(q.id)?.el.hidden){
    const o=g.room.room?.crew.find(o=>o.id===q.id);
    if(o&&!g.data.mutes.includes(o.tag)&&!g.data.blocks.includes(o.tag)){
      text=crewName(g,o)+' · '+(o.zone==='garage'?'Garage':'Road')+' · '+SIGNALS[q.index];
    }
  }
  if(el.textContent!==text)el.textContent=text;
}
export function recentSignals(g){
  if(!g.room.active||g.prefs.muted)return '';
  const entries=g.signals.map(q=>{
    const o=g.room.room?.crew.find(o=>o.id===q.id);
    if(!o||g.data.mutes.includes(o.tag)||g.data.blocks.includes(o.tag)||performance.now()-q.at>30000)return '';
    return '<li><span>'+esc(q.id===g.room.self?'You':crewName(g,o))+'</span>'+esc(SIGNALS[q.index])+'</li>';
  }).join('');
  return entries?'<ul class="radio-log" aria-label="Recent signals">'+entries+'</ul>':'';
}
