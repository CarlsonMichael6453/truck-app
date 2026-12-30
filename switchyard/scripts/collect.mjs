// Read-only bridge from the original fictional truck catalog and original Foley.
import {readFileSync,writeFileSync,mkdirSync,copyFileSync} from 'node:fs';
const old = new URL('../../godot-game/', import.meta.url);
const app = new URL('../',import.meta.url);
export function collect() {
  const text=readFileSync(new URL('scripts/catalog.gd',old),'utf8');
  const section=key=>text.split('const '+key+':')[1].split('= [')[1].split('\n]')[0].trim().split('\n').filter(row=>row.trim().startsWith('{')).map(row=>JSON.parse(row.trim().replace(/,$/,'')));
  const fleet=section('TRUCKS'), paints=section('PAINTS');
  if(fleet.length!==15||paints.length!==12) throw Error('Review catalog schema before rebuilding');
  mkdirSync(new URL('shared/',app),{recursive:true});
  const js='// Generated from the original Godot catalog by scripts/collect.mjs.\n'+
    'export const fleet = [\n'+fleet.map(item=>'  '+JSON.stringify(item)).join(',\n')+'\n];\n'+
    'export const paints = '+JSON.stringify(paints)+';\n';
  writeFileSync(new URL('shared/fleet.mjs',app),js);
  for(const [folder,files] of [
    ['fonts',['Anton-Regular.ttf','Figtree.ttf','COPYRIGHT.txt','OFL.txt']],
    ['assets/audio',['CREDITS.md','engine_idle.wav','engine_mid.wav','engine_high.wav','door_clunk.wav','skid_a.wav','thud_a.wav','tailgate.wav','horn.wav','synthesize.py']]
  ]){
    const dest=new URL('media/'+folder.split('/').at(-1)+'/',app);
    mkdirSync(dest,{recursive:true});
    for(const file of files) copyFileSync(new URL(folder+'/'+file,old),new URL(file,dest));
  }
}
collect();
