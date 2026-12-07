/* Service worker de "Gestor de viajes". Al subir una versión nueva, cambia CACHE (p. ej. v12). */
const CACHE='gestor-viajes-v11-3';
const BASE=new URL('./',self.location).href; /* solo se atienden archivos de esta carpeta */
const FILES=['./','index.html','style.css','manifest.json','icon-192.png','icon-512.png','icon-maskable-512.png','apple-touch-icon.png','manual.pdf'];
self.addEventListener('install',e=>{
  e.waitUntil(caches.open(CACHE).then(c=>Promise.all(FILES.map(f=>c.add(new Request(f,{cache:'reload'})).catch(()=>{})))).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',e=>{
  /* Solo borra cachés de esta app (el origen puede compartirse con otras apps) */
  e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('gestor-viajes-')&&n!==CACHE).map(n=>caches.delete(n)))).then(()=>self.clients.claim()));
});
/* Primero la copia local (rápido y sin conexión) y se refresca en segundo plano.
   Solo para archivos de ESTA app: lo de otras apps del mismo github.io y el puente de Google no se toca. */
self.addEventListener('fetch',e=>{
  const r=e.request;
  if(r.method!=='GET')return;
  const u=new URL(r.url);
  if(u.origin!==location.origin||!r.url.startsWith(BASE))return;
  e.respondWith(caches.open(CACHE).then(async c=>{
    const m=await c.match(r,{ignoreSearch:true});
    const f=fetch(r).then(n=>{if(n&&n.ok&&n.type==='basic')c.put(r,n.clone());return n}).catch(()=>null);
    if(m){e.waitUntil(f);return m}
    const n=await f;
    return n||(r.mode==='navigate'?(await c.match('index.html')):null)||Response.error();
  }));
});
