// Per-visitor allowances. One address must not be able to spend the whole
// server's budget for new connections, sockets, file requests or rooms.
import net from 'node:net';

// The process-wide ceilings stay as a backstop. The per-visitor ones are
// sized for a household: six drivers behind one home router, each with a
// reconnect in flight.
export const LIMITS=Object.freeze({
  sockets:96,visitorSockets:10,
  upgrades:[24,72],visitorUpgrades:[1.5,14],
  requests:[320,640],visitorRequests:[80,220],
  rooms:64,visitorRooms:4,
  visitors:4096
});
const expand=address=>{
  const [head,tail]=address.split('::');
  const a=head?head.split(':'):[],b=tail===undefined?null:tail?tail.split(':'):[];
  if(b===null)return a.length===8?a:null;
  const gap=8-a.length-b.length;
  return gap<1?null:[...a,...Array(gap).fill('0'),...b];
};
// One visitor per IPv4 address and per IPv6 /64, which is what a single
// subscriber normally controls. Returns '' for anything unreadable.
export function visitorKey(address){
  if(typeof address!=='string'||address.length>64)return '';
  let a=address.trim().toLowerCase();
  if(a.startsWith('[')&&a.endsWith(']'))a=a.slice(1,-1);
  const zone=a.indexOf('%');
  if(zone>=0)a=a.slice(0,zone);
  if(a.startsWith('::ffff:')&&net.isIPv4(a.slice(7)))a=a.slice(7);
  if(net.isIPv4(a))return a;
  if(!net.isIPv6(a))return '';
  const groups=expand(a);
  if(!groups)return '';
  return groups.slice(0,4).map(g=>parseInt(g||'0',16).toString(16)).join(':')+'::/64';
}
export const isLoopback=key=>key==='127.0.0.1'||key.startsWith('127.')||key==='0:0:0:0::/64';
// Behind the same-machine TLS proxy every TCP peer is loopback, so the real
// visitor has to come from a header that proxy sets. It is honoured only
// when the operator named the header and the peer really is loopback, and
// only its last entry counts, because a client can put anything before it.
// When a header is configured, a request without a readable one is never
// treated as local: it shares one strict "unknown" allowance, so a proxy
// that forgets to set it fails tight, not open.
export function visitorOf(req,header=''){
  const peer=visitorKey(req.socket?.remoteAddress??'');
  if(!header||!isLoopback(peer))return peer||'unknown';
  const raw=req.headers[header];
  if(typeof raw!=='string'||raw.length>512)return 'unknown';
  const named=visitorKey(raw.split(',').at(-1));
  return named&&!isLoopback(named)?named:'unknown';
}
export function bucket(rate,limit,now){
  let total=limit,ts=now();
  return (weight=1)=>{
    const t=now();
    total=Math.min(limit,total+Math.max(0,t-ts)*rate/1000);ts=t;
    if(total<weight)return false;
    total-=weight;return true;
  };
}
// Local play has no proxy header: every browser profile on this machine is
// the same loopback peer and only a local program can reach the listener, so
// that one visitor is given the whole process allowance.
export class Visitors{
  constructor({limits=LIMITS,now=()=>performance.now()}={}){
    this.limits={...LIMITS,...limits};this.now=now;this.seen=new Map();
    this.upgrades=bucket(...this.limits.upgrades,now);this.requests=bucket(...this.limits.requests,now);
  }
  entry(key){
    let v=this.seen.get(key);
    if(!v){
      if(this.seen.size>=this.limits.visitors)this.trim();
      // A flood of fresh addresses shares one strict entry instead of
      // growing the table without bound.
      if(this.seen.size>=this.limits.visitors)key='overflow',v=this.seen.get(key);
    }
    if(!v){
      const local=isLoopback(key),L=this.limits;
      v={sockets:0,rooms:0,local,used:this.now(),
        upgrades:local?null:bucket(...L.visitorUpgrades,this.now),requests:local?null:bucket(...L.visitorRequests,this.now)};
      this.seen.set(key,v);
    }
    v.used=this.now();
    return v;
  }
  trim(){
    const cutoff=this.now()-120000;
    for(const [key,v] of this.seen)if(!v.sockets&&!v.rooms&&v.used<cutoff)this.seen.delete(key);
  }
  request(key){
    const v=this.entry(key);
    return (v.requests?v.requests():true)&&this.requests();
  }
  // Reserve a socket. The caller must call the returned release exactly once.
  upgrade(key,open){
    const v=this.entry(key),L=this.limits;
    // Every attempt spends the visitor's own rate first, so hammering at a
    // full allowance never reaches the shared budget.
    if(v.upgrades&&!v.upgrades())return null;
    if(open>=L.sockets||v.sockets>=(v.local?L.sockets:L.visitorSockets))return null;
    if(!this.upgrades())return null;
    v.sockets++;
    let released=false;
    return ()=>{if(!released){released=true;v.sockets--}};
  }
  // Rooms a visitor is holding, including empty ones waiting out a reconnect.
  room(key,total){
    const v=this.entry(key),L=this.limits;
    if(total>=L.rooms||v.rooms>=(v.local?L.rooms:L.visitorRooms))return null;
    v.rooms++;
    let released=false;
    return ()=>{if(!released){released=true;v.rooms--}};
  }
}
