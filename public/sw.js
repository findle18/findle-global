/* Findle service worker — KILL SWITCH (Dec 23, 2026).
   The v1/v2 workers intercepted every navigation with fetch(request):
   a redirected response (auth, canonical, trailing-slash) returned to a
   navigation request, or an offline-cache miss resolving undefined,
   surfaces as "This page couldn't load" — Sam hit it on every page in
   the iOS in-app browser after the v2 deploy, while the server was 200.
   Loading pages beats PWA offline: this worker has NO fetch handler,
   deletes every cache, and unregisters itself on activation. The page
   still registers /sw.js so stuck browsers pick this up and self-heal;
   re-registering a no-fetch worker that unregisters is a harmless
   no-op and cannot loop (it never reloads clients).
   Reintroduce a caching worker only after multi-page navigation is
   proven with the worker active, incl. redirecting routes. */
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
      .then(() => self.registration.unregister())
      .then(() => self.clients.claim())
      .catch(() => {})
  );
});
