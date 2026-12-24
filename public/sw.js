// v2: the site opens at once from a copy kept on the device while the server is still waking up.
const CACHE_NAME = 'atoqcritics-shell-v2';
const STATIC_ASSETS = ['/manifest.json', '/icon-192.png', '/icon-512.png', '/logo.jpg', '/favicon.ico', '/favicon-32x32.png', '/apple-touch-icon.png'];
// How long to wait for the live page before showing the copy.
const PAGE_WAIT_MS = 1500;

// Our server marks its answers with this header. The hosting's own "service is waking up"
// page doesn't have it, so that page is never shown instead of the site and never saved.
const isOurs = res => Boolean(res && res.ok && res.headers.get('X-Atoq-App') === '1');

async function fetchAndSavePage() {
  const res = await fetch('/', { cache: 'no-cache' });
  if (isOurs(res)) {
    const cache = await caches.open(CACHE_NAME);
    await cache.put('/', res.clone());
  }
  return res;
}

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(STATIC_ASSETS))
      .then(fetchAndSavePage)
      .catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function openPage(live) {
  const cached = await caches.match('/', { cacheName: CACHE_NAME });
  if (!cached) return live;
  const winner = await Promise.race([
    live.catch(() => null),
    new Promise(resolve => setTimeout(() => resolve(null), PAGE_WAIT_MS))
  ]);
  return isOurs(winner) ? winner : cached;
}

async function openAsset(request, path) {
  const cached = await caches.match(path, { cacheName: CACHE_NAME });
  if (cached) return cached;
  const res = await fetch(request);
  if (isOurs(res)) {
    const copy = res.clone();
    caches.open(CACHE_NAME).then(cache => cache.put(path, copy)).catch(() => {});
  }
  return res;
}

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  // Never intercept other sites, API, Steam auth, or non-GET requests
  if (event.request.method !== 'GET' || url.origin !== self.location.origin
    || url.pathname.startsWith('/api/') || url.pathname.startsWith('/auth/')) {
    return;
  }
  if (event.request.mode === 'navigate' && url.pathname === '/') {
    const live = fetchAndSavePage();
    event.waitUntil(live.catch(() => {}));
    event.respondWith(openPage(live));
    return;
  }
  if (STATIC_ASSETS.includes(url.pathname)) {
    event.respondWith(openAsset(event.request, url.pathname));
  }
});
