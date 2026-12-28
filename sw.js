/* Offline support: keeps a copy of the app's own files for when there is no connection. Sync requests to Supabase always go to the network.
   Bump VERSION on every release. */
const VERSION = 'estimator-v6';
const FILES = ['./', 'index.html', 'deals.html', 'projects.html', 'styles.css', 'app.js', 'storage.js', 'calc.js', 'pm.js', 'projects.js', 'land.js', 'lender.js', 'config.js', 'manifest.webmanifest',
  'mark.png', 'logo-pdf.jpg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/favicon-32.png',
  'vendor/supabase.js', 'vendor/jspdf.umd.min.js', 'vendor/jspdf.plugin.autotable.min.js', 'vendor/xlsx.full.min.js',
  'fonts/inter-latin-400-normal.woff2', 'fonts/inter-latin-500-normal.woff2', 'fonts/inter-latin-600-normal.woff2',
  'fonts/playfair-display-latin-600-normal.woff2', 'fonts/playfair-display-latin-700-normal.woff2'];

self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'no-cache' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // The app's own pages, scripts and styles come from the network first, so a release shows on
  // the next open and a new page never runs with an old script. The cache covers offline.
  // Libraries, fonts and images rarely change, so they come from the cache first.
  const own = e.request.mode === 'navigate' || (/\.(js|css)$/.test(u.pathname) && !u.pathname.includes('/vendor/'));
  if (own) {
    e.respondWith(caches.open(VERSION).then(c => fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; })
      .catch(() => c.match(e.request, { ignoreSearch: true }).then(h => h || (e.request.mode === 'navigate' ? c.match('index.html') : Response.error())))));
    return;
  }
  e.respondWith(caches.open(VERSION).then(async c => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  }));
});
