// Brick Drop's offline cache is scoped to this app, not other sites on the same origin.
var SCOPE = new URL(self.registration.scope);
var PREFIX = 'brickdrop-' + encodeURIComponent(SCOPE.pathname) + '-';
var CACHE = PREFIX + 'v2.9-age-choice-direct-watch';
var ASSETS = ['','index.html','manifest.webmanifest','icon-192.png','icon-512.png','preview.png','icon.svg','assets/env-snow.jpg','assets/env-jungle.jpg','assets/env-volcano.jpg','assets/env-spring.jpg','assets/env-summer.jpg','assets/env-autumn.jpg','assets/env-desert.jpg','assets/env-cosmos.jpg','assets/voice-bank.json','assets/voice-license.txt'].map(function(path) {
  return new URL(path, SCOPE).href;
});

self.addEventListener('install', function(e) {
  e.waitUntil(caches.open(CACHE).then(function(c) { return c.addAll(ASSETS); }).then(function() { return self.skipWaiting(); }));
});
self.addEventListener('activate', function(e) {
  e.waitUntil(caches.keys().then(function(keys) {
    return Promise.all(keys.filter(function(k) {
      return k !== CACHE && (k.indexOf(PREFIX) === 0 || (SCOPE.pathname === '/brick-drop/' && k === 'brickdrop-v1'));
    }).map(function(k) { return caches.delete(k); }));
  }).then(function() { return self.clients.claim(); }));
});
self.addEventListener('fetch', function(e) {
  var url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== SCOPE.origin || url.pathname.indexOf(SCOPE.pathname) !== 0) return;
  e.respondWith(caches.open(CACHE).then(function(c) {
    return c.match(e.request).then(function(cached) {
      if (cached) return cached;
      return fetch(e.request).then(function(res) {
        if (res && res.status === 200 && res.type === 'basic') {
          return c.put(e.request, res.clone()).catch(function() {}).then(function() { return res; });
        }
        return res;
      }).catch(function(err) {
        if (e.request.mode === 'navigate') return c.match(ASSETS[1]).then(function(shell) { if (shell) return shell; throw err; });
        throw err;
      });
    });
  }));
});
