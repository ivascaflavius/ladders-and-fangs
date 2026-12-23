// sw.js
// Makes the game installable and playable offline. The network always goes
// first, so an online player is never stuck on an old version (both players in
// a match need the same one); the saved copy is only for when it can't be
// reached. tests/offline.test.js checks that FILES is complete.

const CACHE = 'ladders-and-fangs-v2';
const SLOW_NETWORK_MS = 4000;

const FILES = [
  './',
  'index.html',
  'style.css',
  'manifest.webmanifest',
  'fonts/baloo-2-latin-ext-wght-normal.woff2',
  'fonts/baloo-2-latin-wght-normal.woff2',
  'fonts/fredoka-latin-ext-wght-normal.woff2',
  'fonts/fredoka-latin-wght-normal.woff2',
  'fonts/nunito-latin-ext-wght-normal.woff2',
  'fonts/nunito-latin-wght-normal.woff2',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'js/ai.js',
  'js/art.js',
  'js/audio.js',
  'js/board-data.js',
  'js/board-gen.js',
  'js/board-render.js',
  'js/card-meta.js',
  'js/daily.js',
  'js/dice.js',
  'js/game.js',
  'js/icons.js',
  'js/keyboard.js',
  'js/main.js',
  'js/modals.js',
  'js/network.js',
  'js/recap.js',
  'js/rng.js',
  'js/scene.js',
  'js/screens.js',
  'js/settings.js',
  'js/solo-save.js',
  'js/stats.js',
  'js/text.js',
  'js/text/en.js',
  'js/text/ro.js',
  'js/tutorial.js',
  'js/ui.js',
  'js/updates.js',
  'js/version.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'no-cache' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    // Other games may live on the same github.io address: only touch our own.
    .then((names) => Promise.all(names.filter((n) => n.startsWith('ladders-and-fangs-') && n !== CACHE).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  // 'no-cache' asks the server whether the browser's own copy is still current;
  // without it GitHub Pages files can be ten minutes old, and of mixed versions.
  const fresh = fetch(request, { cache: 'no-cache' }).then((response) => {
    if (response.ok) cache.put(request, response.clone());
    return response;
  });
  const saved = await cache.match(request, { ignoreSearch: true });
  if (!saved) return fresh;
  const slow = new Promise((resolve) => { setTimeout(resolve, SLOW_NETWORK_MS, saved); });
  return Promise.race([fresh.catch(() => saved), slow]);
}

// Fonts never change, so a saved one is as good as new.
async function savedFirst(request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok) cache.put(request, response.clone());
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  // updates.js asks with 'no-store' to see what is really published.
  if (request.method !== 'GET' || request.cache === 'no-store') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith(url.pathname.endsWith('.woff2') ? savedFirst(request) : networkFirst(request));
});
