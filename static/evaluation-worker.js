const prefix = 'avali-evaluation-';
const version = prefix + '3';
const shell = '/evaluation-offline-shell';
const assets = [
  '/assets/fonts/fonts.css?v=1',
  '/theme.css?v=4',
  '/avaliacao.css?v=13',
  '/fenix-app.css?v=5',
  '/fenix-efeitos.css?v=2',
  '/evaluation-svelte/evaluation.css?v=audicao3',
  '/assets/marca/fenix-new.png',
  '/assets/marca/fenix-app.png?v=2',
  '/fenix-controls.css?v=1',
  '/transitions.js',
  '/toast.js',
  '/back.js?v=2',
  '/evaluation-svelte/evaluation.js?v=audicao3',
  '/efeitos.js?v=1',
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(version)
    .then(cache => cache.addAll([shell, ...assets].map(url => new Request(url, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(key => key.startsWith(prefix) && key !== version).map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (event.request.mode === 'navigate' && /^\/evaluate\/[^/]+\/?$/.test(url.pathname)) {
    event.respondWith((async () => {
      try {
        const response = await fetch(event.request);
        if (![502, 503, 504].includes(response.status)) return response;
      } catch {}
      return await (await caches.open(version)).match(shell) || Response.error();
    })());
  } else if (assets.includes(url.pathname + url.search)) {
    event.respondWith((async () =>
      await (await caches.open(version)).match(event.request) || fetch(event.request)
    )());
  }
});
