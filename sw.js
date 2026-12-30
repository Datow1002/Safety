const CACHE_NAME = 'safesite-tbm-v4-security';
const APP_SHELL = [
  './',
  './index.html',
  './privacy.html',
  './manifest.webmanifest',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

function offlineResponse() {
  return new Response('目前為離線狀態，請恢復連線後重試。', {
    status: 503,
    statusText: 'Service Unavailable',
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k.startsWith('safesite-tbm-') && k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const scopePath = new URL('./', self.registration.scope).pathname;
  const indexPath = new URL('./index.html', self.registration.scope).pathname;
  const isMainApp = url.pathname === scopePath || url.pathname === indexPath;

  if (req.mode === 'navigate' || isMainApp) {
    const cacheKey = isMainApp ? './index.html' : url.pathname;
    const matchCached = () =>
      caches
        .match(cacheKey, { ignoreSearch: true })
        .then((cached) => cached || (isMainApp ? caches.match('./', { ignoreSearch: true }) : null));
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches
              .open(CACHE_NAME)
              .then((c) => c.put(cacheKey, copy))
              .catch(() => {});
            return res;
          }
          if (res && res.status >= 500) {
            return matchCached().then((cached) => cached || res);
          }
          return res;
        })
        .catch(() => matchCached().then((cached) => cached || offlineResponse()))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches
              .open(CACHE_NAME)
              .then((c) => c.put(req, copy))
              .catch(() => {});
          }
          return res;
        })
        .catch(() => offlineResponse());
    })
  );
});
