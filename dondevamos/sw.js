/* ¿Dónde vamos? · service worker 1.0.0
   Solo toca SUS cachés (prefijo dondevamos-): nunca borra las de otras apps del mismo sitio.
   Red primero; si la red tarda más de 2,5 s o no hay, sirve lo guardado (útil con mala cobertura). */
const P='dondevamos-',V=P+'1.0.0',FILES=['./','index.html','manifest.webmanifest','icon-192.png','icon-512.png','icon-maskable-512.png','apple-touch-icon.png'];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(V).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith(P)&&x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||new URL(r.url).origin!==location.origin)return;
e.respondWith((async()=>{const c=await caches.open(V),nav=r.mode==='navigate',old=await c.match(nav?'index.html':r,{ignoreSearch:true});
const net=fetch(nav?new Request(r.url,{cache:'no-cache',credentials:'same-origin'}):new Request(r,{cache:'no-cache'})).then(x=>{if(x.ok&&x.type==='basic')e.waitUntil(c.put(nav?'index.html':r,x.clone()).catch(()=>{}));return x});
if(!old)return net;
e.waitUntil(net.then(()=>{},()=>{}));
return Promise.race([net.then(x=>x.ok?x:old,()=>old),new Promise(z=>setTimeout(()=>z(old),2500))])})())});
