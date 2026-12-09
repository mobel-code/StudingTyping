/* SocialType — чат-практика: полноэкранная переписка как в мессенджере, с подсказанным текстом */
'use strict';

const ChatState = { id: null };
const LEN_NAMES = { short: 'короткие', medium: 'средние', long: 'длинные', mix: 'микс' };

/* Пул ответов по длине для случайного режима */
function replyPool(len) {
  const P = CHAT_POOL[S.layout];
  const medium = CHATS[S.layout].flatMap(c => c.steps.filter(s => s[0] === 'me').map(s => s[1]));
  const pools = { short: P.short, medium, long: P.long };
  return len === 'mix' ? pools[pick(['short', 'medium', 'long'])] : pools[len];
}
function buildDialog(chat, cfg) {
  if (cfg.mode === 'story') return chat.steps;
  const them = shuffle(CHAT_POOL[S.layout].them), used = new Set(), steps = [];
  for (let i = 0; i < cfg.count; i++) {
    let r, tries = 0;
    do { r = pick(replyPool(cfg.len)); } while (used.has(r) && tries++ < 20);
    used.add(r);
    steps.push(['them', i === 0 ? chat.steps[0][1] : them[i % them.length]], ['me', r]);
  }
  return steps;
}
function exitFull() {
  document.body.classList.remove('chat-full');
  if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
}
function enterFull() {
  const el = document.documentElement;
  if (!document.fullscreenElement && el.requestFullscreen) el.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
}

function renderChat() {
  leave();
  const chats = CHATS[S.layout];
  const best = S.chatBest || (S.chatBest = {});
  const cfg = S.chatCfg || (S.chatCfg = { mode: 'story', count: 5, len: 'mix' });
  const t = () => new Date().toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' });
  const av = c => `<span class="av" style="--c:${c.color}">${esc(c.name[0])}</span>`;
  const seg = (k, v, label, dis) => `<button class="seg${cfg[k] === v ? ' on' : ''}" data-cfg="${k}" data-v="${v}"${dis ? ' disabled' : ''}>${label}</button>`;
  const isRnd = cfg.mode === 'random';
  const chat = chats.find(c => c.id === ChatState.id);
  document.body.classList.toggle('chat-full', !!chat); if (typeof syncVV === 'function') syncVV({ type: 'resize' });
  onLeave(() => { if (!location.hash.startsWith('#chat')) { ChatState.id = null; exitFull(); } });

  view().innerHTML = `
  <section class="chat-page band">
    <div class="chat-tools"><div><h1>Чат-практика</h1><p class="muted">Выбери чат — он откроется на весь экран. Ответ подсказан серым: печатай поверх и жми <kbd>Enter</kbd>.</p></div></div>
    <div class="chat-app skin-${document.documentElement.classList.contains('is-dark') ? 'direct' : 'messenger'}${chat ? ' open' : ''}" id="app">
      <aside class="chat-list">
        <div class="cl-head">Сообщения</div>
        <div class="cl-set">
          <label>Режим</label><div class="group">${seg('mode', 'story', 'Сюжет')}${seg('mode', 'random', 'Случайно')}</div>
          <label>Сообщений</label><div class="group">${[3, 5, 10, 15].map(v => seg("count", v, v, !isRnd)).join('')}</div>
          <label>Длина</label><div class="group">${Object.entries(LEN_NAMES).map(([k, n]) => seg("len", k, n, !isRnd)).join('')}</div>
          ${isRnd ? "" : '<p class="cl-note">В сюжете готовый диалог. Выбери «Случайно», чтобы задать число и длину сообщений.</p>'}
        </div>
        ${chats.map(c => `<button class="cl-item${c.id === ChatState.id ? ' on' : ''}" data-chat="${c.id}">${av(c)}
          <span class="cl-t"><b>${esc(c.name)}</b><small>${esc(c.steps[0][1])}</small></span>
          ${best[S.layout + c.id] ? `<em>${best[S.layout + c.id]} WPM</em>` : '<i class="unread"></i>'}</button>`).join('')}
      </aside>
      <div class="conv" data-type-area>
        <div class="conv-empty"><p>Выбери чат слева — он откроется на весь экран</p></div>
      </div>
    </div>
  </section>
  <div class="modal" id="res" hidden></div>`;

  view().querySelectorAll('[data-cfg]').forEach(b => b.onclick = () => {
    const v = b.dataset.v; cfg[b.dataset.cfg] = isNaN(v) ? v : +v; Store.save(); renderChat(); Input.focus();
  });
  view().querySelectorAll('[data-chat]').forEach(b => b.onclick = () => { enterFull(); ChatState.id = b.dataset.chat; renderChat(); Input.focus(); });
  if (!chat) return;

  const steps = buildDialog(chat, cfg);
  const total = steps.filter(s => s[0] === 'me').length;
  const conv = view().querySelector('.conv');
  conv.innerHTML = `
    <div class="conv-head"><button class="back" id="cBack" aria-label="Выйти из чата">←</button>${av(chat)}
      <div class="ch-name"><b>${esc(chat.name)}</b><small id="cStatus">${esc(chat.status)}</small></div>
      <span class="conv-score" id="cScore">0/${total}</span>
      <button class="chip" id="tKb" aria-pressed="${S.keyboard}">Клавиатура</button>
      <button class="chip" id="tHands" aria-pressed="${S.hands}">Руки</button>
      <button class="chip icon" id="cFull" aria-label="Выйти из полноэкранного режима" title="Выйти">✕</button></div>
    <div class="msgs" id="msgs"><div class="day">Сегодня</div></div>
    <div class="composer">
      <div class="field" id="field" aria-label="Поле ввода сообщения"></div>
      <button class="send" id="send" disabled aria-label="Отправить"><svg viewBox="0 0 24 24"><path d="M3 20.5 21 12 3 3.5 3 10l12 2-12 2z"/></svg></button>
    </div>
    <div id="kb" class="conv-kb" ${S.keyboard ? '' : 'hidden'}></div>`;
  const close = () => { ChatState.id = null; exitFull(); renderChat(); };
  $('#cBack').onclick = close; $('#cFull').onclick = close;

  const kb = new Keyboard($('#kb'), S.layout, { hands: S.hands });
  onLeave(() => kb.destroy());
  $('#tKb').onclick = e => { S.keyboard = !S.keyboard; Store.save(); e.currentTarget.setAttribute('aria-pressed', S.keyboard); $('#kb').hidden = !S.keyboard; if (S.keyboard) kb.drawHands(true); Input.focus(); };
  $('#tHands').onclick = e => { S.hands = !S.hands; Store.save(); e.currentTarget.setAttribute('aria-pressed', S.hands); kb.showHands(S.hands); Input.focus(); };

  const msgs = $('#msgs'), field = $('#field'), send = $('#send');
  let step = 0, typer = null, busy = false, finished = false;
  const timers = [], results = [], started = performance.now();
  onLeave(() => timers.forEach(clearTimeout));
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  const scroll = () => { msgs.scrollTop = msgs.scrollHeight; };

  function bubble(who, text, meta = '') {
    const d = document.createElement('div');
    d.className = `msg ${who}`;
    d.innerHTML = `<p>${esc(text)}</p><span class="meta">${meta}${t()}${who === 'me' ? ' <i class="ticks">✓✓</i>' : ''}</span>`;
    msgs.appendChild(d); scroll();
  }
  function drawField() {
    if (!typer) { field.innerHTML = `<span class="ph">${busy ? 'Собеседник печатает…' : 'Сообщение'}</span>`; send.disabled = true; kb.target(null); return; }
    field.innerHTML = typer.text.map((c, i) => {
      const cls = i < typer.pos ? (typer.marks[i] ? 'ok' : 'bad') : i === typer.pos ? 'cur' : 'todo';
      return `<span class="${cls}">${c === ' ' ? ' ' : esc(c)}</span>`;
    }).join('') + (typer.done ? '<span class="cur end"></span>' : '');
    send.disabled = !typer.clean;
    kb.target(typer.done ? (typer.clean ? '\n' : null) : typer.expected);
    const cur = field.querySelector('.cur'); if (cur) cur.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function next() {
    if (step >= steps.length) return done();
    const [who, text] = steps[step];
    if (who === 'them') {
      busy = true; typer = null; drawField();
      $('#cStatus').textContent = 'печатает…';
      const dots = document.createElement('div'); dots.className = 'msg them typing'; dots.innerHTML = '<p><i></i><i></i><i></i></p>';
      msgs.appendChild(dots); scroll();
      later(() => { dots.remove(); $('#cStatus').textContent = chat.status; busy = false; bubble('them', text); step++; next(); }, 500 + Math.min(1400, text.length * 25));
    } else {
      typer = new Typer(text); drawField(); Input.focus();
    }
  }
  function sendMsg() {
    if (!typer || !typer.clean) return;
    const r = { wpm: typer.wpm, acc: typer.acc, text: typer.text.join(''), ms: typer.ms };
    results.push(r);
    Sound.play('space');
    bubble('me', r.text, `<b>${Math.round(r.wpm)} WPM · ${Math.round(r.acc)}%</b> `);
    typer = null; step++;
    const avg = results.reduce((s, x) => s + x.wpm, 0) / results.length;
    $('#cScore').textContent = `${results.length}/${total} · ${Math.round(avg)} WPM`;
    Store.addXp(2); drawField(); next();
  }
  function done() {
    if (finished) return; finished = true;
    typer = null; drawField();
    const n = results.length;
    const chars = results.reduce((s, x) => s + x.text.length, 0), ms = results.reduce((s, x) => s + x.ms, 0);
    const wpm = chars / 5 / (ms / 60000), acc = results.reduce((s, x) => s + x.acc, 0) / n;
    const max = Math.max(...results.map(x => x.wpm));
    const fast = results.find(x => x.wpm === max), slow = results.reduce((a, b) => (b.wpm < a.wpm ? b : a));
    const ok = Store.plausible(wpm), isBest = ok && (!best[S.layout + chat.id] || wpm > best[S.layout + chat.id]);
    if (ok) { Store.record('chat', wpm, acc, { id: chat.id }); Store.addXp(n * 2 + wpm / 3); }
    if (isBest) best[S.layout + chat.id] = Math.round(wpm);
    Store.save();
    const nx = chats[(chats.indexOf(chat) + 1) % chats.length];
    $('#res').hidden = false;
    $('#res').innerHTML = `<div class="sheet wide chat-res" role="dialog" aria-label="Результат переписки">
      <div class="res-head"><div><b class="huge">${Math.round(wpm)}</b><span>WPM в переписке${isBest ? ' · рекорд чата!' : ''}</span></div>
      <div class="res-grid"><div><b>${Math.round(acc)}%</b><span>точность</span></div><div><b>${n}</b><span>сообщений</span></div>
      <div><b>${Math.round(ms / 1000)} c</b><span>чистое время печати</span></div><div><b>${Math.round((performance.now() - started) / 1000)} c</b><span>весь диалог</span></div></div></div>
${ok ? '' : '<p class="cheat">Слишком быстро для человека — похоже на вставку или автоподстановку. Результат не засчитан.</p>'}
      <p class="muted">Быстрее всего: «${esc(fast.text.slice(0, 40))}${fast.text.length > 40 ? '…' : ''}» — ${Math.round(fast.wpm)} WPM. Медленнее всего: «${esc(slow.text.slice(0, 40))}${slow.text.length > 40 ? '…' : ''}» — ${Math.round(slow.wpm)} WPM.</p>
      <ol class="per-msg">${results.map(x => `<li><span class="pm-t">${esc(x.text)}</span><span class="pm-bar"><i style="width:${(x.wpm / max * 100).toFixed(0)}%"></i></span><b>${Math.round(x.wpm)}</b></li>`).join('')}</ol>
      <div class="sheet-cta"><button class="btn primary" id="cAgain">Ещё раз <small>Enter</small></button><button class="btn ghost" id="cNext">Следующий: ${esc(nx.name)}</button><button class="btn ghost" id="cExit">Выйти <small>Esc</small></button></div></div>`;
    $('#cAgain').onclick = () => renderChat();
    $('#cNext').onclick = () => { ChatState.id = nx.id; renderChat(); };
    $('#cExit').onclick = close;
  }
  send.onclick = () => { sendMsg(); Input.focus(); };
  Input.on(ev => {
    if (ev.type === 'escape') { close(); return; }
    if (finished) { if (ev.type === 'enter') renderChat(); return; }
    if (!typer) return;
    if (ev.type === 'enter') { sendMsg(); return; }
    if (ev.type === 'back') { typer.back(); drawField(); return; }
    if (ev.type === 'char') {
      if (typer.done) return;
      const exp = typer.expected, ok = typer.type(ev.ch);
      kb.flash(ok ? ev.ch : exp, ok); drawField();
    }
  });
  drawField(); next();
}
