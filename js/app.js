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

  /* ---------- state ---------- */
  const fresh = (k = {}) => ({
    seed: 1 + Math.floor(Math.random() * 2147483000), place: {}, marks: null,
    name: k.name || '', cls: k.cls || '', no: k.no || '', minutes: k.minutes || D.minutes,
    startAt: null, attempts: [], locked: false, reveal: false
  });
  function load() {
    try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); return s && s.place ? Object.assign(fresh(), s) : null; }
    catch (e) { return null; }
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* โหมดส่วนตัว: ทำงานต่อได้แต่ไม่บันทึก */ } }
  let S = load() || fresh();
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
        : `<button type="button" class="ph"${S.locked ? ' disabled' : ''}>วาง${sideName(k)}</button>`;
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
    $('#prog').innerHTML = SLOTS.map(k => `<i class="${S.place[k] ? 'on' : ''}${S.marks ? (S.marks[k] ? ' g' : ' r') : ''}"></i>`).join('');
    $('#hint').textContent = S.locked ? 'ส่งงานแล้ว ดูผล หรือแก้เฉพาะช่องที่ผิดได้'
      : sel ? (slotOf(sel) ? `ย้าย “${BY[sel].text}” → แตะช่องอื่น หรือแตะถาดนี้เพื่อนำกลับ` : `เลือก “${BY[sel].text}” → แตะช่องในตารางเพื่อวาง`)
      : 'แตะกล่องข้อความ แล้วแตะช่องในตารางเพื่อวาง (ใช้เมาส์ลากได้)';
    $('#tray').classList.toggle('has-sel', !!sel);
    $('#bSubmit span').textContent = S.locked ? 'ดูผลการตรวจ' : `ส่งงาน ${n}/12`;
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
  function tick() {
    const lim = S.minutes * 60, first = S.attempts[0];
    let v, l, st, frac;
    if (!S.startAt) { v = fmt(lim); l = 'เวลาทำใบงาน'; st = 'idle'; frac = 1; }
    else if (first) { v = fmt(first.used); l = first.used > lim ? 'ใช้เวลา · ส่งช้า' : 'ใช้เวลา · ส่งแล้ว'; st = 'done'; frac = 1; }
    else {
      const left = lim - (Date.now() - S.startAt) / 1000;
      if (left >= 0) { v = fmt(left); l = 'เหลือเวลา'; st = left < 60 ? 'warn' : 'run'; frac = left / lim; }
      else { v = '+' + fmt(-left); l = 'เกินเวลาแล้ว'; st = 'late'; frac = 0; }
    }
    $('#tVal').textContent = v; $('#tLbl').textContent = l; $('#clock').dataset.s = st;
    $('#ringFg').style.strokeDashoffset = (RING * (1 - frac)).toFixed(1);
    $('#tCtl').hidden = !!S.startAt;
  }
  $('#fMin').value = String(S.minutes);
  $('#fMin').addEventListener('change', e => { S.minutes = +e.target.value; save(); tick(); });
  $('#tStart').addEventListener('click', startClock);
  setInterval(tick, 500);

  /* ---------- student fields ---------- */
  for (const [id, f] of [['fName', 'name'], ['fCls', 'cls'], ['fNo', 'no']]) {
    const el = document.getElementById(id);
    el.value = S[f];
    el.addEventListener('input', () => { S[f] = el.value; el.classList.remove('need'); save(); });
  }
  $('#who').addEventListener('submit', e => e.preventDefault());

  /* ---------- bottom dock height (narrow screens) ---------- */
  const dockMq = matchMedia('(max-width: 900px)');
  const setDock = () => document.body.style.setProperty('--dock', dockMq.matches ? $('#tray').offsetHeight + 'px' : '0px');
  const dockRo = new ResizeObserver(setDock);
  dockRo.observe($('#tray'));
  dockMq.addEventListener('change', setDock);

  window.App = {
    solved, count: T.length,
    topic: i => T[i],
    onScene: i => document.querySelectorAll('.row').forEach(r => r.classList.toggle('on', +r.dataset.row === i))
  };

  render(); tick();
}
