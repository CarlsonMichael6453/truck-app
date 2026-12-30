// A crew's permanent home: a roster of device guests and the trucks they
// last brought, and two codes. The invite `code` lets a newcomer enrol while
// enrolment is open, and can be renewed. The `door` never changes and only
// ever admits a device already on the roster, so it is safe to keep.
// Pure rules; the authority stores the record and checks every action
// against these functions.
import {ALIASES,CALLSIGNS,cleanBuild,validBuild,int,plain} from './catalog.mjs';
import {isCode} from './wire.mjs';

export const CLUB=Object.freeze({members:24,keepers:4,perFounder:3,total:512,banned:64});
export const ROLES=Object.freeze(['member','keeper','founder']);
export const rank=role=>ROLES.indexOf(role);
// No typed names. A crew is called by two words drawn from the callsign
// lists, and the founder can roll again.
export const crewName=seed=>ALIASES[(seed>>>4)&15]+' '+CALLSIGNS[seed&15]+' Crew';
const day=ms=>Math.floor(ms/86400000);
// A roster remembers the day a member joined and was last here, not the minute.
const dated=ms=>day(ms)*86400000;

export function newHouse({id,code,door,key,alias,build,now,seed}){
  return {id,code,door,seed:seed>>>0,created:now,seen:now,open:true,banned:[],
    members:[{key,alias,role:'founder',joined:dated(now),seen:dated(now),build:cleanBuild(build),blocks:[]}]};
}
export const memberOf=(house,key)=>house.members.find(m=>m.key===key)??null;
// Whether a device may come in. Enrolled members always may. Anyone else
// only while the founder keeps enrolment open, and then only with the
// current invite code: the caller checks which code was used.
export function admit(house,key){
  if(house.banned.includes(key))return 'banned';
  if(memberOf(house,key))return 'member';
  if(!house.open)return 'closed';
  if(house.members.length>=CLUB.members)return 'full';
  return 'enrol';
}
export function enrol(house,key,{alias,build,now}){
  const verdict=admit(house,key);
  // An operator-made clubhouse starts empty: whoever opens it first founds it.
  if(verdict==='enrol')house.members.push({key,alias,role:house.members.length?'member':'founder',joined:dated(now),seen:dated(now),build:cleanBuild(build),blocks:[]});
  return verdict;
}
// Remember what a member last brought, so the clubhouse can show the whole
// crew's trucks while some of them are away, and whom they had blocked, so
// a block still hides them from that driver while they are away.
export function touch(house,key,{alias,build,blocks,now}){
  const m=memberOf(house,key);
  if(!m)return false;
  m.seen=dated(now);house.seen=now;
  if(alias!==undefined)m.alias=alias;
  if(build)m.build=cleanBuild(build);
  if(blocks)m.blocks=[...blocks].slice(0,64);
  return true;
}
// Founder and keepers look after the roster. Only the founder can name
// keepers, pass the house on or retire it.
export function can(house,key,op){
  const role=memberOf(house,key)?.role;
  if(!role)return false;
  if(['open','renew','drop','rename'].includes(op))return rank(role)>=1;
  if(['keeper','hand','retire'].includes(op))return role==='founder';
  return false;
}
// Remove a member for good. A keeper cannot remove another keeper or the
// founder, and nobody removes themselves this way (they leave instead).
export function drop(house,actor,target){
  const a=memberOf(house,actor),t=memberOf(house,target);
  if(!a||!t||a===t||!can(house,actor,'drop')||rank(t.role)>=rank(a.role))return false;
  house.members=house.members.filter(m=>m!==t);
  if(!house.banned.includes(target))house.banned.push(target);
  if(house.banned.length>CLUB.banned)house.banned.shift();
  return true;
}
export function leave(house,key){
  const m=memberOf(house,key);
  if(!m)return false;
  house.members=house.members.filter(x=>x!==m);
  // The founder leaving passes the house to a keeper, else the longest
  // standing member. An empty house is retired by the caller.
  if(m.role==='founder'&&house.members.length){
    // Roster order is joining order, which settles members who joined the same day.
    const heir=house.members.find(x=>x.role==='keeper')??house.members[0];
    heir.role='founder';
  }
  return true;
}
export function setKeeper(house,actor,target,on){
  const t=memberOf(house,target);
  if(!t||t.role==='founder'||!can(house,actor,'keeper'))return false;
  if(on&&house.members.filter(m=>m.role==='keeper').length>=CLUB.keepers&&t.role!=='keeper')return false;
  t.role=on?'keeper':'member';return true;
}
export function hand(house,actor,target){
  const a=memberOf(house,actor),t=memberOf(house,target);
  if(!a||!t||a===t||!can(house,actor,'hand'))return false;
  // The outgoing founder stays on as a keeper while there is a place.
  t.role='founder';
  a.role=house.members.filter(m=>m.role==='keeper').length<CLUB.keepers?'keeper':'member';
  return true;
}
// What a member is shown. `tagOf(key)` is the viewer's own handle for that
// device (the same one used for mute and block); `hidden(member)` is true
// for anyone the viewer has blocked or been blocked by; `here(key)` returns
// the room-local id when that member is in the live meet. `sealed`: nobody
// new can enrol for the rest of this meet.
export function houseView(house,viewerKey,{tagOf,hidden=()=>false,here=()=>'',sealed=false}){
  const me=memberOf(house,viewerKey),keeps=!!me&&rank(me.role)>=1;
  // The wall is for the crew. A guest of one evening sees who is in the
  // meet, like anyone, but not who else belongs or when they were last in.
  const members=!me?[]:house.members.filter(m=>m.key===viewerKey||!hidden(m)).map(m=>{
    // Someone who is here is drawn from the meet's own roster, by `id`: the
    // wall carries a callsign and a truck only for those who are away. So
    // it cannot disagree with the meet, cannot show a truck the meet is
    // keeping under wraps, and is not sent again for every garage edit.
    const id=here(m.key);
    return {tag:m.key===viewerKey?'':tagOf(m.key),id,alias:id?null:m.alias,role:m.role,build:id?null:m.build,since:day(m.joined),seen:day(m.seen)};
  });
  // A plain member is given the size of the wall they can see, so the count
  // never tells them that someone on it has blocked them.
  return {id:house.id,name:crewName(house.seed),open:house.open,sealed,role:me?.role??'',size:me&&!keeps?members.length:house.members.length,limit:CLUB.members,
    // The invite is for those who look after the house to hand out. Every
    // member holds the door, which is how they come back.
    code:keeps?house.code:'',door:me?house.door:'',members};
}
// Defensive read of a stored record. Anything malformed is dropped rather
// than trusted, the same way a saved garage is revalidated.
export function cleanHouse(h){
  if(!plain(h)||typeof h.id!=='string'||!/^c[0-9a-z]{10}$/.test(h.id)||!isCode(h.code)||!Array.isArray(h.members))return null;
  const key=k=>typeof k==='string'&&/^[\w-]{43}$/.test(k);
  const members=[];
  for(const m of h.members.slice(0,CLUB.members)){
    if(!plain(m)||!key(m.key)||!ROLES.includes(m.role)||!validBuild(m.build)||members.some(x=>x.key===m.key))continue;
    members.push({key:m.key,alias:int(m.alias,0,255)?m.alias:0,role:m.role,joined:+m.joined||0,seen:+m.seen||0,build:cleanBuild(m.build),
      blocks:Array.isArray(m.blocks)?m.blocks.filter(t=>typeof t==='string'&&/^[\w-]{16}$/.test(t)).slice(0,64):[]});
  }
  if(members.length&&!members.some(m=>m.role==='founder'))members[0].role='founder';
  let founders=0;
  for(const m of members)if(m.role==='founder'&&++founders>1)m.role='keeper';
  // A record without a usable door is given one by the authority on load.
  return {id:h.id,code:h.code,door:isCode(h.door)&&h.door!==h.code?h.door:'',seed:(+h.seed||0)>>>0,created:+h.created||0,seen:+h.seen||0,open:h.open!==false,
    banned:Array.isArray(h.banned)?h.banned.filter(key).slice(-CLUB.banned):[],members};
}
