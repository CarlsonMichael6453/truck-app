import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {WebSocketServer} from 'ws';
import {Club,budget} from './club.mjs';
import {DT} from '../shared/drive.mjs';
const mime={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'application/javascript','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.svg':'image/svg+xml','.wav':'audio/wav','.ttf':'font/ttf','.txt':'text/plain','.ico':'image/x-icon'};
const local='127.0.0.1';
export async function start({port=0,root=fileURLToPath(new URL('../dist/web/',import.meta.url)),publicOrigin='',...options}={}){
  // The listener never binds a network interface. A separate trusted TLS
  // terminator can forward one chosen HTTPS origin after operator approval.
  if(publicOrigin&&(!/^https:\/\/[a-z0-9.-]+(:\d+)?$/.test(publicOrigin)||new URL(publicOrigin).origin!==publicOrigin))throw Error('Invalid secure origin');
  const club=new Club(options),wss=new WebSocketServer({noServer:true,maxPayload:6144,perMessageDeflate:false,clientTracking:false});
  const upgrades=budget(5,30), requests=budget(160,320);
  let origin='',authority='';
  const files=new Map();
  if(fs.existsSync(root)){
    for(const entry of fs.readdirSync(root,{recursive:true,withFileTypes:true})){
      const name=path.join(entry.parentPath,entry.name);
      const key='/'+path.relative(root,name).replaceAll('\\','/');
      if(entry.isFile()&&mime[path.extname(name)]&&!key.includes('..')&&!key.includes('/.'))files.set(key,name);
    }
  }
  const server=http.createServer({maxHeaderSize:8192,requestTimeout:10000,headersTimeout:6000},(req,res)=>{
    const fail=code=>{res.writeHead(code,{'Cache-Control':'no-store'});res.end()};
    if(!requests())return fail(429);
    if(req.headers.host!==authority||req.headers.origin&&req.headers.origin!==origin)return fail(403);
    if(!['GET','HEAD'].includes(req.method))return fail(405);
    const url=req.url.split('?')[0];
    const f=files.get(url==='/'?'/index.html':url);
    if(!f)return fail(404);
    const type=mime[path.extname(f)];
    res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
      'Permissions-Policy':'geolocation=(), camera=(), microphone=(), payment=()',
      'Content-Security-Policy':"default-src 'self'; script-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; media-src 'self' data: blob:; connect-src 'self' "+origin.replace(/^http/,'ws')+" data: blob:; base-uri 'none'; object-src 'none'; frame-ancestors 'none'; form-action 'none'",
      'Cross-Origin-Resource-Policy':'same-origin','X-Frame-Options':'DENY'});
    if(req.method==='HEAD')return res.end();
    const stream=fs.createReadStream(f);
    stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());stream.pipe(res);
  });
  server.maxConnections=128;
  server.on('upgrade',(req,socket,head)=>{
    if(req.url!=='/club'||req.headers.origin!==origin||req.headers.host!==authority||req.headers['sec-websocket-protocol']||!upgrades()||club.sockets.size>=48){
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');return;
    }
    wss.handleUpgrade(req,socket,head,ws=>club.connect(ws,origin));
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen({port,host:local,exclusive:true},resolve)});
  origin=publicOrigin||'http://'+local+':'+server.address().port;
  authority=new URL(origin).host;
  let prev=performance.now(),accum=0,closing=false;
  const timer=setInterval(()=>{
    const next=performance.now();accum=Math.min(.15,accum+(next-prev)/1000);prev=next;
    while(accum>=DT){club.step();accum-=DT}
  },1000/60);
  const alive=setInterval(()=>club.keepAlive(),10000);
  async function close(){
    if(closing)return;closing=true;clearInterval(timer);clearInterval(alive);club.shutdown();wss.close();
    await new Promise(resolve=>{server.close(resolve);server.closeAllConnections()});
  }
  return {origin,club,close};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
  const owned=process.argv.includes('--player');
  const port=process.argv.includes('--isolated')?0:47321;
  const instance=await start({port,publicOrigin:owned?'':process.env.SWITCHYARD_ORIGIN||''}).catch(e=>{
    console.error(e.code==='EADDRINUSE'?'Switchyard port is already in use.':'Cannot start local player.');process.exit(1);
  });
  console.log('SWITCHYARD_READY '+instance.origin);
  function finish(){instance.close().then(()=>process.exit(0))}
  process.once('SIGTERM',finish);process.once('SIGINT',finish);
  if(owned){process.stdin.resume();process.stdin.once('end',finish);process.stdin.once('data',finish)}
}
