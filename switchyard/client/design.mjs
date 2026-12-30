// One ephemeral workbench for a friend's truck. Nothing here replaces the
// player's garage store, identity, presets or the build shared in the room.
import {openGarage} from './save.mjs';
import {aliasName,cleanBuild,validBuild,keys} from '../shared/catalog.mjs';

const label=(g,o)=>g.prefs.hideNames?'Driver '+(o.slot+1):aliasName(o.alias);
export const sameBuild=(a,b)=>keys.every(k=>a[k]===b[k]);
const find=(g,id)=>g.room.active&&g.room.room?.crew.find(o=>o.id===id&&o.online&&o.id!==g.room.self&&!g.data.blocks.includes(o.tag));
export function designFor(g,id){
  const o=find(g,id);
  if(!o||o.zone!=='garage'||g.mode!=='garage'||g.draft)return;
  const store=openGarage(null);
  store.data.build=cleanBuild(o.build);
  g.draft={id,store,name:label(g,o),base:cleanBuild(o.build),tab:g.tab,lights:g.lights,gate:g.local.gateOpen,flex:g.local.flex};
  g.preview=null;g.inspect=null;g.compare=false;g.tab=0;
  g.shop.view(0);g.newTruck();g.refresh(true);
}
export function closeDraft(g){
  if(!g.draft)return;
  const {tab,lights,gate,flex}=g.draft;
  g.tab=tab;g.lights=lights;g.preview=null;g.draft=null;g.compare=false;
  g.shop.view(0);g.newTruck();
  g.local.lights=lights;g.local.gateOpen=gate;g.local.flex=flex;g.refresh(true);
}
export function sendDraft(g){
  if(!g.draft)return;
  const {id,store,base}=g.draft;
  const o=find(g,id),build=store.data.build;
  if(!o||o.zone!=='garage'||o.build.id!==build.id){closeDraft(g);g.toast('Their truck has left the garage.');return}
  if(sameBuild(build,base)||sameBuild(build,o.build)){g.toast('Try a different paint or part first.');return}
  if(!g.room.send('design',{id,build})){g.toast('Could not send right now. Try again.');return}
  closeDraft(g);
}
export function clearDesign(g,id){
  const entry=g.designs.get(id);
  if(!entry)return;
  clearTimeout(entry.timer);
  g.designs.delete(id);
  if(g.inspect?.offeredBy===id){
    g.inspect=null;g.newTruck();g.refresh();
  }
  g.root.dataset.offers=String(g.designs.size);g.refreshOffers();
  if(g.modal==='crew')g.refreshSheet();
}
export function receiveDesign(g,m){
  const o=find(g,m.id);
  if(!o||g.prefs.muted||g.data.mutes.includes(o.tag)||g.mode!=='garage'||!validBuild(m.build)||m.build.id!==g.data.build.id)return;
  // Keep at most one suggestion from each visible driver. A new suggestion
  // neither changes a preview already being inspected nor applies a build.
  if(g.inspect?.offeredBy===m.id)return;
  const previous=g.designs.get(m.id);
  if(previous)clearTimeout(previous.timer);
  const wait=Math.min(90000,m.until-g.now);
  if(!Number.isFinite(wait)||wait<=0)return;
  const entry={id:o.id,build:cleanBuild(m.build),timer:setTimeout(()=>clearDesign(g,o.id),wait)};
  g.designs.set(o.id,entry);g.root.dataset.offers=String(g.designs.size);g.refreshOffers();
  if(g.modal==='crew')g.refreshSheet();
  if(!g.photo)g.toast(label(g,o)+' suggested a design. Preview it in Crew.',4200);
}
export function syncDesigns(g){
  const d=g.draft;
  if(d){
    const o=find(g,d.id);
    if(!o||o.zone!=='garage'||o.build.id!==d.base.id){
      closeDraft(g);
      g.toast('Design closed. That truck is no longer in this garage.');
    }else if(label(g,o)!==d.name){d.name=label(g,o);g.refresh()}
  }
  for(const [id,entry] of g.designs){
    const o=find(g,id);
    if(!o||g.prefs.muted||g.data.mutes.includes(o.tag)||g.mode!=='garage'||entry.build.id!==g.data.build.id)clearDesign(g,id);
  }
}
