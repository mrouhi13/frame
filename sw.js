// Offline: the app's own files are cached on install. Bump VERSION on every deploy, and BUILD in the five files beside it.
const VERSION = 'frame-v102';
// Not here: what finds a photo's subject (vendor/ort, vendor/u2netp.onnx), as most never need its 19 MB; the first use caches it.
const FILES = [
  './', 'index.html', 'app.css', 'app.js', 'frame.js', 'jpeg.js', 'subject.js', 'manifest.webmanifest',
  'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png',
  'vendor/react.production.min.js', 'vendor/react-dom.production.min.js', 'vendor/bundle.js', 'vendor/bundle.css',
  'vendor/exifr.umd.js', 'vendor/tokens.css', 'vendor/fonts.css',
  ...['inter-latin', 'inter-latin-ext'].flatMap((f) => [400, 500, 600, 700].map((w) => `vendor/fonts/${f}-${w}-normal.woff2`)),
  ...['jetbrains-mono-latin', 'jetbrains-mono-latin-ext', 'vazirmatn-arabic'].flatMap((f) => [400, 500].map((w) => `vendor/fonts/${f}-${w}-normal.woff2`)),
];

// Every fetch asks the server (`no-cache`): GitHub Pages, the first host, let the browser keep a file 10 minutes, and its copy of the last
// deploy answered instead, so a new version showed late, and an install could cache old files under the new VERSION.
// An unchanged file comes back as a 304, headers only.
const fresh = (r) => new Request(r, { cache: 'no-cache' });
// Just after a deploy the host can answer with files of two: such a set is dropped and the install fails, so the last version's
// cache stays, and the next launch tries again. Each of ours says which deploy it came with (BUILD).
const whole = (c) => Promise.all(['index.html', 'app.js', 'frame.js', 'jpeg.js', 'subject.js'].map((f) => c.match(f).then((r) => r.text()).then((t) => {
  if (!t.includes('.push(' + VERSION.slice(7) + ')')) throw new Error(f + ' is not ' + VERSION);
})));
self.addEventListener('install', (e) => e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES.map(fresh)).then(() => whole(c)))
  .then(() => self.skipWaiting(), (err) => caches.delete(VERSION).then(() => { throw err; }))));
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())
));
// Network first (all but the subject finder's files, below), so a deploy shows at the next launch (cache first showed
// it one launch late). The cache answers offline, and after 3s on a connection too weak to answer (waiting showed a
// white screen); each answer from the network refreshes it. A loading page's files then come from where the page came
// from, for 10s: from the network (the cache only if that fails) or from the cache (the network for one it lacks).
// Chosen per file, a weak connection mixed two deploys, and a new frame.js under the old app.js broke the screen. Later
// fetches (a worker, a font) race as a page does.
// A photo shared to Frame (Android's share sheet, `share_target` in the manifest; iOS gives a web app none) waits in the
// app's own store under 'shared' (kept, in app.js), and the app, loaded again, opens it.
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'POST' || !new URL(e.request.url).searchParams.has('share')) return;
  e.respondWith(e.request.formData().then((form) => new Promise((ok, no) => {
    const file = form.get('photo'), r = indexedDB.open('frame', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kept');
    r.onerror = () => no(r.error);
    r.onsuccess = () => {
      const t = r.result.transaction('kept', 'readwrite');
      t.objectStore('kept').put({ file, name: file.name, type: file.type }, 'shared');
      t.oncomplete = ok; t.onerror = () => no(t.error);
    };
  })).catch(() => {}).then(() => Response.redirect('./', 303))); // a share that can't be kept opens Frame empty
});
const fed = new Map(); // a loading page's id → it came from the cache
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return; // place lookups go to the network
  if (new URL(e.request.url).pathname === '/report') return; // the owner's page, never kept
  // The subject finder's 19 MB (vendor/ort, the model) change only with a deploy, whose cache starts without them: the cache
  // first, or each new photo asked for them all again.
  if (/\/vendor\/(ort\/|u2netp)/.test(e.request.url)) return e.respondWith(caches.open(VERSION).then((c) => c.match(e.request).then((r) => r
    || fetch(fresh(e.request)).then((res) => { if (res.ok) e.waitUntil(c.put(e.request, res.clone())); return res; }))));
  const net = fetch(fresh(e.request));
  e.waitUntil(net.then((res) => { const copy = res.clone(); return res.ok && caches.open(VERSION).then((c) => c.put(e.request, copy)); }).catch(() => {}));
  let hit;
  const cached = () => caches.match(e.request, { ignoreSearch: true }).then((r) => (hit = r));
  const offline = () => cached().then((r) => r || Response.error());
  const page = fed.get(e.clientId);
  const answer = page === true ? cached().then((r) => r || net)
    : page === false ? net.catch(offline)
    : Promise.race([net, new Promise((r) => setTimeout(r, 3000)).then(cached).then((r) => r || net)]).catch(offline);
  // A page (only a navigation has a resultingClientId) notes where it came from, for its files to follow.
  e.respondWith(!e.resultingClientId ? answer : answer.then((res) => {
    fed.set(e.resultingClientId, res === hit);
    setTimeout(() => fed.delete(e.resultingClientId), 10000);
    return res;
  }));
});
