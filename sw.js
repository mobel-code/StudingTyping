/* SocialType — офлайн-кэш для установки на телефон (PWA) */
const CACHE = 'socialtype-v20';
/* при установке кэшируем только оболочку; 3D-руки, модель и звуки попадут в кэш при первом использовании */
const FILES = ['./', 'index.html', 'css/style.css', 'js/data.js', 'js/engine.js', 'js/keyboard.js', 'js/test.js', 'js/chat.js', 'js/app.js', 'manifest.webmanifest', 'icon.svg', 'favicon.ico', 'img/icon-192.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return; // Firebase и другие сервера — напрямую, без кэша
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request)));
});
