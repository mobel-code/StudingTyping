/* SocialType — офлайн-режим (PWA).
   При первом заходе сайт сохраняет себя целиком, дальше открывается из памяти даже без интернета
   и тихо обновляется в фоне, когда сеть есть. При смене ?v= в index.html меняй V здесь. */
const V = '31';
const CACHE = 'socialtype-v24';

/* без этого сайт не откроется — установка ждёт их */
const CORE = [
  './', 'index.html', 'manifest.webmanifest', 'favicon.ico', 'icon.svg', 'apple-touch-icon.png',
  'img/icon-192.png', 'img/icon-512.png',
  `css/style.css?v=${V}`,
  ...['data', 'engine', 'keyboard', 'test', 'chat', 'app'].map(f => `js/${f}.js?v=${V}`),
  'fonts/onest-cyrillic-wght-normal.woff2', 'fonts/onest-latin-wght-normal.woff2',
  'fonts/jetbrains-mono-cyrillic-wght-normal.woff2', 'fonts/jetbrains-mono-latin-wght-normal.woff2',
];

/* докачиваются в фоне: 3D-руки, звуки клавиш, модуль аккаунта */
const SOUNDS = { click22: 10, click21: 10, click20: 10, click19: 10, click18: 10, click4: 6, click17: 10, click23: 10,
  click24: 10, click25: 10, click26: 10, click15: 5, click5: 6, click1: 3, click3: 3, click2: 3, click6: 3, click7: 3,
  click14: 8, error1: 1, error2: 1, error3: 1, error4: 2 };
const EXTRA = [
  `js/hands3d.js?v=${V}`, 'models/hand.glb',
  'vendor/three/three.module.min.js', 'vendor/three/loaders/GLTFLoader.js',
  'vendor/three/utils/SkeletonUtils.js', 'vendor/three/utils/BufferGeometryUtils.js',
  `js/cloud.js?v=${V}`, 'vendor/firebase/firebase-app.js', 'vendor/firebase/firebase-auth.js',
  'vendor/firebase/firebase-firestore-lite.js',
  ...Object.entries(SOUNDS).flatMap(([d, n]) => Array.from({ length: n }, (_, i) => `sounds/mt/${d}/${i + 1}.wav`)),
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(async c => {
    await c.addAll(CORE);
    await Promise.allSettled(EXTRA.map(u => c.add(u)));   // что не скачалось — догрузится при использовании
  }));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

/* сначала из памяти (мгновенно и без сети), параллельно обновляем копию из сети */
self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return; // Firebase и другие сервера — напрямую
  const isPage = req.mode === 'navigate';
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = isPage
      ? (await c.match('index.html')) || (await c.match('./'))
      : (await c.match(req)) || (await c.match(req, { ignoreSearch: true }));
    const net = fetch(req).then(r => {
      if (r.ok && r.type === 'basic') c.put(isPage ? 'index.html' : req, r.clone());
      return r;
    });
    if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
    return net.catch(() => isPage ? c.match('index.html') : Response.error());
  }));
});
