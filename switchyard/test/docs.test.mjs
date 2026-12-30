// The documents are part of the build: scripts/guide.mjs turns four of them
// into the packaged guide with a deliberately small parser, and the rest
// link to each other and to headings. Catch a broken edit here rather than
// at packaging time.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {guide} from '../scripts/guide.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const docs=['README.md','CHANGELOG.md',...fs.readdirSync(path.join(root,'docs')).filter(f=>f.endsWith('.md')).map(f=>'docs/'+f)];
// GitHub's heading anchors: lower case, punctuation dropped, spaces to hyphens.
const slug=h=>h.trim().toLowerCase().replace(/[^\p{L}\p{N} _-]/gu,'').replace(/ /g,'-');
const headings=file=>fs.readFileSync(path.join(root,file),'utf8').split('\n').filter(l=>/^#{1,6} /.test(l)).map(l=>slug(l.replace(/^#+ /,'')));
test('the packaged guide still builds from its four documents with every link resolved',t=>{
  const photos=fs.mkdtempSync(path.join(os.tmpdir(),'sy-guide-'));
  t.after(()=>fs.rmSync(photos,{recursive:true,force:true}));
  fs.writeFileSync(path.join(photos,'pier.jpg'),Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2Q==','base64'));
  const cwd=process.cwd();
  process.chdir(root);t.after(()=>process.chdir(cwd));
  // Throws on markup its parser does not know: a link to any other project
  // file, a table with uneven rows, an unclosed code block.
  const html=guide(photos);
  const ids=new Set([...html.matchAll(/ id="([^"]+)"/g)].map(m=>m[1]));
  const links=[...html.matchAll(/ href="([^"]+)"/g)].map(m=>m[1]);
  assert.ok(links.length>30);
  for(const href of links)assert.ok(href.startsWith('#')?ids.has(href.slice(1)):/^(https:|data:)/.test(href),'unresolved guide link '+href);
  for(const chapter of ['play','changes','network','qa'])assert.ok(ids.has(chapter),chapter);
  // Nothing the small parser would print as stray markup.
  assert.doesNotMatch(html,/<p>(&gt;|\s*[-*] |#{1,6} )/,'a quote, nested list or deep heading reached the guide as text');
});
test('links between documents point at files and headings that exist',()=>{
  let checked=0;
  for(const file of docs){
    const text=fs.readFileSync(path.join(root,file),'utf8').replace(/```[\s\S]*?```/g,'');
    for(const [,target] of text.matchAll(/\]\(([^)\s]+)\)/g)){
      if(/^https?:/.test(target))continue;
      const [rel,anchor]=target.split('#');
      const to=rel?path.posix.normalize(path.posix.join(path.posix.dirname(file),rel)):file;
      assert.ok(fs.existsSync(path.join(root,to)),file+' links to missing '+target);
      if(anchor)assert.ok(headings(to).includes(anchor),file+' links to missing heading '+target);
      checked++;
    }
  }
  assert.ok(checked>25,'links checked: '+checked);
});
