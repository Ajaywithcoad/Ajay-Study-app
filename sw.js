/* Ajay Academy Pro service worker — offline fallback, cached app shell, push notifications.
   Firestore/Auth/API traffic is NEVER cached here (Firestore has its own offline persistence). */
const VERSION = 'ajay-academy-v4';
const SHELL = ['./', 'index.html', 'style.css', 'script.js', 'js/config.js', 'js/academy-features.js', 'js/admin-panel.js', 'EXAM_MENTOR.html', 'offline.html', 'manifest.json', 'icon-192.png', 'icon-512.png'];
const CDN = /^https:\/\/(cdnjs\.cloudflare\.com|cdn\.jsdelivr\.net|fonts\.googleapis\.com|fonts\.gstatic\.com|www\.gstatic\.com\/firebasejs)\//;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => null)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION && k !== 'aa-offline-v1').map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return; const url = new URL(req.url);
  if (/firestore\.googleapis|identitytoolkit|securetoken|firebasestorage|googleapis\.com\/(youtube|upload)|youtube|razorpay/.test(url.hostname + url.pathname)) return;  // never intercept live data / media
  if (req.mode === 'navigate') {   // network first, fall back to cached page, then offline page
    e.respondWith(fetch(req).then(r => { const copy = r.clone(); caches.open(VERSION).then(c => c.put(req, copy)); return r; })
      .catch(() => caches.match(req, { ignoreSearch: true }).then(r => r || caches.match('index.html') || caches.match('offline.html')).then(r => r || caches.match('offline.html'))));
    return;
  }
  if (url.origin === location.origin || CDN.test(req.url)) {   // stale-while-revalidate for app files + CDN libraries
    e.respondWith(caches.match(req, { ignoreSearch: true }).then(hit => {
      const net = fetch(req).then(r => { if (r && r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(req, copy)); } return r; }).catch(() => hit);
      return hit || net;
    }));
  }
});
self.addEventListener('message', e => { if (e.data === 'SKIP_WAITING') self.skipWaiting(); });
self.addEventListener('push', e => {   // FCM data/notification payloads
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (_) { d = { notification: { title: 'Ajay Academy', body: e.data && e.data.text() } }; }
  const n = d.notification || d.data || {};
  e.waitUntil(self.registration.showNotification(n.title || 'Ajay Academy', { body: n.body || '', icon: 'icon-192.png', badge: 'icon-192.png', data: d.data || {} }));
});
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(clients.matchAll({ type: 'window' }).then(l => l.length ? l[0].focus() : clients.openWindow('./index.html'))); });
