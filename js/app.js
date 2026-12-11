/* SocialType — маршруты, путь обучения, уроки, прогресс */
'use strict';

const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const view = () => $('#view');
let cleanup = [];
const onLeave = fn => cleanup.push(fn);

const S = Store.load();
const layout = () => S.layout;

/* ---------- Маршрутизация по #hash ---------- */
const ROUTES = { path: renderPath, test: renderTest, chat: renderChat, stats: renderStats, settings: renderSettings };
function leave() {
  cleanup.forEach(f => { try { f(); } catch (e) { /* ignore */ } }); cleanup = [];
  Input.handler = null;
}
function route() {
  leave();
  const h = location.hash.slice(1) || 'test';
  const name = h.startsWith('lesson-') ? 'path' : (ROUTES[h] ? h : 'test');
  document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('on', a.dataset.nav === name));
  const cur = $(`.tabbar a[data-nav="${name}"] span`); if (cur) $('#menuLbl').textContent = cur.textContent;
  setMenu(false);
  document.body.dataset.view = h.startsWith('lesson-') ? 'lesson' : name;
  if (h.startsWith('lesson-')) renderLesson(h.slice(7));
  else (ROUTES[h] || renderTest)();
  window.scrollTo(0, 0);
  if (typeof syncBars === 'function') syncBars();
}
addEventListener('hashchange', route);

/* Язык печати: выпадающий список RU / EN / UZ (как меню разделов) */
function syncLayoutSwitch() {
  document.querySelectorAll('[data-l]').forEach(b => { const on = b.dataset.l === S.layout; b.setAttribute('aria-checked', on); b.classList.toggle('on', on); });
  const l = $('#langLbl'); if (l) l.textContent = LANG_CODES[S.layout] || S.layout.toUpperCase();
}
function setLang(open) {
  const dd = $('#langDd'), btn = $('#langBtn'); if (!dd) return;
  dd.classList.toggle('open', open); btn.setAttribute('aria-expanded', open);
  if (open) setMenu(false);
}
document.addEventListener('click', e => {
  if (e.target.closest('#langBtn')) { setLang(!$('#langDd').classList.contains('open')); return; }
  const b = e.target.closest('[data-l]');
  if (b) { setLang(false); if (b.dataset.l !== S.layout) { S.layout = b.dataset.l; Store.save(); syncLayoutSwitch(); route(); } return; }
  if (!e.target.closest('#langDd')) setLang(false);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') setLang(false); });

/* Набрал не те буквы (кириллицу вместо латиницы или наоборот) — подсказать сменить язык клавиатуры */
let layToastT = 0;
Input.onChar = ch => {
  const ru = S.layout === 'ru';
  if (!(ru ? /[a-z]/i : /[а-яё]/i).test(ch)) return;
  let t = $('.lay-toast');
  if (!t) { t = document.createElement('div'); t.className = 'lay-toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.textContent = ru ? '🌐 Переключи клавиатуру на русский язык' : S.layout === 'uz' ? '🌐 Klaviaturani lotin yozuviga oʻtkazing' : '🌐 Switch your keyboard to English';
  const vv = window.visualViewport; t.style.top = `${(vv ? vv.offsetTop : 0) + ($('.top')?.offsetHeight || 60) + 10}px`;
  t.classList.add('show'); clearTimeout(layToastT); layToastT = setTimeout(() => t.classList.remove('show'), 2600);
};

/* Индикатор над текстом: на каком языке сейчас клавиатура компьютера и включён ли Caps Lock.
   Язык: в Chrome/Edge спрашиваем у браузера, какая буква сейчас на клавише Q (видно сразу, до печати);
   в остальных браузерах — по первой нажатой букве. Caps Lock — из событий клавиш и мыши. */
const KB_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="6" width="19" height="12" rx="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M6.5 10h1M10 10h1M13.5 10h1M17 10h.5M8 14h8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
const CAPS_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4 4.5 12H9v4h6v-4h4.5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M9 19.5h6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
const KB_SHORT = { ru: 'РУС', en: 'ENG', uz: 'UZ' };
const KbState = {
  script: '', caps: false,
  html() { setTimeout(() => this.probe()); return `<div class="kbs">${this.inner()}</div>`; },
  inner() {
    const want = S.layout;
    const have = this.script === 'cyr' ? 'ru' : this.script === 'lat' ? (want === 'ru' ? 'en' : want) : want;
    const bad = (have === 'ru') !== (want === 'ru');
    const state = !this.script ? '' : bad ? ' bad' : ' ok';
    return `<span class="kbs-chip kbs-lang${state}" title="${bad ? 'Переключи раскладку компьютера' : 'Язык клавиатуры'}: ${LAYOUTS[want].name}">${KB_ICON}<b>${KB_SHORT[have]}</b>${bad ? `<em>нужен ${KB_SHORT[want]}</em>` : ''}</span>`
      + `<span class="kbs-chip kbs-caps${this.caps ? ' on' : ''}" title="Caps Lock ${this.caps ? 'включён' : 'выключен'}">${CAPS_ICON}<span>Caps Lock</span></span>`;
  },
  update() { const h = this.inner(); document.querySelectorAll('.kbs').forEach(el => { if (el.innerHTML !== h) el.innerHTML = h; }); },
  read(e) {
    let changed = false;
    if (e.getModifierState) { const c = e.getModifierState('CapsLock'); if (c !== this.caps) { this.caps = c; changed = true; } }
    if (e.type === 'keydown' && e.key && e.key.length === 1) {
      const s = scriptOf(e.key);
      if (s) { changed = this.setScript(s) || changed; this.check(e.code, s); }   // нажатая буква — главный источник правды
    }
    if (changed) this.update();
    if (e.type === 'keyup' || e.type === 'pointerdown') this.probe();   // раскладку могли переключить сочетанием клавиш
  },
  setScript(s) {
    if (!s || s === this.script) return false;
    this.script = s; return true;
  },
  /* Подсказка браузера о раскладке (Chrome, Edge, Opera). На некоторых Mac она врёт — всегда «латиница».
     Поэтому сверяем её с реально нажатой буквой: разошлись хоть раз — больше ей на этом компьютере не верим. */
  mapOk: (() => { try { return localStorage.getItem('socialtype-kbmap') !== 'bad'; } catch (e) { return true; } })(),
  seen: '',
  async layoutMap() {
    const kb = navigator.keyboard;
    if (!this.mapOk || !kb?.getLayoutMap || document.hidden) return null;
    try { return await kb.getLayoutMap(); } catch (e) { return null; }   // окно не в фокусе
  },
  async check(code, s) {
    const m = await this.layoutMap(), k = m && code && m.get(code);
    const ms = k && scriptOf(k);
    if (ms && ms !== s) { this.mapOk = false; try { localStorage.setItem('socialtype-kbmap', 'bad'); } catch (e) { /* ignore */ } }
  },
  async probe() {
    if (!document.querySelector('.kbs')) return;
    const m = await this.layoutMap(), s = m && scriptOf(m.get('KeyQ') || '');
    if (!s || !this.mapOk || s === this.seen) return;   // меняем плашку, только когда ответ браузера изменился
    this.seen = s;
    if (this.setScript(s)) this.update();
  },
};
const scriptOf = ch => /[а-яё]/i.test(ch) ? 'cyr' : /[a-z]/i.test(ch) ? 'lat' : '';
['keydown', 'keyup', 'pointerdown'].forEach(t => window.addEventListener(t, e => KbState.read(e), true));
['focus', 'visibilitychange'].forEach(t => window.addEventListener(t, () => KbState.probe()));
setInterval(() => KbState.probe(), 500);

/* Телефон: печатаем на своей клавиатуре приложения — системная не открывается */
const OWN_KB = isPhone();
if (OWN_KB) { document.documentElement.classList.add('own-kb'); document.getElementById('cap')?.setAttribute('inputmode', 'none'); }

/* Меню разделов на телефоне — выпадает из шапки */
function setMenu(open) {
  const top = $('.top'), btn = $('#menuBtn'); if (!top || !btn) return;
  top.classList.toggle('menu-open', open); btn.setAttribute('aria-expanded', open);
  if (open) setLang(false);
  let scrim = $('.menu-scrim');
  if (open && !scrim) { scrim = document.createElement('div'); scrim.className = 'menu-scrim'; scrim.onclick = () => setMenu(false); document.body.appendChild(scrim); }
  if (!open && scrim) scrim.remove();
  if (!open && document.activeElement === btn) Input.focus();
}
document.addEventListener('click', e => {
  if (e.target.closest('#menuBtn')) { setMenu(!$('.top').classList.contains('menu-open')); return; }
  if (e.target.closest('.tabbar a')) setMenu(false);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') setMenu(false); });

/* Звук печати: вкл/выкл */
function syncSound() { const b = $('#snd'); if (b) b.setAttribute('aria-pressed', S.sound !== false); }
document.addEventListener('click', e => {
  if (!e.target.closest('#snd')) return;
  S.sound = S.sound === false; Store.save(); syncSound();
  if (S.sound) Sound.play('ok');
  Input.focus();
});

/* Касание области печати — фокус на скрытое поле (на телефоне откроет клавиатуру).
   mousedown гасим, иначе браузер сразу снимает фокус с поля; сам фокус ставим
   в click — это «жест пользователя», без него iOS/Android не покажут клавиатуру. */
const inTypeArea = t => t.closest('[data-type-area]') && !t.closest('button, a, input, select, textarea, label');
document.addEventListener('mousedown', e => { if (inTypeArea(e.target) && document.activeElement === Input.el) e.preventDefault(); });
document.addEventListener('click', e => {
  if (!inTypeArea(e.target)) return;
  Input.focus();
  // поднять текст над экранной клавиатурой
  if (!OWN_KB && matchMedia('(pointer:coarse)').matches) setTimeout(() => e.target.closest('[data-type-area]').scrollIntoView({ block: 'start', behavior: 'smooth' }), 300);
});

function levelOf(xp) { let lvl = 1, need = 100, left = xp; while (left >= need) { left -= need; lvl++; need = Math.round(need * 1.25); } return { lvl, left, need }; }
const lessonKey = id => `${S.layout}:${id}`;
const lessonRes = id => S.lessons[lessonKey(id)];
function isOpen(idx) { return idx === 0 || !!lessonRes(ALL_LESSONS[idx - 1].id)?.stars; }
function nextLesson() { const i = ALL_LESSONS.findIndex(l => !lessonRes(l.id)?.stars); return ALL_LESSONS[i < 0 ? ALL_LESSONS.length - 1 : i]; }
const starsHtml = n => `<span class="stars" aria-label="${n} из 3 звёзд">${[1, 2, 3].map(i => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>`;

/* ---------- Путь обучения ---------- */
function renderPath() {
  const done = ALL_LESSONS.filter(l => lessonRes(l.id)?.stars).length;
  const nx = nextLesson(), lv = levelOf(S.xp);
  let idx = 0;
  view().innerHTML = `
  <section class="hero band">
    <div class="hero-text">
      <p class="kicker">Раскладка: ${LAYOUTS[S.layout].name}</p>
      <h1>Путь от первой клавиши до профи</h1>
      <p class="lead">Пять уровней — от <b>Beginner</b> до <b>Professional</b>. Подсказка рук показывает, каким пальцем жать, а чат-практика учит быстро отвечать в переписке.</p>
      <div class="hero-cta">
        <a class="btn primary" href="#lesson-${nx.id}">${done ? 'Продолжить' : 'Начать'}: ${esc(lessonTitle(nx, S.layout))}</a>
        <a class="btn ghost" href="#test">Проверить скорость</a>
      </div>
    </div>
    <div class="hero-stats">
      <div class="stat big"><b>${S.best || '—'}</b><span>лучшая скорость, WPM</span></div>
      <div class="stat"><b>${done}/${ALL_LESSONS.length}</b><span>уроков пройдено</span></div>
      <div class="stat"><b>${S.streak.count || 0}</b><span>дней подряд</span></div>
      <div class="stat"><b>ур. ${lv.lvl}</b><span>${lv.left}/${lv.need} XP</span><div class="meter"><i style="width:${lv.left / lv.need * 100}%"></i></div></div>
    </div>
  </section>
  <section class="path band">
    ${LEVELS.map((L, li) => {
      const ok = L.lessons.filter(l => lessonRes(l.id)?.stars).length;
      return `<div class="level lv${li}">
        <header class="level-head">
          <div><h2>${L.name} <span>· ${L.ru}</span></h2><p>${L.note}</p></div>
          <div class="level-prog"><b>${ok}/${L.lessons.length}</b><div class="meter"><i style="width:${ok / L.lessons.length * 100}%"></i></div></div>
        </header>
        <ol class="road">${L.lessons.map((l, j) => {
          const i = idx++, r = lessonRes(l.id), open = isOpen(i), cur = l.id === nx.id && !r?.stars;
          return `<li style="--x:${Math.round(Math.sin(j * 1.1) * 38)}%">
            <a class="node${r?.stars ? ' done' : ''}${cur ? ' cur' : ''}${open ? '' : ' locked'}" ${open ? `href="#lesson-${l.id}"` : 'aria-disabled="true"'}>
              <span class="dot">${open ? (r?.stars ? '✓' : i + 1) : '<svg viewBox="0 0 24 24"><path d="M7 10V8a5 5 0 0 1 10 0v2h1v10H6V10h1zm2 0h6V8a3 3 0 0 0-6 0v2z"/></svg>'}</span>
              <span class="node-t"><b>${esc(lessonTitle(l, S.layout))}</b>${r ? `${starsHtml(r.stars)} <small>${r.wpm} WPM · ${r.acc}%</small>` : `<small>${l.target ? `цель ${l.target} WPM` : open ? 'открыт' : 'закрыт'}</small>`}</span>
            </a></li>`;
        }).join('')}</ol>
      </div>`;
    }).join('')}
  </section>
  <section class="band modes">
    <a class="mode-card m-test" href="#test"><h3>Тест скорости</h3><p>15, 30 или 60 секунд — узнай свою скорость в словах в минуту.</p></a>
    <a class="mode-card m-chat" href="#chat"><h3>Чат-практика</h3><p>Как будто отвечаешь другу в мессенджере: текст ответа уже подсказан.</p></a>
  </section>`;
}

/* ---------- Пауза: мышь сдвинулась во время печати ---------- */
function pauseGuard(area, isRunning, onPause, onResume, compact) {
  let paused = false, moved = 0, lx = null, ly = null;
  const ov = document.createElement('div');
  ov.className = 'pause-veil' + (compact ? ' compact' : ''); ov.hidden = true;
  ov.innerHTML = '<div><b>Пауза</b><p>Мышь сдвинулась — таймер остановлен.</p><button class="btn primary">Продолжить</button><small>или нажми любую клавишу</small></div>';
  area.appendChild(ov);
  const resume = () => {
    if (!paused) return;
    paused = false; ov.hidden = true; area.classList.remove('paused'); moved = 0; lx = null; onResume(); Input.focus();
  };
  ov.querySelector('button').onclick = resume;
  const mm = e => {
    if (e.pointerType && e.pointerType !== 'mouse') return; // касания — не «мышь сдвинулась»
    if (lx != null) moved += Math.abs(e.clientX - lx) + Math.abs(e.clientY - ly);
    lx = e.clientX; ly = e.clientY;
    if (S.pauseOnMouse === false || paused || !isRunning()) { moved = 0; return; }
    if (moved > 60) { paused = true; moved = 0; ov.hidden = false; area.classList.add('paused'); onPause(); }
  };
  document.addEventListener('pointermove', mm);
  onLeave(() => document.removeEventListener('pointermove', mm));
  return { get paused() { return paused; }, resume, typed() { moved = 0; } };
}

/* ---------- Сброс прогресса: подтверждение с ожиданием 5 секунд ---------- */
function confirmReset() {
  const m = document.createElement('div');
  m.className = 'modal';
  m.innerHTML = `<div class="sheet reset-sheet" role="alertdialog" aria-modal="true" aria-labelledby="rtT">
    <h2 id="rtT">Сбросить весь прогресс?</h2>
    <p>Это удалит без возможности восстановления:</p>
    <ul class="reset-list">
      <li>все пройденные уроки и звёзды — путь начнётся с первого урока;</li>
      <li>рекорд скорости, историю тестов и график;</li>
      <li>уровень, XP и серию дней подряд;</li>
      <li>статистику ошибок по клавишам и рекорды в чатах.</li>
    </ul>
    <p class="muted">Тема, раскладка, звуки и другие настройки останутся.</p>
    <div class="sheet-cta"><button class="btn ghost" id="rtNo">Отмена</button><button class="btn danger" id="rtYes" disabled>Подтвердить (5)</button></div></div>`;
  document.body.appendChild(m);
  const yes = m.querySelector('#rtYes');
  let left = 5;
  const tm = setInterval(() => {
    left--;
    if (left > 0) yes.textContent = `Подтвердить (${left})`;
    else { clearInterval(tm); yes.disabled = false; yes.textContent = 'Подтвердить сброс'; }
  }, 1000);
  const close = () => { clearInterval(tm); m.remove(); document.removeEventListener('keydown', esc); Input.focus(); };
  const esc = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', esc);
  onLeave(close);
  m.querySelector('#rtNo').onclick = close;
  m.addEventListener('click', e => { if (e.target === m) close(); });
  m.querySelector('#rtNo').focus();
  yes.onclick = () => {
    const keep = {};
    ['theme', 'layout', 'sound', 'vol', 'sndOk', 'sndBad', 'sndVer', 'keyboard', 'hands', 'pauseOnMouse', 'chatCfg', 'colors', 'keyColors'].forEach(k => { if (k in S) keep[k] = S[k]; });
    keep.resetAt = Date.now();
    try { localStorage.removeItem(Store.key); } catch (e) { /* ignore */ }
    Object.keys(S).forEach(k => delete S[k]);
    Object.assign(S, Store.load(), keep); Store.data = S; Store.save();
    Cloud.flush();
    close(); route();
  };
}

/* ---------- Урок ---------- */
function renderLesson(id) {
  const lesson = ALL_LESSONS.find(l => l.id === id);
  if (!lesson) { location.hash = 'path'; return; }
  const idx = ALL_LESSONS.indexOf(lesson);
  if (!isOpen(idx)) { location.hash = 'path'; return; }
  const data = buildLesson(lesson, S.layout);
  let screen = 0, typer = null;
  const totals = { strokes: 0, errors: 0, correct: 0, ms: 0, missed: {} };
  const lvl = LEVELS.find(L => L.id === lesson.level);

  view().innerHTML = `
  <section class="lesson band" data-type-area>
    <div class="lesson-bar">
      <a class="back" href="#path" aria-label="Назад к пути">←</a>
      <div class="lesson-name"><small>${lvl.name} · ${lvl.ru}</small><b>${esc(data.title)}</b></div>
      <div class="screens" id="dots">${data.screens.map(() => '<i></i>').join('')}</div>
      <div class="live"><span><b id="lw">0</b> WPM</span><span><b id="la">100</b>%</span></div>
      ${KbState.html()}
      <div class="toggles">
        <button class="chip" id="tHands" aria-pressed="${S.hands}">Руки</button>
        <button class="chip" id="tKb" aria-pressed="${S.keyboard}">Клавиатура</button>
      </div>
    </div>
    ${data.fresh.length ? `<p class="hint-new">Новые клавиши: ${data.fresh.map(c => `<kbd>${esc(c)}</kbd>`).join(' ')} — ${[...new Set(lesson.keys.split('').map(k => FINGER_NAMES[fingerOf(k)]))].join(', ')}</p>` : lesson.target ? `<p class="hint-new">Цель урока: <b>${lesson.target} WPM</b> при точности от 85%</p>` : ''}
    <div class="text-wrap"><div class="text-card" id="text" aria-live="off"></div><div class="focus-veil">Нажми сюда и печатай</div></div>
    <p class="finger-hint" id="fh"></p>
    <div id="kb" ${S.keyboard ? '' : 'hidden'}></div>
  </section>
  <div class="modal" id="res" hidden></div>`;

  const kb = new Keyboard($('#kb'), S.layout, { hands: S.hands });
  onLeave(() => kb.destroy());
  $('#tHands').onclick = e => { S.hands = !S.hands; Store.save(); e.currentTarget.setAttribute('aria-pressed', S.hands); kb.showHands(S.hands); Input.focus(); };
  $('#tKb').onclick = e => { S.keyboard = !S.keyboard; Store.save(); e.currentTarget.setAttribute('aria-pressed', S.keyboard); $('#kb').hidden = !S.keyboard; if (S.keyboard) kb.drawHands(true); Input.focus(); };

  const textEl = $('#text');
  function drawText() {
    let i = 0;
    const words = data.screens[screen].split(/(?<= )/);
    textEl.innerHTML = words.map(w => `<span class="w">${[...w].map(c => {
      const k = i++; const m = typer.marks[k];
      const cls = k < typer.pos ? (m ? 'ok' : 'bad') : k === typer.pos ? 'cur' : '';
      return `<span class="c ${cls}${c === ' ' ? ' sp' : ''}">${c === ' ' ? ' ' : esc(c)}</span>`;
    }).join('')}</span>`).join('') + `<span class="c end${typer.done ? ' cur' : ''}">⏎</span>`;
    $('#dots').querySelectorAll('i').forEach((d, j) => { d.className = j < screen ? 'done' : j === screen ? 'cur' : ''; });
    const exp = typer.done ? '\n' : typer.expected;
    const m = kb.target(exp);
    $('#fh').textContent = typer.done ? (screen + 1 < data.screens.length ? 'Нажми Enter — следующий экран (правый мизинец)' : 'Нажми Enter — посмотреть результат')
      : m ? `${exp === ' ' ? 'Пробел' : `«${exp}»`} — ${FINGER_NAMES[fingerOf(m.id)]}${m.shift ? ' + Shift другой рукой' : ''}` : '';
  }
  function startScreen() { typer = new Typer(data.screens[screen]); drawText(); }
  function liveStats() {
    const ms = totals.ms + typer.ms, correct = totals.correct + typer.correct, strokes = totals.strokes + typer.strokes;
    const wpm = ms > 0 ? correct / 5 / (ms / 60000) : 0;
    $('#lw').textContent = Math.round(wpm);
    $('#la').textContent = strokes ? Math.round((strokes - totals.errors - typer.errors) / strokes * 100) : 100;
    return { wpm, acc: strokes ? (strokes - totals.errors - typer.errors) / strokes * 100 : 100, ms };
  }
  function finishScreen() {
    totals.strokes += typer.strokes; totals.errors += typer.errors; totals.correct += typer.correct; totals.ms += typer.ms;
    Object.entries(typer.missed).forEach(([k, v]) => { totals.missed[k] = (totals.missed[k] || 0) + v; });
    screen++;
    if (screen < data.screens.length) startScreen(); else finishLesson();
  }
  function finishLesson() {
    const wpm = totals.correct / 5 / (totals.ms / 60000), acc = (totals.strokes - totals.errors) / totals.strokes * 100;
    const ok = Store.plausible(wpm), stars = ok ? starsFor(lesson, wpm, acc) : 0, prev = lessonRes(lesson.id);
    if (stars && (!prev || stars >= prev.stars)) S.lessons[lessonKey(lesson.id)] = { stars, wpm: Math.round(wpm), acc: Math.round(acc) };
    else if (!prev && !stars) { /* не пройден */ }
    if (ok) { Store.record('lesson', wpm, acc, { id: lesson.id }); Store.addXp(stars * 10 + 2); }
    const missed = Object.entries(totals.missed).sort((a, b) => b[1] - a[1]).slice(0, 5);
    const nextL = ALL_LESSONS[idx + 1];
    kb.target(null);
    const why = !ok ? 'Слишком быстро для человека — похоже на вставку текста. Результат не засчитан.' : !stars ? (lesson.target && wpm < lesson.target ? `Нужно ${lesson.target} WPM — не хватило совсем чуть-чуть.` : 'Нужна точность от 85%. Печатай чуть медленнее, но без ошибок.') : stars === 3 ? 'Отлично! Чисто и быстро.' : 'Урок пройден. Повтори на 3 звезды — или иди дальше.';
    $('#res').hidden = false;
    $('#res').innerHTML = `<div class="sheet" role="dialog" aria-label="Результат урока">
      ${starsHtml(stars)}
      <h2>${stars ? 'Урок пройден' : 'Попробуй ещё раз'}</h2>
      <p>${why}</p>
      <div class="res-grid"><div><b>${Math.round(wpm)}</b><span>WPM</span></div><div><b>${Math.round(acc)}%</b><span>точность</span></div><div><b>${Math.round(totals.ms / 1000)} c</b><span>время</span></div></div>
      ${missed.length ? `<p class="missed">Ошибки чаще всего: ${missed.map(([k, v]) => `<kbd>${k === ' ' ? '␣' : esc(k)}</kbd>×${v}`).join(' ')}</p>` : ''}
      <div class="sheet-cta"><button class="btn ghost" id="again">Повторить <small>Esc</small></button>
      ${stars && nextL ? `<a class="btn primary" href="#lesson-${nextL.id}" id="go">Дальше <small>Enter</small></a>` : `<a class="btn primary" href="#path">К пути</a>`}</div></div>`;
    $('#again').onclick = () => route();
    Input.on(ev => {
      if (ev.type === 'enter') { const g = $('#go'); location.hash = g ? g.getAttribute('href').slice(1) : 'path'; }
      if (ev.type === 'escape') route();
    });
  }
  startScreen();
  let pausedAt = 0;
  const guard = pauseGuard($('.text-wrap'), () => typer.start && !typer.done && $('#res').hidden,
    () => { pausedAt = performance.now(); },
    () => { if (typer.start) typer.start += performance.now() - pausedAt; }, true);
  Input.on(ev => {
    if (ev.type === 'key') return;
    if (guard.paused && (ev.type === 'char' || ev.type === 'back')) { guard.resume(); return; }
    guard.typed();
    if (ev.type === 'escape') { route(); return; }
    if (ev.type === 'back') { typer.back(); drawText(); liveStats(); return; }
    if (ev.type === 'enter') { if (typer.done) { Sound.play('space'); finishScreen(); } else { Sound.play('bad'); textEl.classList.remove('shake'); void textEl.offsetWidth; textEl.classList.add('shake'); } return; }
    if (ev.type === 'char') {
      if (typer.done) return;
      const exp = typer.expected, ok = typer.type(ev.ch);
      kb.flash(ok ? ev.ch : exp, ok);
      if (!ok) textEl.classList.remove('shake'), void textEl.offsetWidth, textEl.classList.add('shake');
      drawText(); liveStats();
    }
  });
  const tick = setInterval(liveStats, 500); onLeave(() => clearInterval(tick));
}

/* ---------- Прогресс ---------- */
function renderStats() {
  const h = S.history, lv = levelOf(S.xp);
  const tests = h.filter(x => x.mode !== 'lesson');
  const avg = a => a.length ? Math.round(a.reduce((s, x) => s + x.wpm, 0) / a.length) : 0;
  const last10 = h.slice(-10);
  view().innerHTML = `
  <section class="band stats-page">
    <h1>Твой прогресс</h1>
    <div class="stat-row">
      <div class="stat big"><b>${S.best || '—'}</b><span>рекорд, WPM</span></div>
      <div class="stat"><b>${avg(last10) || '—'}</b><span>среднее за 10 попыток</span></div>
      <div class="stat"><b>${last10.length ? Math.round(last10.reduce((s, x) => s + x.acc, 0) / last10.length) + '%' : '—'}</b><span>точность</span></div>
      <div class="stat"><b>${S.streak.count || 0}</b><span>дней подряд</span></div>
      <div class="stat"><b>ур. ${lv.lvl}</b><span>${S.xp} XP всего</span></div>
    </div>
    <h2>Скорость по попыткам</h2>
    <div class="fig" id="chart">${h.length < 2 ? '<p class="empty">Пройди пару уроков или тестов — здесь появится график.</p>' : '<svg></svg>'}</div>
    <h2>Где ошибаешься чаще</h2>
    <p class="muted">Чем краснее клавиша — тем больше ошибок на ней (учитываются клавиши с 5+ нажатиями).</p>
    <div id="heat"></div>
    <h2>История</h2>
    ${h.length ? `<div class="scroll"><table class="hist"><thead><tr><th>Когда</th><th>Режим</th><th class="n">WPM</th><th class="n">Точность</th></tr></thead><tbody>
      ${h.slice(-15).reverse().map(x => `<tr><td>${new Date(x.t).toLocaleString('ru', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</td><td>${{ lesson: 'Урок ' + (x.id || ''), test: 'Тест ' + (x.sec ? x.sec + ' c' : ''), chat: 'Чат' }[x.mode] || x.mode}</td><td class="n">${x.wpm}</td><td class="n">${x.acc}%</td></tr>`).join('')}
    </tbody></table></div>` : '<p class="empty">Пока пусто.</p>'}
    <div class="danger"><button class="btn ghost" id="reset">Сбросить прогресс</button></div>
  </section>`;
  const kb = new Keyboard($('#heat'), S.layout, { hands: false, phone: false });
  kb.heat(S.keys); onLeave(() => kb.destroy());
  const box = $('#chart'), svg = box.querySelector('svg');
  if (svg) {
    const pts = h.slice(-40);
    const draw = () => {
      const W = box.clientWidth, H = box.clientHeight, p = 28;
      const max = Math.max(20, ...pts.map(x => x.wpm)) * 1.15, pl = 14 + String(Math.round(max)).length * 8;
      const X = i => pl + i * (W - pl - p) / (pts.length - 1), Y = v => H - p - v / max * (H - p * 2);
      const line = pts.map((x, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(x.wpm).toFixed(1)}`).join('');
      const grid = [0, .25, .5, .75, 1].map(f => Math.round(max * f / 5) * 5).map(v => `<line x1="${pl}" x2="${W - p}" y1="${Y(v)}" y2="${Y(v)}" class="grid"/><text x="${pl - 6}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`).join('');
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      svg.innerHTML = `${grid}<path d="${line} L${X(pts.length - 1)},${H - p} L${X(0)},${H - p}Z" class="area"/><path d="${line}" class="ln"/>${pts.map((x, i) => `<circle cx="${X(i)}" cy="${Y(x.wpm)}" r="3.5" class="pt ${x.mode}"><title>${x.wpm} WPM, ${x.acc}%</title></circle>`).join('')}`;
    };
    const ro = new ResizeObserver(draw); ro.observe(box); onLeave(() => ro.disconnect());
  }
  $('#reset').onclick = confirmReset;
}

/* ---------- Тема ---------- */
function applyTheme() {
  const t = S.theme || 'auto', root = document.documentElement;
  if (t === 'auto') root.removeAttribute('data-theme'); else root.setAttribute('data-theme', t);
  const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  root.classList.toggle('is-dark', dark);
  const b = $('#thm'); if (b) { b.setAttribute('aria-label', dark ? 'Светлая тема' : 'Тёмная тема'); b.dataset.dark = dark; }
  const app = $('#app.chat-app'); if (app) { app.classList.toggle('skin-direct', dark); app.classList.toggle('skin-messenger', !dark); }
  applyColors();
}

/* ---------- Свои цвета: отдельно для тёмной и светлой темы ---------- */
const COLOR_DEFS = [
  ['bg', '--bg', 'Фон', 'страница'],
  ['panel', '--panel', 'Панели', 'карточки и клавиатура'],
  ['ink', '--ink', 'Текст', 'надписи и кнопки'],
  ['todo', '--todo', 'Текст для печати', 'ещё не набран'],
  ['caret', '--caret', 'Курсор', 'текущая буква'],
  ['ok', '--ok', 'Верно', 'набранные буквы'],
  ['bad', '--bad', 'Ошибка', 'неверные буквы'],
  ['brand', '--brand', 'Акцент', 'кнопки, ссылки, отметки'],
  ['key', '--key', 'Клавиши', 'фон клавиш'],
  ['keyInk', '--key-ink', 'Буквы на клавишах', ''],
  ['keyHi', '--key-hi', 'Подсветка клавиши', 'в режиме «один цвет»'],
];
const PALETTES = [
  ['Полночь', { bg: '#0b1020', panel: '#141b35', ink: '#e6ebff', todo: '#4c5780', caret: '#8fb0ff', ok: '#7ee0a8', bad: '#ff6b81', brand: '#5b7cff', key: '#0f1530', keyInk: '#cfd8ff', keyHi: '#8fb0ff' }],
  ['Закат', { bg: '#1d1520', panel: '#2a1e2c', ink: '#ffe9d6', todo: '#7a6070', caret: '#ffb36b', ok: '#ffd27a', bad: '#ff5e7e', brand: '#ff7a59', key: '#241a27', keyInk: '#ffe9d6', keyHi: '#ffb36b' }],
  ['Лес', { bg: '#0e1913', panel: '#16261d', ink: '#e1f1e5', todo: '#4f6a5a', caret: '#a6e88a', ok: '#a6e88a', bad: '#ff7b72', brand: '#3fb27f', key: '#122018', keyInk: '#dff0e3', keyHi: '#a6e88a' }],
  ['Контраст', { bg: '#000000', panel: '#121212', ink: '#ffffff', todo: '#7a7a7a', caret: '#ffe600', ok: '#00e58a', bad: '#ff3355', brand: '#ffe600', key: '#000000', keyInk: '#ffffff', keyHi: '#ffe600' }],
  ['Бумага', { bg: '#f6f0e4', panel: '#ebe2d0', ink: '#3a3226', todo: '#b0a289', caret: '#c0562f', ok: '#4f7a3a', bad: '#c0392b', brand: '#c0562f', key: '#fbf7ef', keyInk: '#3a3226', keyHi: '#e8a06a' }],
  ['Мята', { bg: '#f1fbf6', panel: '#dff3ea', ink: '#12352a', todo: '#98bdaf', caret: '#0e9f6e', ok: '#0e9f6e', bad: '#e5484d', brand: '#0e9f6e', key: '#ffffff', keyInk: '#12352a', keyHi: '#6fdcae' }],
  ['Лаванда', { bg: '#f5f3ff', panel: '#e9e5fb', ink: '#2a2346', todo: '#aaa2cc', caret: '#7c5cff', ok: '#2f9e6b', bad: '#e5484d', brand: '#7c5cff', key: '#ffffff', keyInk: '#2a2346', keyHi: '#b9a6ff' }],
];
const themeKey = () => document.documentElement.classList.contains('is-dark') ? 'dark' : 'light';
function applyColors() {
  const root = document.documentElement, c = (S.colors || {})[themeKey()] || {};
  COLOR_DEFS.forEach(([k, v]) => c[k] ? root.style.setProperty(v, c[k]) : root.style.removeProperty(v));
  // из фона и текста выводим приглушённый текст, линии и второй фон панелей
  const base = c.bg || c.ink || c.panel;
  [['--muted', 'color-mix(in srgb,var(--ink) 62%,var(--bg))'], ['--line', 'color-mix(in srgb,var(--ink) 14%,var(--bg))'], ['--panel2', 'color-mix(in srgb,var(--ink) 8%,var(--panel))']]
    .forEach(([v, val]) => base ? root.style.setProperty(v, val) : root.style.removeProperty(v));
  root.classList.toggle('mono-keys', S.keyColors === 'mono');
  const tc = document.querySelector('meta[name=theme-color]'); if (tc) tc.content = c.brand || '#2f5bff';
}
/* текущий цвет CSS-переменной в виде #rrggbb — для <input type=color> */
function cssHex(v) {
  const p = document.createElement('i'); p.style.color = `var(${v})`; p.style.display = 'none'; document.body.appendChild(p);
  const col = getComputedStyle(p).color; p.remove();
  // rgb(…) — 0…255; color(srgb …) (так браузер отдаёт color-mix) — 0…1
  const k = col.startsWith('color(') ? 255 : 1, m = (col.replace(/^color\(srgb/, '').match(/[\d.]+/g) || [0, 0, 0]);
  return '#' + m.slice(0, 3).map(n => Math.min(255, Math.round(+n * k)).toString(16).padStart(2, '0')).join('');
}
/* смена темы: новая тема «растекается» кругом от кнопки */
document.addEventListener('click', e => {
  const b = e.target.closest('#thm'); if (!b) return;
  const root = document.documentElement;
  const go = () => {
    S.theme = root.classList.contains('is-dark') ? 'light' : 'dark';
    Store.save(); applyTheme(); if (location.hash === '#settings') route();
  };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { go(); return; }
  if (!document.startViewTransition) {
    root.classList.add('theme-fade'); go(); setTimeout(() => root.classList.remove('theme-fade'), 450); return;
  }
  const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
  const rad = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  document.startViewTransition(go).ready.then(() => root.animate(
    { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${rad}px at ${x}px ${y}px)`] },
    { duration: 600, easing: 'cubic-bezier(.4,0,.2,1)', pseudoElement: '::view-transition-new(root)' })).catch(() => {});
});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);

/* ---------- Настройки ---------- */
function renderSettings() {
  const seg = (key, val, label, cur) => `<button class="seg${cur === val ? ' on' : ''}" data-set="${key}" data-v="${val}">${label}</button>`;
  const onoff = (key, def = true) => { const v = S[key] ?? def; return `<div class="group">${seg(key, 'true', 'Вкл', String(v))}${seg(key, 'false', 'Выкл', String(v))}</div>`; };
  const soundOff = S.sound === false;
  const grid = (list, key, kind) => `<div class="snd-grid">${list.map(([name], i) => `<button class="snd-opt${(S[key] ?? 0) === i ? ' on' : ''}" data-snd="${key}" data-i="${i}" data-kind="${kind}"${soundOff ? ' disabled' : ''}><i>${i + 1}</i>${esc(name)}<span aria-hidden="true">▶</span></button>`).join('')}</div>`;
  view().innerHTML = `
  <section class="band settings">
    <h1>Настройки</h1>
    <div class="set-card"><h2>Оформление</h2>
      <div class="set-row"><div><b>Тема</b><small>«Авто» берёт тему системы. Чат-практика тоже следует теме</small></div><div class="group">${seg('theme', 'auto', 'Авто', S.theme || 'auto')}${seg('theme', 'dark', 'Тёмная', S.theme)}${seg('theme', 'light', 'Светлая', S.theme)}</div></div>
    </div>
    <div class="set-card" id="colors"><h2>Цвета</h2>
      <p class="muted" style="margin:0 0 8px;font-size:14px">Сейчас настраиваешь <b>${themeKey() === 'dark' ? 'тёмную' : 'светлую'}</b> тему — у каждой темы свои цвета.</p>
      <div class="clr-preview" aria-hidden="true">
        <div class="text-card"><span class="c ok">п</span><span class="c ok">р</span><span class="c ok">и</span><span class="c bad">а</span><span class="c cur">е</span><span class="c">т</span><span class="c"> </span><span class="c">м</span><span class="c">и</span><span class="c">р</span></div>
        <div class="kb-wrap" style="padding:10px;margin:0;max-width:none"><div class="kb"><div class="kb-row">${['ф', 'ы', 'в', 'а', 'п', 'р', 'о', 'л', 'д'].map((c, i) => `<div class="key f${[0, 1, 2, 3, 3, 4, 4, 5, 6][i]}${c === 'е' || i === 4 ? ' next' : ''}"><span>${c}</span></div>`).join('')}</div></div></div>
        <button class="btn primary pv-btn" tabindex="-1">Кнопка</button>
      </div>
      <h3>Готовые палитры</h3>
      <div class="pal-grid">${PALETTES.map(([n, p], i) => `<button class="pal" data-pal="${i}" style="--pb:${p.bg};--pi:${p.ink}">${n}<i>${['caret', 'ok', 'bad', 'brand'].map(k => `<b style="background:${p[k]}"></b>`).join('')}</i></button>`).join('')}</div>
      <h3>Свои цвета <small>нажми на кружок</small></h3>
      <div class="clr-grid">${COLOR_DEFS.map(([k, v, name, hint]) => `<label class="clr"><input type="color" data-clr="${k}" value="${cssHex(v)}"><span>${name}${hint ? `<small>${hint}</small>` : ''}</span><button class="undo" data-undo="${k}" title="Вернуть" aria-label="Вернуть цвет «${name}»"${(S.colors?.[themeKey()] || {})[k] ? '' : ' hidden'}>↺</button></label>`).join('')}</div>
      <div class="set-row"><div><b>Подсветка клавиш</b><small>Цвета зон пальцев или один цвет</small></div><div class="group">${seg('keyColors', 'fingers', 'Цвета пальцев', S.keyColors || 'fingers')}${seg('keyColors', 'mono', 'Один цвет', S.keyColors)}</div></div>
      <div class="set-row"><div><b>Сбросить цвета</b><small>Вернуть стандартные цвета этой темы</small></div><button class="btn ghost" id="clrReset">Сбросить</button></div>
    </div>
    <div class="set-card"><h2>Звук</h2>
      <div class="set-row"><div><b>Звук печати</b></div>${onoff('sound')}</div>
      <div class="snd-lock${soundOff ? ' off' : ''}">
        ${soundOff ? '<p class="lock-note"><b>Звук выключен.</b> Громкость и выбор звуков недоступны — включи «Звук печати» выше.</p>' : ''}
        <div class="lockable"${soundOff ? ' inert aria-disabled="true"' : ''}>
          <div class="set-row"><div><b>Громкость</b><small id="volv">${Math.round((S.vol ?? .7) * 100)}%</small></div><input type="range" id="vol" min="0" max="1" step="0.05" value="${S.vol ?? .7}"${soundOff ? ' disabled' : ''}></div>
          <h3>Звук нажатия <small>нажми, чтобы послушать и выбрать</small></h3>${grid(SND_OK, 'sndOk', 'ok')}
          <h3>Звук ошибки</h3>${grid(SND_BAD, 'sndBad', 'bad')}
        </div>
      </div>
    </div>
    <div class="set-card"><h2>Печать</h2>
      <div class="set-row"><div><b>Раскладка</b></div><div class="group">${seg('layout', 'ru', 'Русская', S.layout)}${seg('layout', 'en', 'English', S.layout)}${seg('layout', 'uz', 'Oʻzbekcha', S.layout)}</div></div>
      <div class="set-row"><div><b>Экранная клавиатура</b><small>Подсказка под текстом</small></div>${onoff('keyboard')}</div>
      <div class="set-row"><div><b>Руки на клавиатуре</b></div>${onoff('hands')}</div>
      <div class="set-row"><div><b>Пауза при движении мыши</b><small>Таймер останавливается, появляется «Продолжить»</small></div>${onoff('pauseOnMouse')}</div>
    </div>
    <div class="set-card"><h2>Аккаунт</h2><div id="account"></div></div>
    <div class="set-card"><h2>Данные</h2>
      <div class="set-row"><div><b>${Cloud.state.user ? 'Прогресс хранится в аккаунте и в этом браузере' : 'Прогресс хранится в этом браузере'}</b><small>Уроки, рекорды, история</small></div><button class="btn ghost" id="reset">Сбросить прогресс</button></div>
    </div>
  </section>`;
  drawAccount(); Cloud.load().catch(() => {});
  view().querySelectorAll('[data-set]').forEach(b => b.onclick = () => {
    const k = b.dataset.set, v = b.dataset.v;
    S[k] = v === 'true' ? true : v === 'false' ? false : v;
    Store.save();
    if (k === 'theme' || k === 'keyColors') applyTheme();
    if (k === 'layout') syncLayoutSwitch();
    if (k === 'sound') syncSound();
    renderSettings();
  });
  view().querySelectorAll('[data-snd]').forEach(b => b.onclick = () => {
    S[b.dataset.snd] = +b.dataset.i; Store.save();
    Sound.play(b.dataset.kind, +b.dataset.i);
    view().querySelectorAll(`[data-snd="${b.dataset.snd}"]`).forEach(x => x.classList.toggle('on', x === b));
  });
  $('#vol').oninput = e => { S.vol = +e.target.value; $('#volv').textContent = Math.round(S.vol * 100) + '%'; };
  $('#vol').onchange = () => { Store.save(); Sound.play('ok'); };
  $('#reset').onclick = confirmReset;
  // цвета
  const cset = () => { S.colors = S.colors || {}; return S.colors[themeKey()] = S.colors[themeKey()] || {}; };
  const syncInputs = () => view().querySelectorAll('[data-clr]').forEach(inp => {
    const d = COLOR_DEFS.find(x => x[0] === inp.dataset.clr); inp.value = cssHex(d[1]);
    view().querySelector(`[data-undo="${d[0]}"]`).hidden = !cset()[d[0]];
  });
  view().querySelectorAll('[data-clr]').forEach(inp => {
    inp.oninput = () => { cset()[inp.dataset.clr] = inp.value; applyColors(); view().querySelector(`[data-undo="${inp.dataset.clr}"]`).hidden = false; };
    inp.onchange = () => { Store.save(); syncInputs(); };
  });
  view().querySelectorAll('[data-undo]').forEach(b => b.onclick = e => { e.preventDefault(); delete cset()[b.dataset.undo]; Store.save(); applyColors(); syncInputs(); });
  view().querySelectorAll('[data-pal]').forEach(b => b.onclick = () => {
    S.colors = S.colors || {}; S.colors[themeKey()] = { ...PALETTES[+b.dataset.pal][1] }; Store.save(); applyColors(); syncInputs();
  });
  $('#clrReset').onclick = () => { if (S.colors) delete S.colors[themeKey()]; Store.save(); applyColors(); syncInputs(); };
}

/* ---------- Аккаунт: вход и синхронизация прогресса (js/cloud.js грузится по требованию) ---------- */
const CLOUD_FLAG = 'socialtype-cloud';
const Cloud = {
  state: { ready: false, user: null, sync: '', syncedAt: 0, error: '' },
  mod: null, p: null,
  inApp: !!window.Capacitor,   // в APK вход через Google делает сам Android (плагин SocialLogin)
  load() {
    if (!this.p) this.p = import(new URL('js/cloud.js?v=34', document.baseURI).href)
      .then(m => { this.mod = m; m.start(this); this.warm(); return m; })
      .catch(e => { this.p = null; this.set({ ready: true, sync: 'error', error: 'offline' }); throw e; });
    return this.p;
  },
  set(patch) {
    Object.assign(this.state, patch);
    if ('user' in patch) { try { patch.user ? localStorage.setItem(CLOUD_FLAG, '1') : localStorage.removeItem(CLOUD_FLAG); } catch (e) { /* ignore */ } }
    if (document.body.dataset.view === 'settings') drawAccount();
  },
  /* с сервера пришёл прогресс с другого устройства */
  applied() {
    saveLocal(); applyTheme(); syncLayoutSwitch(); syncSound();
    if (['path', 'stats', 'settings'].includes(document.body.dataset.view)) route();
  },
  queue() { if (this.mod && this.state.user) this.mod.queue(); },
  flush() { if (this.mod && this.state.user) this.mod.flush(); },
  /* заранее загрузить всё для окна входа Google — тогда оно откроется сразу после нажатия */
  warm() {
    if (this.inApp || !this.mod || this.state.user || this.state.popup === 'wait' || this.state.popup === 'ok') return;
    this.set({ popup: 'wait' });
    this.mod.prepareSignIn().then(ok => this.set(ok ? { popup: 'ok' } : { popup: 'fail', error: 'warmfail' }));
  },
  async signIn() {
    if (this.state.popup === 'fail') { this.set({ popup: '', error: '' }); this.warm(); return; }
    this.set({ error: '' });
    if (this.inApp) return this.signInApp();
    try { await (await this.load()).signInGoogle(); } catch (e) {
      const c = e && e.code || '';
      if (c === 'auth/popup-closed-by-user' || c === 'auth/cancelled-popup-request') return this.set({});
      this.set({ error: c === 'auth/popup-blocked' ? 'popup' : c === 'auth/network-request-failed' ? 'offline' : c || 'fail' });
    }
  },
  /* плагин SocialLogin: в APK нет @capacitor/core, поэтому зовём его через мост Capacitor напрямую */
  slApi() {
    const call = m => (o = {}) => window.Capacitor.nativePromise('SocialLogin', m, o);
    return { initialize: call('initialize'), login: call('login'), logout: call('logout') };
  },
  /* Android: системное окно выбора Google-аккаунта → ключ (idToken) → вход в Firebase */
  async signInApp() {
    const SL = this.slApi();
    this.set({ popup: 'wait' });
    try {
      const m = await this.load();
      if (!this.slReady) { await SL.initialize({ google: { webClientId: m.GOOGLE_WEB_CLIENT_ID, skipAuthOnlyAuthorizationAfterSignIn: true } }); this.slReady = true; }
      const r = await SL.login({ provider: 'google', options: {} });
      const tok = r && r.result && r.result.idToken;
      if (!tok) throw Object.assign(new Error('no idToken'), { code: 'app/no-token' });
      await m.signInWithGoogleToken(tok);
      this.set({ popup: '' });
    } catch (e) {
      const msg = String(e && (e.code || e.message) || e);
      if (/cancel/i.test(msg)) return this.set({ popup: '' });
      this.set({ popup: '', error: /network/i.test(msg) ? 'offline' : /No credentials|no credential/i.test(msg) ? 'app/no-account' : 'app:' + msg.slice(0, 120) });
    }
  },
  async signOut() {
    if (this.inApp) { try { await this.slApi().logout({ provider: 'google' }); } catch (e) { /* ignore */ } }
    await (await this.load()).logout();
  },
};
/* каждое сохранение прогресса — ещё и в аккаунт (с задержкой, пачкой) */
const saveLocal = Store.save.bind(Store);
Store.save = () => { Store.data.updatedAt = Date.now(); saveLocal(); Cloud.queue(); };
addEventListener('pagehide', () => Cloud.flush());

const ERR_TEXT = { 'app/no-account': 'На телефоне нет Google-аккаунта. Добавь его в Настройках Android → Аккаунты и попробуй снова.', warmfail: 'Не удалось связаться с Google — интернет слишком медленный. Нажми «Войти через Google» ещё раз.', popup: 'Браузер заблокировал окно входа — разреши всплывающие окна для сайта.', offline: 'Нет связи с сервером. Проверь интернет и попробуй ещё раз.',
  'auth/unauthorized-domain': 'Этот адрес сайта не добавлен в Firebase (Authorized domains).', 'auth/operation-not-allowed': 'Вход через Google не включён в Firebase.', 'auth/configuration-not-found': 'Вход ещё не настроен в Firebase (Authentication → Get started → Google).',
  'permission-denied': 'Сервер не дал сохранить прогресс — проверь правила Firestore.' };
function drawAccount() {
  const box = $('#account'); if (!box) return;
  const st = Cloud.state, u = st.user;
  const err = st.error ? `<p class="acc-err" role="alert">${esc(ERR_TEXT[st.error] || 'Не получилось: ' + st.error)}</p>` : '';
  const G = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M22.6 12.3c0-.8-.1-1.5-.2-2.2H12v4.3h6a5.1 5.1 0 0 1-2.2 3.3v2.8h3.6c2-1.9 3.2-4.7 3.2-8.2z"/><path fill="#34A853" d="M12 23c3 0 5.5-1 7.4-2.7l-3.6-2.8c-1 .7-2.3 1.1-3.8 1.1-2.9 0-5.4-2-6.3-4.6H2v2.9A11 11 0 0 0 12 23z"/><path fill="#FBBC05" d="M5.7 14a6.6 6.6 0 0 1 0-4.2V7H2a11 11 0 0 0 0 9.9z"/><path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.7l3.2-3.2A11 11 0 0 0 2 7l3.7 2.9C6.6 7.3 9.1 5.4 12 5.4z"/></svg>';
  const TG = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#29A9EB"/><path fill="#fff" d="M5.4 11.7 16.8 7.3c.5-.2 1 .1.8.9l-1.9 9.1c-.1.6-.5.8-1 .5l-2.9-2.1-1.4 1.3c-.2.2-.3.3-.6.3l.2-2.9 5.3-4.8c.2-.2 0-.3-.3-.1l-6.6 4.1-2.8-.9c-.6-.2-.6-.6.1-.9z"/></svg>';
  if (u) {
    const when = st.sync === 'sync' ? 'Синхронизация…' : st.sync === 'error' ? 'Не удалось синхронизировать' : st.syncedAt ? `Прогресс сохранён в аккаунте · ${new Date(st.syncedAt).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' })}` : 'Подключено';
    box.innerHTML = `<div class="acc-user">${u.photo ? `<img src="${esc(u.photo)}" alt="" referrerpolicy="no-referrer">` : `<i>${esc((u.name || u.email || '?')[0].toUpperCase())}</i>`}
      <div><b>${esc(u.name || 'Без имени')}</b><small>${esc(u.email)}</small><small class="acc-sync ${st.sync}">${when}</small></div>
      <button class="btn ghost" id="accOut">Выйти</button></div>${err}`;
    $('#accOut').onclick = () => Cloud.signOut();
    return;
  }
  const busy = (!st.ready && Cloud.p) || st.popup === 'wait';
  const label = st.popup === 'wait' ? (Cloud.inApp ? 'Входим…' : 'Подключаемся к Google…') : 'Войти через Google';
  box.innerHTML = `<p class="muted acc-note">Войди, чтобы уроки, рекорды и настройки сохранялись в аккаунте и были одинаковыми на телефоне и компьютере. Без входа всё работает как раньше.</p>
    <div class="acc-btns">
      <button class="btn acc-g" id="accG"${busy ? ' disabled' : ''}${st.popup === 'wait' ? ' aria-busy="true"' : ''}>${G}<span>${label}</span></button>
      <button class="btn acc-tg" disabled title="Скоро">${TG}<span>Telegram — скоро</span></button>
    </div>
    ${st.popup === 'wait' && !Cloud.inApp ? '<p class="muted acc-note">Интернет медленный — готовим окно входа, это может занять до полминуты.</p>' : ''}${err}`;
  const g = $('#accG'); if (g) g.onclick = () => Cloud.signIn();
}

/* ---------- Запуск ---------- */
Input.init();
Input.onRestart = () => route();
document.addEventListener('pointerdown', () => Sound.init(), { once: true });
/* Высота видимой области (на телефоне её уменьшает экранная клавиатура) */
/* Не чаще раза за кадр. Переменные на <html> пересчитывают стили всей страницы,
   поэтому при прокрутке обновляем их только в полноэкранном чате, где они нужны. */
let vvRaf = 0, vvResize = true;
function syncVV(e) {
  if (e && e.type === 'resize') vvResize = true;
  if (vvRaf) return;
  vvRaf = requestAnimationFrame(() => {
    vvRaf = 0;
    const v = window.visualViewport; if (!v) return;
    if (vvResize || document.body.classList.contains('chat-full')) {
      const r = document.documentElement.style;
      r.setProperty('--vvh', Math.round(v.height) + 'px');
      r.setProperty('--vvt', Math.round(v.offsetTop) + 'px');
      vvResize = false;
    }
    // скрытое поле ввода держим внутри видимой области: иначе iPhone на каждом
    // нажатии прокручивает страницу к нему — экран дёргается и подтормаживает
    Input.el.style.transform = `translateY(${Math.round(v.offsetTop + Math.min(120, v.height / 3))}px)`;
  });
}
/* высота шапки и нижней панели — чтобы полноэкранный чат не закрывал навигацию */
function syncBars() {
  const r = document.documentElement.style;
  r.setProperty('--hdr', $('.top').offsetHeight + 'px');
  r.setProperty('--tbh', '0px'); // нижней панели больше нет — меню в шапке
}
addEventListener('resize', syncBars); syncBars();
if (window.visualViewport) { visualViewport.addEventListener('resize', syncVV); visualViewport.addEventListener('scroll', syncVV); syncVV(); }
syncLayoutSwitch();
syncSound();
applyTheme();
route();
/* уже входили — после загрузки страницы подтягиваем прогресс из аккаунта */
try { if (localStorage.getItem(CLOUD_FLAG)) addEventListener('load', () => (window.requestIdleCallback || setTimeout)(() => Cloud.load().catch(() => {}), { timeout: 2000 }), { once: true }); } catch (e) { /* ignore */ }
if ('serviceWorker' in navigator && location.protocol.startsWith('http') && !window.Capacitor) { // в APK всё и так внутри
  navigator.serviceWorker.register('sw.js').catch(() => { /* в песочнице недоступно */ });
}
