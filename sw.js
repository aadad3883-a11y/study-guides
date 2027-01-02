/* Study Guides — offline service worker (relative paths, works under a subpath) */
const CACHE = 'study-guides-v22';
const ASSETS = [
  './',
  './index.html',
  './finance-guide.html',
  './ai-agent-mastery.html',
  './ai-skill-tree-2027.html',
  './reframe-guide.html',
  './tokens.css',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('study-guides-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // Normalise: ignore query strings / hashes when matching cached files
    const lookup = new Request(url.origin + url.pathname, { method: 'GET' });
    const cached = await cache.match(lookup, { ignoreSearch: true });
    if (cached) {
      // Refresh in the background so updates arrive next visit
      event.waitUntil(fetch(req).then((res) => {
        if (res && res.ok && res.type === 'basic') return cache.put(lookup, res.clone());
      }).catch(() => {}));
      return cached;
    }
    try {
      const res = await fetch(req);
      if (res && res.ok && res.type === 'basic') cache.put(lookup, res.clone()).catch(() => {});
      return res;
    } catch (err) {
      if (req.mode === 'navigate') {
        const path = url.pathname;
        if (path.endsWith('/')) {
          const idx = await cache.match('./index.html');
          if (idx) return idx;
        }
        const root = await cache.match('./');
        if (root) return root;
      }
      return new Response('Offline and not cached.', { status: 503, statusText: 'Offline', headers: { 'Content-Type': 'text/plain' } });
    }
  })());
});
