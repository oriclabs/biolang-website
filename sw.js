// biolang.dev site worker — offline support
const CACHE_NAME = "biolang-site-v24";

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
  "/notebook/",
  "/manifest-notebook.json",
  "/workbench.html",
  "/playground.html",
  "/js/wasm-playground.js",
  "/js/biolang-highlight.js",
  "/js/result-format.js",
  "/js/playground-languages.js",
  "/js/javascript-runner.js",
  "/js/playground-examples.js",
  "/js/playground-javascript.json",
  "/js/main.js",
  "/js/safe-svg.js",
  "/js/bl-engine.js",
  "/js/bl-worker.js",
  "/js/notebook-browser.js",
  "/js/notebook-format.js",
  "/js/somer-client.js",
  "/assets/styles.css",
  "/assets/favicon.svg",
  "/assets/vendor/highlight/highlight.min.js",
  "/assets/vendor/highlight/github-dark.min.css",
  "/assets/vendor/highlight/github.min.css"
];

// The interpreter is ten megabytes. Someone reading a docs page on a phone
// did not ask for it, so it is not fetched when the worker installs. A page
// that runs BioLang fetches it anyway, and that copy is kept like any other
// file; a tool that only needs it later (BioPeek's expressions) asks for it
// with a "cache-tools" message, so the tool still works offline afterwards.
// (BioPeek now lives at peek.biolang.dev with its own worker.)
const TOOL_ASSETS = [
  "/wasm-build-fingerprint.json",
  "/wasm/bl_wasm.js",
  "/wasm/bl_wasm_bg.wasm"
];

self.addEventListener("message", function(e) {
  if (IS_DEV || !e.data || e.data.type !== "cache-tools") return;
  e.waitUntil(
    caches.open(CACHE_NAME).then(function(cache) {
      return Promise.allSettled(TOOL_ASSETS.map(function(url) {
        return cache.match(url).then(function(hit) { return hit || cache.add(url); });
      }));
    })
  );
});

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
    // The interpreter is a script and a module that must come from the same
    // build. Asked for the ordinary way, either could be answered from the
    // browser's four-hour copy while the other was new, and the pair would not
    // link. These are checked with the server every time; an unchanged file is
    // still not downloaded again.
    var paired = url.pathname.startsWith("/wasm/");
    e.respondWith(
      (paired ? fetch(e.request, { cache: "no-cache" }) : fetch(e.request)).then(function(res) {
        if (res.status === 200) {
          var fresh = res.clone();
          caches.open(CACHE_NAME).then(function(cache) {
            cache.put(e.request, fresh);
          });
        }
        return res;
      }).catch(function() {
        // Offline, a file is asked for under the address its page carries
        // (?v=...). One saved when this worker installed has the plain one.
        return caches.match(e.request).then(function(r) {
          return r || caches.match(e.request, { ignoreSearch: true });
        }).then(function(r) {
          return r || new Response("", { status: 503 });
        });
      })
    );
  }
});
