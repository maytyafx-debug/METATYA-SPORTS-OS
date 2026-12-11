/* Minimal network-only service worker for the installable shooting portal. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});
self.addEventListener("fetch", () => {
  // Deliberately do not cache authenticated pages, forms, or live sports data.
});
