// Service Worker: Die App startet immer sofort aus dem Speicher, auch ohne Netz.
// Bei Änderungen an Dateien die Versionsnummer erhöhen, damit das iPhone die neue Version lädt.
// Das Präfix ist wichtig: Die Wizard-App liegt auf derselben Adresse und teilt sich den Cache-Speicher.
const PREFIX = 'tagwerk-';
const CACHE = `${PREFIX}v1`;
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './logic.js',
  './app.js',
  './manifest.webmanifest',
  './icons/icon.svg',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(ASSETS.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req.mode === 'navigate' ? './index.html' : req, { ignoreSearch: true });
    if (hit) return hit;
    const res = await fetch(req);
    if (res.ok) await cache.put(req.mode === 'navigate' ? './index.html' : req, res.clone());
    return res;
  })());
});
