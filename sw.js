// Service worker: la app funciona sin conexión y guarda en caché los modelos de IA.
const VERSION = 'edna-v5';
const APP = ['./', 'index.html', 'css/styles.css', 'js/app.js', 'js/db.js', 'js/images.js', 'js/weather.js', 'js/suggest.js', 'js/tryon.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
const CDN = /cdn\.jsdelivr\.net|staticimgly\.com|storage\.googleapis\.com\/mediapipe-models/;

self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(APP))); self.skipWaiting(); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION && k !== 'edna-cdn').map((k) => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const u = new URL(req.url);
  if (u.hostname.includes('open-meteo.com')) return; // el tiempo siempre fresco
  if (CDN.test(u.href)) {
    // Librerías y modelos: caché primero (no cambian).
    e.respondWith(caches.open('edna-cdn').then(async (c) => (await c.match(req)) || fetch(req).then((r) => { if (r.ok) c.put(req, r.clone()); return r; })));
    return;
  }
  if (u.origin === location.origin) {
    // App: red primero para recibir actualizaciones, caché si no hay conexión.
    e.respondWith(fetch(req).then((r) => { const cl = r.clone(); caches.open(VERSION).then((c) => c.put(req, cl)); return r; }).catch(() => caches.match(req).then((r) => r || caches.match('index.html'))));
  }
});
