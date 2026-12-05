const CACHE = 'tonaya-v11';
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'data/foods-th.js', 'manifest.webmanifest',
  'icons/icon.svg', 'fonts/fonts.css',
  'fonts/sarabun-400-thai.woff2', 'fonts/sarabun-400-latin.woff2', 'fonts/sarabun-600-thai.woff2',
  'fonts/sarabun-600-latin.woff2', 'fonts/sarabun-700-thai.woff2', 'fonts/sarabun-700-latin.woff2', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE)
    .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// Network first so updates arrive as soon as the phone is online; cache when offline.
// cache: 'no-cache' makes the browser revalidate with the server instead of reusing
// its own HTTP cache (GitHub Pages lets files be cached for 10 minutes).
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }).then(res => {
      if (!res.ok) throw new Error(res.status);
      const copy = res.clone();
      caches.open(CACHE).then(c => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
