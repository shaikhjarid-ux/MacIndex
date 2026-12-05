/* MacIndex service worker: keeps the app's own static files for a fast start and a working shell offline.
   It NEVER stores or answers search results: engine.html (the Google frame), every cross-origin request
   (Google's scripts and results) and every non-GET request go straight to the network, untouched.
   Bump VERSION together with APP_VERSION in app.js and the ?v= on the script/style links. */
const VERSION = '20261229';
const CACHE = 'macindex-static-' + VERSION;
const SHELL = [
  './', 'index.html', 'styles.css?v=' + VERSION, 'tokens.css?v=' + VERSION, 'lib.js?v=' + VERSION, 'app.js?v=' + VERSION, 'fx.js?v=' + VERSION, 'analytics.js?v=' + VERSION, 'theme.js?v=' + VERSION, 'eggs.js?v=' + VERSION, 'music.js?v=' + VERSION, 'icons/emote-wave.png', 'icons/emote-cry.png', 'icons/emote-sleep.png', 'icons/emote-angry.png',
  'config.json', 'aliases.json', 'offline.html', 'offline.css', 'manifest.json', 'fonts/GeistMono.woff2', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.all(SHELL.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => { /* a missing optional file must not block install */ }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('macindex-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

const STATIC = /\.(?:css|js|png|svg|woff2|json|ico)$/i;

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;                  // Google and everything else: not ours
  if (url.pathname.endsWith('/engine.html')) return;                // the search frame is always live
  if (url.pathname.endsWith('/sw.js')) return;

  /* Pages: network first (always the newest version); offline, fall back to the saved start page. Search addresses
     (?q=...) are never saved, only the plain page. */
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then((res) => {
        if (res.ok && !url.search) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put('index.html', copy)); }
        return res;
      }).catch(() => caches.match('index.html').then((r) => r || caches.match('./')).then((r) => r || caches.match('offline.html')).then((r) => r || Response.error()))
    );
    return;
  }

  if (!STATIC.test(url.pathname)) return;

  /* Versioned files (?v=...) never change under the same address: saved copy first. Unversioned ones (config.json,
     manifest, icons): network first so edits show up at once, saved copy only when offline. */
  if (url.searchParams.has('v')) {
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return res;
      }))
    );
    return;
  }
  event.respondWith(
    fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then((r) => r || Response.error()))
  );
});
