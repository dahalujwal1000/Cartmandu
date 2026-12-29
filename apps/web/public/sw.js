/* Cartmandu service worker (M13, ADR 0031). Hand-written, no library.
 *
 * It caches the app shell only: the page and the hashed files under /assets/, so the app opens
 * on a weak connection and can be installed. It NEVER caches /api/ responses: prices, stock,
 * orders and sign-in state always come from the server. Photos are left to the browser's HTTP
 * cache (nginx sends long cache headers for them).
 */
const VERSION = "cartmandu-shell-v2";
const SHELL = ["/", "/manifest.webmanifest", "/favicon.svg", "/icons/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return; // never cached: always the network
  // The Android app. Opened as an address it counts as a page, and would be kept in place of the shop's.
  if (url.pathname.startsWith("/downloads/")) return;

  if (request.mode === "navigate") {
    // Network first, so a new release shows at once; the cached shell only when offline.
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(VERSION).then((cache) => cache.put("/", copy));
          }
          return response;
        })
        .catch(() => caches.match("/")),
    );
    return;
  }

  if (url.pathname.startsWith("/assets/")) {
    // File names carry a content hash, so a cached copy is never stale.
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ??
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(VERSION).then((cache) => cache.put(request, copy));
            }
            return response;
          }),
      ),
    );
  }
});
