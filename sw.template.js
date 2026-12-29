/* global self, caches, fetch, URL, __FILES__ */
// Built into dist/sw.js. Keeps the app's own files so it opens without internet.
// API responses are never cached here: IndexedDB handles data.
const cacheName = 'src-app-__VERSION__';
const files = __FILES__;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(files)));
});

// A new version takes over once every tab of the old one is closed.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('src-app-') && key !== cacheName)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (
    request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/')
  )
    return;
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() =>
        caches.match('/index.html', { cacheName, ignoreVary: true }),
      ),
    );
    return;
  }
  event.respondWith(
    caches
      .match(request, { cacheName, ignoreVary: true })
      .then((saved) => saved ?? fetch(request)),
  );
});
