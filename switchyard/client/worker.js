// Same-origin app shell only. Never cache join links or live traffic.
const cacheName='switchyard-shell-VERSION';
const shell=FILES;
self.addEventListener('install',event=>{
  // Finish the entire installation before taking over. A client on the
  // previous release can still finish its session with matching scripts.
  event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(shell)));
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(names=>Promise.all(names.filter(n=>n.startsWith('switchyard-shell-')&&n!==cacheName).map(n=>caches.delete(n)))).then(()=>clients.claim()));
});
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(event.request.method!=='GET'||url.origin!==location.origin||url.search||!shell.some(entry=>new URL(entry,self.registration.scope).pathname===url.pathname))return;
  event.respondWith(caches.open(cacheName).then(async cache=>{
    // Pin each shell to the installed release. On a storage eviction
    // fall through to the origin without mixing versions in this cache.
    const cached=await cache.match(event.request);
    return cached??fetch(event.request);
  }));
});
