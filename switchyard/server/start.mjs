import {shell} from '../shared/app-shell.mjs';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {WebSocketServer} from 'ws';
import {Club} from './club.mjs';
import {Visitors,visitorOf} from './limits.mjs';
import {openStore} from './store.mjs';
import {DT} from '../shared/drive.mjs';
const mime={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'application/javascript','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png','.svg':'image/svg+xml','.wav':'audio/wav','.ttf':'font/ttf','.txt':'text/plain','.ico':'image/x-icon'};
const local='127.0.0.1';
export async function start({port=0,root=fileURLToPath(new URL('../dist/web/',import.meta.url)),publicOrigin='',dataDir='',visitorHeader='',limits,...options}={}){
  // The listener never binds a network interface. A separate trusted TLS
  // terminator can forward one chosen HTTPS origin after operator approval.
  if(publicOrigin&&(!/^https:\/\/[a-z0-9.-]+(:\d+)?$/.test(publicOrigin)||new URL(publicOrigin).origin!==publicOrigin))throw Error('Invalid secure origin');
  // That terminator is the only TCP peer, so it has to say who each visitor
  // is. Name the single header it sets; nothing is trusted otherwise.
  if(visitorHeader&&!/^[a-z0-9-]{1,40}$/.test(visitorHeader))throw Error('Invalid visitor header');
  const visitors=options.visitors??new Visitors({limits});
  const store=options.store??openStore(dataDir);
  const club=new Club({...options,visitors,store}),wss=new WebSocketServer({noServer:true,maxPayload:6144,perMessageDeflate:false,clientTracking:false});
  // Mark the data folder as in use straight away, so the operator's command
  // line hands its changes to this process instead of editing files under it.
  store.beat();
  let origin='',authority='';
  const files=new Map();
  for(const asset of [...shell,'worker.js']){
    const full=path.resolve(root,asset);
    if(fs.lstatSync(full,{throwIfNoEntry:false})?.isFile()&&mime[path.extname(full)])files.set('/'+asset,full);
  }
  const server=http.createServer({maxHeaderSize:8192,requestTimeout:10000,headersTimeout:6000},(req,res)=>{
    const fail=code=>{res.writeHead(code,{'Cache-Control':'no-store'});res.end()};
    if(!visitors.request(visitorOf(req,visitorHeader)))return fail(429);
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
  server.maxConnections=256;
  server.on('upgrade',(req,socket,head)=>{
    const refuse=code=>socket.end('HTTP/1.1 '+code+'\r\nConnection: close\r\n\r\n');
    if(req.url!=='/club'||req.headers.origin!==origin||req.headers.host!==authority||req.headers['sec-websocket-protocol'])return refuse('403 Forbidden');
    // Each visitor has their own allowance for new and open sockets, so one
    // address cannot use up everybody's.
    const visitor=visitorOf(req,visitorHeader);
    const release=visitors.upgrade(visitor,club.sockets.size);
    if(!release)return refuse('429 Too Many Requests');
    socket.once('close',release);
    wss.handleUpgrade(req,socket,head,ws=>club.connect(ws,origin,visitor));
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen({port,host:local,exclusive:true},resolve)});
  origin=publicOrigin||'http://'+local+':'+server.address().port;
  authority=new URL(origin).host;
  let prev=performance.now(),accum=0,closing=false;
  const timer=setInterval(()=>{
    // A hiccup of up to 0.6 s is caught up in full so no driver loses time.
    const next=performance.now();accum=Math.min(.6,accum+(next-prev)/1000);prev=next;
    while(accum>=DT){
      try{club.step()}catch(error){club.fault('step',error)}
      accum-=DT;
    }
  },1000/60);
  // A phone that leaves Wi-Fi says nothing. Two missed pings, at most ten
  // seconds, and its seat starts its grace period.
  const alive=setInterval(()=>{try{club.keepAlive()}catch(error){club.fault('keepalive',error)}},5000);
  async function close(){
    if(closing)return;closing=true;clearInterval(timer);clearInterval(alive);club.shutdown();wss.close();
    await new Promise(resolve=>{server.close(resolve);server.closeAllConnections()});
  }
  return {origin,listenerOrigin:'http://'+local+':'+server.address().port,club,store,visitors,close};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
  const owned=process.argv.includes('--player');
  const port=process.argv.includes('--isolated')?0:47321;
  const env=process.env;
  // The Windows player is a single-PC game: no operator, no public origin and
  // nothing kept on disk. An operator-run server opts in to each of these.
  const publicOrigin=owned?'':env.SWITCHYARD_ORIGIN||'';
  const dataDir=owned?'':env.SWITCHYARD_DATA||'';
  const visitorHeader=owned?'':(env.SWITCHYARD_VISITOR_HEADER||'').toLowerCase();
  const instance=await start({port,publicOrigin,dataDir,visitorHeader,reportNetwork:!owned&&env.SWITCHYARD_REPORT_NETWORK==='1'}).catch(e=>{
    console.error(e.code==='EADDRINUSE'?'Switchyard port is already in use.':e.message==='Invalid visitor header'?'SWITCHYARD_VISITOR_HEADER must be one lowercase header name.':'Cannot start local player.');process.exit(1);
  });
  console.log('SWITCHYARD_READY '+instance.origin);
  if(!owned){
    if(!dataDir)console.error('Note: SWITCHYARD_DATA is not set. Reports stay in memory for an hour and clubhouses are off.');
    if(publicOrigin&&!visitorHeader)console.error('Warning: SWITCHYARD_VISITOR_HEADER is not set. Behind a proxy every visitor shares one allowance, so one of them can lock the others out.');
  }
  function finish(){instance.close().then(()=>process.exit(0))}
  process.once('SIGTERM',finish);process.once('SIGINT',finish);
  if(owned){process.stdin.resume();process.stdin.once('end',finish);process.stdin.once('data',finish)}
}
