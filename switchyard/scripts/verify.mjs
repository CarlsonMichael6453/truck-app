// Re-run groups sequentially so the rendering and performance tests never
// contend with each other. Windows packaging is separate (windows.ps1).
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
process.chdir(fileURLToPath(new URL('../',import.meta.url)));
const root=path.resolve(process.env.SY_OUTPUT||'qa-output');
fs.mkdirSync(root,{recursive:true});
const groups={
  core:[['--test','--test-concurrency=1','--test-reporter=spec','test/*.test.mjs']],
  player:[['test/player.mjs'],['test/player.mjs','--webkit'],['test/cache.mjs'],['test/transitions.mjs','--tag=candidate']],
  layouts:[['test/layout.mjs','desktop','phone','short','landscape','tiny','tablet','wide']],
  social:[['test/meet.mjs'],['test/design.mjs'],['test/lineup.mjs'],['test/secure.mjs']],
  repeat:[['test/repeat.mjs']],
  cards:[['test/card.mjs'],['test/card.mjs','--webkit']],
  models:[['test/assets.mjs'],['test/assets.mjs','--webkit']],
  performance:[['test/perf.mjs','--tag=candidate']],
  fullgrid:[['test/full-grid.mjs']],
  mill:[['test/tour.mjs','--route=0']],
  beacon:[['test/tour.mjs','--route=1','--rain']],
  cedar:[['test/tour.mjs','--route=2']],
  highlights:[['scripts/highlights.mjs']],
  cruise:[['test/cruise-clip.mjs']],
  recordings:[['test/capture.mjs','workshop','phone','crew','relay'],['test/design-clip.mjs']]
};
const desired=process.argv.slice(2);
if(!desired.length)desired.push('core','player','layouts','social','cards','models');
if(!desired.every(k=>Object.hasOwn(groups,k)))throw Error('Choose groups from '+Object.keys(groups).join(', '));
const hash=()=>createHash('sha256').update(fs.readFileSync('dist/Switchyard-offline.html')).digest('hex');
const report={groups:desired,version:process.version,platform:process.platform,arch:process.arch,offlineSha256:hash(),tests:[]};
const out=path.join(root,'verify-'+desired.join('-')+'-'+Date.now());
const log=out+'.log',summary=out+'.json';
testing: for(const group of desired)for(const argv of groups[group]){
  if(hash()!==report.offlineSha256)throw Error('Build changed mid-run');
  const start=Date.now();
  const line=`\nTesting ${group}   /   node ${argv.join(' ')}\n`;
  process.stdout.write(line);fs.appendFileSync(log,line);
  const child=spawn(process.execPath,argv,{windowsHide:true,stdio:['ignore','pipe','pipe']});
  for(const source of [child.stdout,child.stderr])source.on('data',part=>{
    process.stdout.write(part);fs.appendFileSync(log,part);
  });
  const [code,signal]=await once(child,'close');
  const item={group,argv,code,signal,ms:Date.now()-start};
  report.tests.push(item);
  fs.writeFileSync(summary,JSON.stringify(report,null,2));
  if(code!==0){
    console.error('STOP',group,'exit',code,signal);
    process.exitCode=code||1;
    break testing;
  }
  console.log('Completed',group,(item.ms/1000).toFixed(1),'seconds');
  if(hash()!==report.offlineSha256)throw Error('Build changed during test');
}
if(!process.exitCode)console.log('PASS ·',report.tests.length,'verification commands on',report.offlineSha256);
