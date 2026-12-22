// Offline mode: the files of this version are kept on the device. Written to dist/sw.js by build/service-worker.js.
const cacheName = 'rameau-__VERSION__';
const files = __FILES__;
// Pages of the site with their own HTML: only the application opens offline.
const pages = __PAGES__;
const patience = 4000;

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName)
    .then(cache => cache.addAll(files.map(file => new Request(file, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(names => Promise.all(names.filter(name => name.startsWith('rameau-') && name !== cacheName).map(name => caches.delete(name))))
    .then(() => self.clients.claim()));
});

// The page comes from the network when it answers, so a new version shows at once.
async function openPage(request) {
  const kept = await caches.match('/', { cacheName });
  if (!kept) return fetch(request);
  const late = new Promise(resolve => setTimeout(resolve, patience, kept));
  const live = fetch(request).then(response => response.status >= 500 ? kept : response, () => kept);
  return Promise.race([live, late]);
}

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  // The API, the sign-in pages and the move from the old address always go straight to the server.
  if (request.method !== 'GET' || url.origin !== location.origin || /^\/(?:api\/|cdn-cgi\/|transfert$)/.test(url.pathname) || pages.includes(url.pathname)) return;
  if (request.mode === 'navigate') event.respondWith(openPage(request));
  else if (files.includes(url.pathname)) event.respondWith(caches.match(url.pathname, { cacheName }).then(kept => kept ?? fetch(request)));
});
