// Free drive with an entire crew. The rear truck uses the visible game and
// a standard virtual pad. Five independent signed guests send normal input.
// The planner observes the server's pose for steering only. No event, warp,
// clock override or score operation is used for the drive.
import assert from 'node:assert/strict';
import {run,click,screen,wait} from './browser.mjs';
import {record,encode,tapGameAudio} from './recorder.mjs';
import {routes,clamp} from '../shared/roads.mjs';
import {virtualPad,wheelman} from './convoy.mjs';
import {deadzone} from '../client/input.mjs';
import {fleet,factory} from '../shared/catalog.mjs';
import {peer} from './peer.mjs';

const route=routes[1];
const trucks=[
  [2,'#f6ecdd',{rim:2,bumper:1,stripe:3,accent:'#2b648b'}],
  [11,'#63528e',{rim:4,light:4,body:2,mirrors:1,lamps:1}],
  [10,'#843149',{wheel:6,decal:3,body:3,light:1,lift:-2,tint:2}],
  [9,'#147c79',{wheel:7,rim:2,lamps:3,light:2,lift:3,decal:1,number:72}],
  [6,'#ebba4d',{tire:3,wheel:2,rim:3,bed:0,roof:1}]
];
let take;
await run(async({open,server})=>{
  const cars=[],crew=[],warnings=[];
  for(const [i,[index,paint,settings]] of trucks.entries()){
    const client=await peer(server);
    let sequence=0;
    client.ws.on('message',data=>{
      const msg=JSON.parse(data);
      if(msg.type==='error'||msg.type==='ended')warnings.push(msg.type);
    });
    const code=i?[...server.club.rooms][0].code:'';
    client.enter(i?'join':'host',code,{alias:36+i*31,build:{...factory(fleet[index].id),paint,...settings},time:1});
    assert.equal((await client.next('entered')).slot,i);
    client.send({type:'zone',zone:'road'});
    crew.push(client);
    cars.push(wheelman(null,route,([axis,gas,brake,hand=0])=>{
      client.send({type:'drive',seq:++sequence,u:{gas,brake,steer:deadzone(axis),hand:!!hand}});
    }));
  }
  const room=[...server.club.rooms][0];
  const p=await open({viewport:{width:1280,height:720}},server.origin,async page=>{
    await tapGameAudio(page);await virtualPad(page);
  });
  await click(p,'skip');await click(p,'settings');await click(p,'settings:1');await click(p,'pref:tier:3');
  await click(p,'dismiss');await click(p,'tab:4');await click(p,'part:bed:1');
  await click(p,'crew');await p.fill('#joinCode',room.code);await click(p,'join');
  await p.locator('#game[data-connection=live]').waitFor();await click(p,'dismiss');
  await click(p,'drive');await p.locator('#game[data-mode=drive][data-crew="6"][data-replicas="5"]').waitFor({timeout:24000});
  const drivers=[...room.members.values()];
  assert.equal(new Set(drivers.map(v=>v.key)).size,6);
  assert.equal(new Set(drivers.map(v=>v.build.id)).size,6);
  cars.push(wheelman(p,route));
  const lane=[0,-2.26,2.26,-2.26,2.26,0],lag=[0,9,11,19,21.5,32];
  const leaveAt=[0,.42,.58,.77,.92,1.16];
  const leader=drivers[0].v;
  let stage=0,closest=Infinity;
  await wait(p,1430);
  take=await record(p,'cruise',async()=>{
    crew[3].send({type:'signal',index:2});
    await wait(p,970);
    crew[4].send({type:'signal',index:8});
    const start=performance.now();
    while(leader.travel<342&&performance.now()-start<43600){
      for(const [i,{v}] of drivers.entries())for(const other of drivers.slice(i+1)){
        closest=Math.min(closest,Math.hypot(v.x-other.v.x,v.z-other.v.z));
      }
      const d=cars.map((car,i)=>car.station||Math.min(0,drivers[i].v.z));
      const speed=-3.85;
      await Promise.all(cars.map((car,i)=>{
        if((performance.now()-start)*.001<leaveAt[i])return car.stop();
        const error=d[0]-d[i]-lag[i];
        const adjust=i?clamp(error*.51,-4.4,3.6):0;
        return car.sample(drivers[i].v,speed+adjust,lane[i]);
      }));
      if(!stage&&leader.travel>91){
        stage++;await screen(p,'review-convoy',0);
      }else if(stage===1&&leader.travel>154){
        stage++;crew[1].send({type:'signal',index:7});
      }else if(stage===2&&leader.travel>233){
        stage++;await screen(p,'review-redspan',0);
      }
      await wait(p,37);
    }
    assert.equal(stage,3);assert.ok(leader.travel>=342);
    assert.equal(room.run,null);assert.deepEqual(warnings,[]);
    assert.ok(drivers.every(d=>d.v.travel>290));
    assert.ok(cars.every(c=>c.stats.hits===0));
    assert.ok(closest>3.5);console.log('Closest centre spacing',closest.toFixed(2),'metres.');
    console.log('Free cruise, 6 connected drivers. Metres',drivers.map(d=>Math.round(d.v.travel)).join(' / '));
  },{w:1280,h:720,quality:91});
  await Promise.all(cars.map(q=>q.stop()));
  await click(p,'crew');await click(p,'leave');await p.locator('#game[data-connection=solo]').waitFor();
  crew[0].send({type:'close'});await crew[1].next('ended');
  assert.equal(server.club.rooms.size,0);
});
await encode(take);
