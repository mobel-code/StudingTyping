/* SocialType — аккаунт и синхронизация прогресса (Firebase: вход через Google, Firestore).
   Модуль грузится только когда нужен: открыли настройки или уже входили раньше. */
import { initializeApp } from '../vendor/firebase/firebase-app.js';
import { initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, browserPopupRedirectResolver,
  GoogleAuthProvider, signInWithPopup, signInWithCredential, signOut, onAuthStateChanged } from '../vendor/firebase/firebase-auth.js';
import { getFirestore, doc, getDoc, setDoc } from '../vendor/firebase/firebase-firestore-lite.js';

/* настройки веб-приложения Firebase — не секрет, доступ к данным ограничивают правила Firestore */
const CONFIG = {
  apiKey: 'AIzaSyCWnCSjn0P6_ZhotCT3zi7leSk2XpUv25g',
  authDomain: 'socialtype-77c54.firebaseapp.com',
  projectId: 'socialtype-77c54',
  storageBucket: 'socialtype-77c54.firebasestorage.app',
  messagingSenderId: '937125597064',
  appId: '1:937125597064:web:7f9642ec991f9f18edf43d',
};

const app = initializeApp(CONFIG);
/* в приложении для Android окно входа не нужно: вход делает сам Android, сюда приходит готовый ключ (idToken) */
const IN_APP = !!window.Capacitor;
export const GOOGLE_WEB_CLIENT_ID = '937125597064-bialj58k3jpusu117nrcmo9cdao8duks.apps.googleusercontent.com';
const auth = initializeAuth(app, IN_APP
  ? { persistence: [indexedDBLocalPersistence, browserLocalPersistence] }
  : { persistence: [indexedDBLocalPersistence, browserLocalPersistence], popupRedirectResolver: browserPopupRedirectResolver });
const db = getFirestore(app);

/* На компьютере Firebase загружает служебный скрипт Google (apis.google.com) только в момент нажатия «Войти».
   При медленном интернете это 10–20 секунд, а браузер разрешает открыть окно лишь сразу после нажатия —
   и окно входа не появляется. Поэтому готовим всё заранее, пока открыты настройки. */
let warm = null;
export function prepareSignIn() {
  if (IN_APP) return Promise.resolve(true);
  if (!warm) {
    const init = Promise.resolve(auth._popupRedirectResolver && auth._popupRedirectResolver._initialize(auth));
    const limit = new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 40000));
    warm = Promise.race([init, limit]).then(() => true, () => { warm = null; return false; });
  }
  return warm;
}

/* прогресс сливаем (ничего не теряется), настройки берём с устройства, где их меняли позже */
const PROGRESS = ['lessons', 'history', 'keys', 'xp', 'streak', 'best', 'chatBest'];
const dayNum = d => { const [y, m, dd] = String(d || '').split('-').map(Number); return y ? y * 400 + m * 32 + dd : 0; };
const strip = d => { const c = { ...d }; PROGRESS.forEach(k => delete c[k]); return c; };
export function merge(a, b) {
  // прогресс сбросили на одном устройстве — старый прогресс с другого не возвращаем
  if ((a.resetAt || 0) > (b.updatedAt || 0)) b = strip(b);
  if ((b.resetAt || 0) > (a.updatedAt || 0)) a = strip(a);
  let out = (b.updatedAt || 0) > (a.updatedAt || 0) ? { ...a, ...b } : { ...b, ...a };
  const L = { ...(b.lessons || {}) };
  Object.entries(a.lessons || {}).forEach(([k, v]) => {
    const w = L[k];
    if (!w || v.stars > w.stars || (v.stars === w.stars && v.wpm > w.wpm)) L[k] = v;
  });
  out.lessons = L;
  const seen = new Set(), H = [];
  [...(a.history || []), ...(b.history || [])].sort((x, y) => x.t - y.t).forEach(h => {
    const id = `${h.t}|${h.mode}|${h.wpm}`; if (!seen.has(id)) { seen.add(id); H.push(h); }
  });
  out.history = H.slice(-300);
  const K = { ...(b.keys || {}) };
  Object.entries(a.keys || {}).forEach(([c, v]) => { const w = K[c] || [0, 0]; K[c] = v[0] >= w[0] ? v : w; });
  out.keys = K;
  out.xp = Math.max(a.xp || 0, b.xp || 0);
  out.best = Math.max(a.best || 0, b.best || 0);
  const sa = a.streak || {}, sb = b.streak || {};
  out.streak = dayNum(sa.day) !== dayNum(sb.day) ? (dayNum(sa.day) > dayNum(sb.day) ? sa : sb) : ((sa.count || 0) >= (sb.count || 0) ? sa : sb);
  const CB = { ...(b.chatBest || {}) };
  Object.entries(a.chatBest || {}).forEach(([k, v]) => { CB[k] = Math.max(v, CB[k] || 0); });
  if (a.chatBest || b.chatBest) out.chatBest = CB;
  out.updatedAt = Math.max(a.updatedAt || 0, b.updatedAt || 0);
  out.resetAt = Math.max(a.resetAt || 0, b.resetAt || 0);
  return out;
}

let ctx = null, pushT = 0;
const ref = () => doc(db, 'users', auth.currentUser.uid);

async function pull() {
  ctx.set({ sync: 'sync' });
  const snap = await getDoc(ref());
  const remote = snap.exists() ? JSON.parse(snap.data().data || '{}') : null;
  if (remote) {
    const before = JSON.stringify(Store.data);
    Object.assign(Store.data, merge(Store.data, remote));
    if (JSON.stringify(Store.data) !== before) ctx.applied();
  }
  await push();
}
async function push() {
  if (!auth.currentUser) return;
  ctx.set({ sync: 'sync' });
  const u = auth.currentUser;
  await setDoc(ref(), { data: JSON.stringify(Store.data), updatedAt: Date.now(), name: u.displayName || '', v: 1 });
  ctx.set({ sync: 'ok', syncedAt: Date.now() });
}
const fail = e => { console.warn('cloud', e); ctx.set({ sync: 'error', error: e.code || e.message }); };

export function start(c) {
  ctx = c;
  onAuthStateChanged(auth, u => {
    ctx.set({ ready: true, user: u ? { uid: u.uid, name: u.displayName || '', email: u.email || '', photo: u.photoURL || '' } : null });
    if (u) pull().catch(fail);
  });
}
export function queue() {
  if (!auth.currentUser) return;
  clearTimeout(pushT); pushT = setTimeout(() => push().catch(fail), 2500);
}
export function flush() { if (auth.currentUser) { clearTimeout(pushT); push().catch(fail); } }
export async function signInGoogle() {
  const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' });
  await signInWithPopup(auth, p);
}
/* Android: Google уже подтвердил аккаунт, отдаём его ключ в Firebase */
export async function signInWithGoogleToken(idToken) {
  await signInWithCredential(auth, GoogleAuthProvider.credential(idToken));
}
export async function logout() { clearTimeout(pushT); await signOut(auth); }
