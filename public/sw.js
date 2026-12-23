/* Findle service worker — KILL SWITCH v3 (Dec 23, 2026, self-heal).
   The v1/v2 workers intercepted every navigation with fetch(request):
   a redirected response (auth, canonical, trailing-slash) returned to a
   navigation request, or an offline-cache miss resolving undefined,
   surfaces as "This page couldn't load" — Sam hit it on every page in
   the iOS in-app browser after the v2 deploy, while the server was 200.
   Loading pages beats PWA offline: this worker has NO fetch handler,
   deletes every cache, and unregisters itself on activation. Nothing registers /sw.js anymore (re-registering kept a controller
   alive in the iOS in-app browser); stuck browsers pick this up via
   their update check, and the inline self-heal in app/layout.tsx
   unregisters + clears caches on any page that does load.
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
