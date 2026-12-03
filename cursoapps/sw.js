// Crea tus apps con IA — service worker v1.2.0
// La página se pide primero a la red (siempre la última versión); sin conexión, la guardada.
// Solo atiende su carpeta y solo borra sus cachés (prefijo "creaapps-").
const CACHE='creaapps-1.2.0';
const FILES=['./','./index.html','./manifest.json','./icon.svg','./icon-192.png','./icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>Promise.allSettled(FILES.map(u=>c.add(new Request(u,{cache:'reload'}))))).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('creaapps-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));});
self.addEventListener('fetch',e=>{
  const r=e.request;if(r.method!=='GET'||!r.url.startsWith(self.registration.scope))return;
  const u=new URL(r.url),page=r.mode==='navigate'||u.pathname.endsWith('/')||u.pathname.endsWith('.html');
  if(page){e.respondWith(fetch(r,{cache:'no-store'}).then(x=>{if(x.ok){const c=x.clone();caches.open(CACHE).then(ch=>ch.put(r,c));}return x;}).catch(()=>caches.match(r,{ignoreSearch:true}).then(m=>m||caches.match('./index.html'))));return;}
  e.respondWith(caches.match(r,{ignoreSearch:true}).then(m=>m||fetch(r).then(x=>{if(x.ok){const c=x.clone();caches.open(CACHE).then(ch=>ch.put(r,c));}return x;})));
});
