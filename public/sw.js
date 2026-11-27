const CACHE = 'hari-performance-v1';
const ARCHIVOS = ['/', '/index.html', '/admin.html', '/alumnos.html', '/manifest.json', '/manifest-alumnos.json', '/logo.png', '/icon-192.png', '/icon-512.png', '/apple-touch-icon.png', '/install.js', '/install.css'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ARCHIVOS)));
  self.skipWaiting();
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key)))));
  self.clients.claim();
});
self.addEventListener('fetch', event => {
  if (new URL(event.request.url).origin !== location.origin) return;
  event.respondWith(fetch(event.request).catch(() => caches.match(event.request, {ignoreSearch: true})));
});
