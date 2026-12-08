const CACHE_PREFIX = 'jeel-parent-shell:' + self.registration.scope + ':';
const CACHE_KEY = CACHE_PREFIX + 'v6';
const shell = new Set([
  './', 'index.html', 'manifest.webmanifest', 'css/app.css', 'config.js', 'strings.js', 'strings.js?v=6',
  'js/parent.js', 'js/parent.js?v=6', 'js/curriculum.js', 'js/names.js', 'js/ui.js', 'js/install.js', 'assets/logo.svg',
  'assets/icons/icon-192.png', 'assets/icons/icon-512.png',
  'assets/icons/icon-maskable-512.png', 'assets/icons/apple-touch-icon.png'
].map(path => new URL(path, self.registration.scope).href));

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_KEY).then(cache =>
    cache.addAll([...shell].map(url => new Request(url, {cache: 'reload'}))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_KEY)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  // Only serve the public parent shell from cache. Progress and authentication stay with the API.
  if (!shell.has(url.href)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_KEY).catch(() => null);
    try {
      const response = await fetch(event.request);
      if (response.ok && cache) await cache.put(url.href, response.clone()).catch(() => {});
      return response;
    } catch (error) {
      const saved = cache && await cache.match(url.href);
      if (saved) return saved;
      throw error;
    }
  })());
});
