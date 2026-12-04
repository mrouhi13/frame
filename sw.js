// Offline: the app's own files are cached on install and served from the cache. Bump VERSION on every deploy.
const VERSION = 'frame-v1';
const FILES = [
  './', 'index.html', 'app.css', 'app.js', 'frame.js', 'manifest.webmanifest',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
  'vendor/react.production.min.js', 'vendor/react-dom.production.min.js', 'vendor/bundle.js', 'vendor/bundle.css',
  'vendor/exifr.umd.js', 'vendor/tokens.css', 'vendor/fonts.css',
  ...['inter-latin', 'inter-latin-ext'].flatMap((f) => [400, 500, 600, 700].map((w) => `vendor/fonts/${f}-${w}-normal.woff2`)),
  ...['jetbrains-mono-latin', 'jetbrains-mono-latin-ext'].flatMap((f) => [400, 500].map((w) => `vendor/fonts/${f}-${w}-normal.woff2`)),
];

self.addEventListener('install', (e) => e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())
));
self.addEventListener('fetch', (e) => {
  if (new URL(e.request.url).origin !== location.origin) return; // place lookups go to the network
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request)));
});
