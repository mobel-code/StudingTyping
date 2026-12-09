/* SocialType — ввод с клавиатуры (ПК и телефон), подсчёт скорости, генератор уроков, хранилище */
'use strict';

/* ---------- Хранилище прогресса ---------- */
const Store = {
  key: 'socialtype-v1',
  data: null,
  load() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(this.key)); } catch (e) { /* нет доступа */ }
    this.data = Object.assign({
      layout: 'ru', hands: true, keyboard: true, skin: 'messenger',
      lessons: {}, history: [], keys: {}, xp: 0, streak: { day: '', count: 0 }, best: 0,
    }, d || {});
    if (this.data.sndVer !== 2) { this.data.sndOk = 0; this.data.sndBad = 0; this.data.sndVer = 2; } // новые звуки (Monkeytype)
    const h = this.data.history = (this.data.history || []).filter(x => x.wpm <= this.MAX_WPM);
    if (!(this.data.best <= this.MAX_WPM)) this.data.best = Math.max(0, ...h.filter(x => x.acc >= 85).map(x => x.wpm));
    return this.data;
  },
  save() { try { localStorage.setItem(this.key, JSON.stringify(this.data)); } catch (e) { /* ignore */ } },
  today() { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; },
  touchStreak() {
    const s = this.data.streak, t = this.today();
    if (s.day === t) return;
    const y = new Date(); y.setDate(y.getDate() - 1);
    const yd = `${y.getFullYear()}-${y.getMonth() + 1}-${y.getDate()}`;
    s.count = s.day === yd ? s.count + 1 : 1; s.day = t;
  },
  /* защита от вставки текста и автоподстановки: такие результаты не засчитываем */
  MAX_WPM: 250,
  plausible(wpm) { return isFinite(wpm) && wpm <= this.MAX_WPM; },
  record(mode, wpm, acc, extra = {}) {
    if (!this.plausible(wpm)) return false;
    this.touchStreak();
    this.data.history.push({ t: Date.now(), mode, wpm: Math.round(wpm), acc: Math.round(acc), layout: this.data.layout, ...extra });
    if (this.data.history.length > 300) this.data.history.shift();
    if (wpm > this.data.best && acc >= 85) this.data.best = Math.round(wpm);
    this.save();
    return true;
  },
  keyStat(ch, ok) {
    const k = this.data.keys[ch] || (this.data.keys[ch] = [0, 0]);
    k[0]++; if (!ok) k[1]++;
  },
  addXp(n) { this.data.xp += Math.max(0, Math.round(n)); this.save(); },
};

/* ---------- Захват ввода ----------
   Невидимое поле, которое всегда в фокусе. Работает и с физической клавиатурой,
   и с экранной клавиатурой телефона (там keydown часто не даёт символ). */
/* «Затравка» поля — невидимые символы (не пробелы: macOS превращает два пробела в «. ») */
const SENT = '\u200b\u200b';
const Input = {
  el: null, handler: null, composing: false, last: SENT,
  init() {
    const el = this.el = document.getElementById('cap');
    this.reset();
    /* Экранные клавиатуры (Gboard, Samsung, SwiftKey) печатают через «композицию»:
       слово собирается до пробела, а input-события приходят на каждую букву.
       Поэтому сравниваем текущее значение поля с прошлым и выдаём разницу сразу,
       не дожидаясь конца слова. */
    el.addEventListener('compositionstart', () => { this.composing = true; });
    el.addEventListener('compositionend', () => { this.composing = false; this.diff(); this.tidy(); });
    el.addEventListener('input', e => {
      Sound.init();
      const it = e.inputType || '';
      if (!this.composing && !e.isComposing) {
        if (it === 'deleteWordBackward' || it === 'deleteSoftLineBackward') { this.reset(); this.emit({ type: 'back', n: 'word' }); return; }
        if (it === 'insertLineBreak' || it === 'insertParagraph') { this.reset(); this.emit({ type: 'enter' }); return; }
      }
      this.diff();
      if (!this.composing && !e.isComposing) this.tidy();
    });
    el.addEventListener('keydown', e => {
      Sound.init();
      if (e.key === 'Tab') { e.preventDefault(); this.tabAt = performance.now(); this.emit({ type: 'tab' }); return; }
      if (e.key === 'Escape') { e.preventDefault(); this.emit({ type: 'escape' }); }
      if (e.key === 'Enter' && !this.composing && !e.isComposing) {
        e.preventDefault();
        // Tab, затем Enter — начать заново в любом режиме
        if (performance.now() - (this.tabAt || 0) < 1500) { this.tabAt = 0; if (this.onRestart) this.onRestart(); return; }
        this.emit({ type: 'enter' });
      }
      if (e.key && (e.key.length === 1 || e.key === 'Shift' || e.key === 'Backspace')) this.emit({ type: 'key', key: e.key, code: e.code });
    });
    el.addEventListener('blur', () => document.body.classList.add('blurred'));
    el.addEventListener('focus', () => document.body.classList.remove('blurred'));
    // курсор в поле всегда в конце — иначе символ может «вклеиться» в начало
    ['focus', 'mouseup'].forEach(t => el.addEventListener(t, () => { if (!this.composing) this.reset(); }));
  },
  /* разница между прошлым и текущим значением поля → стирания и новые символы */
  diff() {
    const was = this.last, v = this.el.value;
    let p = 0;
    while (p < was.length && p < v.length && was[p] === v[p]) p++;
    const removed = was.length - p, added = v.slice(p).replace(/\u200b/g, '');
    this.last = v;
    for (let i = 0; i < removed; i++) this.emit({ type: 'back', n: 1 });
    for (const ch of added) this.emit(ch === '\n' ? { type: 'enter' } : { type: 'char', ch });
  },
  flush() { this.diff(); this.reset(); },
  /* Поле НЕ очищаем после каждой буквы: любое программное изменение значения
     заставляет клавиатуру телефона перезапускаться (подсказки, автозамена) — отсюда
     подвисания. Чистим редко: когда текста накопилось много или стёрли «затравку». */
  tidy() { const v = this.el.value; if (v.length > 120 || !v.startsWith(SENT)) this.reset(); },
  reset() {
    this.el.value = SENT; this.last = SENT;
    try { this.el.setSelectionRange(SENT.length, SENT.length); } catch (e) { /* ignore */ }
  },
  emit(ev) { if (ev.type === 'char' && this.onChar) this.onChar(ev.ch); if (this.handler) this.handler(ev); },
  on(fn) { this.handler = fn; this.focus(); },
  focus() {
    if (!this.el) return;
    this.el.focus({ preventScroll: true });
    // на телефоне фокус без касания не ставится — тогда показываем «Нажми сюда»
    document.body.classList.toggle('blurred', document.activeElement !== this.el);
  },
};

/* ---------- Печать по образцу (уроки и чат) ---------- */
class Typer {
  constructor(text) {
    this.text = [...text]; this.pos = 0; this.marks = [];
    this.strokes = 0; this.errors = 0; this.start = 0; this.end = 0; this.missed = {};
  }
  get done() { return this.pos >= this.text.length; }
  get expected() { return this.text[this.pos]; }
  type(ch) {
    if (this.done) return null;
    if (!this.start) this.start = performance.now();
    const exp = this.text[this.pos], ok = ch === exp;
    this.strokes++;
    if (!ok) { this.errors++; this.missed[exp] = (this.missed[exp] || 0) + 1; }
    Store.keyStat(exp.toLowerCase(), ok);
    Sound.play(ok ? (ch === ' ' ? 'space' : 'ok') : 'bad');
    this.marks[this.pos++] = ok;
    if (this.done) this.end = performance.now();
    return ok;
  }
  back() { if (this.pos > 0) { Sound.play('back'); this.pos--; this.marks.length = this.pos; this.end = 0; } }
  get correct() { return this.marks.filter(Boolean).length; }
  get clean() { return this.done && this.marks.every(Boolean); }
  get ms() { return this.start ? (this.end || performance.now()) - this.start : 0; }
  get wpm() { const m = this.ms / 60000; return m > 0.002 ? this.correct / 5 / m : 0; }
  get acc() { return this.strokes ? (this.strokes - this.errors) / this.strokes * 100 : 100; }
}

/* ---------- Генератор уроков ---------- */
const rnd = n => Math.floor(Math.random() * n);
const pick = a => a[rnd(a.length)];
const shuffle = a => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = rnd(i + 1); [b[i], b[j]] = [b[j], b[i]]; } return b; };
const isLetter = c => /\p{L}/u.test(c);

function lessonTitle(lesson, layout) {
  if (lesson.title) return lesson.title;
  const ch = [...lesson.keys].map(id => keyChar(layout, id).toUpperCase());
  return 'Клавиши ' + ch.join(' ');
}

function learnedIds(lesson) {
  const ids = new Set();
  for (const l of ALL_LESSONS) {
    if (l.kind === 'keys') [...l.keys].forEach(k => ids.add(k));
    if (l.id === lesson.id) break;
  }
  return ids;
}

function buildLesson(lesson, layout) {
  const words = WORDS[layout], sents = SENTENCES[layout];
  const toCh = id => keyChar(layout, id);
  const fresh = [...lesson.keys].map(toCh);
  const learned = [...learnedIds(lesson)].map(toCh);
  const set = new Set(learned);
  const fits = w => [...w].every(c => set.has(c));
  const real = words.filter(fits);
  const pseudo = (pool, need) => {
    const len = 2 + rnd(4); let w = '';
    for (let i = 0; i < len; i++) w += pick(pool);
    if (need && ![...w].some(c => need.includes(c))) w = w.slice(0, -1) + pick(need);
    return w;
  };
  const wordsWith = (n, need) => {
    const good = real.filter(w => !need || [...w].some(c => need.includes(c)));
    const out = [];
    for (let i = 0; i < n; i++) out.push(good.length >= 5 && Math.random() < 0.75 ? pick(good) : pseudo(learned.filter(isLetter).length > 3 ? learned.filter(isLetter) : learned, need));
    return out.join(' ');
  };
  const commonWords = n => Array.from({ length: n }, () => pick(words.slice(0, 160))).join(' ');
  let screens = [];
  switch (lesson.kind) {
    case 'keys': {
      const pair = fresh.length > 2 ? fresh.slice(0, 2) : fresh;
      screens.push(Array.from({ length: 8 }, (_, i) => {
        const a = pair[i % pair.length], b = pair[(i + 1) % pair.length];
        return pick([a + a + a, a + b + a, b + a + b, a + a + b, a + b + b]);
      }).join(' '));
      if (fresh.length > 2) screens.push(Array.from({ length: 9 }, () => pick(fresh) + pick(fresh) + pick(fresh)).join(' '));
      screens.push(Array.from({ length: 9 }, () => pseudo(learned.slice(-6).concat(fresh), fresh)).join(' '));
      screens.push(wordsWith(9, fresh));
      screens.push(wordsWith(10, null));
      break;
    }
    case 'review':
      for (let i = 0; i < 4; i++) screens.push(wordsWith(10, null));
      break;
    case 'caps':
      screens.push(shuffle(words.filter(w => w.length > 2)).slice(0, 8).map(w => w[0].toUpperCase() + w.slice(1)).join(' '));
      screens.push(shuffle(words.filter(w => w.length > 2)).slice(0, 8).map((w, i) => i % 2 ? w.toUpperCase().slice(0, 3) : w[0].toUpperCase() + w.slice(1)).join(' '));
      screens.push(...shuffle(sents).slice(0, 2));
      break;
    case 'sentences':
      screens = shuffle(sents).slice(0, lesson.target ? 4 : 3);
      break;
    case 'numbers': {
      const d = '1234567890';
      screens.push(Array.from({ length: 8 }, () => Array.from({ length: 3 }, () => d[rnd(10)]).join('')).join(' '));
      screens.push(Array.from({ length: 6 }, () => `${1 + rnd(99)} ${pick(words.slice(20, 160))}`).join(' '));
      screens.push(Array.from({ length: 5 }, () => `${10 + rnd(19)}.${String(1 + rnd(12)).padStart(2, '0')}.${2000 + rnd(27)}`).join(' '));
      break;
    }
    case 'symbols': {
      const marks = layout === 'ru' ? [',', '.', '!', '?', ':', ';', '-'] : [',', '.', '!', '?', ':', ';', '-', "'"];
      for (let i = 0; i < 2; i++) screens.push(Array.from({ length: 8 }, () => pick(words.slice(0, 160)) + (Math.random() < 0.6 ? pick(marks) : '')).join(' '));
      screens.push(...shuffle(sents).slice(0, 2));
      break;
    }
    case 'words':
      for (let i = 0; i < 4; i++) screens.push(commonWords(lesson.target ? 9 : 10));
      break;
  }
  return { title: lessonTitle(lesson, layout), fresh, screens };
}

/* Звёзды за урок */
function starsFor(lesson, wpm, acc) {
  if (acc < 85) return 0;
  if (lesson.target && wpm < lesson.target) return 0;
  const goal = lesson.target || 12;
  let s = 1;
  if (acc >= 93 && wpm >= goal) s = 2;
  if (acc >= 97 && wpm >= goal * 1.3) s = 3;
  return s;
}

/* ---------- Звук: записи настоящих клавиатур из Monkeytype (GPL-3.0, sounds/mt) ---------- */
/* [название, папка в sounds/mt, сколько вариантов] — каждое нажатие берёт случайный вариант */
const SND_OK = [
  ['Cherry MX Brown (PBT)', 'click22', 10],
  ['Cherry MX Blue (PBT)', 'click21', 10],
  ['Cherry MX Blue (ABS)', 'click20', 10],
  ['Cherry MX Black (PBT)', 'click19', 10],
  ['Cherry MX Black (ABS)', 'click18', 10],
  ['NK Creams', 'click4', 6],
  ['Akko Lavenders', 'click17', 10],
  ['Kailh Box White', 'click23', 10],
  ['Razer Green', 'click24', 10],
  ['Tealios V2', 'click25', 10],
  ['Trust GXT', 'click26', 10],
  ['Резиновые клавиши', 'click15', 5],
  ['Печатная машинка', 'click5', 6],
  ['Клик', 'click1', 3],
  ['Поп', 'click3', 3],
  ['Бип', 'click2', 3],
  ['osu!', 'click6', 3],
  ['Хитмаркер', 'click7', 3],
  ['Удар', 'click14', 8],
];
const SND_BAD = [
  ['Урон', 'error1', 1],
  ['Треугольник', 'error2', 1],
  ['Квадрат', 'error3', 1],
  ['Промах', 'error4', 2],
];
const Sound = {
  ctx: null, sets: {},
  init() {
    if (this.ctx) return this.ctx;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    try { this.ctx = new AC(); } catch (e) { return null; }
    // заранее грузим выбранные звуки, чтобы первое нажатие уже щёлкало
    this.load(this.pick('ok')); this.load(this.pick('bad'));
    return this.ctx;
  },
  on() { return Store.data.sound !== false; },
  pick(kind, variant) {
    const bad = kind === 'bad', list = bad ? SND_BAD : SND_OK, D = Store.data;
    return list[variant ?? (bad ? D.sndBad : D.sndOk) ?? 0] || list[0];
  },
  /* Загружает все варианты набора; пока грузится — возвращает промис */
  load([, dir, n]) {
    if (this.sets[dir]) return this.sets[dir];
    const p = Promise.all(Array.from({ length: n }, (_, i) => fetch(`sounds/mt/${dir}/${i + 1}.wav`)
      .then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
      .then(b => new Promise((ok, no) => this.ctx.decodeAudioData(b, ok, no)))));
    this.sets[dir] = p;
    p.then(bufs => { this.sets[dir] = bufs; }, () => { delete this.sets[dir]; });
    return p;
  },
  /* kind: 'ok' | 'space' | 'back' | 'bad'; variant — номер для предпрослушивания в настройках */
  play(kind, variant) {
    if (!this.on() && variant == null) return;
    const c = this.init(); if (!c) return;
    if (c.state === 'suspended') c.resume();
    const set = this.pick(kind, variant), bufs = this.sets[set[1]];
    const go = list => {
      const src = c.createBufferSource(), g = c.createGain();
      src.buffer = list[rnd(list.length)];
      g.gain.value = (Store.data.vol ?? .7) * (kind === 'back' ? .6 : 1);
      src.connect(g).connect(c.destination); src.start();
    };
    if (Array.isArray(bufs)) go(bufs);
    else { const p = this.load(set); if (variant != null) p.then(go, () => {}); }
  },
};
