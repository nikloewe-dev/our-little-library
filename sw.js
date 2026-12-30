// Macht die App ohne Internet nutzbar. Muss im Hauptordner liegen.
// Neue Dateien hier eintragen; tests/tests.html prüft die Liste.
'use strict';
const CACHE = 'app-v1';
const FILES = [
  './', 'index.html', 'css/styles.css', 'manifest.webmanifest', 'assets/icon-192.png', 'assets/icon-512.png',
  'src/core/isbn.js',
  'src/core/format.js',
  'src/core/dom.js',
  'src/core/xlsx.js',
  'src/data/store.js',
  'src/data/library.js',
  'src/services/books.js',
  'src/services/backfill.js',
  'src/services/years.js',
  'src/services/covers.js',
  'src/services/matching.js',
  'src/services/barcode.js',
  'src/features/cover.js',
  'src/features/parts.js',
  'src/features/form.js',
  'src/features/add.js',
  'src/features/scan.js',
  'src/features/rescan.js',
  'src/features/matchscan.js',
  'src/features/loans.js',
  'src/features/home.js',
  'src/features/export.js',
  'src/features/shelf-view.js',
  'src/features/shelves.js',
  'src/features/detail.js',
  'src/features/settings.js',
  'src/main.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(self.clients.claim());
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // Erst das Netz, damit eine neue Version beim nächsten Start ankommt; sonst die Kopie.
  // no-cache: nachfragen, sonst mischt der Browser bis zu zehn Minuten lang alte und neue Dateien.
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((response) => {
    if (response.ok) {
      const copy = response.clone();
      e.waitUntil(caches.open(CACHE).then((cache) => cache.put(e.request, copy)).catch(() => {}));
    }
    return response;
  }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || Response.error()));
});
