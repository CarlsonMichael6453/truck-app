import {designFor,closeDraft,sendDraft,clearDesign} from './design.mjs';
import {byId,tools,panel,toolbar,guide,categories,displayValue} from './garage.mjs';
import {factory,aliasName,specOf,fleet,validField,SIGNALS,hex} from '../shared/catalog.mjs';
import {inviteLink,isCode,cleanCode} from '../shared/wire.mjs';
import {cameraUI,cameras,roadUI} from './hud.mjs';
import {show,hide} from './sheets.mjs';
import {crewChanged,crewName} from './crew.mjs';
import {exportTruck} from './export.mjs';
import {makeCard,readCard} from './card.mjs';

function download(url,name){
  const a=document.createElement('a');a.href=url;a.download=name;
  document.body.append(a);a.click();a.remove();
}
function confirmAction(g,title,detail,label,run){
  g.confirm={title,detail,label,run};show(g,'confirm');
}
function preview(g,name,build,watch=null){
  g.preview=null;g.inspect={name,build,watch};g.compare=false;
  g.shop.view(0);g.newTruck();g.refresh();
}
function saveBuild(g,name){
  if(g.data.presets.length>=16){g.toast('All 16 slots are full. Delete one in Builds first.');return}
  const ok=g.store.preset(name.trim()||specOf(g.data.build).model+' '+(g.data.presets.length+1));
  hide(g);if(g.prefs.tutorial<3)g.prefs.tutorial=3;
  g.toast(ok?'Saved '+g.data.presets[0].name+'.':'Session only. Export your setup to keep a copy.');
  g.refresh();
}
function changeLight(g){
  g.local.lights=g.lights=!g.lights;
  if(!g.draft)g.room.send('lights',{on:g.lights});
  if(g.mode==='garage')tools(g);
  else{
    const btn=document.querySelector('#roadUI [data-act="lights"]');
    if(btn){
      btn.classList.toggle('hot',g.lights);
      btn.title=g.lights?'Lights off':'Lights on';btn.setAttribute('aria-label',btn.title);
    }
  }
  if(g.modal)g.toast(g.lights?'Lights on':'Lights off');
}
function back(g){
  const destination={member:'crew',privacy:'crew',report:'member',credits:'settings'};
  if(destination[g.modal])show(g,destination[g.modal],g.modal==='report'?g.modalArg:'');
  else if(g.modal)hide(g);
  else if(g.photo)g.setPhoto(false);
  else if(g.mode==='drive')show(g,'pause');
  else if(g.inspect||g.compare)routeAction(g,'cancel-preview');
  else if(g.draft)routeAction(g,'discard-draft');
  else if(g.shop.focus)g.shop.view(0);
  else show(g,'settings');
}
function preference(g,k,v){
  const p=g.prefs;
  if(!Object.hasOwn(p,k)||typeof p[k]!==typeof v)return;
  p[k]=v;
  if(k==='sound'&&v)g.audio.start();
  if(k==='motion'&&v&&g.mode==='garage'){g.local.flex=0;g.shop.auto=false;tools(g);panel(g)}
  if(k==='camera')g.road?.reset();
  if(k==='muted'||k==='hideNames'){
    if(k==='muted'&&v)g.signals=[];
    crewChanged(g);
  }
  g.updatePrefs();g.refreshSheet();
}
function driverPreference(g,kind,member){
  if(!member?.tag)return;
  const list=g.data[kind];
  if(list.includes(member.tag))list.splice(list.indexOf(member.tag),1);
  else{if(list.length>=64){g.toast('This list is full. Manage it under Privacy.');return}list.push(member.tag)}
  const bubble=g.bubbles.get(member.id);if(bubble){bubble.el.remove();g.bubbles.delete(member.id)}
  g.signals=g.signals.filter(q=>q.id!==member.id);crewChanged(g);
  g.room.privacy();g.store.flush();
  if(kind==='blocks')show(g,'crew');else g.refreshSheet();
}
async function copyInvite(g,link){
  if(!g.room.host)return;
  const code=g.room.room.code;
  try{
    await navigator.clipboard.writeText(link?inviteLink(location.origin,code):code);
    g.toast(link?'Invite link copied.':'Code copied.');
  }catch{
    g.reveal=true;g.refreshSheet();
    const el=document.querySelector('.invite-code code');
    if(el){const range=document.createRange();range.selectNodeContents(el);const sel=getSelection();sel.removeAllRanges();sel.addRange(range)}
    g.toast('Copy the invite code manually.');
  }
}
export async function routeAction(g,action){
  if(g.frozen||g.changing||!action)return;
  const [act,a,b]=action.split(':'),i=Number(a),room=g.room,p=g.prefs;
  const garage=g.mode==='garage';
  const member=room.room?.crew.find(o=>o.id===a);
  if(g.draft&&(['drive','crew','map','signals','fleet','next','prev','select','quick-save','save','import','export','export-model','build-card','factory','load','delete','lineup','privacy','inspect','remix','review','take','horn'].includes(act)||act==='tab'&&i===7)){
    g.toast('Finish or close this private design first.');return;
  }
  if(g.photo&&!g.modal&&!['escape','photo','home-view','zoom-in','zoom-out','capture','filter','grid','lineup','fullscreen','sound'].includes(act))return;
  if(!garage&&['fleet','select','next','prev','undo','redo','part','rev','gate','flex','factory','tab','compare','spin','quick-save','save'].includes(act))return;
  if(!['rev','horn','signal','part'].includes(act))g.audio.click();
  switch(act){
    case 'drive':case 'garage':
      if(act==='garage'&&!garage&&g.run&&!room.active&&!g.run.finish){
        confirmAction(g,'Return to the garage?','Leaving the road ends this solo route. Your build will stay saved.','End route',()=>g.changeMode('garage'));break;
      }
      await g.changeMode(act);break;
    case 'prev':case 'next':case 'select':{
      hide(g);
      const index=act==='select'?i:(fleet.indexOf(specOf(g.data.build))+(act==='prev'?-1:1)+fleet.length)%fleet.length;
      g.undoable(()=>g.store.select(fleet[index].id));break;
    }
    case 'tab':
      if(g.tab!==i||g.shop.focus!==categories[i][2]){
        g.local.flex=0;g.tab=i;g.shop.view(categories[i][2]);g.refresh(true);
      }
      break;
    case 'part':{
      const v=hex(b)?b:Number(b);
      if(validField(a,v)){
        const changed=g.undoable({...g.editStore.data.build,[a]:v});
        if(changed){
          if(['bed','exhaust'].includes(a))g.shop.view(a==='bed'?4:2);
          else if(['bumper','lamps','grille'].includes(a))g.shop.view(6);
          else if(a==='roof')g.shop.view(0);
          else if(a==='light'){if(!g.lights)changeLight(g);g.shop.view(0)}
          else if(a==='neon'||a==='engine')g.shop.view(0);
          if(a==='engine')g.local.rev=1;
        }
      }
      break;
    }
    case 'undo':case 'redo':g.undoable(g.editStore[act]);break;
    case 'factory':g.undoable(factory(g.data.build.id));g.shop.view(0);break;
    case 'cancel-preview':case 'compare':
      g.preview=null;g.inspect=null;g.compare=act==='compare'&&!g.compare;g.newTruck();g.refresh();break;
    case 'take':if(g.inspect){
      const id=g.inspect.offeredBy;
      g.undoable(g.inspect.build);
      if(id){clearDesign(g,id);g.toast('Design applied. Undo returns to your setup.')}
    }break;
    case 'remix':
      if(garage&&member?.online&&member.zone==='garage'){hide(g);designFor(g,a)}
      break;
    case 'send-draft':sendDraft(g);break;
    case 'discard-draft':closeDraft(g);break;
    case 'ignore-design':clearDesign(g,a);break;
    case 'review':{
      const q=g.designs.get(a);
      if(garage&&q&&member?.online){
        hide(g);preview(g,'From '+crewName(g,member),q.build);
        g.inspect.offeredBy=a;
      }
      break;
    }
    case 'flex':
      if(p.motion){g.toast('Turn off Reduce motion to flex the suspension.');break}
      g.local.flex=+!g.local.flex;g.shop.view(0);panel(g);break;
    case 'cabin':g.shop.view(g.shop.focus===5?0:5);panel(g);break;
    case 'gate':
      if(g.build.bed===1){g.toast('Choose an open bed to lower the tailgate.');break}
      g.local.gateOpen=!g.local.gateOpen;g.audio.play('tailgate',.58);
      if(g.local.gateOpen)g.shop.view(2);panel(g);break;
    case 'view':hide(g);g.shop.view(i);g.refresh();break;
    case 'home-view':
      hide(g);
      if(g.lineup.enabled){g.lineup.reset();break}
      if(garage){g.shop.view(0);if(!g.photo)g.refresh()}
      else{g.road.reset();if(g.photo){g.road.orbit=-2.224;g.road.tilt=.139}}
      break;
    case 'zoom-in':case 'zoom-out':g.zoom(act==='zoom-in'?1.193:1/1.193);break;
    case 'camera':
      if(garage)show(g,'camera');
      else{p.camera=(p.camera+1)%cameras.length;g.road.reset();g.store.queue();g.toast(cameras[p.camera],1350)}
      break;
    case 'rev':
      if(!p.sound)g.toast('Turn sound on to hear the engine.');
      g.local.rev=1;break;
    case 'lights':changeLight(g);break;
    case 'horn':g.signal(SIGNALS.length-1);break;
    case 'spin':
      if(p.motion){g.toast('Turn off Reduce motion to use the turntable.');break}
      if(g.shop.focus!==0)g.shop.view(0);g.shop.auto=!g.shop.auto;tools(g);break;
    case 'photo':g.setPhoto(!g.photo);break;
    case 'lineup':
      if(!g.photo){
        if(!g.lineup.available){g.toast('Meet in the garage or park within 33 m of each other.');break}
        g.setPhoto(true);
      }
      g.lineup.set(!g.lineup.enabled);cameraUI(g);break;
    case 'pin':
      if(i>=0)g.follow='';
      if(room.active){if(room.host)room.send('pin',{index:i})}
      else{g.localPin=i;g.refreshSheet()}
      break;
    case 'grid':g.grid=!g.grid;cameraUI(g);break;
    case 'filter':g.filter=i;cameraUI(g);break;
    case 'capture':await g.photoCapture();break;
    case 'download-photo':download(g.photoURL,'Switchyard-'+g.build.id+'-'+Date.now()+'.png');break;
    case 'quick-save':show(g,'save');break;
    case 'save':case 'save-confirm':saveBuild(g,byId(act==='save'?'presetName':'presetNameDialog').value);break;
    case 'load':g.undoable(g.data.presets[i].build);g.shop.view(0);g.toast('Build loaded.');break;
    case 'delete':{
      const saved=g.data.presets[i];
      confirmAction(g,'Delete this build?',saved.name+' will be removed from this garage. Your current setup will stay as it is.','Delete',()=>{
        g.data.presets.splice(i,1);g.store.flush();panel(g);
      });
      break;
    }
    case 'build-card':{
      if(g.exporting||!garage||g.inspect||g.compare||g.modal)break;
      g.exporting=true;
      try{
        const card=await makeCard(g);
        if(g.mode!=='garage'||g.modal||g.photo||g.draft||g.inspect){URL.revokeObjectURL(card.url);break}
        g.card=card;show(g,'build-card');
      }catch{g.toast('Could not make this card. Try Export for a JSON copy.')}
      finally{g.exporting=false}
      break;
    }
    case 'download-card':
      if(g.card)download(g.card.url,g.card.file.name);
      break;
    case 'share-card':
      if(g.card?.share)try{await navigator.share({files:[g.card.file]})}
      catch(error){if(error?.name!=='AbortError')g.toast('Sharing is unavailable. Download the PNG instead.')}
      break;
    case 'export-model':{
      if(g.exporting||!garage||g.inspect||g.compare)break;
      g.exporting=true;
      const current={...g.data.build};
      try{
        const model=await exportTruck(current);
        const url=URL.createObjectURL(new Blob([model],{type:'model/gltf-binary'}));
        download(url,'Switchyard-'+current.id+'.glb');setTimeout(()=>URL.revokeObjectURL(url),45000);
        g.toast('3D model ready. Check your downloads.');
      }finally{g.exporting=false}
      break;
    }
    case 'export':{
      const url=URL.createObjectURL(new Blob([g.store.export()],{type:'application/json'}));
      download(url,'Switchyard-'+g.data.build.id+'.json');setTimeout(()=>URL.revokeObjectURL(url),30000);break;
    }
    case 'import':byId('import').click();break;
    case 'skip':case 'tips':hide(g);p.tutorial=act==='tips'?0:4;g.store.queue();guide(g);break;
    case 'settings':g.settingsTab=a===undefined?0:i;show(g,'settings');break;
    case 'toggle':preference(g,a,!p[a]);break;
    case 'pref':preference(g,a,Number(b));break;
    case 'fullscreen':
      try{
        if(document.fullscreenElement)await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      }catch{g.toast('This viewer does not support full screen.')}
      break;
    case 'sound':preference(g,'sound',!p.sound);break;
    case 'fleet':case 'help':case 'credits':case 'map':case 'crew':case 'signals':case 'privacy':case 'route-result':
      if(act==='crew')g.reveal=false;
      show(g,act);break;
    case 'pause':show(g,garage?'settings':'pause');break;
    case 'park':case 'travel':
      if(g.run&&!g.run.finish){g.toast('End the route to travel instantly.');break}
      await g.jump(act==='park'?'pad':i);break;
    case 'reset-road':
      if(garage){g.shop.view(0);break}
      await g.jump('road');g.toast('Back on the road.');break;
    case 'start-route':await g.startRoute(i);break;
    case 'relay-join':{
      const offer=g.offer;
      if(!room.active||!offer)break;
      await g.changeMode('drive');
      if(g.offer?.start===offer.start&&room.send('ride',{start:offer.start,join:true})){
        g.road.reset();g.follow='';g.passStart=0;
      }else g.toast('That relay has ended.');
      break;
    }
    case 'relay-pass':
      g.passStart=g.offer?.start||0;hide(g);g.toast('Keep cruising. Join later from Map.');break;
    case 'relay-leave':
      if(room.active&&g.run){
        g.passStart=g.run.start;
        room.send('ride',{start:g.run.start,join:false});
        hide(g);
      }
      break;
    case 'cancel-route':
      if(room.active)room.send('route',{index:-1});else g.run=null;
      hide(g);break;
    case 'time':case 'weather':{
      if(room.active){
        if(room.host)room.send('scene',{time:g.world.time,weather:g.world.weather,[act]:i});
      }else{g.data.world[act]=i;g.store.queue();g.refreshSheet()}
      break;
    }
    case 'dismiss':hide(g);g.reveal=false;break;
    case 'escape':case 'back-modal':back(g);break;
    case 'confirm':{const run=g.confirm?.run;g.confirm=null;hide(g);if(run)await run();break}
    case 'signal':hide(g);g.signal(i);break;
    case 'alias':p.alias=(p.alias+1+Math.floor(Math.random()*255))%256;g.store.queue();g.refreshSheet();break;
    case 'host':case 'resume':case 'join':{
      let code='';
      if(act==='join'){
        const field=byId('joinCode');let raw=field.value.trim();
        if(/^https?:/i.test(raw)){
          try{
            const url=new URL(raw);
            if(url.origin!==location.origin){g.toast('Open the invite on its own server.');return}
            raw=url.hash.startsWith('#join=')?url.hash.slice(6):'';
          }catch{raw=''}
        }
        code=cleanCode(raw);
        if(!isCode(code)){field.focus();g.toast('Enter all 12 characters of the invite.');return}
        g.invite=code;
      }
      if(garage&&(g.inspect||g.compare))await routeAction(g,'cancel-preview');
      await room.start(act,act==='resume'?room.saved:code);break;
    }
    case 'leave':hide(g);room.leave();break;
    case 'lock':if(room.host)room.send('lock',{on:!room.room.locked});break;
    case 'rotate':if(room.host){g.reveal=false;room.send('rotate')}break;
    case 'reveal':if(room.host){g.reveal=!g.reveal;g.refreshSheet()}break;
    case 'copy-link':case 'copy-code':await copyInvite(g,act==='copy-link');break;
    case 'member':case 'report':if(member)show(g,act,a);break;
    case 'follow':
      if(g.follow===a){g.follow='';hide(g);g.toast('Convoy marker cleared.');break}
      if(!room.active||!member?.online||member.zone!=='road'){g.toast('That driver is off the road.');break}
      if(g.run&&!g.run.finish){g.toast('Finish the route before choosing a convoy marker.');break}
      await g.changeMode('drive');
      if(room.room?.crew.some(o=>o.id===a&&o.online&&o.zone==='road')){
        g.follow=a;
        g.toast('Following '+crewName(g,member)+'. Tap the compass to stop.');
      }
      break;
    case 'inspect':
      if(!member)return;
      await g.changeMode('garage');preview(g,crewName(g,member),member.build,member.online?member.id:null);
      break;
    case 'mute':driverPreference(g,'mutes',member);break;
    case 'block':if(member)confirmAction(g,'Block this driver?',room.host?'They will also be removed from this meet, and the invite code is replaced.':member.host?'They are hosting, so this also takes you out of this meet.':'Your trucks and signals will be hidden from one another.','Block',()=>driverPreference(g,'blocks',member));break;
    case 'report-send':if(member)room.send('report',{id:a,reason:Number(b)});break;
    case 'unmute-all':case 'unblock-all':{
      const k=act==='unmute-all'?'mutes':'blocks';
      confirmAction(g,'Clear '+k+'?','This clears all '+k+' for the current device garage.','Clear',()=>{
        g.data[k]=[];g.store.flush();room.privacy();show(g,'privacy');
      });break;
    }
    case 'kick':case 'transfer':
      if(!room.host||!member)return;
      if(act==='transfer'&&!member.online){g.toast('Choose a connected driver.');return}
      confirmAction(g,act==='kick'?'Remove this driver?':'Change host?',act==='kick'?'This guest will not be able to rejoin this meet. The invite code is replaced, so share the new one with anyone still to arrive.':'This driver will manage the meet and get a new invite code.',act==='kick'?'Remove':'Transfer',()=>{
        g.reveal=false;room.send(act,{id:a});show(g,'crew');
      });break;
    case 'end-meet':
      if(room.host)confirmAction(g,'End this meet?','All drivers will return to solo play. This invite will stop working.','End meet',()=>room.send('close'));
      break;
  }
}
function updatePart(g,el,commit){
  const k=el.dataset.k||el.dataset.hex;
  if(!k)return;
  let value=el.value;
  if(el.type==='range'){
    value=Number(value);
    el.style.setProperty('--progress',((value-Number(el.min))/(Number(el.max)-Number(el.min))*100)+'%');
    byId('out-'+k).textContent=el.dataset.pref?value+'%':displayValue(k,value,g.editStore.data.build);
    el.setAttribute('aria-valuetext',byId('out-'+k).textContent);
    if(el.dataset.pref){g.prefs[k]=value;g.audio.volume();g.store.queue();return}
  }else{
    value=value.trim().toLowerCase();
    if(!value.startsWith('#'))value='#'+value;
    if(!hex(value)){
      if(commit){g.preview=null;g.newTruck();el.value=g.editStore.data.build[k].toUpperCase();g.toast('Use six hex digits, such as #DE6D2B.')}
      return;
    }
  }
  if(!validField(k,value)||g.mode!=='garage')return;
  const build={...g.editStore.data.build,[k]:value};
  if(commit)g.undoable(build);else g.setPreview(build);
}
export function attachUI(g){
  const dialog=byId('sheet');
  document.addEventListener('click',e=>{
    const button=e.target.closest('button[data-act]');
    if(!button||button.disabled||button.closest('[inert]'))return;
    g.action(button.dataset.act);
  });
  document.addEventListener('input',e=>updatePart(g,e.target,false));
  document.addEventListener('change',e=>updatePart(g,e.target,true));
  document.addEventListener('keydown',e=>{
    if(e.isComposing||e.repeat)return;
    if(e.key==='Enter'){
      const act={joinCode:'join',presetName:'save',presetNameDialog:'save-confirm'}[e.target.id];
      if(act){e.preventDefault();g.action(act)}
      else if(e.target.dataset.hex){e.preventDefault();e.target.blur();g.canvas.focus({preventScroll:true})}
    }else if(e.key==='Escape'&&e.target.dataset.hex){
      e.target.value=g.editStore.data.build[e.target.dataset.hex];g.preview=null;g.newTruck();e.target.blur();
    }else if((e.ctrlKey||e.metaKey)&&!e.target.matches('input')&&!g.modal&&!g.photo&&g.mode==='garage'&&['KeyZ','KeyY'].includes(e.code)){
      e.preventDefault();g.action(e.shiftKey||e.code==='KeyY'?'redo':'undo');
    }
  });
  dialog.addEventListener('cancel',e=>{e.preventDefault();g.action('escape')});
  byId('import').addEventListener('change',async e=>{
    const el=e.target,file=el.files?.[0];el.value='';
    if(!file||g.draft||g.mode!=='garage'||g.inspect||g.photo)return;
    const image=/\.(png|jpe?g)$/i.test(file.name)||/^image\//i.test(file.type);
    if(file.size>(image?8388608:256000)){
      g.toast(image?'Choose a build card under 8 MB.':'Choose a build smaller than 256 KB.');return;
    }
    try{
      const build=image?await readCard(file):g.store.inspect(await file.text());
      if(!build)throw Error('invalid');
      if(g.mode==='garage'&&!g.modal&&!g.inspect&&!g.photo&&!g.draft)preview(g,image?'Build card':'Imported setup',build);
    }catch{g.toast(image?'Could not read this card. Use the full, uncropped image.':'Could not read this file as a truck build.')}
  });
}
