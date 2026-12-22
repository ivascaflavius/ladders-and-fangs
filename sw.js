// sw.js
// Makes the game installable and playable offline. The network always goes
// first, so an online player is never stuck on an old version (both players in
// a match need the same one); the saved copy is only for when it can't be
// reached. tests/offline.test.js checks that FILES is complete.

const CACHE = 'ladders-and-fangs-v1';
const SLOW_NETWORK_MS = 4000;
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

const FILES = [
  './',
  'index.html',
  'style.css',
  'manifest.webmanifest',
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
  'js/tutorial.js',
  'js/ui.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    // Other games may live on the same github.io address: only touch our own.
    .then((names) => Promise.all(names.filter((n) => n.startsWith('ladders-and-fangs-') && n !== CACHE).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  const fresh = fetch(request).then((response) => {
    if (response.ok) cache.put(request, response.clone());
    return response;
  });
  const saved = await cache.match(request, { ignoreSearch: true });
  if (!saved) return fresh;
  const slow = new Promise((resolve) => { setTimeout(resolve, SLOW_NETWORK_MS, saved); });
  return Promise.race([fresh.catch(() => saved), slow]);
}

// Fonts never change at a given address, so a saved one is as good as new.
async function savedFirst(request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok || response.type === 'opaque') cache.put(request, response.clone());
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin === self.location.origin) event.respondWith(networkFirst(request));
  else if (FONT_HOSTS.includes(url.hostname)) event.respondWith(savedFirst(request));
});
