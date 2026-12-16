const CACHE_NAME = 'zypher-stars-cache-v1';
const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/main.css',
  './css/hud.css',
  './css/modals.css',
  './data/brawlers.js',
  './data/modes.js',
  './data/maps.js',
  './data/progression.js',
  './assets/models/manifest.json',
  './js/firebase/firebaseConfig.js',
  './js/firebase/firebaseService.js',
  './js/storage/storageManager.js',
  './js/audio/soundManager.js',
  './js/render/modelManager.js',
  './js/render/animationController.js',
  './js/render/arenaRenderer.js',
  './js/ai/botAI.js',
  './js/input/inputManager.js',
  './js/game/gameEngine.js',
  './js/ui/uiManager.js',
  './js/main.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(event.request, clone)).catch(() => {});
        }
        return res;
      }).catch(() => cached || new Response('', { status: 503 }));
    })
  );
});
