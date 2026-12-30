// Durable operator data. Everything a room knows disappears with the room;
// this is the small part that has to outlive it: safety reports, the device
// deny list and crew clubhouses. Plain files in one directory the operator
// chooses, so they can be read, backed up and deleted without the server.
//
// Nothing here is reachable over HTTP or the room protocol. `server/admin.mjs`
// reads and edits it from the operator's own shell.
import fs from 'node:fs';
import path from 'node:path';
import {createHmac,randomBytes} from 'node:crypto';

const DAY=86400000;
// A clubhouse is let go after clubDays without a meet, and after
// loneClubDays when nobody but its founder ever joined.
export const RETENTION=Object.freeze({reportDays:90,clubDays:180,loneClubDays:30,reportBytes:4194304,generations:3});
const readJSON=(file,fallback)=>{
  try{return JSON.parse(fs.readFileSync(file,'utf8'))}catch{return fallback}
};
function writeJSON(file,value){
  const tmp=file+'.'+process.pid+'.tmp';
  fs.writeFileSync(tmp,JSON.stringify(value,null,1),{mode:0o600});
  fs.renameSync(tmp,file);
}
function append(file,line){
  const fd=fs.openSync(file,'a',0o600);
  try{fs.writeSync(fd,line+'\n');fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
}
const mtime=file=>{try{return fs.statSync(file).mtimeMs}catch{return 0}};

// `dir` empty: the same interface held in memory, for the single-PC player
// and for tests. `durable` tells the caller which one it got.
export function openStore(dir='',{now=()=>Date.now(),retention={}}={}){
  const keep={...RETENTION,...retention};
  const durable=!!dir;
  const file=name=>path.join(dir,name);
  // A full or missing disk must never take the meets down with it. A failed
  // write is remembered here, reported once, and the caller is told.
  let fault='';
  const guard=(what,fn,fallback=false)=>{
    try{
      const result=fn();
      // The same kind of write working again clears the problem.
      if(fault.startsWith(what+': '))fault='';
      return result;
    }catch(error){
      if(!fault)console.error('Switchyard data folder: could not '+what+' ('+(error.code||error.message)+'). Meets continue; this data is not being kept.');
      fault=what+': '+(error.code||error.message);
      return fallback;
    }
  };
  let secret;
  if(durable){
    fs.mkdirSync(dir,{recursive:true,mode:0o700});
    for(const sub of ['requests','replies','clubhouses'])fs.mkdirSync(file(sub),{recursive:true,mode:0o700});
    const saved=readJSON(file('secret.json'),null);
    if(typeof saved?.key==='string'&&/^[\w-]{43}$/.test(saved.key))secret=Buffer.from(saved.key,'base64url');
    else{secret=randomBytes(32);writeJSON(file('secret.json'),{note:'Keys the pseudonymous device handles in this folder. Not a login.',key:secret.toString('base64url')})}
  }else secret=randomBytes(32);

  // Reports and the deny list never hold a device key digest. They hold this
  // keyed handle instead, so a copied file cannot be matched against another
  // server. A clubhouse roster is the exception: it has to recognise a
  // returning device and apply its blocks, so it holds the digest itself.
  const handle=key=>createHmac('sha256',secret).update('device\n'+key).digest('base64url').slice(0,22);

  // ---- reports -----------------------------------------------------------
  const memory=[];
  function reportLines(){
    if(!durable)return memory.slice();
    const names=[];
    for(let i=keep.generations;i>=1;i--)names.push('reports.'+i+'.jsonl');
    names.push('reports.jsonl');
    const out=[];
    for(const name of names){
      let text='';
      try{text=fs.readFileSync(file(name),'utf8')}catch{continue}
      for(const line of text.split('\n')){
        if(!line)continue;
        try{out.push(JSON.parse(line))}catch{/* a torn final line is skipped */}
      }
    }
    return out;
  }
  function writeReport(entry){
    if(!durable){memory.push(entry);if(memory.length>512)memory.shift();return}
    const current=file('reports.jsonl');
    let size=0;try{size=fs.statSync(current).size}catch{}
    if(size>keep.reportBytes){
      for(let i=keep.generations;i>=1;i--){
        const from=i===1?current:file('reports.'+(i-1)+'.jsonl');
        if(fs.existsSync(from))fs.renameSync(from,file('reports.'+i+'.jsonl'));
      }
    }
    append(current,JSON.stringify(entry));
  }
  const reports={
    // True when the report is on disk (or in memory, for a store without a
    // folder). False means it could not be kept.
    add(record){return guard('save a report',()=>{writeReport({kind:'report',...record});return true})},
    resolve(receipt,note=''){
      const found=reports.list({all:true}).find(r=>r.receipt===receipt);
      if(!found)return null;
      return guard('save a report',()=>{writeReport({kind:'resolved',receipt,time:now(),note:String(note).slice(0,400)});return found},null);
    },
    // Newest first. A later `resolved` line closes the matching report.
    list({all=false}={}){
      const byReceipt=new Map();
      for(const e of reportLines()){
        if(e.kind==='report')byReceipt.set(e.receipt,{...e,status:'open'});
        else if(e.kind==='resolved'&&byReceipt.has(e.receipt))Object.assign(byReceipt.get(e.receipt),{status:'resolved',resolved:e.time,note:e.note});
      }
      const cutoff=now()-keep.reportDays*DAY;
      return [...byReceipt.values()].filter(r=>r.time>=cutoff&&(all||r.status==='open')).sort((a,b)=>b.time-a.time);
    },
    // Rewrite without entries past retention. Returns how many were dropped.
    purge(){
      const cutoff=now()-keep.reportDays*DAY,lines=reportLines();
      const kept=lines.filter(e=>e.time>=cutoff);
      if(kept.length===lines.length)return 0;
      if(!durable){memory.length=0;memory.push(...kept);return lines.length-kept.length}
      return guard('trim old reports',()=>{
        // Write the kept entries first, so a failure leaves the old files.
        const tmp=file('reports.jsonl.tmp');
        fs.writeFileSync(tmp,kept.map(e=>JSON.stringify(e)).join('\n')+(kept.length?'\n':''),{mode:0o600});
        for(let i=keep.generations;i>=1;i--)fs.rmSync(file('reports.'+i+'.jsonl'),{force:true});
        fs.renameSync(tmp,file('reports.jsonl'));
        return lines.length-kept.length;
      },0);
    }
  };

  // ---- deny list ---------------------------------------------------------
  let denied=new Map(),deniedAt=-1;
  function loadDenied(force=false){
    if(!durable)return false;
    const at=mtime(file('denied.json'));
    if(!force&&at===deniedAt)return false;
    deniedAt=at;
    const data=readJSON(file('denied.json'),null),next=new Map();
    if(Array.isArray(data?.entries))for(const e of data.entries){
      if(typeof e?.handle==='string'&&/^[\w-]{22}$/.test(e.handle))next.set(e.handle,{handle:e.handle,since:+e.since||0,until:+e.until||0,reason:String(e.reason??'').slice(0,120)});
    }
    denied=next;return true;
  }
  function saveDenied(){
    if(!durable)return;
    guard('save the deny list',()=>{writeJSON(file('denied.json'),{version:1,entries:[...denied.values()]});deniedAt=mtime(file('denied.json'))});
  }
  loadDenied(true);
  const deny={
    // True while a device handle is refused. An expired entry stops counting
    // without needing a rewrite.
    has(h){const e=denied.get(h);return !!e&&(!e.until||e.until>now())},
    add(h,{days=0,reason=''}={}){
      if(!/^[\w-]{22}$/.test(h))return false;
      denied.set(h,{handle:h,since:now(),until:days>0?now()+days*DAY:0,reason:String(reason).slice(0,120)});
      saveDenied();return true;
    },
    remove(h){const had=denied.delete(h);if(had)saveDenied();return had},
    list:()=>[...denied.values()],
    reload:loadDenied
  };

  // ---- clubhouses --------------------------------------------------------
  // One small file per clubhouse, so a change to one roster is one small
  // write however many there are, and a damaged file costs one clubhouse.
  const houses=new Map(),changed=new Set(),gone=new Set();
  const houseId=id=>typeof id==='string'&&/^c[0-9a-z]{10}$/.test(id);
  const houseFile=id=>path.join(dir,'clubhouses',id+'.json');
  if(durable){
    let names=[];
    try{names=fs.readdirSync(file('clubhouses'))}catch{}
    for(const name of names.sort()){
      const id=name.endsWith('.json')?name.slice(0,-5):'';
      if(!houseId(id))continue;
      const h=readJSON(houseFile(id),null);
      if(h?.id===id)houses.set(id,h);
    }
  }
  // Before clubhouses had a file each they shared one. It is brought in
  // once and removed when its contents are safely in the new place.
  let legacy=false;
  if(durable){
    const old=readJSON(file('clubhouses.json'),null);
    if(old){
      legacy=true;
      if(Array.isArray(old.houses))for(const h of old.houses)if(houseId(h?.id)&&!houses.has(h.id)){houses.set(h.id,h);changed.add(h.id)}
    }
  }
  const clubs={
    all:()=>[...houses.values()],
    get:id=>houses.get(id)??null,
    put(house){
      if(!houseId(house?.id))return;
      houses.set(house.id,house);changed.add(house.id);gone.delete(house.id);
    },
    remove(id){if(houses.delete(id)){changed.delete(id);gone.add(id)}},
    // Batched by the caller's sweep. Whatever could not be written stays
    // marked, and the next sweep tries again.
    flush(){
      if(!changed.size&&!gone.size&&!legacy)return false;
      if(!durable){changed.clear();gone.clear();return true}
      return guard('save clubhouses',()=>{
        for(const id of [...changed]){writeJSON(houseFile(id),houses.get(id));changed.delete(id)}
        for(const id of [...gone]){fs.rmSync(houseFile(id),{force:true});gone.delete(id)}
        if(legacy){fs.rmSync(file('clubhouses.json'),{force:true});legacy=false}
        return true;
      });
    }
  };

  // ---- operator requests -------------------------------------------------
  // The command line never edits live state behind a running server. It
  // drops a request here; the server applies it on its next sweep and writes
  // the answer beside it.
  const safeName=name=>/^[\w-]{6,80}\.json$/.test(name);
  const requests={
    take(){
      if(!durable)return [];
      let names=[];
      try{names=fs.readdirSync(file('requests')).filter(safeName).sort()}catch{return []}
      const out=[];
      for(const name of names.slice(0,16)){
        const full=path.join(dir,'requests',name);
        const body=readJSON(full,null);
        fs.rmSync(full,{force:true});
        if(body&&typeof body==='object'&&typeof body.op==='string')out.push({name,body});
      }
      return out;
    },
    reply(name,body){if(durable&&safeName(name))guard('answer the operator',()=>writeJSON(path.join(dir,'replies',name),body))},
    send(body){
      const name=Date.now().toString(36)+'-'+randomBytes(6).toString('hex')+'.json';
      writeJSON(path.join(dir,'requests',name),body);return name;
    },
    answer(name){
      const full=path.join(dir,'replies',name);
      if(!fs.existsSync(full))return null;
      const body=readJSON(full,null);fs.rmSync(full,{force:true});return body;
    }
  };
  // The server touches this file while it runs, so the command line can tell
  // whether to hand a request over or apply it to the files itself.
  const beat=()=>{if(durable)try{fs.writeFileSync(file('server.alive'),String(process.pid),{mode:0o600})}catch{}};
  const serverAlive=()=>durable&&Date.now()-mtime(file('server.alive'))<20000;
  const stop=()=>{clubs.flush();if(durable)guard('tidy up',()=>fs.rmSync(file('server.alive'),{force:true}))};
  return {dir,durable,keep,handle,reports,deny,clubs,requests,beat,serverAlive,stop,get fault(){return fault}};
}
