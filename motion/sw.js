// Offline cache for the app shell. Bump VERSION when files change.
const VERSION = 'bsmotion-v2';
const SHELL = ['./', './index.html', './css/app.css', './js/core.js', './js/render.js', './js/ui.js', './js/vendor/mp4-muxer.js', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  // Network first so updates show up, cache as offline fallback.
  e.respondWith(fetch(e.request).then(r => {
    const copy = r.clone(); if (r.ok && new URL(e.request.url).origin === location.origin) caches.open(VERSION).then(c => c.put(e.request, copy));
    return r;
  }).catch(() => caches.match(e.request)));
});
