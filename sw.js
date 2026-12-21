/* Offline support: serves the app's own files from a cache and refreshes them
   in the background. Sync requests to Supabase always go to the network.
   Bump VERSION on every release. */
const VERSION = 'estimator-v4';
const FILES = ['./', 'index.html', 'deals.html', 'app.js', 'store.js', 'calc.js', 'lender.js', 'config.js', 'manifest.webmanifest',
  'mark.png', 'logo-pdf.jpg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/favicon-32.png',
  'vendor/supabase.js', 'vendor/jspdf.umd.min.js', 'vendor/jspdf.plugin.autotable.min.js', 'vendor/xlsx.full.min.js',
  'fonts/inter-latin-400-normal.woff2', 'fonts/inter-latin-500-normal.woff2', 'fonts/inter-latin-600-normal.woff2',
  'fonts/playfair-display-latin-600-normal.woff2', 'fonts/playfair-display-latin-700-normal.woff2'];

self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // Pages come from the network first so a new release shows on the next open; the cache covers offline.
  if (e.request.mode === 'navigate') {
    e.respondWith(caches.open(VERSION).then(c => fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; })
      .catch(() => c.match(e.request, { ignoreSearch: true }).then(h => h || c.match('index.html')))));
    return;
  }
  e.respondWith(caches.open(VERSION).then(async c => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  }));
});
