/* NihonGo service worker, slice S0.
 *
 * This file exists so the app is installable. It does not cache anything.
 * S3 offline review should add a cache strategy in the fetch listener below,
 * limited to the review shell and its static assets. Do not cache
 * authenticated API responses here until that slice designs the boundary.
 */

const VERSION = "s0";

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", () => {
  // Network-only. S3 will call event.respondWith(...) for the review shell.
  void VERSION;
});
