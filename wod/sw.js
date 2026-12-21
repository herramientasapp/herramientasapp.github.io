/* Temporizador WOD · service worker (v1.0.0). Guarda la app para usarla sin conexión.
   Solo borra cachés propias (que empiezan por «wod-»); nunca toca las de otras apps. */
const P = 'wod-', V = P + 'v1-0-0';
const FILES = ['./', './index.html', './style.css', './app.js', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './fonts/oswald-latin-600-normal.woff2', './fonts/oswald-latin-700-normal.woff2'];
self.addEventListener('install', e => { e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => self.skipWaiting())) });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith(P) && k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())) });
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url); if (u.origin !== location.origin) return;
  /* la página: primero la red (para recibir versiones nuevas), si no hay, la guardada */
  if (r.mode === 'navigate') { e.respondWith(fetch(r).then(x => { const c = x.clone(); caches.open(V).then(k => k.put('./index.html', c)); return x }).catch(() => caches.match('./index.html'))); return }
  e.respondWith(caches.match(r, { ignoreSearch: true }).then(x => x || fetch(r)));
});
