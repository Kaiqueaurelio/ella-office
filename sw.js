// Service worker do Ella Office: cache só do app shell.
// Nunca cacheia /api (tarefas, chat e dados sensíveis ficam fora).
const CACHE = 'ella-office-shell-v3';
const SHELL = [
  '/', '/index.html', '/css/styles.css',
  '/js/app.js', '/js/agents-seed.js', '/js/ella-avatar.js', '/js/characters.js',
  '/manifest.webmanifest', '/icon.svg', '/icon-maskable.svg',
];
self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.pathname.startsWith('/api/')) return; // rede sempre, sem cache
  if (event.request.method !== 'GET') return;
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        return res;
      })
      .catch(() => caches.match(event.request).then((hit) => hit || caches.match('/index.html'))),
  );
});
