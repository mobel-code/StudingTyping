/* SocialType — тест скорости (режимы: время / слова) */
'use strict';

const TestCfg = { mode: 'time', sec: 30, count: 25, punct: false, nums: false };

function testWords(n) {
  const base = WORDS[S.layout].slice(0, 200), out = [];
  const marks = [',', '.', '?', '!'];
  for (let i = 0; i < n; i++) {
    let w = pick(base);
    if (TestCfg.nums && Math.random() < 0.12) w = String(rnd(1000));
    if (TestCfg.punct) {
      if (i === 0 || /[.?!]$/.test(out[i - 1] || '')) w = w[0].toUpperCase() + w.slice(1);
      if (Math.random() < 0.15) w += pick(marks);
    }
    out.push(w);
  }
  return out;
}

function renderTest() {
  leave();
  const opt = (k, v, label) => `<button class="seg${TestCfg[k] === v ? ' on' : ''}" data-k="${k}" data-v="${v}">${label}</button>`;
  view().innerHTML = `
  <section class="band test" data-type-area>
    <h1 class="sr-only">Тест скорости печати онлайн — проверь, сколько слов в минуту ты печатаешь</h1>
    <div class="test-opts">
      <div class="group"><button class="seg${TestCfg.punct ? ' on' : ''}" data-t="punct">знаки</button><button class="seg${TestCfg.nums ? ' on' : ''}" data-t="nums">цифры</button></div>
      <div class="group">${opt('mode', 'time', 'время')}${opt('mode', 'words', 'слова')}</div>
      <div class="group">${TestCfg.mode === 'time' ? [15, 30, 60, 120].map(v => opt('sec', v, v)).join('') : [10, 25, 50, 100].map(v => opt('count', v, v)).join('')}</div>
      <div class="group kb-tg"><button class="seg${S.keyboard ? ' on' : ''}" id="tKb">клавиатура</button><button class="seg${S.hands ? ' on' : ''}" id="tHands">руки</button></div>
    </div>
    <div class="test-top"><span class="counter" id="ctr">${TestCfg.mode === 'time' ? TestCfg.sec : '0/' + TestCfg.count}</span>
      ${KbState.html()}
      <button class="restart" id="restart" aria-label="Новый тест" title="Новый тест · Tab + Enter"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M19.5 4v4.5H15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Заново</span><small class="tab-hint">Tab + Enter</small></button></div>
    <div class="words-box" id="box"><div class="words" id="words"></div><div class="focus-veil">Нажми сюда и начинай печатать</div></div>
    <div id="kb" class="test-kb" ${S.keyboard ? '' : 'hidden'}></div>
  </section>
  <div class="modal" id="res" hidden></div>`;

  view().querySelectorAll('[data-k]').forEach(b => b.onclick = () => {
    const v = b.dataset.v; TestCfg[b.dataset.k] = isNaN(v) ? v : +v; renderTest();
  });
  view().querySelectorAll('[data-t]').forEach(b => b.onclick = () => { TestCfg[b.dataset.t] = !TestCfg[b.dataset.t]; renderTest(); });
  $('#restart').onclick = () => renderTest();

  const words = testWords(TestCfg.mode === 'time' ? 250 : TestCfg.count);
  const typed = words.map(() => '');
  let wi = 0, start = 0, timer = 0, finished = false, strokes = 0, good = 0;
  const samples = [];
  const box = $('#words');
  box.innerHTML = words.map((w, i) => `<div class="w" id="w${i}"></div>`).join('');
  const kb = new Keyboard($('#kb'), S.layout, { hands: S.hands });
  onLeave(() => kb.destroy());
  const hint = () => { const w = words[wi], tt = typed[wi]; kb.target(finished || !w ? null : tt.length < w.length ? w[tt.length] : ' '); };
  $('#tKb').onclick = e => { S.keyboard = !S.keyboard; Store.save(); e.currentTarget.classList.toggle('on', S.keyboard); $('#kb').hidden = !S.keyboard; if (S.keyboard) kb.drawHands(true); Input.focus(); };
  $('#tHands').onclick = e => { S.hands = !S.hands; Store.save(); e.currentTarget.classList.toggle('on', S.hands); kb.showHands(S.hands); Input.focus(); };

  /* Каждое слово = буквы + пробел. Пробел — такой же «символ» со своей линией снизу */
  function drawWord(i) {
    const w = words[i], t = typed[i], el = $('#w' + i);
    let h = '';
    for (let j = 0; j < Math.max(w.length, t.length); j++) {
      const cls = j >= w.length ? 'extra' : j >= t.length ? (i === wi && j === t.length ? 'cur' : '') : t[j] === w[j] ? 'ok' : 'bad';
      h += `<span class="${cls}">${esc(j < w.length ? w[j] : t[j])}</span>`;
    }
    if (i < words.length - 1) h += `<span class="sp${i === wi && t.length >= w.length ? ' cur' : ''}${i < wi ? ' ok' : ''}"> </span>`;
    el.innerHTML = h;
    el.classList.toggle('err', i < wi && t !== w);
  }
  function place() {
    hint();
    // текущая строка всегда вторая: сдвигаем текст ровно на целые строки, без анимации
    const el = $('#w' + wi), lh = el.offsetHeight, line = Math.round(el.offsetTop / lh);
    box.style.transform = line >= 2 ? `translateY(${-(line - 1) * lh}px)` : '';
  }
  words.forEach((_, i) => drawWord(i)); place();

  function correctChars() {
    let c = 0;
    for (let i = 0; i < wi; i++) if (typed[i] === words[i]) c += words[i].length + 1;
    const t = typed[wi] || '', w = words[wi] || '';
    for (let j = 0; j < t.length && j < w.length && t[j] === w[j]; j++) c++;
    return c;
  }
  const elapsed = () => (performance.now() - start) / 1000;
  function ctr() {
    $('#ctr').textContent = TestCfg.mode === 'time' ? Math.max(0, Math.ceil(TestCfg.sec - elapsed())) : `${wi}/${words.length}`;
  }
  function tick() {
    const t = elapsed();
    samples.push({ wpm: correctChars() / 5 / (t / 60), raw: strokes / 5 / (t / 60) });
    ctr();
    if (TestCfg.mode === 'time' && t >= TestCfg.sec) finish();
  }
  function begin() {
    start = performance.now(); document.body.classList.add('typing');
    timer = setInterval(tick, 1000);
  }
  // пауза, если сдвинули мышь во время печати
  let pausedAt = 0;
  const guard = pauseGuard($('#box'), () => start && !finished,
    () => { clearInterval(timer); pausedAt = performance.now(); document.body.classList.remove('typing'); },
    () => { start += performance.now() - pausedAt; document.body.classList.add('typing'); timer = setInterval(tick, 1000); }, true);
  function finish() {
    if (finished) return; finished = true; kb.target(null);
    clearInterval(timer); document.body.classList.remove('typing');
    const t = TestCfg.mode === 'time' ? Math.min(elapsed(), TestCfg.sec) : elapsed();
    const wpm = correctChars() / 5 / (t / 60), raw = strokes / 5 / (t / 60), acc = strokes ? good / strokes * 100 : 0;
    const wrongWords = typed.slice(0, wi).filter((x, i) => x !== words[i]).length;
    const ok = Store.plausible(wpm), isBest = ok && wpm > S.best && acc >= 85;
    if (ok) { Store.record('test', wpm, acc, { sec: TestCfg.mode === 'time' ? TestCfg.sec : 0 }); Store.addXp(wpm / 2); }
    const sd = samples.length > 2 ? Math.sqrt(samples.reduce((s, x) => s + (x.raw - raw) ** 2, 0) / samples.length) : 0;
    const cons = Math.max(0, Math.round(100 - sd / Math.max(raw, 1) * 100));
    $('#res').hidden = false;
    $('#res').innerHTML = `<div class="sheet wide" role="dialog" aria-label="Результат теста">
      <div class="res-head"><div><b class="huge">${Math.round(wpm)}</b><span>WPM${isBest ? ' · новый рекорд!' : ''}</span></div>
      <div class="res-grid"><div><b>${Math.round(acc)}%</b><span>точность</span></div><div><b>${Math.round(raw)}</b><span>raw</span></div><div><b>${cons}%</b><span>ровность</span></div><div><b>${wrongWords}</b><span>слов с ошибкой</span></div></div></div>
${ok ? '' : '<p class="cheat">Слишком быстро для человека — похоже на вставку или автоподстановку. Результат не засчитан.</p>'}
      <div class="fig small" id="tc"><svg></svg></div>
      <div class="sheet-cta"><button class="btn primary" id="again">Ещё раз <small>Tab+Enter</small></button><a class="btn ghost" href="#chat">В чат-практику</a></div></div>`;
    $('#again').onclick = () => renderTest();
    const fig = $('#tc'), svg = fig.querySelector('svg');
    const draw = () => {
      const W = fig.clientWidth, H = fig.clientHeight, p = 26, pts = samples.length ? samples : [{ wpm, raw }];
      const max = Math.max(...pts.map(x => Math.max(x.wpm, x.raw)), 10) * 1.1, pl = 14 + String(Math.round(max)).length * 8;
      const X = i => pl + (pts.length > 1 ? i * (W - pl - p) / (pts.length - 1) : (W - pl - p) / 2), Y = v => H - p - v / max * (H - 2 * p);
      const ln = k => pts.map((x, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)},${Y(x[k]).toFixed(1)}`).join('');
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      svg.innerHTML = [0, .5, 1].map(f => Math.round(max * f)).map(v => `<line class="grid" x1="${pl}" x2="${W - p}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${pl - 6}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`).join('') +
        `<path class="ln raw" d="${ln('raw')}"/><path class="ln" d="${ln('wpm')}"/><text x="${W - p}" y="${p - 8}" text-anchor="end" class="lg">— wpm  · · raw</text>`;
    };
    const ro = new ResizeObserver(draw); ro.observe(fig); onLeave(() => ro.disconnect());
  }
  onLeave(() => { clearInterval(timer); document.body.classList.remove('typing'); });

  Input.on(ev => {
    if (finished || ev.type === 'key') return;
    if (ev.type === 'back') {
      if (guard.paused) { guard.resume(); return; }
      Sound.play('back');
      if (typed[wi]) typed[wi] = ev.n === 'word' ? '' : typed[wi].slice(0, -1);
      else if (wi > 0 && typed[wi - 1] !== words[wi - 1]) { wi--; }
      drawWord(wi); if (wi + 1 < words.length) drawWord(wi + 1); place(); return;
    }
    if (ev.type !== 'char') return;
    if (guard.paused) { guard.resume(); return; }
    guard.typed();
    const ch = ev.ch;
    if (!start) begin();
    if (ch === ' ') {
      if (!typed[wi]) return;
      strokes++; if (typed[wi] === words[wi]) good++;
      Sound.play(typed[wi] === words[wi] ? 'space' : 'bad');
      wi++; drawWord(wi - 1);
      if (wi >= words.length) { finish(); return; }
      drawWord(wi);
      ctr(); place(); return;
    }
    if (typed[wi].length >= words[wi].length + 8) return;
    strokes++; const hit = words[wi][typed[wi].length] === ch; if (hit) good++;
    Sound.play(hit ? 'ok' : 'bad');
    typed[wi] += ch; drawWord(wi); place();
    if (TestCfg.mode === 'words' && wi === words.length - 1 && typed[wi] === words[wi]) { wi++; finish(); }
  });
}
