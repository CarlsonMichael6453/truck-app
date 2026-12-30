// Assemble explicitly allowlisted local materials into a fresh destination.
// Never copy browser profiles, test recordings' raw frames or lobby messages.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {guide} from './guide.mjs';
import {gallery,gifts,shots,touchShots,clips} from './gallery.mjs';
process.chdir(fileURLToPath(new URL('../',import.meta.url)));
const root=path.resolve(process.env.SY_OUTPUT||'qa-output');
const json=file=>JSON.parse(fs.readFileSync(path.join(root,file),'utf8'));
const digest=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const sha=digest('dist/Switchyard-offline.html');
const args=process.argv.slice(2);
const batch=args.find(q=>q.startsWith('--batch='))?.slice(8)??'Switchyard';
assert.match(batch,/^[A-Za-z0-9_-]{1,48}$/);
const out=path.resolve('out',batch,'Switchyard-Showcase');
if(fs.existsSync(out))throw Error('Choose a fresh --batch=name under out/');
const items=new Map();
function add(from,to=from){
  assert.ok(fs.statSync(from).size>32,'Expected asset '+from);
  assert.ok(!items.has(to),'Duplicate '+to);
  assert.ok(!to.includes('..')&&!path.isAbsolute(to));
  items.set(to,from);
}
function evidence(source,dest){add(path.join(root,source),dest)}
const reports={};
const required={core:1,player:4,layouts:1,social:4,cards:2,models:2,repeat:1,performance:1,
  mill:1,beacon:1,cedar:1,fullgrid:1,recordings:2,cruise:1,highlights:1};
const receiptsOnDisk=fs.readdirSync(root).filter(n=>/^verify-[\w-]+\.json$/.test(n))
  .sort((a,b)=>fs.statSync(path.join(root,a)).mtimeMs-fs.statSync(path.join(root,b)).mtimeMs);
for(const file of receiptsOnDisk){
  const summary=json(file);
  if(summary.offlineSha256!==sha||!summary.tests.length||summary.tests.some(t=>t.code!==0||t.signal))continue;
  for(const id of summary.groups){
    const passed=summary.tests.filter(t=>t.group===id);
    if(passed.length===required[id])reports[id]=file;
  }
}
for(const id of Object.keys(required))assert.ok(reports[id],'Missing complete '+id+' receipt for '+sha);
assert.equal(json('bench-candidate.json').length,16);
const grid=json('full-grid.json');
assert.ok(grid.credits.length===6&&grid.protocol.length===5&&grid.gates.length===14);
assert.ok(fs.readFileSync('docs/QA.md','utf8').includes(sha),'Document fingerprint must match the tested build');
for(const file of new Set(Object.values(reports)))evidence(file,'evidence/'+file);
for(const file of ['bench-candidate.json','transitions-candidate.json','repeat-scenes.json','full-grid.json'])evidence(file,'evidence/'+file);
for(const file of ['README.md','CHANGELOG.md','docs/NETWORK.md','docs/QA.md'])add(file);
add('dist/Switchyard-offline.html','Switchyard-offline.html');
add('dist/web/NOTICE.txt','NOTICE.txt');
for(const font of ['Figtree.ttf','Anton-Regular.ttf'])add('media/fonts/'+font,'type/'+font);
add('client/icon.svg','type/icon.svg');
const receipts={};
for(const [id] of [...clips,['Highlights']]){
  const file='Switchyard-'+id+'.mp4',from='dist/Switchyard-Clips/'+file;
  const receipt=receipts[id]=json('capture-'+id+'.json');
  assert.ok(receipt.clip===id&&receipt.size===fs.statSync(from).size&&receipt.seconds>8&&receipt.encodedPeakDb<0);
  add(from,'clips/'+file);evidence('capture-'+id+'.json','evidence/capture-'+id+'.json');
}
for(const [id] of [...shots,...touchShots])evidence('review-'+id+'.jpg','photos/'+id+'.jpg');
evidence('tour-0-gate-3.jpg','photos/relay-road.jpg');
for(const [id] of gifts)evidence('card-edge-'+id+'.png','cards/'+id+'.png');
for(const key of ['start','gate-2','gate-6','gate-10','gate-13','finish']){
  const file='full-grid-'+key+'.jpg';evidence(file,'evidence/'+file);
}
for(const key of ['0','1','2']){
  for(const name of ['gate-7','finish-0','finish-1']){
    const base='tour-'+key+'-'+name+'.jpg';evidence(base,'evidence/'+base);
  }
}
const native=args.find(q=>q.startsWith('--package='))?.slice(10);
assert.match(native??'',/^package-\d{8}-\d{6}$/);
const dest=native+'/native-verification/';
for(const key of ['garage','drive','guest','pair','restored','card']){
  const photo='native-'+key+'.png';evidence(dest+photo,'evidence/'+photo);
}
const log=fs.readFileSync(path.join(root,dest+'verify.log'),'utf8');
assert.ok(!/FAIL|https?:|[a-z]:\\/i.test(log)&&log.includes('PASS host sees guest truck and fresh paint'));
assert.equal(log.split('Authority stopped. Exit 0').length,3);
const receipt=log.replace(/ Child PID \d+/g,'').replace(/\r\n/g,'\n');
add('dist/Switchyard-Models/fleet.json','evidence/fleet.json');
for(const [to,source] of items){
  const target=path.join(out,to);
  fs.mkdirSync(path.dirname(target),{recursive:true});
  fs.copyFileSync(source,target,fs.constants.COPYFILE_EXCL);
  assert.equal(digest(source),digest(target));
}
fs.writeFileSync(path.join(out,'evidence/native-verification.txt'),receipt);
fs.writeFileSync(path.join(out,'START HERE.html'),gallery(receipts));
fs.writeFileSync(path.join(out,'Switchyard-Guide.html'),guide(path.join(out,'photos')));
const files=[...items.keys(),'START HERE.html','Switchyard-Guide.html','evidence/native-verification.txt'].sort();
const hashes=files.map(f=>digest(path.join(out,f))+'  '+f).join('\n')+'\n';
fs.writeFileSync(path.join(out,'SHA256SUMS.txt'),hashes);
console.log('Showcase ready.',files.length,'checked files. Launch',path.join(out,'START HERE.html'));
