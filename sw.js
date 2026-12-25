// Lets the app open without a connection. The same approach as in u-planner.
const CACHE = 'u-pacer';
// Every file of the app. A new file must be added here, or the app will not open offline: the tests check it.
const MODULES = [
  'app', 'course', 'follow', 'format', 'fuel', 'gpx', 'library', 'link', 'pace', 'recording', 'sample', 'share', 'simulate', 'stations',
  'store', 'sun', 'ui/charts', 'ui/dom', 'ui/views',
];
const FILES = ['./', 'css/style.css', 'manifest.webmanifest', 'icons/192.png', ...MODULES.map((f) => `js/${f}.js`)];
const OWN = new Set(FILES.map((f) => new URL(f, self.location).href));
let replaced = false; // this worker took the place of an earlier version
const fresh = () => FILES.map((f) => new Request(f, { cache: 'no-cache' }));

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(async (c) => {
    replaced = Boolean(await c.match('./'));
    await c.addAll(fresh());
  }));
});
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim().then(() => replaced && announce())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url), key = (url.origin + url.pathname).replace(/index\.html$/, '');
  if (!OWN.has(key)) return;
  // Stored copy first, so the app opens at once even with a weak signal.
  e.respondWith(caches.open(CACHE).then((c) => c.match(key)).then((hit) => hit ?? fetch(e.request)));
  if (e.request.mode === 'navigate') e.waitUntil(update());
});

async function announce() {
  for (const page of await self.clients.matchAll()) page.postMessage('updated');
}

let updating = null;
/** Look for a new version once the page has loaded. All files are replaced together, so versions never mix. */
function update() {
  updating ??= (async () => {
    try {
      await new Promise((r) => setTimeout(r, 4000));
      const cache = await caches.open(CACHE), requests = fresh();
      const now = await Promise.all(requests.map((r) => fetch(r)));
      if (!now.every((r) => r.ok)) return;
      const mark = (r) => r?.headers.get('ETag') ?? r?.headers.get('Last-Modified');
      const before = await Promise.all(requests.map((r) => cache.match(r.url)));
      if (now.every((r, i) => mark(r) === mark(before[i]))) return;
      await Promise.all(now.map((r, i) => cache.put(requests[i].url, r)));
      await announce();
    } catch { /* no connection: keep the stored version */ } finally { updating = null; }
  })();
  return updating;
}
