import {SIGNALS,TIMES,WEATHER,REPORTS,aliasName,specOf,options,MAX_CREW} from '../shared/catalog.mjs';
import {routes,pointsOfInterest} from '../shared/roads.mjs';
import {recentSignals,crewName} from './crew.mjs';
import {cleanCode,showCode,inviteLink} from '../shared/wire.mjs';
import {icon,esc,button,round} from './icons.mjs';
import {byId,active,slider,fleetSheet} from './garage.mjs';
import {fmt,miles,paintMap,cameras} from './hud.mjs';
const row=(name,body)=>`<section><h3>${name}</h3>${body}</section>`;
const note=text=>`<p class="note">${text}</p>`;
const pair=(a,b)=>`<div class="options two">${a}${b}</div>`;
function choose(prefix,items,selected,cols=2,locked=false){
  return `<div class="options" style="--cols:${cols}">${items.map((label,i)=>button(prefix+':'+i,'',label,i===selected?'active':'','aria-pressed="'+(i===selected)+'" '+(locked?'disabled':''))).join('')}</div>`;
}
function setting(g,k,label,sub=''){
  const enabled=g.prefs[k];
  return `<button class="switch" data-act="toggle:${k}" role="switch" aria-checked="${enabled}"><span>${label}${sub?'<small>'+sub+'</small>':''}</span><i></i></button>`;
}
export function settings(g){
  const tabs=['Play','Display','Audio','Access'];
  const p=g.prefs;
  let body=choose('settings',tabs,g.settingsTab,4);
  switch(g.settingsTab){
    case 0:
      body+=row('Controls',button('help','gamepad','How to play','line full')+choose('pref:units',['Kilometers','Miles'],p.units)+
        slider('steer',p.steer,0,100,'Steering sensitivity',p.steer+'%','data-pref="1"')+
        choose('pref:camera',cameras,p.camera)+setting(g,'assist','Steering assist','Ease the truck toward the road when you release the wheel.')+
        setting(g,'lefty','Swap touch controls','Move the pedals to the left side.')+setting(g,'vibrate','Vibration','Supported touch devices only.'))+
        row('Local progress',`<div class="record"><strong>${miles(g.data.records.meters,p.units)}</strong> driven &nbsp; · &nbsp; ${g.data.records.trips} finishes &nbsp; · &nbsp; ${g.data.records.photos} photos</div>`+
        note(g.store.problem||'Your setup and settings save automatically on this device. Export favorite builds from the Builds tab.'))+
        row('Switchyard',note('Truck Club · 0.9 candidate<br>KoiFlame Studios LLC · Original fictional fleet')+button('credits','info','Credits and privacy','full line'));
      break;
    case 1:
      body+=row('Graphics',choose('pref:tier',['Auto','Eco','Balanced','Showcase'],p.tier)+
        note('Current quality • '+['Eco','Balanced','Showcase'][g.tier]+'. Auto adjusts to the available frame time. Showcase adds a real-time floor reflection and sharper shadows.'))+
        row('Frame limit',choose('pref:frame',['60 fps','30 fps','Display'],p.frame,3))+
        row('View',button('fullscreen','expand','Toggle full screen','line full')+setting(g,'stats','Performance display','Frame rate and render resolution.'));
      break;
    case 2:
      body+=setting(g,'sound','Sound')+row('Mixer',['master','engine','effects','ambient'].map((k,i)=>slider(k,p[k],0,100,['Master','Engine','Effects & UI','Wind & rain'][i],p[k]+'%','data-pref="1"')).join(''))+
        setting(g,'muted','Quiet crew','Silence other drivers’ horns and signals.')+note(g.audio.failed?'Audio could not start. Your browser may require a tap or an audio permission.':'Sounds start after your first tap or key press.');
      break;
    case 3:
      body+=setting(g,'motion','Reduce motion','Minimize sway, moving scenery and camera easing.')+setting(g,'big','Larger text')+
        setting(g,'contrast','High contrast')+setting(g,'hideNames','Hide name tags')+setting(g,'touch','Always show touch controls','Useful on convertible PCs.')+
        row('Guidance',button('tips','info','Replay garage tips','full line')+button('help','gamepad','Controls and shortcuts','full line'));
      break;
  }
  return body;
}
function weather(g){
  const readOnly=g.room.active&&!g.room.host;
  return row('Time of day',choose('time',TIMES,g.world.time,2,readOnly))+
    row('Weather',choose('weather',WEATHER,g.world.weather,3,readOnly))+
    (g.room.active?note(readOnly?'The host chooses conditions for this meet.':'Changes apply to your whole crew.'):'');
}
function stamps(g){
  const r=g.data.records;
  const stops=pointsOfInterest.map((p,i)=>{
    const visited=(r.discoveries>>i)&1,photo=(r.photoStops>>i)&1;
    return '<div class="stamp '+(photo?'snapped':visited?'visited':'')+'">'+icon(photo?'shutter':visited?'check':'pin',19)+'<span><strong>'+p.name+'</strong><small>'+(photo?'Photographed':visited?'Visited':'To explore')+'</small></span></div>';
  }).join('');
  const total=pointsOfInterest.reduce((n,_,i)=>n+((r.photoStops>>i)&1),0);
  return row('Coastal album · '+total+' / 6',note(total===6?'You framed every landmark. Keep cruising and experiment with the weather and light.':'Open photo mode near each stop and take a shot. This device saves your stamps. Download the photos you want to keep.')+
    '<div class="stamps">'+stops+'</div>');
}
function relayOffer(g){
  const offer=g.offer;if(!g.room.active||!offer)return '';
  const r=routes[offer.route];
  const count=offer.gate?offer.gate+' of '+r.gates.length+' gates cleared. ':'';
  return row('Open relay · '+r.name,note(count+(offer.gate?'Join at the last cleared gate, or keep exploring.':'Join at Pier 06, or keep exploring.'))+
    pair(button('relay-join','flag','Join relay','primary'),button('relay-pass','','Maybe later','line'))+
    (g.room.host?button('cancel-route','close','End for everyone','line full'):''));
}
function relayResults(g){
  if(!g.run?.mode)return note('All gates collected. Your best solo times are kept on this device.');
  const list=g.run.credits?.map(q=>{
    const who=g.room.room?.crew.find(o=>o.id===q.id);
    if(!who||g.data.blocks.includes(who.tag))return '';
    const name=q.id===g.room.self?'You':crewName(g,who);
    return '<li><span>'+esc(name)+'</span>'+q.gates+(q.gates===1?' gate':' gates')+'</li>';
  }).join('');
  return note('Relay complete. Every gate counted toward a shared time.')+
    (list?'<ul class="radio-log" aria-label="Relay contributions">'+list+'</ul>':'');
}
function roadMap(g){
  const locked=g.room.active&&!g.room.host;
  const active=g.run&&!g.run.finish;
  const banner=`<canvas id="mapOverview" aria-label="Harbor route map" width="1024" height="544"></canvas>`;
  const routeCards=routes.map((r,i)=>{
    const best=g.data.records.best[i];
    return `<button class="routeCard" data-act="start-route:${i}" ${locked||active||g.offer?'disabled':''}>
      <i style="--color:${r.color}">${icon('flag')}</i>
      <span class="grow"><strong>${r.name}</strong><small>${miles(r.distance,g.prefs.units)} · ${r.gates.length} gates${best?' · Best '+fmt(best,true):''}</small><small>${r.description}</small></span>${icon('next',18)}</button>`;
  }).join('');
  const current=g.run?`<div class="row item"><span class="grow">${routes[g.run.route].name} · ${g.run.finish?fmt(g.run.finish,true):g.run.gate+'/'+routes[g.run.route].gates.length}</span>${locked?button('relay-leave','exit',active?'Leave relay':'Clear'):button('cancel-route','close',active?'End route':'Clear')}</div>`:'';
  return relayOffer(g)+banner+current+
    row(g.room.active?'Crew relay':'Optional routes',note(g.room.active?(locked?'Join when you feel like it. Any relay driver can collect the next gate. The garage takes you out of the relay.':'Start from Pier 06 and invite the crew. Each driver chooses whether to join. Collect the gates together.'):'Start at Pier 06 and find the marked gates at your own pace. Parts are already unlocked.')+routeCards)+
    row('Meet spots',`<div class="options two">${pointsOfInterest.map((p,i)=>button('travel:'+i,'pin',p.name,'line',active?'disabled':'')).join('')}</div>`+
    note(active?'Finish or end the route to travel instantly.':'Travel to a landmark, or explore the unmarked dirt road in the hills.'))+
    row(g.room.active?'Crew destination':'Set a destination',note(locked?'The host can mark where to meet. The compass shows the direction and distance while you cruise.':g.room.active?'Mark a spot for the whole crew. Each driver chooses how to get there.':'Mark a spot for a compass and distance while you cruise.')+
      (locked?(g.pin>=0?'<strong>'+pointsOfInterest[g.pin].name+'</strong>':''):choose('pin',pointsOfInterest.map(p=>p.name),g.pin)+
      (g.pin>=0?button('pin:-1','close','Clear destination','full line'):'')))+
    weather(g)+stamps(g);
}
function help(g){
  return row('Make it yours',note('Choose the truck name to browse all 15 models. Drag the truck to orbit. Use two fingers, the mouse wheel or Z and X to zoom. Choose a part to fit it. Undo and redo are in the workshop. No purchases or unlocks.'))+
  row('Cruise',note('Slide the steering control with one thumb and hold Gas with the other. Brake to stop, then hold Brake to reverse. Drift adds slip. The reset arrow returns you to the nearest road. Open Map for routes, travel and weather.'))+
  row('Bring a crew',note('Host or explicitly join a private meet. Each guest has a signed device identity. Visit Crew to see real connected builds, inspect a setup, send a preset signal or change privacy controls. Everyone in the garage can see live edits. Pick another driver in the garage to offer a design privately. A local meet works only on this computer.'))+
  row('Keyboard',`<dl>${[
    ['WASD / arrows','Drive or orbit'],['Space / Shift','Handbrake'],['Enter / G','Drive / garage'],['C / V','Camera / photo'],['Hold B','Look back'],['M / P','Map / pause'],['J / Q','Crew / signals'],['H / F','Horn / lights'],['E / T','Rev / tailgate'],['R / Home','Recover / reset camera'],['[ and ]','Previous / next truck'],['Esc','Back or pause']
  ].map(([a,b])=>'<dt>'+esc(a)+'</dt><dd>'+b+'</dd>').join('')}</dl>`)+
  row('Standard controller',note('Left stick steers. Triggers accelerate and brake. The right stick moves the camera. Hold the left stick button to look back. A drifts, B returns to the garage, X honks, Y changes view. Left bumper opens signals, right bumper toggles lights, View opens the map and Start pauses. In menus use the D-pad, A to select and B to go back. Start drives out from the garage.'))+
  row('Photos',note('Choose the camera icon, frame your shot, and press the shutter. With a crew, tap the group icon for a lineup. Check Map to find the six coastal album stops. You can preview and download the image. Photos stay on your device unless you share them.'));
}
function suggestions(g){
  if(!g.designs.size)return '';
  const items=[...g.designs.values()].map(({id,build})=>{
    const who=g.room.room.crew.find(o=>o.id===id);if(!who)return '';
    return '<div class="item"><span class="paintChip" style="--color:'+build.paint+'">'+icon('paint')+'</span>'+
      '<span class="grow"><strong>'+esc(crewName(g,who))+'</strong><small>'+esc(specOf(build).model)+'</small></span>'+
      button('review:'+id,'eye','Preview','small line')+round('ignore-design:'+id,'close','Dismiss design','quiet')+'</div>';
  }).join('');
  return row('Designs for you',items+note('Only you see these offers. Preview the whole setup and choose Use build to apply it. Offers expire after 90 seconds.'));
}
function crew(g){
  const room=g.room,r=room.room;
  const solo=room.state==='solo',local=location.hostname==='127.0.0.1'||location.hostname==='localhost';
  const myName=aliasName(g.prefs.alias);
  const identity=`<div class="item"><i class="avatar">${icon('shield')}</i><div class="grow"><strong>${myName}</strong><small>Device guest · no email</small></div>${round('alias','reset','Choose another callsign','line')}</div>`;
  if(globalThis.SY_OFFLINE||location.protocol==='file:')return identity+note('This single-file preview plays offline. For a private meet, open the Windows player or the included local server.');
  if(!solo&&!room.active)return `<p class="note">${room.state==='retry'?'Reconnecting to your meet…':'Verifying your device and invite…'}</p>`+button('leave','exit','Cancel connection','full');
  const info=local?note('<strong>Local server</strong> · This meet is available only on this PC. For a second driver open the player address in another browser profile.'):'';
  if(solo||!r){
    const invite=esc(showCode(g.invite)||g.invite||'');
    return identity+info+
      (room.saved?button('resume','link','Resume previous meet','full line'):'')+
      row('Start a private meet',note('Invite up to five friends. Share your build as you edit, park together, or drive a crew relay.')+
      button('host','plus','Host private meet','primary full'))+
      row('Have an invite?',`<label class="codebox"><span class="sr-only">Invite code or link</span><input id="joinCode" placeholder="Code or invite link" maxlength="256" spellcheck="false" autocapitalize="characters" autocomplete="off" value="${invite}"></label>`+
      button('join','arrow','Join with code','line full')+
      note('A link only fills the code. Joining shares your callsign, truck, activity and driving position with that room.'))+
      button('privacy','shield','Privacy controls','full quiet');
  }
  const host=r.host;
  const invite=host?row('Host controls',`<div class="invite-code"><code>${g.reveal?showCode(r.code):'••••-••••-••••'}</code>
    ${round('reveal',g.reveal?'hide':'eye',g.reveal?'Hide invite':'Show invite','quiet')}${round('copy-code','copy','Copy code','quiet')}</div>
    ${note(r.locked?'New joins are locked.':r.inviteUntil<g.now?'This invite expired. Create a new code.':'Code expires in '+Math.max(1,Math.ceil((r.inviteUntil-g.now)/60000))+' min. Give it only to invited drivers.')}
    ${pair(button('copy-link','link','Copy link'),button('rotate','reset','New code'))}
    ${button('lock','lock',r.locked?'Unlock joins':'Lock new joins','full line')}`):note('Invite-only meet. The host manages new joins and route events.');
  const members=r.crew.map(o=>{
    const s=specOf(o.build),me=o.id===room.self;
    const name=(g.prefs.hideNames?'Driver':aliasName(o.alias))+' · '+(o.slot+1);
    const muted=g.data.mutes.includes(o.tag);
    return `<div class="item member"><span class="paintChip" style="--color:${o.build.paint}">${icon('truck')}</span><span class="grow"><strong>${name}${me?' · You':''}</strong>
      <small>${o.host?'Host · ':''}${o.online?(o.riding?'In relay':o.zone==='road'?'Cruising':'In garage'):'Disconnected'}${muted?' · Muted':''}</small>
      <small>${s.brand} ${s.model}</small></span>${me?'':round('member:'+o.id,'next','Manage '+name,'line')}</div>`;
  }).join('');
  const foot=host?pair(button('leave','exit','Leave meet','line'),button('end-meet','close','End meet','danger')):button('leave','exit','Leave meet','line full');
  const shot=button('lineup','shutter','Group photo','full line')+note('Gather in the garage or park near each other on the road. A group photo includes nearby connected trucks.');
  return suggestions(g)+relayOffer(g)+info+invite+row('Drivers · '+r.crew.filter(o=>o.online).length+' / '+MAX_CREW,members)+
    pair(button('park','pin','Park at pier'),button('signals','signal','Signals'))+shot+button('privacy','shield','Privacy controls','full line')+
    button('map','map',host?'Crew relay & weather':'Map & meet spots','full line')+foot;
}
function member(g,id){
  const o=g.room.room?.crew.find(q=>q.id===id);
  if(!o)return note('This driver has left your meet.');
  const b=o.build,s=specOf(b),muted=g.data.mutes.includes(o.tag);
  return `<div class="item"><span class="paintChip" style="--color:${b.paint}">${icon('truck')}</span><div class="grow">
    <strong>${g.prefs.hideNames?'Driver':aliasName(o.alias)} · ${o.slot+1}</strong><small>${s.brand} ${s.model}</small>
    <small>${options.finish[b.finish]} · ${options.wheel[b.wheel]} · ${options.tire[b.tire]}</small></div></div>`+
    button('inspect:'+id,'eye','Preview in my garage','full primary')+
    note(o.online?'See live edits privately. Choose Use build to apply their setup. Close the preview to keep your own.':'Preview the last setup this driver shared.')+
    (g.mode==='garage'&&o.online&&o.zone==='garage'?button('remix:'+id,'paint','Design for this driver','line full')+note('Try parts on a private copy. Only this driver gets the offer. They decide whether to use it.'):'')+
    (o.online&&o.zone==='road'?button('follow:'+id,'arrow',g.follow===id?'Stop following':g.mode==='garage'?'Cruise and follow':'Follow on compass','full line')+note('A private marker points to this truck. You steer and choose your own pace.'):'')+
    row('Privacy',pair(button('mute:'+id,muted?'sound':'muted',muted?'Unmute':'Mute'),button('report:'+id,'flag','Report'))+
    button('block:'+id,'shield','Block driver','full danger')+
    note('Mute hides their signals and design offers. Blocking hides both trucks and signals from one another. Hosts also remove a blocked driver from this meet. Blocking the host takes you out of their meet.'))+
    (g.room.host?row('Host actions',pair(button('transfer:'+id,'crew','Make host'),button('kick:'+id,'exit','Remove','danger'))):'');
}
// What this server does with a report. The room tells the player; the words
// here have to match server/club.mjs `report`.
const reportKeeping=g=>g.room.reportDays?
  'This server’s operator keeps it for up to '+g.room.reportDays+' days with the reason, both callsigns and trucks, a device handle for each of you, and that driver’s recent signals.':
  'The server holds the reason and both device handles in memory for up to one hour.';
function privacy(g){
  return setting(g,'hideNames','Hide name tags')+setting(g,'muted','Quiet crew')+
    note('Only preset signals and truck design offers are allowed. Muting hides both from that driver. Mutes and blocks apply to device guests. A guest can create another identity by clearing storage. When you report a driver: '+reportKeeping(g)+' Nobody reviews reports live in this build.')+
    row('On this device',button('unmute-all','sound','Clear '+g.data.mutes.length+' mutes','full line',g.data.mutes.length?'':'disabled')+
    button('unblock-all','shield','Clear '+g.data.blocks.length+' blocks','full line',g.data.blocks.length?'':'disabled'));
}
export function markup(g,key,arg){
  switch(key){
    case 'fleet':return ['Choose a truck',fleetSheet(g)];
    case 'save':return ['Save a build',`<label class="field">Name this setup<input id="presetNameDialog" maxlength="24" autocomplete="off" value="${esc(specOf(g.build).model+' '+(g.data.presets.length+1))}"></label>`+
      note('Stored on this device. Export a JSON copy from Builds.'),button('save-confirm','check','Save build','primary full')];
    case 'settings':return ['Settings',settings(g)];
    case 'help':return ['How to play',help(g)];
    case 'privacy':return ['Privacy',privacy(g)];
    case 'camera':return ['Camera',choose('view',['Front','Side','Rear','Wheel','Truck bed','Driver seat','Grille'],g.shop.focus,2)+
      pair(button('zoom-out','minus','Zoom out'),button('zoom-in','plus','Zoom in'))+pair(button('horn','horn','Honk'),button('lights','light','Lights'))+button('home-view','reset','Reset view','full line')];
    case 'pause':return [g.room.active?'Pit stop':'Paused',note(g.room.active?'Your truck is stopped. Other drivers and the relay clock continue.':'Your drive and route clock are paused.')+
      pair(button('map','map','Map & routes'),button('crew','crew','Crew'))+pair(button('photo','shutter','Photo mode'),button('settings','settings','Settings'))+
      pair(button('reset-road','reset','Recover'),button('garage','garage','Garage'))+weather(g),button('dismiss','drive','Resume','primary full')];
    case 'map':return ['Harbor map',roadMap(g)];
    case 'crew':return [g.room.active?'Private meet':'Crew',crew(g)];
    case 'member':return ['Driver',member(g,arg)];
    case 'signals':return ['Quick signals',note(g.room.active?'Only drivers in this meet can see your signal.':'You’re driving solo. Try an emote here, or invite a friend to see it.')+
      `<div class="options two signals">${SIGNALS.map((s,i)=>button('signal:'+i,['signal','star','drive','pin','arrow','shutter','garage','flag','truck','time','check','horn'][i],s)).join('')}</div>`+recentSignals(g)];
    case 'report':return ['Report a driver',note('Choose a reason. A receipt is returned by the room server. '+reportKeeping(g)+' No third party receives this report.')+
      REPORTS.map((v,i)=>button('report-send:'+arg+':'+i,'flag',v,'full line')).join('')];
    case 'confirm':return [g.confirm.title,note(esc(g.confirm.detail)),pair(button('dismiss','','Cancel'),button('confirm','check',g.confirm.label,'danger'))];
    case 'route-result':return ['Route complete',`<div class="result">${icon('trophy',46)}<h3>${routes[g.run.route].name}</h3><strong>${fmt(g.run.finish,true)}</strong></div>`+
      relayResults(g)+button('map','map','Choose another route','line full'),
      button(g.room.active&&!g.room.host?'relay-leave':'cancel-route','drive','Keep cruising','full primary')];
    case 'build-card':{
      const card=g.card,download=button('download-card','download','Download PNG',card.share?'primary':'primary full');
      return ['Build card',`<img class="shot" src="${esc(card.url)}" alt="${esc(card.name)} build card">`+
        note('Only this truck and its settings are on the card. A friend can choose Builds → Import and preview the full image. Keep the strip at the bottom intact.'),
        card.share?pair(download,button('share-card','share','Share image','line')):download];
    }
    case 'photo-result':return ['Photo ready',`<img class="shot" alt="Your truck photo" src="${esc(g.photoURL)}">`+note((g.photoSpot>=0?pointsOfInterest[g.photoSpot].name+' stamp recorded. ':'')+'Saved only when you download it. On a phone, you can also press and hold the image.'),button('download-photo','download','Download PNG','primary full')];
    case 'credits':return ['About the club',row('Switchyard · 0.9',note('KoiFlame Studios LLC. Original fictional trucks, procedural scenery and graphics. The vehicle sounds were synthesized for the original game and released under CC0.'))+
      row('Technology',note('Three.js and ws · MIT. Anton and Figtree · SIL Open Font License. Full notices accompany the game.'))+
      row('Privacy',note('No ads, analytics, account email, purchases or open chat. Builds save locally. Only choosing Host, Join, or Resume opens the guest connection. Device keys stay in browser storage. A reconnect ticket lasts only for this session.'))];
    default:return ['Switchyard',''];
  }
}
export function show(g,key,arg='',refresh=false){
  const dlg=byId('sheet'),body=byId('sheetBody'),wasOpen=dlg.open;
  const scroll=refresh?body.scrollTop:0,focused=document.activeElement?.dataset?.act;
  const [title,content,foot='']=markup(g,key,arg);
  const hasBack=['member','privacy','report','credits'].includes(key);
  byId('sheetHead').innerHTML=(hasBack?round('back-modal','back','Back','quiet'):'')+`<h2 id="sheetTitle">${esc(title)}</h2>${round('dismiss','close','Close','quiet')}`;
  body.innerHTML=content;body.scrollTop=scroll;byId('sheetFoot').innerHTML=foot;
  dlg.dataset.type=key;
  g.modal=key;g.modalArg=arg;
  if(!wasOpen){
    g.input.clear();g.stopForMenu();dlg.showModal();g.pausedAt=performance.now();
  }
  clearTimeout(g.radioTimer);
  if(key==='signals'&&g.signals.some(q=>performance.now()-q.at<=30000))g.radioTimer=setTimeout(()=>{if(g.modal==='signals')g.refreshSheet()},3100);
  if(key==='map')paintMap(byId('mapOverview'),g,true);
  if(!refresh){
    body.scrollTop=0;
    if(key==='save'){byId('presetNameDialog').focus();byId('presetNameDialog').select()}
    else byId('sheetHead').querySelector('[data-act="dismiss"]').focus({preventScroll:true});
  }else if(focused)[...dlg.querySelectorAll('button')].find(b=>b.dataset.act===focused)?.focus({preventScroll:true});
}
export function hide(g){
  if(!g.modal)return;
  if(g.card){
    const url=g.card.url;g.card=null;
    setTimeout(()=>URL.revokeObjectURL(url),30000);
  }
  if(g.mode==='drive'&&!g.photo&&g.run&&!g.room.active&&!g.run.finish)g.run.start+=performance.now()-g.pausedAt;
  clearTimeout(g.radioTimer);g.modal='';g.modalArg='';byId('sheet').close();byId('sheetToast').classList.remove('visible');g.input.clear();
  if(g.mode==='drive')byId('view').focus({preventScroll:true});
}
