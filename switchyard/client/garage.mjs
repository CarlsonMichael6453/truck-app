import {fleetCards,wheelCards} from './cards.mjs';
import {decalCard} from './art/graphics.mjs';
import {icon,esc,button,round} from './icons.mjs';
import {palette,options,ranges,specOf,fleet,factory,tune} from '../shared/catalog.mjs';
export const byId=id=>document.getElementById(id);
export const categories=[
  ['Paint','paint',0],['Body','truck',0],['Wheels','wheel',3],['Stance','stance',0],
  ['Gear','bolt',0],['Cabin','trim',5],['Decals','decal',1],['Builds','save',0]
];
export const aliases={body:'Fenders & skirts',grille:'Grille',roof:'Roof finish',mirrors:'Mirrors',wheel:'Wheel design',rim:'Wheel finish',tire:'Tire tread',
  diameter:'Rim diameter',springs:'Suspension',lift:'Lift',offset:'Wheel offset',rubber:'Tire size',damping:'Damping',bed:'Bed setup',bumper:'Front bumper',lamps:'Auxiliary lights',
  exhaust:'Exhaust',engine:'Engine tune',light:'Lamp tone',neon:'Underglow',cabin:'Upholstery',trim:'Dash trim',seat:'Seat design',wheelGrip:'Steering wheel',
  tint:'Window tint',stripe:'Side stripes',decal:'Door graphic',number:'Race number',paint:'Body color',accent:'Graphic color',badgeSize:'Graphic scale',badgeX:'Move along door',badgeY:'Move up or down',stripeHeight:'Stripe height',finish:'Paint finish'};
const title=(txt,tail='')=>`<div class="subhead"><h3>${txt}</h3>${tail}</div>`;
export const active=(test,extra='')=>`class="${extra}${test?' active':''}" aria-pressed="${!!test}"`;
const tone=hex=>Number.parseInt(hex.slice(1,3),16)*.299+Number.parseInt(hex.slice(3,5),16)*.587+Number.parseInt(hex.slice(5,7),16)*.114>155?'#11202b':'#fff';
export function swatches(b,k,n=20){
  const list=palette.slice(0,n);
  const name=palette.find(p=>p[1]===b[k])?.[0]??'Custom';
  return `<section>${title(aliases[k],'<span class="selected-value">'+esc(name)+'</span>')}
  <div class="swatches">${list.map(([name,col])=>`<button type="button" data-act="part:${k}:${col}" style="--color:${col};--ink:${tone(col)}" aria-label="${name}" title="${name}" ${active(col===b[k],'swatch')}>${col===b[k]?icon('check',19):''}</button>`).join('')}</div>
  <div class="customColor row"><label class="picker" style="--color:${b[k]}"><input type="color" aria-label="Custom ${aliases[k].toLowerCase()}" value="${b[k]}" data-k="${k}">${icon('plus',17)}</label>
  <label for="hex-${k}">Custom mix</label><input class="hex" id="hex-${k}" spellcheck="false" maxlength="7" autocomplete="off" aria-label="Hex color" value="${b[k].toUpperCase()}" data-hex="${k}"></div>
  </section>`;
}
export function picks(b,k,cols=3){
  const items=options[k],special=['finish','wheel','stripe','cabin','light','rim','decal'].includes(k);
  const color={cabin:['#a76136','#49484b','#812c2d','#e7d4ab','#387694'],light:['#ffefd1','#b3e6ff','#ffb044','#85ffce','#e0aaff'],rim:['#dce1e6','#393e45','#ad7945','#ffefd2','#cb703c',b.paint]};
  const body=items.map((label,i)=>{
    const face=k==='wheel'?`<img class="wheel-card" alt="" width="53" height="53" src="${wheelCards[i]}">`:
      k==='decal'?i?`<img width="31" height="31" alt="" src="${decalCard(b,i)}">`:icon('close',21):k==='finish'?`<i class="ball f${i}" style="--color:${b.paint}"></i>`:
      k==='stripe'?`<i class="band s${i}" style="--color:${b.accent}"></i>`:
      color[k]?`<i class="sample" style="--color:${color[k][i]}"></i>`:'';
    return `<button type="button" data-act="part:${k}:${i}" ${active(b[k]===i,'choice')}>${face}<span>${esc(label)}</span></button>`;
  }).join('');
  return `<section>${title(aliases[k])}<div class="options ${special?k:''}" style="--cols:${cols}">${body}</div></section>`;
}
export function displayValue(k,v,b){
  if(k==='lift')return (v>0?'+':'')+v+' in';
  if(k==='rubber')return Math.round(tune({...b,rubber:v}).radius*78.74)+' in';
  if(k==='diameter')return v+' in';
  if(k==='offset')return v+' cm';
  if(k==='number')return String(v).padStart(2,'0');
  if(k==='damping')return v+' / 10';
  if(k==='neon')return ['Off',...options.light][v];
  return v+'%';
}
export function slider(k,v,lo,hi,titleText,value,attr=''){
  return `<label class="range" for="opt-${k}"><span>${esc(titleText)}</span><output id="out-${k}" for="opt-${k}">${esc(value)}</output>
  <input id="opt-${k}" type="range" min="${lo}" max="${hi}" value="${v}" data-k="${k}" aria-label="${esc(titleText)}" style="--progress:${(v-lo)/(hi-lo)*100}%" ${attr}></label>`;
}
const range=(b,k)=>slider(k,b[k],...ranges[k],aliases[k],displayValue(k,b[k],b));
function summary(b){
  const t=tune(b),s=specOf(b);
  return `<div class="spec-strip"><span><strong>${t.hp}</strong> hp</span><span><strong>${t.weight}</strong> kg</span><span><strong>${s.wheelbase.toFixed(2)}</strong> m axle span</span></div>`;
}
function presets(g){
  return `<section><div class="row"><input id="presetName" placeholder="Name your build" aria-label="Name your build" maxlength="24" autocomplete="off">${button('save','save','Save','primary')}</div>
  <div class="options two">${button('export','download','Export')+button('import','upload','Import')}</div>
  <p class="note">Import a build card or JSON. A classic truck_bay.json brings over supported parts.</p>
  ${button('build-card','shutter','Make a build card','full')}
  <p class="note">Trade a truck photo that friends can load in Builds. Works offline, too.</p>
  ${button('export-model','download','Export 3D model','line full')}
  <p class="note">Download this truck as an editable GLB with its wheels, materials and cabin. Save JSON to load it back into the game.</p></section>
  <section>${title('Saved builds','<small>'+g.data.presets.length+' / 16</small>')}
  ${g.data.presets.map((p,i)=>{
    const s=specOf(p.build);
    return `<div class="item"><span class="paintChip" style="--color:${p.build.paint}">${icon('truck')}</span><div class="grow"><strong>${esc(p.name)}</strong><small>${s.brand} ${s.model}</small></div>${button('load:'+i,'','Load','small')}${round('delete:'+i,'trash','Delete '+p.name,'quiet')}</div>`;
  }).join('')||'<p class="note">Every edit saves automatically. Name a favorite setup to keep a second version here.</p>'}</section>
  <section>${title('This garage')}${summary(g.build)}${button('factory','reset','Factory setup','line full')}</section>`;
}
export function choices(g){
  const b=g.build;
  switch(g.tab){
    case 0:return swatches(b,'paint')+picks(b,'finish');
    case 1:return picks(b,'body',2)+picks(b,'grille',2)+picks(b,'roof',2)+picks(b,'mirrors')+summary(b);
    case 2:return picks(b,'wheel',3)+picks(b,'rim')+picks(b,'tire',2)+range(b,'diameter')+range(b,'rubber');
    case 3:return `<section>${title('Suspension preview')}${button('flex','stance',g.local.flex?'Settle suspension':'Flex front axle','full line')}</section>`+
      picks(b,'springs',2)+['lift','offset','damping'].map(k=>range(b,k)).join('')+summary(b);
    case 4:return picks(b,'bed',2)+button('gate','truck',g.local.gateOpen?'Close tailgate':'Drop tailgate','line full')+picks(b,'bumper',2)+picks(b,'lamps',2)+picks(b,'light',3)+range(b,'neon')+picks(b,'exhaust',2)+picks(b,'engine',2)+summary(b);
    case 5:return button('cabin','eye',g.shop.focus===5?'Exterior view':'Sit in the cab','full line')+picks(b,'cabin',3)+picks(b,'seat')+picks(b,'trim',2)+picks(b,'wheelGrip')+picks(b,'tint');
    case 6:return picks(b,'stripe',2)+(b.stripe?range(b,'stripeHeight'):'')+picks(b,'decal',2)+(b.decal===1?range(b,'number'):'')+
      (b.decal?['badgeSize','badgeX','badgeY'].map(k=>range(b,k)).join(''):'')+swatches(b,'accent',10);
    case 7:return presets(g);
  }
}
export function toolbar(g){
  const room=g.room;
  const state=room.active?'live':room.state==='solo'?'solo':'waiting';
  const crew=room.active?room.room?.crew.filter(x=>x.online).length:0;
  const key=[state,crew,g.prefs.sound,g.mode,!!g.draft,g.designs.size].join('/');
  if(g.toolbarKey===key)return;
  g.toolbarKey=key;
  const focused=document.activeElement;
  const target=focused?.closest('#nav,#topTools,#go')?.id;
  if(byId('go').children.length)byId('go').innerHTML=g.draft?button('send-draft','arrow','Offer design','primary go-drive')+button('discard-draft','close','Cancel','line'):button('drive','arrow','Cruise','primary go-drive')+button('crew','crew',room.active?'My crew':'Invite','line');
  byId('topTools').innerHTML=`<div id="network" class="${state}"><i></i>${state==='live'?(location.hostname==='127.0.0.1'?'Local meet':'Private meet'):state==='solo'?'Solo':'Connecting'}</div>`+
    round('sound',g.prefs.sound?'sound':'muted',g.prefs.sound?'Mute sound':'Turn sound on','quiet')+round('settings','settings','Settings','quiet');
  byId('nav').innerHTML=g.draft?button('discard-draft','close','Cancel')+button('send-draft','arrow','Offer design','active'):button('garage','garage','Garage',g.mode==='garage'?'active':'')+
    button('drive','drive','Cruise',g.mode==='drive'?'active':'')+button('crew','crew',g.designs.size?'Designs · '+g.designs.size:'Crew'+(crew?' · '+crew:''));
  if(target&&focused.dataset.act)byId(target).querySelector('[data-act="'+focused.dataset.act+'"]')?.focus({preventScroll:true});
}
export function hero(g){
  const b=g.build,s=specOf(b),i=fleet.indexOf(s);
  if(g.draft){
    byId('hero').innerHTML='<div class="design-title glass"><small>Private design · '+esc(s.model)+'</small><strong>For '+esc(g.draft.name)+'</strong></div>';
    return;
  }
  byId('hero').innerHTML=`<div class="truck-name"><button class="nameplate" data-act="fleet" aria-label="Choose truck">
    <small>${esc(s.brand)} <i></i> ${esc(s.role)}</small><strong>${esc(s.model)} ${icon('down',19)}</strong></button>
    <div class="stepper row">${round('prev','prev','Previous truck')}<span>${String(i+1).padStart(2,'0')}<em>/</em>15</span>${round('next','next','Next truck')}</div></div>
    ${g.inspect?'<div class="inspect row"><strong>'+(g.inspect.watch?'<i class="watch" aria-label="Live"></i>':'')+esc(g.inspect.name)+'</strong>'+button('take','check','Use build','primary')+round('cancel-preview','close','Cancel preview')+'</div>':''}`;
}
export function tools(g){
  const c=g.shop;
  byId('tools').innerHTML=`<div class="dock row">
    ${round('camera','eye','Choose camera','glass')}
    ${round('spin','orbit',c.auto?'Stop turntable':'Spin turntable','glass'+(c.auto?' active':''))}
    ${round('rev','rev','Rev engine','glass')}
    ${g.draft?'':round('horn','horn','Honk horn','glass extra')}
    ${round('lights','light',g.local.lights?'Lights off':'Lights on','glass extra')}
    ${round('compare','compare',g.compare?'Show my setup':'Compare with factory','glass'+(g.compare?' active':''))}
    ${round('photo','shutter','Take a photo','glass')}
  </div>${g.compare?'<strong class="chip">Factory setup</strong>':''}`;
}
export function guide(g){
  const n=g.prefs.tutorial;
  const hint=[g.touch?'Drag to orbit. Pinch to zoom.':'Drag to orbit. Scroll to zoom.','Choose a color to get started.',
    'Try a lift or save a build.','Cruise or invite your crew.'][n];
  byId('guide').innerHTML=hint&&!g.draft&&!g.inspect&&!g.compare&&g.tab===0?`<div class="tip row">${round('help','info','How to play','quiet')}<span>${hint}</span>${round('skip','close','Dismiss tips','quiet')}</div>`:'';
}
export function panel(g,reset=false){
  const choicesEl=byId('choices'),list=byId('categories');
  const top=reset?0:choicesEl.scrollTop,offset=list.scrollLeft;
  const focused=document.activeElement,act=focused?.dataset?.act,focusId=focused?.id;
  const hadFocus=byId('workshop').contains(focused);
  byId('head').innerHTML=`<h2>${g.draft?'Design studio':'Workshop'}</h2><div class="row">
    ${round('undo','undo','Undo','quiet',g.editStore.history.length?'':'disabled')}
    ${round('redo','redo','Redo','quiet',g.editStore.future.length?'':'disabled')}
    ${g.draft?round('discard-draft','close','Close design','quiet'):round('quick-save','save','Save build','save-icon')}</div>`;
  list.innerHTML=(g.draft?categories.slice(0,7):categories).map(([name,symbol],i)=>button('tab:'+i,symbol,name,g.tab===i?'active':'','aria-pressed="'+(g.tab===i)+'"')).join('');
  if(g.draft)list.innerHTML+=button('send-draft','arrow','Offer','send-choice');
  list.scrollLeft=offset;
  const tip=byId('guide');
  choicesEl.innerHTML=choices(g);
  if(tip)choicesEl.prepend(tip);
  choicesEl.scrollTop=top;
  byId('go').innerHTML=button('drive','arrow','Cruise','primary go-drive')+button('crew','crew',g.room.active?'My crew':'Invite','line');
  if(g.draft)byId('go').innerHTML=button('send-draft','arrow','Offer design','primary go-drive')+button('discard-draft','close','Cancel','line');
  if(hadFocus){
    const btn=act?[...byId('workshop').querySelectorAll('[data-act]')].find(v=>v.dataset.act===act):byId(focusId);
    if(btn&&!btn.disabled)btn.focus({preventScroll:true});
  }
  if(reset)list.querySelector('.active')?.scrollIntoView({block:'nearest',inline:'nearest'});
}
export function fleetSheet(g){
  return `<p class="note fleet-intro">Factory models · The color dot shows your current paint.</p><div class="fleetList">${fleet.map((s,i)=>{
    const b=g.data.fleet[s.id]??factory(s.id);
    return `<button type="button" data-act="select:${i}" ${active(g.build.id===s.id,'truck-tile')}>
    <span class="truck-card"><img src="${fleetCards[i]}" width="276" height="140" alt=""><i style="--color:${b.paint}"></i></span>
    <span class="grow"><small>${s.brand}</small><strong>${s.model}</strong><small>${s.role} · ${s.power} hp</small></span>
    ${icon(g.build.id===s.id?'check':'next',17)}</button>`;
  }).join('')}</div>`;
}
