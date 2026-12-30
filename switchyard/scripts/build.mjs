import {clips,shell} from '../shared/app-shell.mjs';
import {readFileSync as read,writeFileSync as write,mkdirSync as mkdir,statSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {build,transform} from 'esbuild';
import {mark,icon} from './marks.mjs';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('../',import.meta.url)));
const out='dist/web/';
const assets=new Map(),list=['./'];
const load=file=>read(file,'utf8');
const uri=(type,buf)=>'data:'+type+';base64,'+buf.toString('base64');
function add(path,data){
  assets.set(path,data);list.push('./'+path);
  mkdir(out+path.slice(0,path.lastIndexOf('/')+1),{recursive:true});
  write(out+path,data);
}
// The imported font notices originally used CRLF. Use those exact bytes in
// the HTML and worker version even after Git normalizes the text to LF.
const fontNotice=name=>load('media/fonts/'+name).replace(/\r?\n/g,'\r\n');
const texts=['Switchyard Truck Club · Local candidate 0.9',
  'Original fictional vehicles and sounds from the KoiFlame truck project. Audio samples are dedicated under CC0 1.0.\nhttps://creativecommons.org/publicdomain/zero/1.0/',
  'Three.js\n'+load('node_modules/three/LICENSE'),
  'Fonts\n'+fontNotice('COPYRIGHT.txt')+'\n'+fontNotice('OFL.txt')];
const notices=texts.join('\n\n------------------------------------------\n\n');
add('NOTICE.txt',notices);
const {outputFiles}=await build({
  entryPoints:['client/main.mjs'],bundle:true,minify:true,write:false,target:['chrome100','safari16.4','firefox112'],
  loader:{'.webp':'dataurl'},format:'iife',platform:'browser',legalComments:'inline',charset:'utf8',logLevel:'warning'
});
const js=outputFiles[0].text;
const css=(await transform(load('client/game.css')+'\n'+load('client/layout.css'),{loader:'css',minify:true,target:['chrome100','safari16.4','firefox112'],charset:'utf8'})).code;
const html=load('client/index.html');
add('index.html',html);
add('game.css',css);
add('game.js',js);
for(const name of ['icon.svg','app.webmanifest'])add(name,read('client/'+name));
for(const n of [192,512])add('icon-'+n+'.png',mark(n));
add('favicon.ico',icon());
for(const name of ['Anton-Regular.ttf','Figtree.ttf'])add('fonts/'+name,read('media/fonts/'+name));
const audio={};
for(const key of clips){
  const path='audio/'+key+'.wav',data=read('media/'+path);audio[key]=uri('audio/wav',data);add(path,data);
}
if(assets.size!==shell.length||shell.some(key=>!assets.has(key)))throw Error('App shell and public asset list disagree');
const hash=createHash('sha256');
for(const [key,buffer] of assets)hash.update(key).update(buffer);
hash.update(load('client/worker.js'));
const version=hash.digest('hex').slice(0,16);
write(out+'worker.js',load('client/worker.js').replace('VERSION',version).replace('FILES',JSON.stringify(list)));
const embedded=css.replace(/url\(["']?(?:\.\/)?(fonts\/[^)"']+\.ttf)["']?\)/g,(_,key)=>'url("'+uri('font/ttf',assets.get(key))+'")');
if(embedded.includes('fonts/'))throw Error('Unresolved font');
const script='globalThis.SY_OFFLINE=true;globalThis.SY_MEDIA='+JSON.stringify(audio)+';\n'+js;
const safe=notices.replaceAll('&','&amp;').replaceAll('<','&lt;');
const single=html.replace(/\s*<link rel="(?:manifest|apple-touch-icon)"[^>]*>/g,'')
  .replace('./icon.svg',()=>uri('image/svg+xml',assets.get('icon.svg')))
  .replace('<link rel="stylesheet" href="./game.css">',()=>'<style>'+embedded+'</style>')
  .replace('<script src="./game.js" defer></script>','')
  .replace('</body>',()=>'<template id="notices">'+safe+'</template><script>'+script.replace(/<\/script/gi,'<\\/script')+'</script></body>');
write('dist/Switchyard-offline.html',single);
console.log('Built Switchyard '+version+' · '+assets.size+' shell files · offline '+statSync('dist/Switchyard-offline.html').size+' bytes');
