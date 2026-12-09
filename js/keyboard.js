/* SocialType — экранная клавиатура с руками-подсказками */
'use strict';

const KB_ROWS = [
  [...ROW_IDS[0]].concat(['Backspace']),
  ['Tab'].concat([...ROW_IDS[1]]),
  ['Caps'].concat([...ROW_IDS[2]], ['Enter']),
  ['ShiftL'].concat([...ROW_IDS[3]], ['ShiftR']),
  ['Space'],
];
const KB_LABEL = { Backspace: '⌫', Tab: 'tab', Caps: 'caps', Enter: 'enter', ShiftL: 'shift', ShiftR: 'shift', Space: '' };
const PHONE_LABEL = { Backspace: '⌫', ShiftL: '⇧', Enter: '↵', Num: '123', Space: 'пробел' };
/* телефон (сенсорный экран и узкое окно) — показываем раскладку как у клавиатуры телефона */
const isPhone = () => matchMedia('(max-width:860px) and (pointer:coarse)').matches;

class Keyboard {
  constructor(root, layout, opts = {}) {
    this.root = root; this.layout = layout; this.opts = opts;
    this.map = charMap(layout);
    this.tips = null; this.raf = 0;
    this.phone = opts.phone ?? isPhone();
    root.classList.add('kb-wrap'); root.classList.toggle('phone', this.phone);
    const rows = this.phone ? this.phoneRows() : KB_ROWS;
    root.innerHTML = `<div class="kb" role="img" aria-label="Подсказка: какую клавишу нажать">${rows.map(row =>
      `<div class="kb-row">${row.map(id => this.keyHtml(id)).join('')}</div>`).join('')}</div>
      <svg class="hands" aria-hidden="true"></svg>`;
    this.kb = root.querySelector('.kb');
    this.svg = root.querySelector('.hands');
    this.keys = {};
    root.querySelectorAll('.key').forEach(k => { this.keys[k.dataset.id] = k; });
    if (this.phone) this.phoneAliases();
    this.active = new Set(); this.activeFinger = new Set();
    this.showHands(!this.phone && opts.hands !== false);
    this.ro = new ResizeObserver(() => { cancelAnimationFrame(this.raf); this.tips = null; this.drawHands(true); });
    this.ro.observe(this.kb);
    Keyboard.all.add(this);
  }
  /* ряды телефонной клавиатуры: только буквы (ъ и ё — долгим нажатием на ь и е) */
  phoneRows() {
    const L = LAYOUTS[this.layout];
    const rows = [1, 2, 3].map(r => [...ROW_IDS[r]].filter((id, i) => { const c = [...L.norm[r]][i]; return /\p{L}/u.test(c) && !'ъё'.includes(c); }));
    rows[2] = ['ShiftL', ...rows[2], 'Backspace'];
    rows.push(['Num', 'Space', 'Enter']);
    return rows;
  }
  /* клавиши, которых на телефоне нет, подсвечивают ближайшую по смыслу */
  phoneAliases() {
    const near = { 'ъ': 'ь', 'ё': 'е' }, idOf = {};
    Object.entries(this.map).forEach(([ch, m]) => { if (!m.shift) idOf[ch] = m.id; });
    ['ShiftR', 'Tab', 'Caps', ...ROW_IDS.join('')].forEach(id => {
      if (this.keys[id]) return;
      const ch = keyChar(this.layout, id);
      this.keys[id] = id === 'ShiftR' ? this.keys.ShiftL : (near[ch] && this.keys[idOf[near[ch]]]) || this.keys.Num;
    });
  }
  keyHtml(id) {
    const f = fingerOf(id), r = ROW_IDS.findIndex(s => s.includes(id));
    let top = '', main = (this.phone ? PHONE_LABEL[id] : null) ?? KB_LABEL[id] ?? '';
    if (r >= 0) {
      const i = ROW_IDS[r].indexOf(id), L = LAYOUTS[this.layout];
      const n = [...L.norm[r]][i], s = [...L.shift[r]][i];
      main = n;
      if (s.toLowerCase() !== n) top = s;
    }
    const home = HOME_KEYS.includes(id) && id !== 'Space' ? ' home' : '';
    return `<div class="key f${f} k-${/^\w+$/.test(id) && id.length > 1 ? id : 'c'}${home}" data-id="${id.replace(/"/g, '&quot;')}">
      ${top ? `<small>${top}</small>` : ''}<span>${main}</span></div>`;
  }
  /* Подсветить клавишу (и Shift), которую нужно нажать для символа ch */
  target(ch) {
    this.active.forEach(id => this.keys[id] && this.keys[id].classList.remove('next'));
    this.active.clear(); this.activeFinger.clear();
    const m = ch != null ? this.map[ch] : null;
    if (m) {
      this.active.add(m.id); this.activeFinger.add(fingerOf(m.id));
      if (m.shift) {
        const f = fingerOf(m.id), sh = f <= 3 ? 'ShiftR' : 'ShiftL';
        this.active.add(sh); this.activeFinger.add(fingerOf(sh));
      }
    }
    this.active.forEach(id => this.keys[id] && this.keys[id].classList.add('next'));
    this.drawHands();
    return m;
  }
  /* Короткая вспышка нажатой клавиши: зелёная/красная */
  flash(ch, ok) {
    const m = this.map[ch]; if (!m) return;
    const k = this.keys[m.id]; if (!k) return;
    k.classList.remove('ok', 'bad'); void k.offsetWidth;
    k.classList.add(ok ? 'ok' : 'bad');
    clearTimeout(k._t); k._t = setTimeout(() => k.classList.remove('ok', 'bad'), 220);
  }
  heat(stats) {
    Object.entries(this.map).forEach(([ch, m]) => {
      const s = stats[ch]; const k = this.keys[m.id];
      if (!k || m.shift || !s || s[0] < 5) return;
      const rate = s[1] / s[0];
      k.style.setProperty('--heat', Math.min(1, rate * 6).toFixed(2));
      k.classList.add('heat'); k.title = `${ch}: ${Math.round(rate * 100)}% ошибок`;
    });
  }
  showHands(on) {
    this.handsOn = on; this.root.classList.toggle('no-hands', !on);
    if (this.h3d) this.h3d.setVisible(on); else if (on && Keyboard.on3d) Keyboard.on3d(this);
    if (on) this.drawHands(true);
  }

  /* ---- Руки: кончики пальцев стоят на основном ряду и тянутся к нужной клавише ---- */
  center(id) {
    const k = this.keys[id]; if (!k) return null;
    const a = k.getBoundingClientRect(), b = this.root.getBoundingClientRect();
    return { x: a.left - b.left + a.width / 2, y: a.top - b.top + a.height / 2, w: this.keys.f.getBoundingClientRect().width };
  }
  goal() {
    return HOME_KEYS.map((home, f) => {
      let id = home;
      for (const a of this.active) if (fingerOf(a) === f) id = a;
      if (f === 8) {
        const sp = this.center('Space'), l = this.center('b'), r = this.center('n');
        if (!sp || !l) return null;
        return { L: { x: l.x - l.w * .3, y: sp.y - l.w * .1 }, R: { x: r.x + r.w * .3, y: sp.y - r.w * .1 } };
      }
      return this.center(id);
    });
  }
  drawHands(now) {
    if (!this.handsOn || !this.root.isConnected) return;
    if (this.h3d) { if (now) this.h3d.update(); else this.h3d.setActive([...this.active]); return; } // 3D-руки
    const goal = this.goal(); if (!goal[0]) return;
    if (!this.tips || now) this.tips = JSON.parse(JSON.stringify(goal));
    cancelAnimationFrame(this.raf);
    const step = () => {
      if (!this.tips || this.dead) return;
      let moving = false;
      this.tips.forEach((t, i) => {
        if (i === 8) { ['L', 'R'].forEach(s => { t[s].x += (goal[8][s].x - t[s].x) * .35; t[s].y += (goal[8][s].y - t[s].y) * .35; }); return; }
        const dx = goal[i].x - t.x, dy = goal[i].y - t.y;
        if (Math.abs(dx) + Math.abs(dy) > .5) moving = true;
        t.x += dx * .35; t.y += dy * .35;
      });
      this.paint();
      if (moving && !matchMedia('(prefers-reduced-motion: reduce)').matches) this.raf = requestAnimationFrame(step);
      else { this.tips = JSON.parse(JSON.stringify(goal)); this.paint(); }
    };
    step();
  }
  paint() {
    const W = this.root.clientWidth, H = this.root.clientHeight, t = this.tips;
    const home = HOME_KEYS.slice(0, 8).map(id => this.center(id));
    const kw = home[0].w;
    const baseY = H - kw * 1.55;
    const f1 = n => n.toFixed(1);
    /* «Капсула» пальца: от основания b к кончику e, ширина сужается wb → we */
    const capsule = (b, e, wb, we) => {
      const a = Math.atan2(e.y - b.y, e.x - b.x), nx = -Math.sin(a), ny = Math.cos(a);
      const P = (p, w, s) => `${f1(p.x + nx * w / 2 * s)},${f1(p.y + ny * w / 2 * s)}`;
      return `M${P(b, wb, 1)} L${P(e, we, 1)} A${f1(we / 2)},${f1(we / 2)} 0 0 0 ${P(e, we, -1)} L${P(b, wb, -1)} A${f1(wb / 2)},${f1(wb / 2)} 0 0 0 ${P(b, wb, 1)}Z`;
    };
    const details = (b, e, we) => {
      const a = Math.atan2(e.y - b.y, e.x - b.x), dx = Math.cos(a), dy = Math.sin(a), nx = -dy, ny = dx;
      const len = Math.hypot(e.x - b.x, e.y - b.y);
      const nc = { x: e.x - dx * we * .12, y: e.y - dy * we * .12 };
      let d = `<ellipse class="nail" cx="${f1(nc.x)}" cy="${f1(nc.y)}" rx="${f1(we * .36)}" ry="${f1(we * .28)}" transform="rotate(${f1(a * 180 / Math.PI)} ${f1(nc.x)} ${f1(nc.y)})"/>`;
      [.42, .7].forEach(k => {
        const m = { x: e.x - dx * len * (1 - k) * .9, y: e.y - dy * len * (1 - k) * .9 }, w = we * .28;
        if (k * len < we * 1.2) return;
        d += `<path class="crease" d="M${f1(m.x - nx * w)},${f1(m.y - ny * w)} Q${f1(m.x + dx * 3)},${f1(m.y + dy * 3)} ${f1(m.x + nx * w)},${f1(m.y + ny * w)}"/>`;
      });
      return d;
    };
    const W8 = { 0: .56, 1: .66, 2: .7, 3: .68, 4: .68, 5: .7, 6: .66, 7: .56 };
    const YO = { 0: .42, 1: .08, 2: -.04, 3: .14, 4: .14, 5: -.04, 6: .08, 7: .42 };
    let shapes = '', fills = '', extra = '';
    [[0, 1, 2, 3, 'L'], [7, 6, 5, 4, 'R']].forEach(hand => {
      const side = hand[4], fingers = hand.slice(0, 4), dir = side === 'L' ? -1 : 1;
      const cx = (home[fingers[0]].x + home[fingers[3]].x) / 2;
      const base = {};
      fingers.forEach(f => { base[f] = { x: cx + (home[f].x - cx) * .86, y: baseY + YO[f] * kw }; });
      const pk = base[fingers[0]], ix = base[fingers[3]], wp = W8[fingers[0]] * kw, wi = W8[fingers[3]] * kw;
      // ладонь: внешний край, запястье, бугор большого пальца
      const oT = { x: pk.x + dir * wp * .5, y: pk.y + kw * .15 }, oB = { x: oT.x - dir * kw * .15, y: H + kw * .6 };
      const iB = { x: ix.x - dir * kw * 1.25, y: H + kw * .6 }, th = { x: ix.x - dir * kw * .95, y: ix.y + kw * 1.1 };
      const iT = { x: ix.x - dir * wi * .5, y: ix.y + kw * .1 };
      const top = fingers.slice().reverse().map(f => `L${f1(base[f].x)},${f1(base[f].y + kw * .25)}`).join(' ');
      const palm = `M${f1(oT.x)},${f1(oT.y)} C${f1(oT.x + dir * kw * .25)},${f1(oT.y + kw)} ${f1(oB.x)},${f1(oB.y - kw)} ${f1(oB.x)},${f1(oB.y)} L${f1(iB.x)},${f1(iB.y)} Q${f1(th.x - dir * kw * .35)},${f1(th.y + kw * .9)} ${f1(th.x)},${f1(th.y)} Q${f1(iT.x - dir * kw * .15)},${f1(iT.y + kw * .45)} ${f1(iT.x)},${f1(iT.y)} ${top} Z`;
      shapes += `<path d="${palm}"/>`; fills += `<path d="${palm}"/>`;
      // большой палец
      const tr = { x: ix.x + dir * kw * .15, y: ix.y + kw * 1.75 }, tt = t[8][side];
      const tOn = this.activeFinger.has(8) && side === 'R';
      const tp = capsule(tr, tt, kw * .9, kw * .72);
      shapes += `<path d="${tp}"/>`; fills += `<path d="${tp}"${tOn ? ' class="on" style="fill:var(--f8)"' : ''}/>`;
      extra += details(tr, tt, kw * .72);
      fingers.forEach(f => {
        const b = base[f], tip = { x: t[f].x, y: t[f].y + kw * .12 }, wb = W8[f] * kw, we = wb * .86;
        const on = this.activeFinger.has(f), p = capsule(b, tip, wb, we);
        shapes += `<path d="${p}"/>`;
        fills += `<path d="${p}"${on ? ` class="on" style="fill:var(--f${f})"` : ''}/>`;
        extra += details(b, tip, we);
      });
    });
    this.svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    this.svg.innerHTML = `<defs><linearGradient id="skin" gradientUnits="userSpaceOnUse" x1="0" y1="${f1(baseY - kw * 3)}" x2="0" y2="${H}">
      <stop offset="0" stop-color="#f6d2b4"/><stop offset=".55" stop-color="#e9b48e"/><stop offset="1" stop-color="#c98a64"/></linearGradient></defs>
      <g class="hand"><g class="h-line">${shapes}</g><g class="h-fill">${fills}</g><g class="h-det">${extra}</g></g>`;
  }
  destroy() { this.dead = true; this.ro.disconnect(); cancelAnimationFrame(this.raf); this.h3d?.dispose(); Keyboard.all.delete(this); }
}
Keyboard.all = new Set();   // живые клавиатуры — к ним подключаются 3D-руки (js/hands3d.js)
/* 3D-руки (Three.js ~700 КБ) грузим только когда они действительно нужны:
   на телефоне рук нет — библиотека не скачивается вовсе. js/hands3d.js сам заменит on3d. */
Keyboard.on3d = () => {
  if (Keyboard.load3d) return;
  // сначала даём странице отрисовать текст (LCP), WebGL-инициализацию — после первого кадра и простоя
  Keyboard.load3d = new Promise(res => {
    const go = () => (window.requestIdleCallback || setTimeout)(res, { timeout: 600 });
    if (document.readyState === 'complete') requestAnimationFrame(() => setTimeout(go, 0));
    else addEventListener('load', () => requestAnimationFrame(() => setTimeout(go, 0)), { once: true });
  }).then(() => import(new URL('js/hands3d.js?v=23', document.baseURI).href)).catch(() => { Keyboard.load3d = null; });
};
