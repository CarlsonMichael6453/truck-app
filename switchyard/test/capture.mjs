import {run,click,screen,mobile,offline,wait,tap,button} from './browser.mjs';
import {record,encode,recover,tapGameAudio} from './recorder.mjs';
import {routes} from '../shared/roads.mjs';
import {virtualPad,wheelman} from './convoy.mjs';
import {fleet,factory} from '../shared/catalog.mjs';
import {peer} from './peer.mjs';
const big={viewport:{width:1600,height:900}};
async function testTake({open,server}){
  const p=await open({viewport:{width:1280,height:720}},offline,tapGameAudio);
  await click(p,'skip');await wait(p,630);
  return record(p,'calibration',async()=>{
    await click(p,'spin');await wait(p,815);await click(p,'rev');await wait(p,1070);
    await click(p,'part:paint:#159f98');await wait(p,737);
    await click(p,'tab:2');await wait(p,1260);
    await click(p,'part:wheel:7');await wait(p,970);
  },{w:1280,h:720});
}

const shot=async(p,id)=>screen(p,'review-'+id,38);
const setTier=async(p,tier)=>{
  await click(p,'settings');await click(p,'settings:1');await click(p,'pref:tier:'+tier);await click(p,'dismiss');
};
const road=async p=>{await click(p,'drive');await p.locator('#game[data-mode=drive]').waitFor({timeout:18000});await wait(p,490)};
async function workshop({open}){
  const p=await open(big,offline,tapGameAudio);
  await click(p,'skip');await setTier(p,3);await wait(p,1090);await shot(p,'garage');
  const choose=async(act,ms=980)=>{await click(p,act);await wait(p,ms)};
  return record(p,'workshop',async()=>{
    await choose('spin',1320);
    await choose('part:paint:#159f98',1370);
    await choose('rev',1010);await choose('tab:1',690);
    await choose('part:body:1',735);await choose('part:roof:1',729);
    await choose('tab:2',1050);await choose('part:wheel:6',942);await choose('part:rim:2',912);
    await shot(p,'wheel');
    await choose('tab:3',960);await choose('flex',1124);
    await choose('tab:4',780);await choose('part:bed:3',1124);await choose('part:lamps:3',960);
    await shot(p,'trail');
    await choose('tab:5',1370);await choose('part:cabin:2',849);await shot(p,'cab');
    await choose('tab:6',1124);await choose('part:decal:4',1190);await shot(p,'decals');
    await choose('tab:0',872);await choose('spin',1570);
    await choose('photo',1084);await choose('filter:1',980);await choose('capture',1320);
  });
}
async function phone({open}){
  const p=await open(mobile,offline,tapGameAudio);
  await tap(p,'skip');await setTier(p,2);await shot(p,'phone-garage');
  await road(p);await tap(p,'garage','#roadUI');await wait(p,850);
  const choose=async(act,ms=876,scope='')=>{await tap(p,act,scope);await wait(p,ms)};
  return record(p,'touch',async cdp=>{
    const touch=(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y],j)=>({x,y,radiusX:3,radiusY:3,id:j+1,force:.8}))});
    const hold=async(selector,ms)=>{
      const q=await p.locator(selector).boundingBox();
      await touch('touchStart',[[q.x+q.width*.5,q.y+q.height*.5]]);await wait(p,ms);await touch('touchEnd',[]);
    };
    await wait(p,490);await choose('part:paint:#792d43',802);
    await touch('touchStart',[[269,215]]);
    for(let i=1;i<=29;i++){
      await touch('touchMove',[[269-132*(.5-.5*Math.cos(Math.PI*i/29)),215+13*Math.sin(i*.093)]]);
      await wait(p,20);
    }
    await touch('touchEnd',[]);await wait(p,440);
    await choose('fleet',1026);await choose('select:12',1290);
    await shot(p,'phone-retro');
    await choose('part:paint:#337fab',990);
    await choose('drive',730);await shot(p,'phone-drive');
    await choose('map',914,'#roadUI');
    await choose('time:3',610);await choose('weather:2',671);
    await choose('travel:1',1520);await shot(p,'phone-bridge');
    await hold('[data-hold=gas]',3800);await wait(p,390);
    await choose('camera',1190,'#roadUI');
    await choose('camera',1710,'#roadUI');await shot(p,'phone-cockpit');
    await hold('[data-hold=brake]',1260);await wait(p,472);
    await choose('photo',1060,'#roadUI');
    await choose('filter:2',1080);await choose('capture',1230);
  },{w:786,h:1704});
}
async function crew({open,server}){
  const p=await open(big,server.origin,tapGameAudio);
  await click(p,'skip');await setTier(p,3);await road(p);await click(p,'garage','#roadUI');
  await click(p,'crew');await click(p,'host');await button(p,'reveal').waitFor();await click(p,'dismiss');
  const room=[...server.club.rooms][0],clients=[];
  const options=[
    [9,'#159f98',{rim:2,lamps:3,light:2,lift:4,decal:1,number:72}],
    [12,'#e2b858',{tire:3,wheel:2,rim:3,bed:0,roof:1}],
    [10,'#782331',{wheel:6,decal:3,body:3,light:1,lift:-3,tint:2}],
    [11,'#60568a',{rim:4,light:4,body:2,mirrors:1,lamps:1}],
    [2,'#f5e7c8',{rim:1,bumper:1,lift:2,tire:2,stripe:3,accent:'#2b648b'}]
  ];
  for(const [i,[index,paint,settings]] of options.entries()){
    const b=await peer(server);
    b.enter('join',room.code,{alias:17+i*27,build:{...factory(fleet[index].id),paint,...settings}});
    await b.next('entered');clients.push(b);
  }
  await p.locator('#game[data-replicas="5"]').waitFor();
  await wait(p,780);
  const choose=async(act,ms=821,scope='')=>{await click(p,act,scope);await wait(p,ms)};
  const take=await record(p,'crew',async()=>{
    clients[1].send({type:'signal',index:1});await wait(p,1280);
    await choose('crew',1180);await shot(p,'local-meet');
    await choose('lineup',1200,'#sheet');await shot(p,'lineup');
    await p.mouse.move(513,389);await p.mouse.down();await p.mouse.move(652,415,{steps:64});await p.mouse.up();
    await wait(p,900);await choose('capture',1090);await choose('dismiss',490);
    await choose('photo',490,'#cameraUI');
    for(const peer of clients){peer.send({type:'zone',zone:'road'});peer.send({type:'jump',to:'pad'})}
    await choose('crew',692);await choose('park',1270);await p.locator('#game[data-replicas="5"]').waitFor();
    clients[0].send({type:'signal',index:5});await wait(p,1470);
    await choose('crew',587);await choose('lineup',1400,'#sheet');await shot(p,'pier');
    await p.mouse.move(583,503);await p.mouse.down();await p.mouse.move(674,528,{steps:67});await p.mouse.up();
    await wait(p,1090);await choose('filter:1',890);await choose('capture',1640);
  });
  for(const q of clients)q.send({type:'leave'});
  await p.locator('#game[data-replicas="0"]').waitFor();
  return take;
}
async function relay({open,server}){
  const a=await open(big,server.origin,async page=>{await tapGameAudio(page);await virtualPad(page)});
  await click(a,'skip');await setTier(a,3);
  await click(a,'part:paint:#337fab');await click(a,'tab:4');await click(a,'part:bed:1');await click(a,'part:lamps:2');
  await click(a,'crew');await click(a,'host');await button(a,'reveal').waitFor();await click(a,'dismiss');
  const room=[...server.club.rooms][0];
  const b=await open({viewport:{width:544,height:320}},server.origin,virtualPad);
  await click(b,'skip');await setTier(b,1);await click(b,'fleet');await click(b,'select:12');
  await click(b,'crew');await b.fill('#joinCode',room.code);await click(b,'join');await b.locator('#game[data-connection=live]').waitFor();
  await click(b,'dismiss');await road(b);await road(a);await a.locator('#game[data-replicas="1"]').waitFor();
  const drivers=[...room.members.values()],bots=[a,b].map(p=>wheelman(p,routes[0]));
  await click(a,'map','#roadUI');await click(a,'time:1');await wait(a,580);
  const capture=await record(a,'relay',async()=>{
    await wait(a,635);await click(a,'start-route:0');await a.locator('#roadUI .route-summary').waitFor();
    await click(b,'map','#roadUI');await click(b,'relay-join');
    let changed=0;const limit=performance.now()+41000;
    while(room.run.gate<6&&performance.now()<limit){
      await Promise.all(bots.map((bot,i)=>bot.sample(drivers[i].v,i===1&&room.run.gate<4?2.173:i===0&&room.run.gate>=4?1.8:-.73)));
      if(room.run.gate===2&&changed===0){changed++;await a.keyboard.press('c')}
      if(room.run.gate===3&&changed===1){changed++;await a.keyboard.press('c')}
      if(room.run.gate===4&&changed===2){changed++;await shot(a,'relay-cockpit')}
      if(room.run.gate===5&&changed===3){changed++;await a.keyboard.press('c');await wait(a,55);await a.keyboard.press('c')}
      await wait(a,29);
    }
    console.log('Relay gates',room.run.gate,'stats',bots.map(q=>q.stats));
    if(room.run.gate!==6||bots.some(q=>q.stats.hits>0))throw Error('Repeat driving take');
  });
  await Promise.all(bots.map(bot=>bot.stop()));
  return capture;
}
const takes={calibration:testTake,workshop,phone,crew,relay};

const args=process.argv.slice(2);
for(const name of args.length?args:['workshop','phone','crew','relay']){
  if(name.startsWith('--encode=')){await recover(name.slice(9));continue}
  if(!Object.hasOwn(takes,name))throw Error('Unknown take');
  let root;
  await run(async tools=>{root=await takes[name](tools)});
  await encode(root);
}
