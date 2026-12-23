/* Findle service worker v2 — safe caching only (Dec 23, 2026 PWA test).
   NEVER caches: API, CRM, admin, mortgage, auth, account, MLS or
   VOW/sold responses. Pages are network-first and page HTML is never
   cached; only static assets (hashed chunks, icons, fonts, images)
   are cached. Bump CACHE on any change so old shells retire. */
const CACHE = 'findle-static-v2';
const OFFLINE_URL = '/offline';
const PRECACHE = [
  OFFLINE_URL,
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png',
];
const NEVER_CACHE = [
  '/api/', '/crm', '/admin', '/mortgage', '/sign-in', '/sign-up',
  '/my', '/my-portal', '/alerts', '/messages', '/mls', '/rentals',
  '/auth', '/finance/mortgages', '/email-preferences',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Exact segment match only — '/my' must not block public '/my-listings'.
  if (NEVER_CACHE.some((p) => url.pathname === p || url.pathname.startsWith(p.endsWith('/') ? p : p + '/'))) return;

  // Navigations: network-first, offline fallback. Page HTML is never cached.
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(() => caches.match(OFFLINE_URL)));
    return;
  }

  // Static assets only: cache-first (hashed chunks are immutable).
  const isStatic =
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.startsWith('/icons/') ||
    /\.(?:png|jpe?g|webp|svg|ico|woff2?)$/.test(url.pathname);
  if (!isStatic) return;

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    })
  );
});
