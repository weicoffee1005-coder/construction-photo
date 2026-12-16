/* 施工照片資訊板 — offline app-shell cache.
   This worker is served from assets/, so its scope is assets/ (a worker
   cannot control pages above its own folder without a special header).
   The installed app's start_url is therefore assets/offline.html — a
   synced copy of the app page — which this worker caches on first online
   open and serves with no network. Photo work never touches the network
   except optional address lookup (cross-origin, never cached). */
var CACHE = "board-shell-v10";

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
          /* cache:"reload" bypasses the HTTP cache: without it a new
             worker can precache the OLD app page and keep serving it. */
          return cache.add(new Request(url, { cache: "reload" }))
            .catch(function () {});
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
  /* Update-check probe must reach the server untouched: answering it
     from cache (ignoreSearch below) would report the old version. */
  if (url.searchParams.has("update-check")) return;
  var appUrl = self.registration.scope + "offline.html";
  if (req.mode === "navigate") {
    /* Network-first for the app page (3s budget): reopening the app
       online gets the newest published version immediately instead of
       the stale cached page — the old stale-while-revalidate meant
       the first reopen after an update still showed the old version
       and only the second reopen updated. Offline or slow network
       falls back to the cached page. */
    event.respondWith(
      caches.match(appUrl).then(function (hit) {
        var network = fetch(appUrl, { cache: "no-cache" })
          .then(function (res) {
            if (res && res.ok) {
              var copy = res.clone();
              caches.open(CACHE).then(function (cache) {
                cache.put(appUrl, copy);
              });
            }
            return res;
          });
        if (!hit) return network;
        var timed = new Promise(function (resolve) {
          setTimeout(function () { resolve(hit); }, 3000);
        });
        return Promise.race([network, timed]).catch(function () {
          return hit;
        });
      })
    );
    return;
  }
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function (hit) {
      var network = fetch(req, { cache: "no-cache" }).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(CACHE).then(function (cache) { cache.put(req, copy); });
        }
        return res;
      }).catch(function () { return hit; });
      /* Stale-while-revalidate for icons/manifest: instant, fresh next time. */
      return hit || network;
    })
  );
});

self.addEventListener("message", function (event) {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});
