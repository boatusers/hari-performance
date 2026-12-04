const CACHE = 'hari-performance-v2';
const ARCHIVOS = ['/', '/index.html', '/admin.html', '/alumnos.html', '/manifest.json', '/manifest-alumnos.json', '/logo.png', '/icon-192.png', '/icon-512.png', '/apple-touch-icon.png', '/install.js', '/install.css', '/legacy-tools.js'];
const permitidos = new Set(ARCHIVOS);
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('hari-performance-') && key !== CACHE)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || !permitidos.has(url.pathname)) return;
  event.respondWith(fetch(event.request).catch(async () => {
    const cache = await caches.open(CACHE);
    return await cache.match(url.pathname) ?? Response.error();
  }));
});
