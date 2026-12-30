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
  // Device identities are free, so anything a fresh identity could repeat
  // without end is counted per visitor as well. Reports: six, then one every
  // ten minutes, which is too slow for one visitor ever to push an older
  // report out of the files. Founding a clubhouse: two, then one every two
  // days, which is too slow for one visitor, or one /48, ever to fill the
  // table before unused clubhouses are let go.
  reports:[.05,120],visitorReports:[1/600,6],
  founding:[1/3600,12],visitorFounding:[1/172800,2],
  // IPv6 addresses are free as well: one customer of a hosting company or a
  // tunnel broker holds a /48, which is 65,536 "visitors". Everything in one
  // /48 together gets this many visitors' allowances, and only this many of
  // its /64s are counted separately.
  area:3,areaVisitors:16,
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
// Token bucket. Calling it spends; `ready` only looks, so several budgets can
// be checked together and spent only when all of them allow.
export function bucket(rate,limit,now){
  let total=limit,ts=now();
  const fill=()=>{
    const t=now();
    total=Math.min(limit,total+Math.max(0,t-ts)*rate/1000);ts=t;
  };
  const spend=(weight=1)=>{
    fill();
    if(total<weight)return false;
    total-=weight;return true;
  };
  spend.ready=(weight=1)=>{fill();return total>=weight};
  return spend;
}
const refill=([rate,limit])=>Math.min(604800000,rate>0?limit/rate*1000:Infinity);
// The /48 a visitor's /64 belongs to, or '' for IPv4 and local addresses.
export const areaKey=key=>key.endsWith('::/64')&&!isLoopback(key)?key.split(':').slice(0,3).join(':')+'::/48':'';
// Local play has no proxy header: every browser profile on this machine is
// the same loopback peer and only a local program can reach the listener, so
// that one visitor is given the whole process allowance.
export class Visitors{
  constructor({limits=LIMITS,now=()=>performance.now()}={}){
    this.limits={...LIMITS,...limits};this.now=now;this.seen=new Map();
    this.upgrades=bucket(...this.limits.upgrades,now);this.requests=bucket(...this.limits.requests,now);
    this.reports=bucket(...this.limits.reports,now);this.founding=bucket(...this.limits.founding,now);
  }
  entry(key,scale=1,parent=''){
    let v=this.seen.get(key);
    if(!v){
      if(this.seen.size>=this.limits.visitors)this.trim();
      // A flood of fresh addresses shares one strict entry instead of
      // growing the table without bound.
      if(this.seen.size>=this.limits.visitors){key='overflow';scale=1;parent='';v=this.seen.get(key)}
    }
    if(!v){
      const local=isLoopback(key),L=this.limits,grant=([rate,limit])=>local?null:bucket(rate*scale,limit*scale,this.now);
      v={sockets:0,rooms:0,kids:0,local,parent,used:this.now(),keep:0,
        maxSockets:local?L.sockets:L.visitorSockets*scale,maxRooms:local?L.rooms:L.visitorRooms*scale,
        upgrades:grant(L.visitorUpgrades),requests:grant(L.visitorRequests),reports:grant(L.visitorReports),founding:grant(L.visitorFounding)};
      this.seen.set(key,v);
      if(parent)this.seen.get(parent).kids++;
    }
    v.used=this.now();
    return v;
  }
  // Everyone an action is charged to: the visitor, and for IPv6 the /48
  // around them. Once a /48 has many /64s on the books, the rest share one.
  who(key){
    const wide=areaKey(key);
    if(!wide)return [this.entry(key)];
    const area=this.entry(wide,this.limits.area);
    // With the table full both of them are the one shared entry.
    if(this.seen.get(wide)!==area)return [area];
    const own=this.seen.has(key)||area.kids<this.limits.areaVisitors?key:wide+'+';
    const v=this.seen.get(own)??(this.seen.size<this.limits.visitors?this.entry(own,1,wide):this.entry('overflow'));
    v.used=this.now();
    return v.parent===wide?[v,area]:[v];
  }
  // An idle visitor is forgotten after two minutes, unless they have spent
  // one of the slow allowances: forgetting them would hand it straight back.
  trim(){
    const now=this.now(),cutoff=now-120000;
    for(const [key,v] of this.seen){
      if(v.sockets||v.rooms||v.kids||v.used>=cutoff||now<v.keep)continue;
      this.seen.delete(key);
      const area=v.parent&&this.seen.get(v.parent);
      if(area)area.kids--;
    }
  }
  // Spend one from each allowance, or from none of them.
  slow(key,name,holdMs){
    const all=this.who(key),shared=this[name];
    if(!shared.ready()||all.some(v=>v[name]&&!v[name].ready()))return false;
    shared();
    for(const v of all)if(v[name]){v[name]();v.keep=Math.max(v.keep,this.now()+holdMs)}
    return true;
  }
  // Held for as long as the allowance takes to refill, a week at most.
  report(key){return this.slow(key,'reports',refill(this.limits.visitorReports))}
  found(key){return this.slow(key,'founding',refill(this.limits.visitorFounding))}
  request(key){
    return this.who(key).every(v=>!v.requests||v.requests())&&this.requests();
  }
  // Reserve a socket. The caller must call the returned release exactly once.
  upgrade(key,open){
    const all=this.who(key),[own,...wider]=all;
    // Every attempt spends the visitor's own rate first, so hammering at a
    // full allowance never reaches a shared budget. The budgets shared with
    // others are spent last, and only by an attempt that is going to succeed.
    if(own.upgrades&&!own.upgrades())return null;
    if(open>=this.limits.sockets||all.some(v=>v.sockets>=v.maxSockets))return null;
    if(!wider.every(v=>!v.upgrades||v.upgrades())||!this.upgrades())return null;
    for(const v of all)v.sockets++;
    let released=false;
    return ()=>{if(!released){released=true;for(const v of all)v.sockets--}};
  }
  // Rooms a visitor is holding, including empty ones waiting out a reconnect.
  room(key,total){
    const all=this.who(key);
    if(total>=this.limits.rooms||all.some(v=>v.rooms>=v.maxRooms))return null;
    for(const v of all)v.rooms++;
    let released=false;
    return ()=>{if(!released){released=true;for(const v of all)v.rooms--}};
  }
  // Take over a room that already exists from the visitor `from`, if this
  // visitor has room for one more. The server's own count does not change,
  // so it is not asked, and neither is an allowance the two of them share
  // (the same /48), whose count will not change either.
  adopt(key,from=''){
    if(!this.spare(key,from))return null;
    const all=this.who(key);
    for(const v of all)v.rooms++;
    let released=false;
    return ()=>{if(!released){released=true;for(const v of all)v.rooms--}};
  }
  spare(key,from=''){
    const shared=new Set(from?this.who(from):[]);
    return this.who(key).every(v=>shared.has(v)||v.rooms<v.maxRooms);
  }
}
