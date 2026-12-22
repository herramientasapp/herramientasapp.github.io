// Service worker de «Mis Apps»: guarda solo los archivos de esta carpeta. No atiende a las demás apps ni toca sus cachés.
const VERSION = '1.2.0';   // igual que en index.html
const P = 'misapps-', CACHE = P + VERSION, BASE = new URL('./', self.location).href;
const ICONS = 'almacenamiento botiquin cajaherramientas carteleratv controlapps controldesoportes cursoapps deporte devoluciones diariosalud dondevamos enlaces g-afinador g-bateria g-cursos g-editorpdf g-gimnasio g-loop g-metronomo g-oido g-partituras g-plan g-ritmos g-solfeo g-teoria g-visor garajes gestiondocumental guitarra lectorrss leemelo limpieza medicamentos migente misalud misgastos musica notasylistas quienpaga supermercados viajes wod'.split(' ').map(n => `icons/${n}.png`);
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', ...ICONS];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith(P) && x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url); if (r.method !== 'GET' || !r.url.startsWith(BASE)) return;
  const saved = () => caches.open(CACHE).then(c => c.match(r, { ignoreSearch: true }));
  if (u.pathname.includes('/icons/')) { e.respondWith(saved().then(m => m || fetch(r))); return; }   // los iconos cambian con la versión
  // Lo demás: primero la red, preguntando si hay cambios; sin conexión, la copia guardada
  e.respondWith(fetch(r, { cache: 'no-cache' }).then(x => { if (x.ok && !u.search) { const c = x.clone(); caches.open(CACHE).then(k => k.put(r, c)); } return x; })
    .catch(() => saved().then(m => m || (r.mode === 'navigate' ? caches.open(CACHE).then(c => c.match('./')) : Response.error()))));
});
