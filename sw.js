/* SocialType — офлайн-кэш для установки на телефон (PWA) */
const CACHE = 'socialtype-v13';
const FILES = ['./', 'index.html', 'css/style.css', 'js/data.js', 'js/engine.js', 'js/keyboard.js', 'js/test.js', 'js/chat.js', 'js/app.js', 'js/hands3d.js', 'vendor/three/three.module.min.js', 'vendor/three/loaders/GLTFLoader.js', 'vendor/three/utils/SkeletonUtils.js', 'vendor/three/utils/BufferGeometryUtils.js', 'models/hand.glb', 'manifest.webmanifest', 'icon.svg'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; }).catch(() => caches.match(e.request)));
});
