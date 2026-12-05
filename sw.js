// BioLang Viewer Service Worker — offline support
const CACHE_NAME = "biolang-site-v13";

// Bypass entirely on localhost — caching in dev causes stale asset headaches.
// Registering the worker as `sw.js?offline-test` switches the bypass off, so
// offline behaviour can be tested against a local build.
const IS_DEV = (self.location.hostname === "localhost"
             || self.location.hostname === "127.0.0.1"
             || self.location.hostname === "0.0.0.0")
            && self.location.search.indexOf("offline-test") === -1;

const ASSETS = [
  "/",
  "/offline.html",
  "/manifest-site.json",
  "/design/tokens.css",
  "/design/base.css",
  "/js/app-shell.js",
  "/viewer.html",
  "/browser.html",
  "/notebook/",
  "/manifest-notebook.json",
  "/workbench.html",
  "/js/viewer.js",
  "/js/browser.js",
  "/js/main.js",
  "/js/safe-svg.js",
  "/js/bl-engine.js",
  "/js/bl-worker.js",
  "/js/notebook-browser.js",
  "/js/notebook-format.js",
  "/js/somer-client.js",
  "/assets/styles.css",
  "/assets/favicon.svg",
  "/wasm-build-fingerprint.json",
  "/wasm/bl_wasm.js",
  "/wasm/bl_wasm_bg.wasm"
];

self.addEventListener("install", function(e) {
  if (IS_DEV) { self.skipWaiting(); return; }
  e.waitUntil(
    caches.open(CACHE_NAME).then(function(cache) {
      // Add assets individually so one missing file doesn't abort the whole install.
      return Promise.allSettled(
        ASSETS.map(function(url) { return cache.add(url); })
      );
    }).then(function() { self.skipWaiting(); })
  );
});

self.addEventListener("activate", function(e) {
  e.waitUntil(
    caches.keys().then(function(keys) {
      return Promise.all(
        keys.filter(function(k) { return k !== CACHE_NAME; })
            .map(function(k) { return caches.delete(k); })
      );
    })
  );
  self.clients.claim();
});

self.addEventListener("fetch", function(e) {
  // Dev: pass every request straight through — no caching, no interference.
  if (IS_DEV) return;

  // Only intercept same-origin http(s) GETs that aren't API calls.
  if (!e.request.url.startsWith("http")) return;
  var url = new URL(e.request.url);
  if (e.request.method !== "GET"
      || url.origin !== self.location.origin
      || e.request.headers.has("authorization")
      || url.pathname.startsWith("/v1/")) {
    return;
  }

  if (e.request.mode === "navigate") {
    // Network-first for HTML pages, keeping a copy of each one opened so it
    // can be read again offline. A page never opened gets the offline page.
    e.respondWith(
      fetch(e.request).then(function(res) {
        if (res.status === 200) {
          var page = res.clone();
          caches.open(CACHE_NAME).then(function(cache) {
            cache.put(e.request, page);
          });
        }
        return res;
      }).catch(function() {
        return caches.match(e.request, { ignoreSearch: true }).then(function(r) {
          return r || caches.match("/offline.html");
        }).then(function(r) {
          return r || new Response("Offline — page not cached.", {
            status: 503,
            headers: { "Content-Type": "text/plain" },
          });
        });
      })
    );
  } else {
    // Network-first for everything else too, with the saved copy as the
    // fallback. Cache-first pinned whatever was fetched first: withdrawn
    // example packs stayed on screen, and it would do the same to styles and
    // scripts now that every page registers this worker. The browser's own
    // HTTP cache still answers unchanged files without a download.
    e.respondWith(
      fetch(e.request).then(function(res) {
        if (res.status === 200) {
          var fresh = res.clone();
          caches.open(CACHE_NAME).then(function(cache) {
            cache.put(e.request, fresh);
          });
        }
        return res;
      }).catch(function() {
        return caches.match(e.request).then(function(r) {
          return r || new Response("", { status: 503 });
        });
      })
    );
  }
});
