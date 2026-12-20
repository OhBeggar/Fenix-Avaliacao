const prefix = 'avali-audicao-offline-';
const cacheName = prefix + '5';
const shell = '/audicao-offline/index.html';
const files = [shell, '/audicao-offline/assets/workspace.js', '/audicao-offline/assets/workspace.css', '/theme.css'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(files.map(url => new Request(url, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith(prefix) && key !== cacheName).map(key => caches.delete(key)),
  )).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (event.request.mode === 'navigate' && url.pathname === '/audicao-offline/') {
    event.respondWith(caches.open(cacheName).then(cache => cache.match(shell))
      .then(cached => cached || fetch(event.request)));
  } else if (files.includes(url.pathname)) {
    event.respondWith(caches.open(cacheName).then(cache => cache.match(url.pathname))
      .then(cached => cached || fetch(event.request)));
  }
});
