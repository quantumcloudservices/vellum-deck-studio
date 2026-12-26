const CACHE_NAME = 'vellum-shell-v11';
const ART_CACHE_NAME = 'sigil-card-art-v1';
const ART_CACHE_LIMIT = 350;
const SHELL_CACHE_LIMIT = 80;
const SHELL_ASSETS = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS).catch(() => {}))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== CACHE_NAME && k !== ART_CACHE_NAME)
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Skip live API search calls and local PvP / scanner relay endpoints
  if (url.hostname === 'api.scryfall.com') return;
  if (url.pathname.startsWith('/__pvp') || url.pathname.startsWith('/__scan-log') || url.pathname.startsWith('/__caster')) return;

  // Cache-first for Scryfall card artwork with bounded FIFO eviction
  if (url.hostname === 'cards.scryfall.io') {
    event.respondWith(
      caches.open('sigil-card-art-v1').then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        try {
          const fresh = await fetch(req);
          if (fresh.ok) {
            await cache.put(req, fresh.clone());
            const keys = await cache.keys();
            if (keys.length > ART_CACHE_LIMIT) {
              await Promise.all(keys.slice(0, keys.length - ART_CACHE_LIMIT).map((k) => cache.delete(k)));
            }
          }
          return fresh;
        } catch {
          return hit || Response.error();
        }
      })
    );
    return;
  }

  // Network-first for app shell with navigation-only HTML fallback (never serves HTML for JS/CSS chunks!)
  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then(async (cache) => {
              await cache.put(req, clone);
              const keys = await cache.keys();
              if (keys.length > SHELL_CACHE_LIMIT) {
                await Promise.all(keys.slice(0, keys.length - SHELL_CACHE_LIMIT).map((k) => cache.delete(k)));
              }
            });
          }
          return res;
        })
        .catch(() =>
          caches.match(req).then((hit) => {
            if (hit) return hit;
            if (req.mode === 'navigate') return caches.match('./index.html');
            return Response.error();
          })
        )
    );
  }
});
