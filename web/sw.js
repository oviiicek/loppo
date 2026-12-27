// KŠEFT: network first, so a new version arrives straight away; the cache is only for playing offline
const CACHE = 'kseft-__VERSION__';
// the voices and the songs are kept as they come, and a new version, which seldom changes them, does not throw them away
const SOUND = 'kseft-zvuk';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  // only ever touch our own caches: other apps live on the same address
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('kseft-') && k !== CACHE && k !== SOUND).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(/\/(voice|radio)\//.test(url.pathname) ? SOUND : CACHE).then((c) => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then((hit) => {
        if (hit) return hit;
        if (e.request.mode === 'navigate') return caches.match('index.html');
        // the first voices came before this worker was in charge, but the browser may have them put by
        return fetch(e.request, { cache: 'force-cache' });
      })),
  );
});
