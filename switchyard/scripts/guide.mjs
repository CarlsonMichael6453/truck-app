// Static, self-contained reading copy of the project's four Markdown guides.
// This parser recognizes only the controlled markup used in this project.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const index=[
  ['README.md','play','Player guide'],
  ['CHANGELOG.md','changes','What changed'],
  ['docs/NETWORK.md','network','Private meets'],
  ['docs/QA.md','qa','Test results']
];
const html=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function inline(line,source){
  const markup=/`([^`\n]+)`|\*\*([^*\n]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let chunk='',at=0;
  for(const match of line.matchAll(markup)){
    const [full,code,bold,label,target]=match;
    chunk+=html(line.slice(at,match.index));
    if(code)chunk+='<code>'+html(code)+'</code>';
    else if(bold)chunk+='<strong>'+inline(bold,source)+'</strong>';
    else {
      let href;
      if(target.startsWith('https://'))href=new URL(target).href;
      else{
        const key=path.posix.normalize(path.posix.join(path.posix.dirname(source),target));
        const entry=index.find(q=>q[0]===key);
        assert.ok(entry,'Unknown project link '+target);
        href='#'+entry[1];
      }
      chunk+='<a rel="noreferrer" href="'+html(href)+'">'+html(label)+'</a>';
    }
    at=match.index+full.length;
  }
  return chunk+html(line.slice(at));
}
function chapter([source,id,label],i){
  const lines=fs.readFileSync(source,'utf8').replaceAll('\r','').trim().split('\n');
  const title=lines.shift();
  assert.ok(title.startsWith('# '));
  const fmt=s=>inline(s.trim(),source),sections=[];
  let out='';
  while(lines.length){
    const row=lines.shift().trimEnd();
    if(!row)continue;
    if(/^## /.test(row)){
      const address=id+'-'+(sections.length+1);
      sections.push('<a href="#'+address+'">'+fmt(row.slice(3))+'</a>');
      out+='<h3 id="'+address+'">'+fmt(row.slice(3))+'</h3>';
    }else if(/^### /.test(row))out+='<h4>'+fmt(row.slice(4))+'</h4>';
    else if(row.startsWith('```')){
      const end=lines.indexOf('```');assert.ok(end>0);
      out+='<pre tabindex="0"><code>'+html(lines.splice(0,end).join('\n'))+'</code></pre>';
      lines.shift();
    }else if(row.startsWith('|')){
      const split=s=>s.slice(1,-1).split('|').map(v=>v.trim());
      const headers=split(row),align=split(lines.shift());
      assert.ok(align.length===headers.length&&align.every(s=>/^:?-+:?$/.test(s)));
      let body='';
      while(lines[0]?.startsWith('|')){
        const values=split(lines.shift().trimEnd());
        assert.equal(values.length,headers.length);
        body+='<tr>'+values.map((v,j)=>'<td'+(align[j].endsWith(':')?' class="number"':'')+'>'+fmt(v)+'</td>').join('')+'</tr>';
      }
      const name=html(headers.join(' / '));
      out+='<div class="table" role="region" tabindex="0" aria-label="'+name+'"><table><thead><tr>'+headers.map(h=>'<th scope="col">'+fmt(h)+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table></div>';
    }else if(/^(-|\d+\.) /.test(row)){
      const ul=row.startsWith('- '),type=ul?'ul':'ol',pattern=ul?/^- /:/^\d+\. /;
      out+='<'+type+'><li>'+fmt(row.replace(pattern,''))+'</li>';
      while(pattern.test(lines[0]??''))out+='<li>'+fmt(lines.shift().replace(pattern,''))+'</li>';
      out+='</'+type+'>';
    }else out+='<p>'+fmt(row)+'</p>';
  }
  return '<section id="'+id+'"><span class="label">0'+(i+1)+' &nbsp; / &nbsp; '+label+'</span><h2>'+fmt(title.slice(2))+'</h2><div class="topics">'+sections.join('')+'</div>'+out+'<a class="back" href="#cover">Back to top ↑</a></section>';
}
const inlineFile=(file,mime)=>'data:'+mime+';base64,'+fs.readFileSync(file).toString('base64');
export function guide(photos){
  const title='Switchyard Truck Club';
  const nav=index.map(([,id,label])=>'<a href="#'+id+'">'+label+'</a>').join('');
  const cover=inlineFile(path.join(photos,'pier.jpg'),'image/jpeg');
  const font=name=>inlineFile('media/fonts/'+name+'.ttf','font/ttf');
  const licenses=fs.readdirSync('media/fonts').filter(s=>s.endsWith('.txt')).map(s=>fs.readFileSync('media/fonts/'+s,'utf8')).join('\n\n');
  assert.ok(licenses.includes('SIL OPEN FONT LICENSE'));
  return `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>${title} · Field guide</title>
<style>
@font-face{font-family:Anton;src:url(${font('Anton-Regular')}) format('truetype');font-display:swap}
@font-face{font-family:Figtree;src:url(${font('Figtree')}) format('truetype');font-weight:100 900;font-display:swap}
*{box-sizing:border-box}
:root{--bg:#f7f3e9;--ink:#14222c;--copy:#253e49;--sub:#395564;--accent:#ae3708;--link:#02655e;--border:#c9d2ce;--orange:#ff8747}
html{scroll-padding-top:5.4rem}
body{background:var(--bg);color:var(--copy);font:490 clamp(1.03rem,1.5vw,1.13rem)/1.57 Figtree,system-ui,sans-serif;margin:0;-webkit-text-size-adjust:100%;overflow-wrap:anywhere}
a{color:var(--link);font-weight:750;text-decoration-thickness:.07em;text-underline-offset:.2em}
a:hover{color:var(--accent)}
:focus-visible{outline:3px solid #008a85;outline-offset:3px}
header,nav{background:var(--ink);color:var(--bg)}
.cover,main,.tabs{width:calc(100% - 2 * clamp(19px,5vw,65px));margin:auto;max-width:1090px}
.cover{display:grid;grid-template-columns:.75fr 1.1fr;align-items:center;gap:clamp(20px,4.25vw,70px);padding-block:clamp(36px,5vw,62px);border-bottom:1px solid #ffffff47}
img{width:100%;border-radius:12px;display:block}
.cover p{margin:1.3rem 0 0;color:#cfe0e6;max-width:42ch}
.label{font-weight:825;text-transform:uppercase;letter-spacing:.125em;font-size:.81rem;line-height:1.5;color:var(--accent)}
.cover .label,h1 span{color:var(--orange)}
nav{position:sticky;top:0;z-index:2}
.tabs,.topics{display:flex;align-items:center;flex-wrap:wrap;gap:.6rem 1.7rem}
.tabs{justify-content:space-between}
.tabs a,.topics a{display:inline-flex;align-items:center;min-height:44px;text-decoration:none}
.tabs a{color:var(--bg);padding:.95rem .1rem;font-size:1rem}
.tabs a:hover,.tabs a:focus-visible{color:var(--orange)}
h1,h2{font:400 clamp(3.32rem,6.4vw,5.1rem)/1.075 Anton,Impact,sans-serif;letter-spacing:.004em;text-transform:uppercase;text-wrap:balance;margin:1rem 0 0}
h2{color:var(--ink);font-size:clamp(2.3rem,4.9vw,3.9rem);margin:.66rem 0 1.4rem}
h3,h4{color:var(--ink);font-weight:820;line-height:1.2}
h3{font-size:clamp(1.58rem,3.4vw,2rem);margin:2.7rem 0 1.1rem;letter-spacing:-.025em}
h4{font-size:1.36rem;margin:2rem 0 .8rem}
.topics{gap:0 1.25rem;border-block:1px solid var(--border);padding:.6rem 0;margin-bottom:1.6rem}
.topics a{font-size:.94rem}
.topics a:hover{text-decoration:underline}
section{padding-block:clamp(36px,6.3vw,76px);border-bottom:3px solid var(--ink)}
p,ul,ol{max-width:82ch;margin:1rem 0}
strong{color:var(--ink);font-weight:775}
ul,ol{padding-left:1.5em}
li+li{margin-top:.8rem}
li::marker{font-weight:850;color:var(--accent)}
code{font-size:.89em;border-radius:5px;background:#e2e8e1;color:#153c3a;padding:.08em .29em;overflow-wrap:anywhere}
pre,.table{border-radius:11px;overflow:auto;margin-block:1.36rem;max-width:100%}
pre{background:var(--ink);padding:1rem 1.2rem}
pre code{font-size:.824em;white-space:pre;padding:0;background:none;color:#d0f6e7}
.table{border:1px solid var(--border);background:#fffcf4}
table{border-collapse:collapse;width:100%;font-size:.93em;line-height:1.45;text-align:left;font-variant-numeric:tabular-nums}
thead{background:#203846;color:#fff8eb}
th,td{min-width:7rem;padding:.87rem 1.1rem;vertical-align:top;overflow-wrap:normal;word-break:normal}
td:first-child{font-weight:730;color:var(--ink);min-width:9rem}
tbody tr+tr{border-top:1px solid var(--border)}
tbody tr:nth-child(even){background:#ecf0e8}
td.number{text-align:right;white-space:nowrap;min-width:5.4rem}
td code{overflow-wrap:anywhere}
.back{display:inline-block;margin-top:1.5rem}
details{margin-block:3rem}
summary{color:var(--link);cursor:pointer;font-weight:770}
details pre{white-space:pre-wrap;color:var(--bg);font-size:.81rem}
@media (max-width:780px){
  .cover{display:flex;flex-direction:column;align-items:stretch}
  .cover p{max-width:none}
  h1 br{display:none}
  .tabs{gap:0 .8rem}
  .tabs a{font-size:.96rem;padding-block:.28rem}
  .topics{gap:0 .75rem}
  .topics a{font-size:.92rem}
  th,td{padding:.65rem .8rem}
  td:first-child{min-width:7rem}
}
@media (max-width:550px){
  .tabs{display:grid;grid-template-columns:repeat(2,1fr);padding-block:.55rem}
  .tabs a{justify-content:center}
  nav{position:static}
  html{scroll-padding-top:1.65rem}
}
@media print{
  :root{--bg:white;--ink:black;--copy:#141d20;--accent:#8f3510}
  body{font-size:10pt}
  header,nav{background:white;color:black}
  .cover p{color:black}
  nav,.topics,.back,details{display:none}
  section{break-before:page;border:none;padding-top:0}
  main,.cover{width:100%}
  h2,h3,h4{break-after:avoid}
  h2{font-size:24pt}
  pre,.table{overflow:visible}
  pre code{white-space:pre-wrap;color:black}
  thead{background:none;color:black}
  td:first-child,td.number,th,td{min-width:0;padding:.45rem .3rem;white-space:normal}
  tr{break-inside:avoid}
}
</style></head>
<body id="cover">
<header><div class="cover">
<div><span class="label">Field guide &nbsp; / &nbsp; Candidate 0.9</span>
<h1>Switchyard<br> <span>Truck Club</span></h1>
<p>Set up your garage, invite a second driver and try a relay. This guide also covers the source, privacy controls and tests.</p></div>
<img width="1600" style="height:auto" src="${cover}" alt="Six custom trucks lined up at sunset on Pier 06 in the game.">
</div></header>
<nav aria-label="Chapters"><div class="tabs">${nav}</div></nav>
<main>${index.map(chapter).join('\n')}
<details><summary>Type credits and font license</summary><pre>${html(licenses)}</pre></details>
</main></body></html>
`;
}
