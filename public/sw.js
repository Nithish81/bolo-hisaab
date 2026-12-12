/*
 * Bolo Hisaab service worker.
 *  - App files: network first (so every deploy shows at once), cached copy when offline.
 *  - Reading data (/api/state, a worker's receipt): network first, last copy when offline,
 *    marked with "x-offline: 1" so the app can say it is showing saved data.
 *  - Saving (POST/PUT): always network. With no internet the app shows a clear message.
 */
const CACHE = 'bh-v2';
const SHELL = [
  '/', '/index.html', '/offline.html', '/css/style.css', '/manifest.webmanifest', '/icon.svg',
  '/icons/icon-192.png', '/icons/icon-512.png',
  '/js/parser.js', '/js/i18n.js', '/js/ui-text.js', '/js/phrases.js', '/js/voice.js', '/js/shell.js', '/js/app.js',
  '/fonts/noto-sans-telugu-telugu-400-normal.woff2', '/fonts/noto-sans-telugu-telugu-700-normal.woff2',
  '/fonts/noto-sans-devanagari-devanagari-400-normal.woff2', '/fonts/noto-sans-devanagari-devanagari-700-normal.woff2',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

async function networkFirst(req, cacheKey, markOffline) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(cacheKey || req, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(cacheKey || req);
    if (hit) {
      if (!markOffline) return hit;
      const h = new Headers(hit.headers); h.set('x-offline', '1');
      return new Response(await hit.blob(), { status: 200, headers: h });
    }
    throw err;
  }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) {
    if (url.pathname === '/api/state' || /^\/api\/receipts\/[^/]+$/.test(url.pathname)) e.respondWith(networkFirst(req, null, true));
    return;
  }
  if (req.mode === 'navigate') {
    e.respondWith(networkFirst(req, '/index.html').catch(() => caches.match('/offline.html')));
    return;
  }
  e.respondWith(networkFirst(req).catch(() => caches.match(req)));
});
