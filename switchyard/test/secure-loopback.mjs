// Test-only TLS terminator. The one-day identity exists in this process;
// no certificates are installed, no keys hit disk, and only loopback binds.
import {spawnSync} from 'node:child_process';
import {X509Certificate,createHash} from 'node:crypto';
import net from 'node:net';
import tls from 'node:tls';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {start} from '../server/start.mjs';

function fixture(){
  const exe=process.env.OPENSSL_BINARY||(process.platform==='win32'?'C:\\Program Files\\Git\\usr\\bin\\openssl.exe':'openssl');
  const result=spawnSync(exe,['req','-x509','-newkey','ec','-pkeyopt','ec_paramgen_curve:P-256','-noenc','-keyout','-','-out','-','-days','1',
    '-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1,DNS:localhost'],{windowsHide:true,encoding:'utf8',timeout:15000});
  if(result.status!==0)throw Error('OpenSSL 3 or later is required for the in-memory HTTPS fixture.');
  const cert=result.stdout.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/)[0];
  const key=result.stdout.match(/-----BEGIN PRIVATE KEY-----[\s\S]+?-----END PRIVATE KEY-----/)[0];
  const der=new X509Certificate(cert).publicKey.export({type:'spki',format:'der'});
  const pin=createHash('sha256').update(der).digest('base64');
  return {cert,key,pin};
}
export async function encrypted({latency=0,jitter=0,...options}={}){
  const config=fixture(),openSockets=new Set(),timers=new Set(),versions=new Set();
  const local='127.0.0.1';
  let port,authority,drop=false;
  const stats={sent:0,received:0,delay:latency,jitter};
  const remember=s=>{
    openSockets.add(s);s.once('close',()=>openSockets.delete(s));s.on('error',()=>s.destroy());
    s.setNoDelay(true);
  };
  function connect(a,b,up){
    let due=0,count=0;
    a.on('data',bytes=>{
      const stat=up?'sent':'received';stats[stat]+=bytes.length;
      if(!stats.delay&&!due){b.write(bytes);return}
      const span=stats.delay*(up&&drop?8:1)+Math.sin(++count*1.104)*stats.jitter;
      const now=performance.now();
      due=Math.max(due,now+Math.max(0,span));
      const timer=setTimeout(()=>{
        timers.delete(timer);if(!b.destroyed)b.write(bytes);
      },due-now);
      timers.add(timer);
    });
    a.on('end',()=>b.end());a.on('close',()=>b.destroy());
  }
  const server=tls.createServer({cert:config.cert,key:config.key,minVersion:'TLSv1.2',ALPNProtocols:['http/1.1']},a=>{
    if(!port||a.remoteAddress!==local){a.destroy();return}
    versions.add(a.getProtocol());
    const b=net.connect(port,local);remember(b);
    connect(a,b,true);connect(b,a,false);
  });
  server.on('connection',remember);
  server.listen({host:local,port:0,exclusive:true});await once(server,'listening');
  const origin='https://'+local+':'+server.address().port;
  try{
    authority=await start({...options,publicOrigin:origin});
    port=Number(new URL(authority.listenerOrigin).port);
    assert.equal(new URL(authority.listenerOrigin).hostname,local);
  }catch(error){server.close();throw error}
  return {...authority,origin,stats,versions,holdUpstream(value){drop=value},
    // Scoped to one ephemeral fixture key and the temporary test browser only.
    browserArgs:['--ignore-certificate-errors-spki-list='+config.pin],
    async close(){
      const stop=new Promise(resolve=>server.close(resolve));
      for(const timer of timers)clearTimeout(timer);
      for(const s of openSockets)s.destroy();
      await authority.close();await stop;
    }};
}
