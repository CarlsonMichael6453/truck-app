// Same-origin app shell only. Never cache join links or live traffic.
const cacheName='switchyard-shell-VERSION';
const shell=FILES;
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(cacheName).then(cache=>cache.addAll(shell)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(names=>Promise.all(names.filter(n=>n.startsWith('switchyard-shell-')&&n!==cacheName).map(n=>caches.delete(n)))).then(()=>clients.claim()));
});
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(event.request.method!=='GET'||url.origin!==location.origin||url.search||!shell.some(entry=>new URL(entry,self.registration.scope).pathname===url.pathname))return;
  event.respondWith(caches.open(cacheName).then(async cache=>{
    try{
      const r=await fetch(event.request);
      if(r.ok&&r.type==='basic')await cache.put(event.request,r.clone());
      return r;
    }catch(error){
      const cached=await cache.match(event.request);if(cached)return cached;throw error;
    }
  }));
});
