/*
 * Keep the application shell network-first.  Media is cached separately by
 * lib/media/cache.ts, so this worker must not cache navigation, API, or auth
 * responses (which could otherwise preserve a stale login/session state).
 */
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", () => {
  // Deliberately pass through to the network. This replaces older workers
  // while avoiding stale application shells and authenticated responses.
});
