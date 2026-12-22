// Service worker de Caja de herramientas: solo guarda los archivos propios de la app (nunca tus datos, que van en IndexedDB).
const VERSION = '1.7.1';   // igual que en index.html: la app la compara para avisar de que hay versión nueva
const CACHE = 'caja-herramientas-v9';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-32.png', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png', './tarjeta-de-referencia.pdf'];

self.addEventListener('install', e => {
  // 'reload': los archivos se bajan del servidor, no de la caché del navegador (GitHub la deja valer 10 minutos)
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  // Borra solo cachés antiguas de ESTA app (prefijo propio), sin tocar las de otras apps
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('caja-herramientas-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;   // lo externo va directo a la red
  // Red primero, preguntando siempre al servidor si hay cambios, y copia local si no hay conexión
  e.respondWith(
    fetch(e.request, { cache: 'no-cache' }).then(res => {
      if (res.ok && !url.search) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true }).then(r => r || c.match('./index.html'))))
  );
});
