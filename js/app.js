/* ใบงานที่ 11: สถานะงาน การวางกล่อง จับเวลา และบันทึกในเบราว์เซอร์ */
{
  const D = window.WS, T = D.topics;
  const KEY = 'ws11-av-v1';
  const $ = s => document.querySelector(s);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const CARDS = T.flatMap((t, i) => [
    { id: t.key + '-in', text: t.input, row: i, side: 'in' },
    { id: t.key + '-out', text: t.output, row: i, side: 'out' }
  ]);
  const BY = Object.fromEntries(CARDS.map(c => [c.id, c]));
  const SLOTS = CARDS.map(c => c.id); // ช่องในตารางใช้ id เดียวกับกล่องที่ถูกต้อง
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const fine = matchMedia('(pointer: fine)');

  /* ---------- state ---------- */
  const newId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  const fresh = (k = {}) => ({
    cid: k.cid || newId(),
    seed: 1 + Math.floor(Math.random() * 2147483000), place: {}, marks: null,
    name: k.name || '', cls: k.cls || '', no: k.no || '', minutes: D.minutes,
    startAt: null, attempts: [], locked: false, reveal: false, peeked: false,
    seen: !!(k.seen || k.peeked) // opened the answer key before a first submission, kept across “เริ่มใหม่”
  });
  function load() {
    try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); return s && s.place ? Object.assign(fresh(), s) : null; }
    catch (e) { return null; }
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* โหมดส่วนตัว: ทำงานต่อได้แต่ไม่บันทึก */ } }
  let S = load() || fresh();
  if (!S.attempts.length) S.minutes = D.minutes; // the time limit is fixed; a finished sheet keeps the limit it was done under
  let sel = null;

  function order() {
    let s = S.seed; const a = SLOTS.slice();
    for (let i = a.length - 1; i > 0; i--) { s = s * 16807 % 2147483647; const j = s % (i + 1); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  const slotOf = id => SLOTS.find(k => S.place[k] === id) || null;
  const fixed = k => S.locked || !!(S.marks && S.marks[k] === true);
  const movable = id => { const k = slotOf(id); return !S.locked && !(k && fixed(k)); };
  const solved = i => S.reveal || !!(S.marks && S.marks[T[i].key + '-in'] && S.marks[T[i].key + '-out']);
  const say = m => { $('#live').textContent = m; };
  const sideName = k => k.endsWith('-in') ? 'ข้อมูลเข้า' : 'ข้อมูลออก';

  /* ---------- table rows (built once) ---------- */
  $('#rows').innerHTML = T.map((t, i) => `
    <div class="row" data-row="${i}">
      <button type="button" class="topic" data-play="${i}" aria-label="ดูสถานการณ์ ${esc(t.name)}">
        <span class="t-ic"><svg><use href="#${t.icon}"/></svg></span>
        <span class="t-tx"><b>${esc(t.name)}</b><small><svg><use href="#i-play"/></svg>ดูสถานการณ์</small></span>
      </button>
      <div class="slot s-in" data-slot="${t.key}-in"></div>
      <div class="slot s-out" data-slot="${t.key}-out"></div>
      <p class="cond"><b>เงื่อนไขชวนคิด</b>${esc(t.cond)}</p>
    </div>`).join('');

  /* ---------- render ---------- */
  const cardHTML = id => `<button type="button" class="card${sel === id ? ' sel' : ''}${movable(id) ? '' : ' lock'}" data-card="${id}" aria-pressed="${sel === id}">${esc(BY[id].text)}</button>`;

  function renderSlots() {
    for (const el of document.querySelectorAll('.slot')) {
      const k = el.dataset.slot, id = S.place[k];
      const m = S.marks ? S.marks[k] : undefined;
      el.classList.toggle('full', !!id);
      el.classList.toggle('ok', m === true);
      el.classList.toggle('bad', m === false);
      el.classList.toggle('target', !!sel && !fixed(k) && id !== sel);
      let h = id
        ? cardHTML(id) + (movable(id) ? `<button type="button" class="rm" data-rm="${id}" aria-label="นำกล่องออกจากช่อง"><svg><use href="#i-x"/></svg></button>` : '')
        : `<button type="button" class="ph"${S.locked ? ' disabled' : ''}>${S.locked ? 'ไม่ได้วาง' : 'วาง' + sideName(k)}</button>`;
      if (m === true) h += '<span class="mk" role="img" aria-label="ถูก"><svg><use href="#i-check"/></svg></span>';
      if (m === false) h += '<span class="mk" role="img" aria-label="ผิด"><svg><use href="#i-x"/></svg></span>';
      if (S.reveal && id !== k) h += `<p class="ans"><b>เฉลย</b>${esc(BY[k].text)}</p>`;
      el.innerHTML = h;
    }
    document.body.classList.toggle('reveal', S.reveal);
  }

  function renderTray() {
    const left = order().filter(id => !slotOf(id));
    const n = SLOTS.length - left.length;
    $('#cards').innerHTML = left.length
      ? left.map(cardHTML).join('')
      : `<p class="empty"><svg><use href="#i-check"/></svg>${S.locked ? 'ส่งงานแล้ว' : 'วางครบ 12 กล่องแล้ว กดส่งงานได้เลย'}</p>`;
    $('#left').textContent = `เหลือ ${left.length} กล่อง`;
    $('#prog').innerHTML = SLOTS.map(k => {
      const m = S.marks ? S.marks[k] : undefined;
      return `<i class="${m === true ? 'g' : m === false ? 'r' : S.place[k] ? 'on' : ''}"></i>`;
    }).join('');
    const peeked = S.peeked && !S.attempts.length;
    $('#hint').textContent = peeked ? 'เปิดเฉลยแล้ว ใบงานนี้ส่งไม่ได้ กด “เริ่มใหม่” เพื่อทำอีกครั้ง'
      : S.locked ? (D.api && S.attempts.some(a => !a.sent && a.place) ? 'ส่งงานแล้ว แต่คะแนนยังไปไม่ถึงครู เปิดผลการตรวจแล้วกดส่งอีกครั้ง' : 'ส่งงานแล้ว ดูผล หรือแก้เฉพาะช่องที่ผิดได้')
      : overtime() && !sel ? 'หมดเวลาแล้ว ส่งงานได้ แต่จะนับเป็น Late'
      : sel ? (slotOf(sel) ? `ย้าย “${BY[sel].text}” → แตะช่องอื่น หรือแตะถาดนี้เพื่อนำกลับ` : `เลือก “${BY[sel].text}” → แตะช่องในตารางเพื่อวาง`)
      : fine.matches ? 'คลิกกล่องข้อความแล้วคลิกช่องในตาราง หรือลากไปวางก็ได้' : 'แตะกล่องข้อความ แล้วแตะช่องในตารางเพื่อวาง';
    $('#tray').classList.toggle('has-sel', !!sel);
    $('#bSubmit').disabled = peeked;
    $('#bSubmit span').textContent = peeked ? 'เปิดเฉลยแล้ว' : S.attempts.length && S.locked ? 'ดูผลการตรวจ' : `ส่งงาน${overtime() ? ' (Late)' : ''} ${n}/12`;
    $('#bSubmit').classList.toggle('is-late', overtime());
    $('#bReveal span').textContent = S.reveal ? 'ซ่อนเฉลย' : 'เฉลย (ครู)';
    $('#bReveal').setAttribute('aria-label', S.reveal ? 'ซ่อนเฉลย' : 'เฉลย สำหรับครู');
  }

  function render() {
    const a = document.activeElement;
    let back = null;
    if (a && a !== document.body) {
      if (a.dataset.card) back = `[data-card="${a.dataset.card}"]`;
      else if (a.closest('.slot')) back = `.slot[data-slot="${a.closest('.slot').dataset.slot}"] button`;
    }
    renderSlots(); renderTray();
    if (back) { const n = document.querySelector(back); if (n) n.focus({ preventScroll: true }); }
    if (window.Scene) window.Scene.refresh();
  }

  /* ---------- actions ---------- */
  function pick(id) {
    if (!movable(id)) return;
    sel = sel === id ? null : id;
    render();
    if (sel) say(`เลือก ${BY[id].text}`);
  }
  function place(id, k) {
    if (!movable(id) || fixed(k)) return;
    const from = slotOf(id), occ = S.place[k];
    sel = null;
    if (from !== k) {
      S.place[k] = id;
      if (from) { if (occ) S.place[from] = occ; else delete S.place[from]; }
      startClock(); save();
      say(`วาง ${BY[id].text} ในช่อง${sideName(k)} หัวข้อ${T[BY[k].row].name}`);
    }
    render(); bump(k);
  }
  function unplace(id) {
    const k = slotOf(id);
    if (!k || !movable(id)) return;
    delete S.place[k]; sel = null; save(); render();
    say('นำกล่องกลับไปที่ถาดแล้ว');
  }
  function bump(k) {
    const el = document.querySelector(`.slot[data-slot="${k}"]`);
    if (!el || reduce.matches) return;
    el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
  }
  function nudge() {
    const t = $('#tray'); t.classList.remove('nudge'); void t.offsetWidth; t.classList.add('nudge');
    say('เลือกกล่องข้อความก่อน แล้วจึงแตะช่อง');
  }

  let suppress = 0;
  document.addEventListener('click', e => {
    if (Date.now() < suppress) return;
    const t = e.target;
    const pl = t.closest('[data-play]');
    if (pl) { if (window.Scene) window.Scene.play(+pl.dataset.play, true); return; }
    const r = t.closest('[data-rm]');
    if (r) { unplace(r.dataset.rm); return; }
    const slot = t.closest('.slot');
    if (slot) {
      const k = slot.dataset.slot, occ = S.place[k];
      if (S.locked) return;
      if (sel && sel !== occ) { place(sel, k); return; }
      if (occ) { pick(occ); return; }
      nudge(); return;
    }
    const c = t.closest('.tray .card');
    if (c) { pick(c.dataset.card); return; }
    if (t.closest('.tray') && sel && slotOf(sel) && !t.closest('button')) { unplace(sel); return; }
    if (sel && !t.closest('.tray, button, input, select, dialog')) { sel = null; render(); }
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && sel) { sel = null; render(); } });

  /* ---------- mouse drag (touch uses tap, so the dock can still scroll) ---------- */
  let drag = null;
  document.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    const c = e.target.closest('.card');
    if (!c || !movable(c.dataset.card)) return;
    const r = c.getBoundingClientRect();
    drag = { id: c.dataset.card, el: c, x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, w: r.width, g: null, over: null };
  });
  addEventListener('pointermove', e => {
    if (!drag) return;
    if (!drag.g) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
      const g = drag.el.cloneNode(true);
      g.classList.add('ghost'); g.classList.remove('sel'); g.style.width = drag.w + 'px';
      document.body.append(g); drag.g = g;
      drag.el.classList.add('lift'); document.body.classList.add('dragging');
    }
    drag.g.style.transform = `translate(${e.clientX - drag.dx}px,${e.clientY - drag.dy}px) rotate(-2deg)`;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const over = el && (el.closest('.slot') || el.closest('.tray'));
    if (over !== drag.over) {
      if (drag.over) drag.over.classList.remove('over');
      if (over) over.classList.add('over');
      drag.over = over;
    }
  });
  addEventListener('pointerup', () => {
    if (!drag) return;
    const d = drag; drag = null;
    if (!d.g) return;
    d.g.remove(); d.el.classList.remove('lift'); document.body.classList.remove('dragging');
    if (d.over) d.over.classList.remove('over');
    suppress = Date.now() + 120;
    if (d.over && d.over.classList.contains('slot')) place(d.id, d.over.dataset.slot);
    else if (d.over) unplace(d.id);
  });

  /* ---------- clock ---------- */
  const RING = 119.4;
  const fmt = s => { s = Math.max(0, Math.round(s)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  function startClock() { if (!S.startAt && !S.locked) { S.startAt = Date.now(); save(); tick(); } }
  /* time is up while still working: the sheet can still be sent, but it counts as Late */
  const overtime = () => !!S.startAt && !S.attempts.length && Date.now() - S.startAt > S.minutes * 60000;
  const isLate = a => !!a && a.used > S.minutes * 60;
  let lastSt = '';
  function tick() {
    const lim = S.minutes * 60, first = S.attempts[0];
    let v, l, st, frac;
    if (!S.startAt) { v = fmt(lim); l = `เวลาทำใบงาน ${S.minutes} นาที`; st = 'idle'; frac = 1; }
    else if (first) { v = fmt(first.used); l = isLate(first) ? 'ใช้เวลา · ส่ง Late' : 'ใช้เวลา · ส่งตรงเวลา'; st = isLate(first) ? 'lated' : 'done'; frac = 1; }
    else {
      const left = lim - (Date.now() - S.startAt) / 1000;
      if (left >= 0) { v = fmt(left); l = 'เหลือเวลา'; st = left < 60 ? 'warn' : 'run'; frac = left / lim; }
      else { v = '+' + fmt(-left); l = 'หมดเวลา · ส่งตอนนี้เป็น Late'; st = 'late'; frac = 0; }
    }
    $('#tVal').textContent = v; $('#tLbl').textContent = l; $('#clock').dataset.s = st;
    $('#ringFg').style.strokeDashoffset = (RING * (1 - frac)).toFixed(1);
    $('#tCtl').hidden = !!S.startAt;
    if (st !== lastSt) {
      if (st === 'late' && lastSt === 'warn') say('หมดเวลา 5 นาทีแล้ว ยังส่งงานได้ แต่จะนับเป็น Late');
      lastSt = st;
      renderTray();
    }
  }
  $('#tStart').addEventListener('click', startClock);
  setInterval(tick, 500);

  /* ---------- student fields ---------- */
  /* class is always ม.4/<room>: students type only the room number */
  const CLS = 'ม.4/';
  const roomOf = v => (String(v || '').match(/(\d{1,2})\s*$/) || [])[1] || '';
  if (!S.attempts.length) { const r = roomOf(S.cls), c = r ? CLS + r : ''; if (c !== S.cls) { S.cls = c; save(); } }
  for (const [id, f] of [['fName', 'name'], ['fCls', 'cls'], ['fNo', 'no']]) {
    const el = document.getElementById(id);
    el.value = f === 'cls' ? roomOf(S.cls) : S[f];
    el.addEventListener('input', () => {
      if (f === 'cls') {
        const d = el.value.replace(/\D/g, '').slice(0, 2);
        if (d !== el.value) el.value = d;
        S.cls = d ? CLS + d : '';
      } else S[f] = el.value;
      el.classList.remove('need'); save();
    });
  }
  $('#who').addEventListener('submit', e => e.preventDefault());

  /* ---------- bottom dock height (narrow screens) ---------- */
  const dockMq = matchMedia('(max-width: 900px)');
  const setDock = () => document.body.style.setProperty('--dock', dockMq.matches ? $('#tray').offsetHeight + 'px' : '0px');
  const dockRo = new ResizeObserver(setDock);
  dockRo.observe($('#tray'));
  dockMq.addEventListener('change', setDock);

  /* ---------- submit, result, reveal, reset ---------- */
  const R = D.rubric;
  const lvS1 = n => R.s1.find(r => n >= r.min);
  const lvA1 = late => R.a1.find(r => late <= r.lateMax);
  const hhmm = ms => new Date(ms).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });

  /* the buttons settle the answer themselves: Chrome may skip a dialog's close event after it is reopened */
  let askRes = null;
  function endAsk(v) {
    const r = askRes; askRes = null;
    const d = $('#dAsk');
    if (d.open) d.close();
    if (r) r(v);
  }
  function ask(title, msg, yes, no) {
    endAsk(false);
    $('#askT').textContent = title; $('#askM').textContent = msg;
    $('#askYes').textContent = yes; $('#askNo').textContent = no;
    $('#dAsk').showModal();
    return new Promise(res => { askRes = res; });
  }
  $('#askYes').addEventListener('click', () => endAsk(true));
  $('#askNo').addEventListener('click', () => endAsk(false));
  $('#dAsk').addEventListener('cancel', e => { e.preventDefault(); endAsk(false); });
  $('#dAsk').addEventListener('close', () => endAsk(false));

  async function submit() {
    if (S.attempts.length && S.locked) { showResult(false); return; }
    if (S.peeked && !S.attempts.length) return;
    const miss = [['fName', S.name.trim(), 'ชื่อ-สกุล'], ['fCls', roomOf(S.cls), 'ห้อง'], ['fNo', S.no.trim(), 'เลขที่']].filter(x => !x[1]);
    if (miss.length) {
      for (const [id] of miss) document.getElementById(id).classList.add('need');
      document.getElementById(miss[0][0]).focus();
      const m = 'กรอก' + miss.map(x => x[2]).join(' ') + 'ด้านบนก่อนส่งงาน';
      $('#hint').textContent = m; say(m);
      return;
    }
    const n = Object.keys(S.place).length;
    if (n < SLOTS.length && !(await ask('ยังวางไม่ครบ', `วางแล้ว ${n} จาก 12 ช่อง ช่องที่ว่างจะนับว่าผิด ต้องการส่งเลยไหม?`, 'ส่งเลย', 'ทำต่อ'))) return;
    const at = Date.now();
    if (!S.startAt) S.startAt = at;
    S.marks = Object.fromEntries(SLOTS.map(k => [k, S.place[k] === k]));
    const score = SLOTS.filter(k => S.marks[k]).length;
    S.attempts.push({ score, at, used: Math.round((at - S.startAt) / 1000), place: { ...S.place }, sent: false });
    S.locked = true; sel = null; save(); render(); tick(); lockWho();
    showResult(true);
    sendAll();
  }

  /* ---------- send attempts to the teacher's score API ---------- */
  let sending = false, sendErr = false;
  function sendUI() {
    const el = $('#rSend'), last = S.attempts[S.attempts.length - 1];
    if (!D.api || !last) { el.hidden = true; return; }
    el.hidden = false;
    const ok = S.attempts.every(a => a.sent || !a.place);
    el.dataset.s = ok ? 'ok' : sending ? 'wait' : sendErr ? 'fail' : 'wait';
    $('#rSendT').textContent = ok ? 'ส่งคะแนนถึงครูแล้ว' : sending ? 'กำลังส่งคะแนนถึงครู…' : sendErr ? 'ยังส่งคะแนนถึงครูไม่ได้ ตรวจอินเทอร์เน็ตแล้วกดส่งอีกครั้ง' : 'รอส่งคะแนนถึงครู';
    $('#rResend').hidden = ok || sending;
  }
  async function sendAll() {
    if (!D.api || sending) return;
    sending = true; sendErr = false; sendUI();
    for (let i = 0; i < S.attempts.length; i++) {
      const a = S.attempts[i];
      if (a.sent || !a.place) continue;
      try {
        const r = await fetch(D.api.replace(/\/$/, '') + '/api/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ name: S.name, cls: S.cls, no: S.no, cid: S.cid, attempt: i + 1, used: a.used, minutes: S.minutes, seen: !!S.seen, place: a.place || {} })
        });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        a.sent = true; save();
      } catch (e) { sendErr = true; break; }
    }
    sending = false; sendUI(); renderTray();
    say(sendErr ? 'ยังส่งคะแนนถึงครูไม่ได้' : 'ส่งคะแนนถึงครูแล้ว');
  }
  function lockWho() {
    const done = S.attempts.length > 0;
    for (const id of ['fName', 'fCls', 'fNo']) document.getElementById(id).readOnly = done;
  }

  const badge = (lab, ok) => `<span class="rb ${ok ? 'y' : 'n'}"><svg><use href="#i-${ok ? 'check' : 'x'}"/></svg>${lab}</span>`;
  function setLv(id, r, pass) {
    const el = $(id);
    el.classList.toggle('no', !pass);
    el.querySelector('b').textContent = r.level;
    el.querySelector('em').textContent = r.label + (pass ? '' : ' · ยังไม่ผ่านเกณฑ์');
  }
  function showResult(anim, open = true) {
    const a0 = S.attempts[0], last = S.attempts[S.attempts.length - 1];
    if (!a0) return;
    const s1 = lvS1(a0.score), a1 = lvA1(Math.max(0, a0.used - S.minutes * 60));
    $('#rName').textContent = S.name.trim() || '–';
    $('#rCls').textContent = `${S.cls.trim() || '–'} · ${S.no.trim() || '–'}`;
    $('#rTime').textContent = `${fmt(a0.used)} จาก ${S.minutes} นาที`;
    $('#rLate').textContent = isLate(a0) ? `Late · เกิน ${fmt(a0.used - S.minutes * 60)}` : 'ส่งตรงเวลา';
    $('#rLate').classList.toggle('late', isLate(a0));
    $('#rAt').textContent = hhmm(a0.at) + ' น.';
    setLv('#rS1', s1, s1.level >= R.passS1);
    setLv('#rA1', a1, a1.level >= R.passA1);
    $('#rRows').innerHTML = T.map(t => `<div class="rr"><svg class="ic"><use href="#${t.icon}"/></svg><span>${esc(t.name)}</span>${badge('เข้า', S.marks[t.key + '-in'])}${badge('ออก', S.marks[t.key + '-out'])}</div>`).join('');
    $('#rRetry').textContent = S.attempts.length > 1 ? `ส่งแก้ครั้งที่ ${S.attempts.length} ถูก ${last.score}/12 · คะแนนและระดับบนบัตรใช้ผลการส่งครั้งแรก` : '';
    $('#rRetry').hidden = S.attempts.length < 2;
    $('#rFix').hidden = last.score === SLOTS.length || !S.locked;
    sendUI();
    $('#pSum').textContent = `ส่งงาน ${hhmm(a0.at)} น.${isLate(a0) ? ' (Late)' : ''} · ถูก ${a0.score}/12 · S1 ระดับ ${s1.level} ${s1.label} · A1 ระดับ ${a1.level} ${a1.label}`;
    const d = $('#dRes');
    if (open && !d.open) d.showModal();
    const el = $('#rScore');
    if (!anim || reduce.matches) { el.textContent = a0.score; return; }
    const t0 = performance.now();
    const step = t => { const p = Math.min(1, (t - t0) / 700); el.textContent = Math.round(a0.score * p); if (p < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }

  function fixWrong() {
    for (const k of SLOTS) if (S.marks && S.marks[k] === false) { delete S.place[k]; delete S.marks[k]; }
    S.locked = false; sel = null; save();
    $('#dRes').close(); render();
    say('นำกล่องที่ผิดกลับไปที่ถาดแล้ว วางใหม่แล้วส่งอีกครั้ง');
    document.querySelector('.sheet').scrollIntoView({ behavior: reduce.matches ? 'auto' : 'smooth', block: 'start' });
  }

  async function copyRes() {
    const a0 = S.attempts[0];
    if (!a0) return;
    const s1 = lvS1(a0.score), a1 = lvA1(Math.max(0, a0.used - S.minutes * 60));
    const lines = [
      'ใบงานที่ 11 ข้อมูลเข้า–ข้อมูลออก (ระบบรถยนต์อัตโนมัติ)',
      `ชื่อ ${S.name.trim()} · ชั้น ${S.cls.trim() || '-'} · เลขที่ ${S.no.trim() || '-'}`,
      `ถูก ${a0.score}/12 · S1 ระดับ ${s1.level} (${s1.label})`,
      `ใช้เวลา ${fmt(a0.used)} จาก ${S.minutes} นาที · ${isLate(a0) ? 'ส่ง Late' : 'ส่งตรงเวลา'} · A1 ระดับ ${a1.level} (${a1.label})`
    ];
    if (S.attempts.length > 1) lines.push(`ส่งแก้ครั้งที่ ${S.attempts.length}: ถูก ${S.attempts[S.attempts.length - 1].score}/12`);
    const txt = lines.join('\n');
    let ok = false;
    try { await navigator.clipboard.writeText(txt); ok = true; }
    catch (e) {
      const ta = document.createElement('textarea');
      ta.value = txt; ta.readOnly = true; ta.style.cssText = 'position:fixed;opacity:0';
      $('#dRes').append(ta); ta.select();
      try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
      ta.remove();
    }
    const sp = $('#rCopy span');
    sp.textContent = ok ? 'คัดลอกแล้ว' : 'คัดลอกไม่ได้';
    setTimeout(() => { sp.textContent = 'คัดลอกผล'; }, 1800);
  }

  async function toggleReveal() {
    if (S.reveal) { S.reveal = false; save(); render(); say('ซ่อนเฉลยแล้ว'); return; }
    if (!S.locked) {
      const msg = 'เฉลยใช้ตอนครูเฉลยร่วมกันในชั้นเรียน ระหว่างนี้ใบงานบนเครื่องนี้จะถูกล็อก'
        + (S.attempts.length ? ' แก้ไขต่อไม่ได้' : ' และส่งงานไม่ได้ ต้องกด “เริ่มใหม่” เพื่อทำอีกครั้ง');
      if (!(await ask('เปิดเฉลย?', msg, 'เปิดเฉลย', 'ยกเลิก'))) return;
      if (!S.attempts.length) S.peeked = S.seen = true;
      S.locked = true;
    }
    S.reveal = true; sel = null; save(); render(); say('เปิดเฉลยแล้ว');
  }

  async function reset() {
    if (!(await ask('เริ่มทำใหม่?', 'กล่องที่วางไว้ เวลา และผลการส่งบนเครื่องนี้จะถูกล้าง ชื่อ ชั้น และเลขที่ยังอยู่เหมือนเดิม', 'เริ่มใหม่', 'ยกเลิก'))) return;
    S = fresh(S); sel = null; save(); lockWho(); sendUI();
    $('#pSum').textContent = '';
    render(); tick();
    if (window.Scene) window.Scene.play(0);
    say('เริ่มใบงานใหม่แล้ว');
  }

  $('#bSubmit').addEventListener('click', submit);
  $('#bReveal').addEventListener('click', toggleReveal);
  $('#bReset').addEventListener('click', reset);
  $('#rFix').addEventListener('click', fixWrong);
  $('#rCopy').addEventListener('click', copyRes);
  $('#rPrint').addEventListener('click', () => { $('#dRes').close(); setTimeout(() => window.print(), 60); });
  /* a hosted page runs in a sandboxed frame where printing is blocked; keep Print for the local file only */
  let framed = true;
  try { framed = window.self !== window.top; } catch (e) { framed = true; }
  if (framed) $('#rPrint').hidden = true;
  $('#rClose').addEventListener('click', () => $('#dRes').close());
  $('#rResend').addEventListener('click', sendAll);
  for (const d of document.querySelectorAll('dialog')) {
    d.addEventListener('click', e => {
      if (e.detail === 0) return;
      const r = d.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) { if (d.id === 'dAsk') endAsk(false); else d.close(); }
    });
  }
  if (S.attempts.length) showResult(false, false);
  lockWho();
  if (S.attempts.some(a => !a.sent && a.place)) setTimeout(sendAll, 800);

  window.App = {
    solved, count: T.length,
    topic: i => T[i],
    onScene: i => document.querySelectorAll('.row').forEach(r => r.classList.toggle('on', +r.dataset.row === i))
  };

  render(); tick();
}
