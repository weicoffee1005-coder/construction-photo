/* 施工照片資訊板 — offline app-shell cache.
   This worker is served from assets/, so its scope is assets/ (a worker
   cannot control pages above its own folder without a special header).
   The installed app's start_url is therefore assets/offline.html — a
   synced copy of the app page — which this worker caches on first online
   open and serves with no network. Photo work never touches the network
   except optional address lookup (cross-origin, never cached). */
var CACHE = "board-shell-v7";

function shellUrls() {
  var base = self.registration.scope; /* ends with "assets/" */
  return [
    base + "offline.html",
    base + "manifest.webmanifest",
    base + "icon-192.png",
    base + "icon-512.png",
    base + "icon-maskable-512.png"
  ];
}

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      /* Cache each shell file independently: one missing optional file
         must not block installation or offline opening. */
      return Promise.all(
        shellUrls().map(function (url) {
          return cache.add(url).catch(function () {});
        })
      );
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.filter(function (k) { return k !== CACHE; })
            .map(function (k) { return caches.delete(k); })
      );
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener("fetch", function (event) {
  var req = event.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  /* Address lookup and anything cross-origin: network only, never cached. */
  if (url.origin !== self.location.origin) return;
  var appUrl = self.registration.scope + "offline.html";
  if (req.mode === "navigate") {
    /* Installed-app launch: serve the cached app page instantly (works
       offline), refresh the cache in the background when online. */
    event.respondWith(
      caches.match(appUrl).then(function (hit) {
        var network = fetch(appUrl).then(function (res) {
          if (res && res.ok) {
            var copy = res.clone();
            caches.open(CACHE).then(function (cache) {
              cache.put(appUrl, copy);
            });
          }
          return res;
        }).catch(function () { return hit; });
        return hit || network;
      })
    );
    return;
  }
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function (hit) {
      var network = fetch(req).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(CACHE).then(function (cache) { cache.put(req, copy); });
        }
        return res;
      }).catch(function () { return hit; });
      /* Stale-while-revalidate: instant offline open, fresh copy next time. */
      return hit || network;
    })
  );
});

self.addEventListener("message", function (event) {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});
