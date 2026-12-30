import assert from 'node:assert/strict';
import {test} from 'node:test';
import http from 'node:http';
import * as fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {start} from '../server/start.mjs';
import {shell} from '../shared/app-shell.mjs';
import {factory,fleet} from '../shared/catalog.mjs';
import {openGarage} from '../client/save.mjs';
import {vehicle,drive,tune,idle} from '../shared/drive.mjs';
function request(origin,url='/',method='GET',headers={}){
  return new Promise((resolve,reject)=>{
    const req=http.request(origin,{path:url,method,headers},res=>{
      let bytes=0;res.on('data',d=>bytes+=d.length);
      res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,bytes}));
    });
    req.on('error',reject);req.end();
  });
}
test('loopback serves only the game shell, enforces host and origin, and denies embedding',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'sy-fixture-'));
  const fixtures=['index.html','game.js','untouched.txt'];
  for(const f of fixtures)fs.writeFileSync(path.join(root,f),'fixture');
  const server=await start({root});
  t.after(async()=>{
    await server.close();
    for(const f of fixtures)fs.unlinkSync(path.join(root,f));fs.rmdirSync(root);
  });
  const {origin}=server;assert.equal(new URL(origin).hostname,'127.0.0.1');
  const main=await request(origin);assert.equal(main.status,200);assert.equal(main.bytes,7);
  assert.match(main.headers['content-security-policy'],/frame-ancestors 'none'/);
  assert.match(main.headers['permissions-policy'],/microphone=\(\)/);
  assert.equal(main.headers['referrer-policy'],'no-referrer');
  const h=await request(origin,'/game.js','HEAD');assert.equal(h.status,200);assert.equal(h.bytes,0);
  assert.equal((await request(origin,'/untouched.txt')).status,404);
  assert.equal((await request(origin,'/','POST')).status,405);
  assert.equal((await request(origin,'/','GET',{Origin:'https://different.invalid'})).status,403);
  assert.equal((await request(origin,'/','GET',{Host:'different.invalid'})).status,403);
  assert.equal((await request(origin,'/','GET',{Origin:origin})).status,200);
  assert.equal(new Set(shell).size,shell.length);
});
test('unsupported operator origin cannot start the external-origin configuration',async()=>{
  for(const target of ['http://example.invalid','https://example.invalid/path','file:///invalid','https://host.invalid/']){
    await assert.rejects(start({publicOrigin:target}),/secure origin/);
  }
});
test('denied and full storage preserve the session and portable individual builds',()=>{
  for(const storage of [{getItem(){throw Error('denied')}},{getItem:()=>null,setItem(){throw Error('full')}}]){
    const s=openGarage(storage),b={...s.data.build,paint:'#dd88aa'};
    assert.equal(s.apply(b),true);assert.equal(s.flush(),false);
    assert.ok(s.problem.length>0);assert.deepEqual(s.inspect(s.export()),b);
    assert.equal(s.undo(),true);assert.equal(s.flush(),false);
  }
});
test('pier rails, sign and string supports stop a moving truck and allow retreat',()=>{
  const t=tune(factory(fleet[0].id));
  for(const [x,z,yaw,d] of [[-20,18,-Math.PI/2,6.9],[3,42,Math.PI/2,3.9],[11,7.623,Math.PI/2,6]]){
    const s=Object.assign(vehicle(),{x,z,yaw,speed:9});
    for(let j=0;j<90&&s.impact===0;j++)drive(s,{...idle(),gas:.45},t,false);
    assert.ok(s.impact>0);assert.ok(s.speed<0);
    const at=Math.hypot(s.x-x,s.z-z);assert.ok(at<d);
    for(let j=0;j<10;j++)drive(s,idle(),t,false);
    assert.ok(Math.hypot(s.x-x,s.z-z)<at);
  }
});
