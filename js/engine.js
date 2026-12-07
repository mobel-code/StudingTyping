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
  el: null, handler: null, composing: false,
  init() {
    const el = this.el = document.getElementById('cap');
    el.value = SENT;
    el.addEventListener('compositionstart', () => { this.composing = true; });
    el.addEventListener('compositionend', () => { this.composing = false; this.flush(); });
    el.addEventListener('input', e => {
      if (this.composing || e.isComposing) return;
      if (e.inputType && e.inputType.startsWith('delete')) {
        const n = e.inputType === 'deleteWordBackward' ? 'word' : 1;
        this.reset(); this.emit({ type: 'back', n }); return;
      }
      if (e.inputType === 'insertLineBreak' || e.inputType === 'insertParagraph') { this.reset(); this.emit({ type: 'enter' }); return; }
      // обычный ввод: берём ровно то, что напечатано, а не всё содержимое поля
      if (e.inputType === 'insertText' && e.data != null) { this.reset(); for (const ch of e.data) this.emit({ type: 'char', ch }); return; }
      this.flush();
    });
    el.addEventListener('keydown', e => {
      Sound.init();
      if (e.key === 'Tab') { e.preventDefault(); this.tabAt = performance.now(); this.emit({ type: 'tab' }); return; }
      if (e.key === 'Escape') { e.preventDefault(); this.emit({ type: 'escape' }); }
      if (e.key === 'Enter' && !this.composing) {
        e.preventDefault();
        // Tab, затем Enter — начать заново в любом режиме
        if (performance.now() - (this.tabAt || 0) < 1500) { this.tabAt = 0; if (this.onRestart) this.onRestart(); return; }
        this.emit({ type: 'enter' });
      }
      if (e.key.length === 1 || e.key === 'Shift' || e.key === 'Backspace') this.emit({ type: 'key', key: e.key, code: e.code });
    });
    el.addEventListener('blur', () => document.body.classList.add('blurred'));
    el.addEventListener('focus', () => document.body.classList.remove('blurred'));
    // курсор в поле всегда в конце — иначе символ может «вклеиться» в начало
    ['focus', 'mouseup'].forEach(t => el.addEventListener(t, () => this.reset()));
  },
  flush() {
    const v = this.el.value;
    const k = v.indexOf(SENT);
    const added = (k >= 0 ? v.slice(0, k) + v.slice(k + SENT.length) : v).replace(/\u200b/g, '');
    this.reset();
    for (const ch of added) this.emit(ch === '\n' ? { type: 'enter' } : { type: 'char', ch });
  },
  reset() { this.el.value = SENT; try { this.el.setSelectionRange(SENT.length, SENT.length); } catch (e) { /* ignore */ } },
  emit(ev) { if (this.handler) this.handler(ev); },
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

/* ---------- Звук: 20 вариантов нажатия и 20 вариантов ошибки (Web Audio + запись щелчков) ---------- */
/* Кирпичики: n — шум с фильтром, t — тон с глиссандо, rec — записанный щелчок */
const SND_OK = [
  ['Механика (запись)', [['rec', 1, 1]]],
  ['Механика глухая', [['rec', .78, 1, 1800]]],
  ['Механика звонкая', [['rec', 1.3, .9]]],
  ['Blue — щелчок', [['n', 'highpass', 4200, 1, .025, .9], ['t', 'triangle', 220, 90, .04, .25]]],
  ['Brown — мягкий', [['n', 'bandpass', 2200, 1.2, .035, .7], ['t', 'triangle', 170, 70, .05, .3]]],
  ['Red — линейный', [['n', 'lowpass', 2600, .7, .03, .45], ['t', 'sine', 150, 60, .06, .45]]],
  ['Topre — «ток»', [['t', 'sine', 95, 55, .08, .7], ['n', 'bandpass', 650, 2, .04, .5]]],
  ['Печатная машинка', [['n', 'bandpass', 2600, 1.5, .05, 1], ['t', 'sine', 2100, 2000, .12, .12]]],
  ['Ноутбук', [['n', 'highpass', 5800, .8, .018, .45]]],
  ['Пузырёк', [['t', 'sine', 420, 920, .07, .45]]],
  ['Поп', [['t', 'sine', 650, 180, .05, .55]]],
  ['Тик', [['t', 'square', 2100, 2100, .012, .18]]],
  ['Дерево', [['t', 'triangle', 310, 240, .06, .5], ['n', 'bandpass', 900, 3, .03, .35]]],
  ['Капля', [['t', 'sine', 1250, 380, .06, .4]]],
  ['Щипок', [['t', 'sawtooth', 440, 430, .09, .18, 1400]]],
  ['Бип', [['t', 'sine', 880, 880, .05, .25]]],
  ['Двойной клак', [['n', 'bandpass', 3000, 1, .015, .7], ['n', 'bandpass', 2200, 1, .02, .6, .012]]],
  ['Аркада', [['t', 'square', 660, 990, .04, .14]]],
  ['Тихое касание', [['n', 'lowpass', 1100, .7, .03, .6]]],
  ['Стекло', [['t', 'sine', 1760, 1760, .14, .14], ['t', 'sine', 2640, 2640, .1, .08]]],
];
const SND_BAD = [
  ['Двойной зуммер', [['t', 'square', 210, 210, .08, .09], ['t', 'square', 150, 150, .09, .09, 0, .07]]],
  ['Низкий гул', [['t', 'square', 120, 110, .12, .1]]],
  ['Глухой удар', [['t', 'sine', 90, 40, .12, .7], ['n', 'lowpass', 400, .7, .06, .5]]],
  ['Бип вниз', [['t', 'sine', 700, 300, .14, .3]]],
  ['Ретро-ошибка', [['t', 'square', 220, 110, .14, .12]]],
  ['Треск', [['n', 'bandpass', 1200, .6, .09, .8]]],
  ['Волна', [['t', 'triangle', 300, 150, .1, .4], ['t', 'triangle', 300, 450, .1, .25, 0, .05]]],
  ['Тревога', [['t', 'square', 880, 880, .06, .08], ['t', 'square', 660, 660, .06, .08, 0, .07]]],
  ['Бас', [['t', 'sine', 110, 110, .16, .6]]],
  ['Пила', [['t', 'sawtooth', 160, 140, .12, .12, 900]]],
  ['Бууп', [['t', 'sine', 260, 180, .16, .45]]],
  ['Клик + зуммер', [['rec', .9, .8], ['t', 'square', 180, 180, .07, .08, 0, .02]]],
  ['Помеха', [['n', 'highpass', 2500, .5, .07, .5], ['n', 'lowpass', 600, .5, .07, .4]]],
  ['Барабан', [['t', 'sine', 140, 50, .18, .8], ['n', 'bandpass', 1800, 1, .04, .3]]],
  ['Треугольник вниз', [['t', 'triangle', 500, 160, .12, .5]]],
  ['Трель', [['t', 'square', 400, 400, .04, .07], ['t', 'square', 340, 340, .04, .07, 0, .045], ['t', 'square', 400, 400, .04, .07, 0, .09]]],
  ['Гудок', [['t', 'sawtooth', 233, 233, .14, .1, 1200], ['t', 'sawtooth', 247, 247, .14, .08, 1200]]],
  ['Минорный аккорд', [['t', 'triangle', 220, 220, .16, .2], ['t', 'triangle', 261, 261, .16, .16], ['t', 'triangle', 330, 330, .16, .14]]],
  ['Резкий щелчок', [['n', 'highpass', 6000, 1, .03, 1], ['t', 'square', 300, 100, .05, .1]]],
  ['Тихий сигнал', [['t', 'sine', 330, 250, .1, .2]]],
];
const Sound = {
  ctx: null, noise: null, clicks: null,
  init() {
    if (this.ctx) return this.ctx;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    try { this.ctx = new AC(); } catch (e) { return null; }
    const len = this.ctx.sampleRate * 0.2, buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
    // настоящие щелчки клавиатуры: 6 клипов по 0,1 c в одном файле
    fetch('sounds/clicks.wav').then(r => r.arrayBuffer()).then(b => this.ctx.decodeAudioData(b)).then(b => { this.clicks = b; }).catch(() => {});
    return this.ctx;
  },
  on() { return Store.data.sound !== false; },
  /* kind: 'ok' | 'space' | 'back' | 'bad'; variant — номер для предпрослушивания в настройках */
  play(kind, variant) {
    if (!this.on() && variant == null) return;
    const c = this.init(); if (!c) return;
    if (c.state === 'suspended') c.resume();
    const D = Store.data, bad = kind === 'bad';
    const list = bad ? SND_BAD : SND_OK, idx = variant ?? (bad ? D.sndBad : D.sndOk) ?? 0;
    const spec = (list[idx] || list[0])[1];
    const out = c.createGain();
    out.gain.value = (D.vol ?? .7) * (kind === 'back' ? .5 : 1); out.connect(c.destination);
    const pitch = (kind === 'space' ? .82 : 1) * (bad ? 1 : .96 + Math.random() * .08);
    const t0 = c.currentTime + .002;
    for (const p of spec) {
      if (p[0] === 'rec') {
        if (!this.clicks) { this.part(['n', 'bandpass', 3400, 1.2, .03, .8], out, t0, pitch); this.part(['t', 'triangle', 180, 60, .05, .3], out, t0, pitch); continue; }
        const src = c.createBufferSource(), g = c.createGain(); let node = src;
        src.buffer = this.clicks; src.playbackRate.value = p[1] * pitch; g.gain.value = p[2];
        if (p[3]) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = p[3]; src.connect(f); node = f; }
        node.connect(g).connect(out); src.start(t0, rnd(6) * .1, .06);
      } else this.part(p, out, t0, pitch);
    }
  },
  part(p, out, t0, pitch) {
    const c = this.ctx, g = c.createGain();
    if (p[0] === 'n') {
      const [, type, freq, q, dur, vol, delay = 0] = p, t = t0 + delay;
      const src = c.createBufferSource(), f = c.createBiquadFilter();
      src.buffer = this.noise; src.playbackRate.value = pitch;
      f.type = type; f.frequency.value = freq * pitch; f.Q.value = q;
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
      src.connect(f).connect(g).connect(out); src.start(t, Math.random() * .1, dur + .02);
    } else {
      const [, type, f0, f1, dur, vol, lp = 0, delay = 0] = p, t = t0 + delay;
      const o = c.createOscillator(); let node = o;
      o.type = type; o.frequency.setValueAtTime(f0 * pitch, t);
      if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1 * pitch, t + dur);
      if (lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; o.connect(f); node = f; }
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .004); g.gain.exponentialRampToValueAtTime(.001, t + dur);
      node.connect(g).connect(out); o.start(t); o.stop(t + dur + .02);
    }
  },
};
