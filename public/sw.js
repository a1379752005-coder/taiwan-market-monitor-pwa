const CACHE='tw-market-v4';
const ASSETS=['./','./index.html','./style.css','./app.mjs','./core.mjs','./quality.mjs','./risk-monitor.mjs','./options-view.mjs','./manifest.webmanifest','./icon-192.png','./icon-512.png','./data/market.json'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('tw-market-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||new URL(e.request.url).origin!==self.location.origin)return;
  let url=new URL(e.request.url);
  if(url.pathname.endsWith('/data/market.json')){
    e.respondWith(fetch(e.request).then(r=>{if(r.ok){let copy=r.clone();caches.open(CACHE).then(c=>c.put('./data/market.json',copy));}return r;}).catch(()=>caches.match('./data/market.json')));return;
  }
  e.respondWith(fetch(e.request).then(r=>{if(r.ok){let copy=r.clone();caches.open(CACHE).then(c=>c.put(e.request,copy));}return r;}).catch(()=>caches.match(e.request)));
});
