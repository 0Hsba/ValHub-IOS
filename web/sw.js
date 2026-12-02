const CACHE = "valhub-shell-v25";
const SHELL = ["./", "index.html", "app.js", "api.js", "shop-view.js", "rank-view.js", "matches-view.js", "assets.js", "pass-view.js", "collection-view.js", "agent-view.js", "preview.js", "wishlist.js", "today-view.js", "prefs.js", "share.js", "export.js", "cache.js", "fonts/barlow-condensed-latin-700-normal.woff2", "fonts/barlow-condensed-latin-800-normal.woff2", "fonts/barlow-condensed-latin-800-italic.woff2", "fonts/barlow-latin-400-normal.woff2", "fonts/barlow-latin-600-normal.woff2", "config.js", "styles.css", "manifest.webmanifest", "icons/icon-192.png"];

self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));

// App shell: network first (to get updates), cache as a fallback. API calls are not intercepted.
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } return r;
  }).catch(() => caches.match(e.request)));
});
