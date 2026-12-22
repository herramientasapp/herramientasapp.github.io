/* Te lo leo · service worker 1.0.0 · solo toca SUS cachés (prefijo leemelo-).
   App: red primero (2,5 s) y, si no, lo guardado. Librerías de lib/: siempre lo guardado. */
const P='leemelo-',V=P+'1.0.0',BASE=new URL('./',self.location).href,FILES=['./','index.html','manifest.webmanifest','icon-192.png','icon-512.png','icon-maskable-512.png','apple-touch-icon.png','lib/pdf.js','lib/pdf.worker.js','lib/readability.js'];
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(V).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith(P)&&x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||!r.url.startsWith(BASE))return;
e.respondWith((async()=>{const c=await caches.open(V),nav=r.mode==='navigate',old=await c.match(nav?'index.html':r,{ignoreSearch:true});if(old&&r.url.startsWith(BASE+'lib/'))return old;
const net=fetch(nav?new Request(r.url,{cache:'no-cache',credentials:'same-origin'}):new Request(r,{cache:'no-cache'})).then(x=>{if(x.ok&&x.type==='basic')e.waitUntil(c.put(nav?'index.html':r,x.clone()).catch(()=>{}));return x});
if(!old)return net;e.waitUntil(net.then(()=>{},()=>{}));
return Promise.race([net.then(x=>x.ok?x:old,()=>old),new Promise(z=>setTimeout(()=>z(old),2500))])})())});
