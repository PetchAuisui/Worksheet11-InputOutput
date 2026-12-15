/* ใบงานที่ 11: สถานะงาน การวางกล่อง จับเวลา และบันทึกในเบราว์เซอร์ */
{
  const D = window.WS, T = D.topics;
  const KEY = 'ws11-av-v1';
  const API = (D.api || '').replace(/\/$/, '');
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
  const now = () => Date.now();
  const newId = () => (crypto.randomUUID ? crypto.randomUUID() : now().toString(36) + Math.random().toString(36).slice(2));
  const fresh = (k = {}) => ({
    cid: newId(),
    seed: 1 + Math.floor(Math.random() * 2147483000), place: {}, marks: null,
    name: k.name || '', cls: k.cls || '', no: k.no || '', minutes: D.minutes,
    startAt: null, pausedAt: null, attempts: [], locked: false,
    clip: false // has opened the lesson clip
  });
  /* JSON in web storage; keeps working from memory when the browser blocks it (private mode) */
  const keep = (area, key) => {
    let ram = null, blocked = false;
    return {
      get() { if (blocked) return ram; try { return JSON.parse(window[area].getItem(key) || 'null'); } catch (e) { return ram; } },
      set(v) { ram = v; try { v === null ? window[area].removeItem(key) : window[area].setItem(key, JSON.stringify(v)); } catch (e) { blocked = true; } }
    };
  };
  const sheetBox = keep('localStorage', KEY);
  const outBox = keep('localStorage', 'ws11-outbox');   // finished sheets the score API has not received yet
  const save = () => sheetBox.set(S);
  const outbox = () => { const v = outBox.get(); return Array.isArray(v) ? v : []; };

  let S = (v => v && v.place ? Object.assign(fresh(), v) : fresh())(sheetBox.get());
  /* Opening the site always lets a student start straight away:
     a finished sheet is put away (its unsent scores stay in the outbox), a half-done one can be continued or dropped. */
  {
    for (const k of ['reveal', 'peeked', 'seen']) { if (k === 'peeked' && S[k] && !S.attempts.length) S = fresh(S); delete S[k]; }
    const old = S.attempts.map((a, i) => ({ a, i })).filter(x => x.a.sent === false && x.a.place);
    if (old.length) outBox.set([...outbox(), ...old.map(({ a, i }) => entry(a, i + 1))]);
    const last = S.attempts[S.attempts.length - 1];
    const idle = now() - (S.pausedAt || (last ? last.at : S.startAt) || now());
    if (S.locked || idle > (S.pausedAt ? 12 : 1) * 3600e3) S = fresh();
    if (!S.attempts.length) S.minutes = D.minutes;
    for (const a of S.attempts) delete a.sent;
    save();
  }
  let sel = null;
  let open = true;      // has the teacher left the worksheet open?
  let onStart = true;   // the start screen is showing
  const finished = () => S.attempts.length > 0 && S.locked;
  const placed = () => Object.keys(S.place).length;

  function order() {
    let s = S.seed; const a = SLOTS.slice();
    for (let i = a.length - 1; i > 0; i--) { s = s * 16807 % 2147483647; const j = s % (i + 1); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  const slotOf = id => SLOTS.find(k => S.place[k] === id) || null;
  const fixed = k => S.locked || !!(S.marks && S.marks[k] === true);
  const movable = id => { const k = slotOf(id); return !S.locked && !(k && fixed(k)); };
  const solved = i => !!(S.marks && S.marks[T[i].key + '-in'] && S.marks[T[i].key + '-out']);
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
      el.innerHTML = h;
    }
  }

  function renderTray() {
    const left = order().filter(id => !slotOf(id)), n = SLOTS.length - left.length, done = finished();
    const right = done ? S.attempts[S.attempts.length - 1].score : 0;
    $('#cards').innerHTML = left.length && !done
      ? left.map(cardHTML).join('')
      : `<p class="empty"><svg><use href="#i-check"/></svg>${done ? 'ส่งงานแล้ว' : 'วางครบ 12 กล่องแล้ว กดส่งงานได้เลย'}</p>`;
    $('#left').textContent = done ? '' : `เหลือ ${left.length} กล่อง`;
    $('#hint').textContent = done ? (D.api && unsent() ? 'คะแนนยังไปไม่ถึงครู กดดูผลการตรวจ แล้วกดส่งอีกครั้ง' : right === SLOTS.length ? 'ถูกครบทั้ง 12 ช่อง' : `ถูก ${right} จาก 12 ช่อง กดดูผลการตรวจเพื่อแก้ช่องที่ผิดได้`)
      : overtime() && !sel ? 'หมดเวลาแล้ว ส่งงานได้ แต่จะนับเป็น Late'
      : sel ? (slotOf(sel) ? 'แตะช่องใหม่เพื่อย้าย หรือแตะตรงนี้เพื่อนำกลับ' : 'แตะช่องในตารางที่จะวางกล่องนี้')
      : fine.matches ? 'คลิกกล่อง แล้วคลิกช่องในตาราง (หรือลากไปวาง)' : 'แตะกล่อง แล้วแตะช่องในตาราง';
    const t = $('#tray');
    t.classList.toggle('has-sel', !!sel); t.classList.toggle('is-done', done);
    $('#tray h2').textContent = done ? 'ส่งงานแล้ว' : 'กล่องข้อความ';
    $('#bSubmit span').textContent = done ? 'ดูผลการตรวจ' : `ส่งงาน${overtime() ? ' (Late)' : ''} ${n}/12`;
    $('#bSubmit').classList.toggle('is-late', overtime());
    $('#bPdf').hidden = !S.attempts.length;
    $('#bReset span').textContent = done ? 'ทำใบงานใหม่' : 'เริ่มใหม่';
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

  /* ---------- the question being worked on: yellow in the table, and the one the car scene shows ---------- */
  const todo = i => ['in', 'out'].some(s => { const k = `${T[i].key}-${s}`; return !S.place[k] || !!(S.marks && S.marks[k] === false); }); // empty or wrong
  let onTopic = 0, step = 0;
  /* the next question with something left to do, after i (or i itself when all are done) */
  function nextTopic(i) {
    for (let n = 1; n <= T.length; n++) { const j = (i + n) % T.length; if (todo(j)) return j; }
    return Math.max(0, i);
  }
  function goTopic(i, again) {
    clearTimeout(step);
    if (i !== onTopic || again) window.Scene.play(i, true);
  }
  /* touched a slot of question i; when it is complete, move on to the next one */
  function touched(i) {
    goTopic(i);
    if (!todo(i)) { const j = nextTopic(i); if (j !== i) step = setTimeout(() => { if (!onStart && !$('#dSim').open) goTopic(j); }, 900); }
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
      save();
      say(`วาง ${BY[id].text} ในช่อง${sideName(k)} หัวข้อ${T[BY[k].row].name}`);
    }
    render(); bump(k); touched(BY[k].row);
  }
  function unplace(id) {
    const k = slotOf(id);
    if (!k || !movable(id)) return;
    delete S.place[k]; sel = null; save(); render(); goTopic(BY[k].row);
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
    if (pl) { openSim(+pl.dataset.play); return; }
    const r = t.closest('[data-rm]');
    if (r) { unplace(r.dataset.rm); return; }
    const slot = t.closest('.slot');
    if (slot) {
      const k = slot.dataset.slot, occ = S.place[k];
      if (!sel || S.locked) goTopic(BY[k].row);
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
  const worked = () => (S.pausedAt || now()) - S.startAt; // the clock stands still while the teacher has the worksheet closed
  /* time is up while still working: the sheet can still be sent, but it counts as Late */
  const overtime = () => !!S.startAt && !S.attempts.length && worked() > S.minutes * 60000;
  const isLate = a => !!a && a.used > S.minutes * 60;
  let lastSt = '';
  function tick() {
    const lim = S.minutes * 60, first = S.attempts[0];
    let v, l, st, frac;
    if (!S.startAt) { v = fmt(lim); l = `เวลาทำใบงาน ${S.minutes} นาที`; st = 'idle'; frac = 1; }
    else if (first) { v = fmt(first.used); l = isLate(first) ? 'ใช้เวลา · ส่ง Late' : 'ใช้เวลา · ส่งตรงเวลา'; st = isLate(first) ? 'lated' : 'done'; frac = 1; }
    else {
      const left = lim - worked() / 1000;
      if (left >= 0) { v = fmt(left); l = 'เหลือเวลา'; st = left < 60 ? 'warn' : 'run'; frac = left / lim; }
      else { v = '+' + fmt(-left); l = 'หมดเวลา · ส่งเป็น Late'; st = 'late'; frac = 0; }
    }
    $('#tVal').textContent = v; $('#tLbl').textContent = l; $('#clock').dataset.s = st;
    $('#ringFg').style.strokeDashoffset = (RING * (1 - frac)).toFixed(1);
    if (st !== lastSt) {
      if (st === 'late' && lastSt === 'warn') say(`หมดเวลา ${S.minutes} นาทีแล้ว ยังส่งงานได้ แต่จะนับเป็น Late`);
      lastSt = st;
      renderTray();
    }
  }
  setInterval(tick, 500);

  /* ---------- student fields ---------- */
  /* class is always ม.4/<room>: students type only the room number */
  const CLS = 'ม.4/';
  const roomOf = v => (String(v || '').match(/(\d{1,2})\s*$/) || [])[1] || '';
  const FIELDS = [['fName', 'name', 'ชื่อ-สกุล'], ['fCls', 'cls', 'ห้อง'], ['fNo', 'no', 'เลขที่']];
  const el = id => document.getElementById(id);
  for (const [id, f] of FIELDS) {
    el(id).addEventListener('input', e => {
      const t = e.target;
      if (f === 'cls') {
        const d = t.value.replace(/\D/g, '').slice(0, 2);
        if (d !== t.value) t.value = d;
        S.cls = d ? CLS + d : '';
      } else S[f] = t.value;
      t.classList.remove('need'); $('#whoE').textContent = ''; save();
    });
  }
  function fillWho() {
    const r = roomOf(S.cls);
    S.cls = r ? CLS + r : '';
    for (const [id, f] of FIELDS) { el(id).value = f === 'cls' ? r : S[f]; el(id).readOnly = S.attempts.length > 0; el(id).classList.remove('need'); }
    $('#whoE').textContent = '';
  }
  /* marks the empty fields and returns false when something is missing */
  function whoOk() {
    const miss = FIELDS.filter(([, f]) => !(f === 'cls' ? roomOf(S.cls) : S[f].trim()));
    for (const [id] of FIELDS) el(id).classList.toggle('need', miss.some(m => m[0] === id));
    $('#whoE').textContent = miss.length ? 'กรอก' + miss.map(m => m[2]).join(' และ') + 'ก่อน' : '';
    if (miss.length) el(miss[0][0]).focus();
    return !miss.length;
  }

  /* ---------- screens: start · closed · worksheet ---------- */
  function paint() {
    const v = !open && !finished() ? 'closed' : onStart ? 'start' : 'work', n = placed(), going = !!S.startAt;
    document.body.dataset.view = v;
    $('#start').hidden = v !== 'start'; $('#closed').hidden = v !== 'closed'; $('#work').hidden = v !== 'work';
    $('#clock').hidden = v === 'closed' || (v === 'start' && !going);
    $('#bWho').hidden = v !== 'work';
    $('#bWho').disabled = S.attempts.length > 0;
    $('#whoT').textContent = `${S.name.trim()} · ${S.cls} · เลขที่ ${S.no.trim()}`;
    $('#bWho').setAttribute('aria-label', `${$('#whoT').textContent}${S.attempts.length ? '' : ' แก้ไขชื่อ'}`);
    $('#startH').textContent = going ? 'ทำต่อจากเดิม' : 'เริ่มทำใบงาน';
    $('#whoM').hidden = !going;
    $('#whoM').textContent = S.attempts.length ? 'กำลังแก้ช่องที่ผิดอยู่' : `วางไว้แล้ว ${n} จาก 12 กล่อง${S.pausedAt ? ' เวลาหยุดไว้ให้แล้ว' : ' เวลายังเดินอยู่'}`;
    $('#bStart span').textContent = going ? 'ทำต่อ' : `เริ่มทำใบงาน (${D.minutes} นาที)`;
    $('#start').classList.toggle('going', going);
    $('#bNew').hidden = !going;
    if (v !== 'start') stopClip();
    if (C) {
      $('#clipH').textContent = going ? 'ดูคลิปอีกครั้ง' : 'ดูคลิปก่อนทำใบงาน';
      $('#clipM').textContent = `ยาว${C.long} ${!going ? 'นาฬิกายังไม่เดินจนกว่าจะกดเริ่มทำใบงาน' : S.attempts.length ? '' : 'แต่เวลาทำใบงานยังเดินอยู่'}`;
    }
    $('#closedM').textContent = (going
      ? `งานที่ทำไว้ยังอยู่ครบ วางแล้ว ${n} จาก 12 กล่อง และเวลาหยุดนับแล้ว เมื่อครูเปิดใบงาน หน้านี้จะให้ทำต่อเอง`
      : 'ยังเริ่มทำไม่ได้ เมื่อครูเปิดใบงาน หน้านี้จะให้เริ่มทำเอง').replace('ใบงาน', 'ใบ\u2060งาน'); // keeps the word on one line
    if (v === 'closed') window.Scene.stop();
    else {
      window.Scene.follow(v === 'work');
      if (!$('#dSim').open) stage(v === 'start' ? '#stStart' : '#stWork');
      if (!window.Scene.on) window.Scene.play();
    }
  }
  const toTop = () => scrollTo({ top: 0, behavior: 'instant' });

  /* ---------- the lesson clip: a picture until it is pressed, and gone again (with its sound) once the worksheet starts ---------- */
  const C = D.clip;
  function stopClip() {
    if (!C || $('#clipV .clip-p')) return;
    $('#clipV').innerHTML = `<button type="button" class="clip-p" aria-label="เล่นคลิป ${esc(C.title)}"><img src="https://i.ytimg.com/vi/${C.id}/maxresdefault.jpg" alt=""><span><svg><use href="#i-play"/></svg>เล่น<i>คลิป</i></span></button>`;
  }
  function sawClip() { if (!S.clip) { S.clip = true; save(); } }
  function playClip() {
    sawClip();
    $('#clipV').innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${C.id}?autoplay=1&rel=0&playsinline=1" title="${esc(C.title)}" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>`;
    $('#clip').scrollIntoView({ block: 'nearest' });
    $('#clipV iframe').focus({ preventScroll: true });
  }
  if (C) {
    $('#clipT').textContent = `${C.title} · ${C.by}`;
    $('#clipA').href = `https://www.youtube.com/watch?v=${C.id}`;
    $('#clipA').addEventListener('click', sawClip);
    $('#clipV').addEventListener('click', e => { if (e.target.closest('.clip-p')) playClip(); });
    $('#clip').hidden = $('#clipS').hidden = false;
    stopClip();
  }

  async function begin() {
    if (!whoOk() || busy) return;
    if (C && !S.clip && !S.startAt) {
      const answer = ask('ยังไม่ได้เปิดคลิป', `ดูคลิปก่อนจะทำใบงานได้ง่ายขึ้น ยาว${C.long} และยังไม่จับเวลา`, 'ดูคลิปก่อน', 'ดูแล้ว เริ่มทำเลย');
      $('#askYes').focus(); // Enter watches the clip; it must not start the clock
      const watch = await answer;
      if (watch) playClip();
      if (watch !== false) return; // null: closed without answering
    }
    busy = true; $('#bStart').disabled = true;
    await checkOpen();
    busy = false; $('#bStart').disabled = false;
    if (!open) return;
    if (!S.startAt) S.startAt = now();
    else if (S.pausedAt) S.startAt += now() - S.pausedAt;
    S.pausedAt = null; onStart = false; save();
    render(); paint(); tick(); toTop();
    goTopic(nextTopic(-1), true);
    const c = $('#cards .card'); if (c) c.focus({ preventScroll: true });
    say('เริ่มจับเวลาแล้ว เลือกกล่องข้อความ แล้ววางในช่องของตาราง');
  }
  /* an empty sheet on the start screen, for the same student or the next one */
  function newSheet() {
    S = fresh(); sel = null; onStart = true; save(); stopClip();
    if ($('#dRes').open) $('#dRes').close();
    fillWho(); render(); paint(); tick(); toTop();
    if (fine.matches) el('fName').focus({ preventScroll: true });
  }
  let busy = false;
  $('#who').addEventListener('submit', e => { e.preventDefault(); begin(); });
  $('#bNew').addEventListener('click', newSheet);
  $('#bWho').addEventListener('click', () => { onStart = true; sel = null; render(); paint(); toTop(); el('fName').focus(); });

  /* ---------- the teacher can close the worksheet ---------- */
  function setOpen(v) {
    if (v === open) return;
    open = v;
    if (!v && !finished()) {
      if (S.startAt && !S.attempts.length && !S.pausedAt) { S.pausedAt = now(); save(); }
      onStart = true; sel = null;
      endAsk(null); closeSim();
      say('ครูปิดใบงานแล้ว');
    }
    render(); paint(); tick(); heart();
  }
  /* no answer (no internet) keeps the last known state, so the worksheet still works offline */
  async function checkOpen(wait = 3000) {
    if (!D.api) return open;
    const c = new AbortController(), t = setTimeout(() => c.abort(), wait);
    try {
      const r = await fetch(API + '/api/settings', { signal: c.signal, cache: 'no-store' });
      const s = r.ok ? await r.json() : null;
      if (s && typeof s.open === 'boolean') setOpen(s.open);
    } catch (e) { /* ใช้สถานะล่าสุดที่รู้ */ } finally { clearTimeout(t); }
    return open;
  }
  let beat = 0;
  function heart() {
    clearTimeout(beat);
    beat = setTimeout(async () => {
      if (!document.hidden) { if (!finished()) await checkOpen(); if (outbox().length) await sendAll(); }
      heart();
    }, open ? 25000 : 10000);
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (!finished()) checkOpen(); if (outbox().length) sendAll(); } });
  addEventListener('online', () => { checkOpen(); sendAll(); });
  $('#bCheck').addEventListener('click', async () => {
    const b = $('#bCheck'), sp = b.querySelector('span');
    b.disabled = true; await checkOpen(); b.disabled = false;
    if (!open) { sp.textContent = 'ยังปิดอยู่'; setTimeout(() => { sp.textContent = 'ตรวจอีกครั้ง'; }, 2000); }
  });

  /* ---------- header and bottom dock height ---------- */
  const dockMq = matchMedia('(max-width: 900px)');
  const setDock = () => {
    document.body.style.setProperty('--dock', dockMq.matches ? $('#tray').offsetHeight + 'px' : '0px');
    document.body.style.setProperty('--head', $('.top').offsetHeight + 'px');
  };
  const dockRo = new ResizeObserver(setDock);
  dockRo.observe($('#tray')); dockRo.observe($('.top'));
  dockMq.addEventListener('change', setDock);

  /* ---------- submit, result, reset ---------- */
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
  /* true = yes, false = no, null = closed without choosing */
  function ask(title, msg, yes, no) {
    endAsk(null);
    $('#askT').textContent = title; $('#askM').textContent = msg;
    $('#askYes').textContent = yes; $('#askNo').textContent = no;
    $('#dAsk').showModal();
    return new Promise(res => { askRes = res; });
  }
  $('#askYes').addEventListener('click', () => endAsk(true));
  $('#askNo').addEventListener('click', () => endAsk(false));
  $('#dAsk').addEventListener('cancel', e => { e.preventDefault(); endAsk(null); });
  $('#dAsk').addEventListener('close', () => endAsk(null));

  async function submit() {
    if (finished()) { showResult(false); return; }
    if (busy) return;
    if (!whoOk()) { onStart = true; paint(); whoOk(); return; }
    const n = placed();
    if (n < SLOTS.length && !(await ask('ยังวางไม่ครบ', `วางแล้ว ${n} จาก 12 ช่อง ช่องที่ว่างจะนับว่าผิด ต้องการส่งเลยไหม?`, 'ส่งเลย', 'ทำต่อ'))) return;
    const at = now();
    busy = true; await checkOpen(2500); busy = false;
    if (!open) return; // the closed screen is showing; the cards stay where they are
    S.marks = Object.fromEntries(SLOTS.map(k => [k, S.place[k] === k]));
    const a = { score: SLOTS.filter(k => S.marks[k]).length, at, used: Math.round((at - S.startAt) / 1000), place: { ...S.place } };
    S.attempts.push(a);
    S.locked = true; sel = null; save();
    if (D.api) outBox.set([...outbox(), entry(a, S.attempts.length)]);
    fillWho(); render(); paint(); tick();
    showResult(true);
    sendAll();
  }
  const record = () => ({ name: S.name.trim(), cls: S.cls, no: S.no.trim(), minutes: S.minutes, attempts: S.attempts.map(({ score, at, used, place }) => ({ score, at, used, place })) });

  /* ---------- send finished sheets to the teacher's score API ---------- */
  function entry(a, attempt) { return { cid: S.cid, attempt, at: a.at, name: S.name, cls: S.cls, no: S.no, used: a.used, minutes: S.minutes, place: a.place }; }
  const unsent = () => outbox().some(e => e.cid === S.cid);
  let sending = false, sendErr = '';
  function sendUI() {
    const box = $('#rSend');
    box.hidden = !D.api || !S.attempts.length;
    if (box.hidden) return;
    const ok = !unsent();
    box.dataset.s = ok ? 'ok' : sending || !sendErr ? 'wait' : 'fail';
    $('#rSendT').textContent = ok ? 'ส่งคะแนนถึงครูแล้ว' : sending || !sendErr ? 'กำลังส่งคะแนนถึงครู…'
      : sendErr === 'closed' ? 'ครูปิดรับงานแล้ว คะแนนนี้ยังไม่ถึงครู แจ้งครูได้เลย' : 'ยังส่งคะแนนถึงครูไม่ได้ ตรวจอินเทอร์เน็ตแล้วกดส่งอีกครั้ง';
    $('#rResend').hidden = ok || sending;
  }
  async function sendAll() {
    if (!D.api || sending || !outbox().length) return;
    sending = true; sendErr = ''; sendUI();
    for (const e of outbox()) {
      try {
        const { at, ...d } = e;
        const r = await fetch(API + '/api/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ ...d, ago: Math.max(0, Math.round((now() - at) / 1000)) })
        });
        if (r.status === 403) { sendErr = 'closed'; continue; }
        if (!r.ok && r.status !== 400) throw new Error('HTTP ' + r.status); // 400 = never going to be accepted
        outBox.set(outbox().filter(x => x.cid !== e.cid || x.attempt !== e.attempt));
      } catch (err) { sendErr = 'net'; break; }
    }
    sending = false; sendUI(); renderTray();
    if (S.attempts.length) say(unsent() ? 'ยังส่งคะแนนถึงครูไม่ได้' : 'ส่งคะแนนถึงครูแล้ว');
  }

  const badge = (lab, ok) => `<span class="rb ${ok ? 'y' : 'n'}"><svg><use href="#i-${ok ? 'check' : 'x'}"/></svg>${lab}</span>`;
  function setLv(id, r, pass) {
    const el = $(id);
    el.classList.toggle('no', !pass);
    el.querySelector('b').textContent = r.level;
    el.querySelector('em').textContent = r.label + (pass ? '' : ' · ยังไม่ผ่านเกณฑ์');
  }
  function showResult(anim) {
    const a0 = S.attempts[0], last = S.attempts[S.attempts.length - 1];
    if (!a0) return;
    const s1 = lvS1(a0.score), a1 = lvA1(Math.max(0, a0.used - S.minutes * 60));
    $('#rName').textContent = S.name.trim() || '–';
    $('#rCls').textContent = `${S.cls.trim() || '–'} · เลขที่ ${S.no.trim() || '–'}`;
    $('#rTime').textContent = `${fmt(a0.used)} จาก ${S.minutes} นาที`;
    $('#rLate').textContent = isLate(a0) ? `Late · เกิน ${fmt(a0.used - S.minutes * 60)}` : 'ส่งตรงเวลา';
    $('#rLate').classList.toggle('late', isLate(a0));
    $('#rAt').textContent = hhmm(a0.at) + ' น.';
    setLv('#rS1', s1, s1.level >= R.passS1);
    setLv('#rA1', a1, a1.level >= R.passA1);
    $('#rRows').innerHTML = T.map(t => `<div class="rr"><svg class="ic"><use href="#${t.icon}"/></svg><span>${esc(t.name)}</span>${badge('เข้า', S.marks[t.key + '-in'])}${badge('ออก', S.marks[t.key + '-out'])}</div>`).join('');
    $('#rRetry').textContent = S.attempts.length > 1 ? `ส่งแก้ครั้งที่ ${S.attempts.length} ถูก ${last.score}/12 · คะแนนและระดับด้านบนใช้ผลการส่งครั้งแรก` : '';
    $('#rRetry').hidden = S.attempts.length < 2;
    $('#rFix').hidden = last.score === SLOTS.length || !open;
    sendUI();
    const d = $('#dRes');
    if (!d.open) d.showModal();
    d.scrollTop = 0;
    const n = $('#rScore');
    if (!anim || reduce.matches) { n.textContent = a0.score; return; }
    const t0 = performance.now();
    const step = t => { const p = Math.max(0, Math.min(1, (t - t0) / 700)); n.textContent = Math.round(a0.score * p); if (p < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }

  async function fixWrong() {
    await checkOpen();
    if (!open) { $('#rFix').hidden = true; say('ครูปิดใบงานแล้ว แก้ไม่ได้'); return; }
    for (const k of SLOTS) if (S.marks && S.marks[k] === false) { delete S.place[k]; delete S.marks[k]; }
    S.locked = false; sel = null; save();
    $('#dRes').close(); render(); paint(); toTop(); goTopic(nextTopic(-1), true);
    say('นำกล่องที่ผิดกลับไปที่ถาดแล้ว วางใหม่แล้วส่งอีกครั้ง');
  }

  async function reset() {
    if (finished()) { newSheet(); return; }
    if (!(await ask('เริ่มใหม่?', `กล่องที่วางไว้จะถูกล้าง และเริ่มจับเวลา ${D.minutes} นาทีใหม่`, 'เริ่มใหม่', 'ทำต่อ'))) return;
    S = fresh(S); S.startAt = now(); sel = null; save();
    render(); paint(); tick(); toTop(); goTopic(0, true);
    say('เริ่มใบงานใหม่แล้ว');
  }

  /* ---------- the checked worksheet as a PDF ---------- */
  async function pdf(rec, btn) {
    const sp = btn.querySelector('span'), label = sp.textContent;
    btn.disabled = true; sp.textContent = 'กำลังสร้าง PDF…';
    let note = '';
    try { await window.PDF.save(rec); } catch (e) { console.error(e); note = 'สร้าง PDF ไม่ได้ ลองอีกครั้ง'; }
    btn.disabled = false; sp.textContent = note || label;
    if (note) { say(note); setTimeout(() => { sp.textContent = label; }, 2500); }
  }
  $('#rPdf').addEventListener('click', e => pdf(record(), e.currentTarget));
  $('#bPdf').addEventListener('click', e => pdf(record(), e.currentTarget));

  /* ---------- the car scene: on the page, or in a dialog when the page's scene is out of sight ---------- */
  const wide = matchMedia('(min-width: 901px)');
  function stage(id) { const h = $(id), n = $('#sim'); if (n.parentNode !== h) h.append(n); }
  function openSim(i) {
    const d = $('#dSim'), r = $('#sim').getBoundingClientRect();
    const seen = wide.matches && r.top >= $('.top').offsetHeight - 4 && r.bottom <= innerHeight;
    if (!d.open && !seen) { stage('#stDlg'); d.showModal(); window.Scene.hold(true); }
    window.Scene.play(i, true);
  }
  function closeSim() {
    if (!$('#dSim').open) return;
    $('#dSim').close(); stage('#stWork'); window.Scene.hold(false);
  }
  $('#simX').addEventListener('click', closeSim);
  $('#simBack').addEventListener('click', closeSim);
  $('#dSim').addEventListener('cancel', e => { e.preventDefault(); closeSim(); });

  $('#bSubmit').addEventListener('click', submit);
  $('#bReset').addEventListener('click', reset);
  $('#rFix').addEventListener('click', fixWrong);
  $('#rNew').addEventListener('click', newSheet);
  $('#rClose').addEventListener('click', () => $('#dRes').close());
  $('#rResend').addEventListener('click', sendAll);
  for (const d of document.querySelectorAll('dialog')) {
    d.addEventListener('click', e => {
      if (e.detail === 0) return;
      const r = d.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) { if (d.id === 'dAsk') endAsk(null); else if (d.id === 'dSim') closeSim(); else d.close(); }
    });
  }

  window.App = {
    solved, count: T.length,
    topic: i => T[i],
    onScene: i => { onTopic = i; document.querySelectorAll('.row').forEach(r => r.classList.toggle('on', +r.dataset.row === i)); }
  };

  fillWho(); render(); paint(); tick();
  checkOpen(); heart();
  if (outbox().length) setTimeout(sendAll, 800);
}
