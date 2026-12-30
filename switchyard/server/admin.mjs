// Operator tool for the data folder (SWITCHYARD_DATA). Run it on the server
// machine, as the account that runs the game server:
//
//   node server/admin.mjs reports            open safety reports, newest first
//   node server/admin.mjs reports --all      include resolved ones
//   node server/admin.mjs resolve <receipt> [note]
//   node server/admin.mjs deny <device> [--days 30] [--reason "..."]
//   node server/admin.mjs allow <device>
//   node server/admin.mjs denied
//   node server/admin.mjs clubs
//   node server/admin.mjs club-new           a permanent clubhouse code
//   node server/admin.mjs club-renew <id>    retire its code and issue another
//   node server/admin.mjs club-open <id> on|off
//   node server/admin.mjs club-retire <id>
//   node server/admin.mjs status
//   node server/admin.mjs purge              drop records past retention now
//
// Add --json for machine-readable output and --data <folder> to name the
// folder explicitly. Nothing here listens on a port. While the game server
// is running, changes are handed to it as request files in that folder so
// they take effect at once; otherwise they are applied to the files.
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';
import {openStore} from './store.mjs';
import {Club} from './club.mjs';
import {crewName,cleanHouse} from '../shared/clubhouse.mjs';
import {showCode,inviteLink} from '../shared/wire.mjs';

const when=ms=>new Date(ms).toISOString().replace('T',' ').slice(0,16)+'Z';
export async function admin(argv,{env=process.env,out=console.log,wait=8000}={}){
  const args=[],flags={};
  for(let i=0;i<argv.length;i++){
    const a=argv[i];
    if(a==='--json'||a==='--all')flags[a.slice(2)]=true;
    else if(a.startsWith('--')){flags[a.slice(2)]=argv[++i]??''}
    else args.push(a);
  }
  const dir=flags.data||env.SWITCHYARD_DATA;
  const [command,...rest]=args;
  if(!dir||!command)throw Error('Usage: node server/admin.mjs <command> [--data <folder>]. Set SWITCHYARD_DATA or pass --data. Commands are listed at the top of server/admin.mjs.');
  const store=openStore(path.resolve(dir));
  const show=(value,lines)=>out(flags.json?JSON.stringify(value,null,2):lines.join('\n'));
  // Hand a change to the running server, or apply it here when none is.
  async function change(body){
    if(store.serverAlive()){
      const name=store.requests.send(body);
      for(let waited=0;waited<wait;waited+=150){
        const reply=store.requests.answer(name);
        if(reply)return {...reply,live:true};
        await delay(150);
      }
      throw Error('The game server did not answer. Is it still running with this data folder?');
    }
    const reply=new Club({store}).admin(body);
    store.clubs.flush();
    return {...reply,live:false};
  }
  const code=h=>env.SWITCHYARD_ORIGIN?inviteLink(env.SWITCHYARD_ORIGIN,h.code):showCode(h.code);
  const houses=()=>store.clubs.all().map(cleanHouse).filter(Boolean);
  switch(command){
    case 'reports':{
      const list=store.reports.list({all:!!flags.all});
      return show(list,list.length?list.flatMap(r=>[
        `${r.receipt}  ${when(r.time)}  ${r.status.toUpperCase()}  ${r.reason}`,
        `  about    device ${r.subject.device}  seat ${r.subject.seat}${r.subject.host?' (host)':''}  ${r.subject.truck}${r.subject.present?'':'  (had left)'}`,
        `  from     device ${r.reporter.device}  seat ${r.reporter.seat}${r.reporter.host?' (host)':''}`,
        `  room     ${r.room}${r.club?'  clubhouse '+r.club:''}  ${r.context.drivers} drivers${r.context.relay?', relay running':''}`,
        `  signals  ${r.context.signals.length?r.context.signals.map(q=>q.signal+' ('+q.secondsAgo+' s ago)').join(', '):'none in the last 10 min'}`,
        `  offers   ${r.context.offersToReporter} design offers to the reporter${r.context.reporterMutedSubject?', reporter had muted them':''}`,
        ...(r.status==='resolved'?[`  resolved ${when(r.resolved)}  ${r.note}`]:[]),'']):['No '+(flags.all?'':'open ')+'reports.']);
    }
    case 'resolve':{
      if(!rest[0])throw Error('Give the receipt to resolve.');
      const reply=await change({op:'resolve',receipt:rest[0],note:rest.slice(1).join(' ')});
      return show(reply,[reply.ok?'Resolved '+rest[0]+'.':'No report with that receipt.']);
    }
    case 'deny':case 'allow':{
      if(!/^[\w-]{22}$/.test(rest[0]??''))throw Error('Give the 22-character device handle from a report.');
      const reply=await change({op:command,handle:rest[0],days:Number(flags.days)||0,reason:flags.reason??''});
      return show(reply,[!reply.ok?'Nothing changed.':command==='allow'?'Device may join again.':
        'Device refused'+(flags.days?' for '+flags.days+' days':'')+(reply.live?' and removed from any meet it was in.':'.')]);
    }
    case 'denied':{
      const list=store.deny.list();
      return show(list,list.length?list.map(e=>`${e.handle}  since ${when(e.since)}  ${e.until?'until '+when(e.until):'until allowed'}  ${e.reason}`):['No devices are refused.']);
    }
    case 'clubs':{
      // Read as the server reads them: a damaged file is left out, not trusted.
      const list=houses().map(h=>({id:h.id,name:crewName(h.seed),members:h.members.length,open:h.open,seen:h.seen,code:h.code}));
      return show(list,list.length?list.map(h=>`${h.id}  ${h.name}  ${h.members} members  ${h.open?'enrolling':'closed'}  last used ${when(h.seen)}  ${code(h)}`):['No clubhouses.']);
    }
    case 'club-new':case 'club-renew':case 'club-retire':case 'club-open':{
      if(command!=='club-new'&&!rest[0])throw Error('Give the clubhouse id.');
      const reply=await change({op:command,id:rest[0],on:rest[1]!=='off'});
      if(!reply.ok)return show(reply,[reply.error??'Nothing changed.']);
      return show(reply,[command==='club-retire'?'Clubhouse retired. Its code no longer works.':
        command==='club-open'?'Enrolment '+(reply.open?'open.':'closed.'):
        (command==='club-new'?'New clubhouse '+reply.id+(reply.name?' · '+reply.name:'')+'. The first driver in founds it.':'New code for '+reply.id+'.')+'\n  '+code(reply)+
        '\n  Drivers enter it under Crew → Join with code. It keeps working until renewed.']);
    }
    case 'status':{
      // Open reports are counted here, from the files, so that asking never
      // makes the running server read them.
      const reply={...(store.serverAlive()?await change({op:'status'}):{ok:true,live:false,clubhouses:houses().length,denied:store.deny.list().length}),openReports:store.reports.list().length};
      return show(reply,[reply.live?`Server running · ${reply.rooms} meets · ${reply.drivers} drivers · ${reply.sockets} sockets · ${reply.clubhouses} clubhouses · ${reply.denied} refused devices · ${reply.openReports} open reports · ${reply.stalls} trucks stopped for stalling`+(reply.faults?`\n${reply.faults} SERVER FAULTS · last: ${reply.lastFault}`:'')+(reply.fault?`\nDATA FOLDER PROBLEM · ${reply.fault}`:''):
        `Server not running · ${reply.clubhouses} clubhouses · ${reply.denied} refused devices · ${reply.openReports} open reports`]);
    }
    case 'purge':{
      const reply=await change({op:'purge'});
      return show(reply,['Dropped '+reply.reports+' report entries older than '+store.keep.reportDays+' days.']);
    }
    default:throw Error('Unknown command '+command+'. Commands are listed at the top of server/admin.mjs.');
  }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href){
  admin(process.argv.slice(2)).catch(e=>{console.error(e.message);process.exitCode=1});
}
