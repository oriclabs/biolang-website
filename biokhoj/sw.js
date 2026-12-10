// BioKhoj moved to https://khoj.biolang.dev/.
//
// Installed copies of the old app at biolang.dev/biokhoj/ keep running the
// worker they installed, which answers from its cache and would never show
// the move. Browsers check this file for updates, so replacing it reaches
// them: this version deletes the old app's cached files, unregisters itself
// and reloads its pages, which then reach the forwarding page. The app's saved
// data (its database and settings) is left alone here; the app at its new
// address brings it over (moved/export.html).
self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith("biokhoj")).map((k) => caches.delete(k)));
    await self.registration.unregister();
    const pages = await self.clients.matchAll({ type: "window" });
    await Promise.all(pages.map((c) => c.navigate(c.url).catch(() => {})));
  })());
});
