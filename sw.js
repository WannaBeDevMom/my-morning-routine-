// Keeps the Daily Routine app working without a connection.
// It stores the page, the icons and the 25 photographs on the phone.
//
// Changes you upload to GitHub reach the phone by themselves: the page is
// fetched fresh whenever there is a connection, and a changed photograph
// shows from the second time its card is opened.
// To make every phone throw its stored copy away and fetch everything again,
// change VERSION below (for example to "v2").
const VERSION = "v1";
const CACHE = "daily-routine-" + VERSION;
const PAGE = "morning-routine-cards.html";
const CORE = [PAGE, "manifest.json", "apple-touch-icon.png", "icon-192.png", "icon-512.png"];
const PHOTOS = Array.from({ length: 25 }, (_, i) => `photos/${String(i + 1).padStart(2, "0")}.jpg`);

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(CORE.map(path => new Request(path, { cache: "reload" })));
    // One missing photograph must not stop the rest from being stored.
    await Promise.allSettled(PHOTOS.map(path => cache.add(path)));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name !== CACHE).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  if (new URL(request.url).origin !== self.location.origin) return;
  if (request.mode === "navigate") event.respondWith(pageFromNetworkFirst(event));
  else event.respondWith(storedCopyThenRefresh(event));
});

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("timeout")), ms);
    promise.then(
      value => { clearTimeout(timer); resolve(value); },
      error => { clearTimeout(timer); reject(error); }
    );
  });
}

// The page: the newest copy when there is a connection, the stored copy when there is none
// (or when the connection takes longer than four seconds).
async function pageFromNetworkFirst(event) {
  const cache = await caches.open(CACHE);
  const stored = (await cache.match(event.request, { ignoreSearch: true })) || (await cache.match(PAGE));
  try {
    const fresh = await withTimeout(fetch(event.request), stored ? 4000 : 30000);
    if (fresh.status === 200) event.waitUntil(cache.put(event.request, fresh.clone()));
    return fresh;
  } catch (error) {
    if (stored) return stored;
    throw error;
  }
}

// Everything else: the stored copy at once, refreshed in the background for next time.
async function storedCopyThenRefresh(event) {
  const cache = await caches.open(CACHE);
  const stored = await cache.match(event.request);
  const refresh = fetch(event.request).then(async response => {
    if (response.status === 200) await cache.put(event.request, response.clone());
    return response;
  });
  if (stored) {
    event.waitUntil(refresh.catch(() => {}));
    return stored;
  }
  return refresh;
}
