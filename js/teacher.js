/* หน้ารวมคะแนนสำหรับครู: เข้าสู่ระบบด้วยบัญชีครู ดึงผลส่งงานจาก API บน Vercel แล้วสรุปตามเกณฑ์ S1 / A1 */
{
  const D = window.WS, T = D.topics, R = D.rubric;
  const API = (D.api || '').replace(/\/$/, '');
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // the session lasts until the tab closes or the token expires (12 hours); nothing is kept after that
  const SK = 'ws11-teacher-session';
  const sess = {
    get() { try { const v = JSON.parse(sessionStorage.getItem(SK) || 'null'); return v && v.token && v.exp > Date.now() ? v : null; } catch (e) { return null; } },
    set(v) { try { v ? sessionStorage.setItem(SK, JSON.stringify(v)) : sessionStorage.removeItem(SK); } catch (e) { /* ไม่บันทึกก็ใช้ได้ */ } }
  };
  try { sessionStorage.removeItem('ws11-teacher-key'); } catch (e) { /* รหัสครูแบบเดิม */ }
  let session = sess.get(), rows = [], gate = null, timer = 0, busy = false, every = 30; // every: seconds between refreshes, set by the API
  let fresh = new Set(), seen = null; // submissions that arrived since the last refresh are marked for one round

  const lvS1 = n => R.s1.find(r => n >= r.min);
  const lvA1 = late => R.a1.find(r => late <= r.lateMax);
  const fmt = s => { s = Math.max(0, Math.round(s)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  const when = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); };
  const norm = s => String(s ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
  // every class is ม.4/<room>; older or hand-typed values like "4/2" are shown the same way
  const clsOf = c => { const m = String(c ?? '').match(/(\d{1,2})\s*$/); return m ? 'ม.4/' + m[1] : String(c ?? '').trim(); };
  const pct = (a, b) => b ? Math.round(a / b * 100) : 0;

  function msg(t, kind) {
    const m = $('#msg'); m.textContent = t; m.dataset.k = kind || ''; m.hidden = !t;
  }
  // 'auth' shows the login card; 'board' shows the scores
  function screen(mode, note) {
    const on = mode === 'board';
    $('#auth').hidden = on; $('#liveBar').hidden = !on;
    if (!on) { $('#board').hidden = true; msg(''); }
    $('#tName').textContent = on && session ? session.teacher.name : '';
    $('#aNote').textContent = note || ''; $('#aNote').hidden = !note;
  }

  /* one row per student (js/roster.js): the first submission of the latest sheet counts */
  function students(list) {
    return window.ROSTER.students(list).map(s => {
      const f = s.f, lim = (f.minutes || D.minutes) * 60;
      const late = typeof f.late === 'boolean' ? f.late : f.used > lim;
      const s1 = lvS1(f.score), a1 = lvA1(Math.max(0, f.used - lim));
      return { ...s, late, s1, a1, pS1: s1.level >= R.passS1, pA1: a1.level >= R.passA1 };
    });
  }
  const history = s => [
    s.old.length ? `ใบที่ ${s.old.length + 1} · ใบก่อน ${s.old[s.old.length - 1].score}/12` : '',
    s.fix ? `แก้แล้ว ${s.fix.score}/12` : ''
  ].filter(Boolean);

  function view() {
    const all = students(rows);
    const classes = [...new Set(all.map(s => s.f.cls.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'th', { numeric: true }));
    const selEl = $('#fCls'), cur = selEl.value;
    selEl.innerHTML = '<option value="">ทุกห้อง</option>' + classes.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
    selEl.value = classes.includes(cur) ? cur : '';
    const q = norm($('#fQ').value);
    const list = all
      .filter(s => !selEl.value || s.f.cls.trim() === selEl.value)
      .filter(s => !q || norm(s.f.name).includes(q) || norm(s.f.no) === q)
      .sort((a, b) => a.f.cls.localeCompare(b.f.cls, 'th', { numeric: true }) || (parseInt(a.f.no, 10) || 999) - (parseInt(b.f.no, 10) || 999) || a.f.name.localeCompare(b.f.name, 'th'));

    $('#board').hidden = false;
    if (!rows.length) { msg('ยังไม่มีนักเรียนส่งงาน หน้านี้จะอัปเดตเองเมื่อมีคนส่ง', 'info'); }
    else msg('');

    const n = list.length;
    const avg = n ? list.reduce((t, s) => t + s.f.score, 0) / n : 0;
    const p1 = list.filter(s => s.pS1).length, nl = list.filter(s => s.late).length;
    const scope = selEl.value ? `ห้อง ${selEl.value}` : 'ทุกห้อง';
    $('#find').textContent = n ? `${scope}: ผ่าน S1 ${pct(p1, n)}% จากนักเรียน ${n} คน` : `${scope}: ยังไม่มีผลส่งงาน`;
    $('#figs').innerHTML = [
      [n, 'คน', 'ส่งงานแล้ว'],
      [avg.toFixed(1), '/12', 'คะแนนเฉลี่ย'],
      [pct(p1, n), '%', `ผ่าน S1 (${p1} คน)`],
      [pct(n - nl, n), '%', `ส่งตรงเวลา ${D.minutes} นาที · Late ${nl} คน`]
    ].map(([v, u, l]) => `<div class="fig1"><b>${esc(v)}<small>${esc(u)}</small></b><span>${esc(l)}</span></div>`).join('');

    // which topics were hardest (first attempts)
    const rate = side => T.map(t => pct(list.filter(s => s.f.marks && s.f.marks[`${t.key}-${side}`]).length, n));
    const rin = rate('in'), rout = rate('out');
    let worst = -1, wv = 101;
    T.forEach((t, i) => { const v = Math.min(rin[i], rout[i]); if (v < wv) { wv = v; worst = i; } });
    $('#topicNote').textContent = n && worst >= 0 ? `ผิดมากที่สุด: ${T[worst].name} (ถูก ${wv}%)` : 'ยังไม่มีข้อมูล';
    $('#bars').innerHTML = T.map((t, i) => `
      <div class="br">
        <span class="br-n"><svg><use href="#${t.icon}"/></svg>${esc(t.name)}</span>
        <span class="br-b"><i class="b-in" style="width:${rin[i]}%"></i></span><span class="br-v">${rin[i]}%</span>
        <span class="br-b"><i class="b-out" style="width:${rout[i]}%"></i></span><span class="br-v">${rout[i]}%</span>
      </div>`).join('');

    // level distribution
    const dist = (key, levels, label) => {
      const c = levels.map(l => list.filter(s => s[key].level === l.level).length);
      return `<div class="dl"><span class="dl-n">${label}</span><div class="dl-bar">${levels.map((l, i) => c[i] ? `<i class="lv${l.level}" style="flex:${c[i]}" title="${esc(l.label)}">${c[i]}</i>` : '').join('') || '<i class="lv0" style="flex:1">–</i>'}</div>
        <div class="dl-k">${levels.map((l, i) => `<span><i class="lv${l.level}"></i>${l.level} ${esc(l.label)} · ${c[i]} คน</span>`).join('')}</div></div>`;
    };
    $('#dist').innerHTML = dist('s1', R.s1, 'S1 วิเคราะห์และระบุข้อมูลเข้า–ออก') + dist('a1', R.a1, 'A1 ส่งงานตรงต่อเวลา');
    $('#rubNote').textContent = `ผ่านเกณฑ์: S1 ระดับ ${R.passS1} ขึ้นไป · A1 ระดับ ${R.passA1} ขึ้นไป`;

    $('#rows').innerHTML = list.length ? list.map((s, i) => {
      const f = s.f;
      const dots = T.map(t => `<span class="pair">${['in', 'out'].map(sd => `<i class="${f.marks && f.marks[`${t.key}-${sd}`] ? 'y' : 'n'}"></i>`).join('')}</span>`).join('');
      return `<tr${fresh.has(s.last) ? ' class="new"' : ''}>
        <td>${esc(f.cls) || '–'}</td><td class="num">${esc(f.no) || '–'}</td><td class="nm">${esc(f.name)}</td>
        <td class="num"><b>${f.score}</b>/12</td><td><span class="dots" role="img" aria-label="ถูก ${f.score} จาก 12 ช่อง">${dots}</span></td>
        <td><span class="lvb ${s.pS1 ? 'p' : 'f'}">${s.s1.level} ${esc(s.s1.label)}</span></td>
        <td><span class="lvb ${s.pA1 ? 'p' : 'f'}">${s.a1.level} ${esc(s.a1.label)}</span></td>
        <td class="num">${fmt(f.used)}${s.late ? ' <span class="late">Late</span>' : ''}</td><td>${esc(when(f.at))}</td>
        <td class="his">${history(s).join('<br>') || 'ส่งครั้งเดียว'}</td>
        <td class="get"><button type="button" class="btn btn-sm btn-ghost" data-pdf="${i}" aria-label="โหลดใบงาน PDF ของ ${esc(f.name)}"><svg><use href="#i-down"/></svg><span>PDF</span></button></td></tr>`;
    }).join('') : `<tr><td colspan="11" class="empty">${rows.length ? 'ไม่พบนักเรียนตามที่กรอง' : 'ยังไม่มีนักเรียนส่งงาน'}</td></tr>`;
    view.list = list;
    view.all = all;
    $('#bXlsx span').textContent = `ดาวน์โหลด Excel ${selEl.value ? selEl.value : 'ทุกห้อง'}`;
    $('#bXlsx').disabled = !all.some(s => !selEl.value || s.f.cls.trim() === selEl.value);
  }

  async function load(quiet) {
    if (busy) return;
    if (!API) { screen('auth', 'ยังไม่ได้ตั้งที่อยู่ระบบเก็บคะแนน (ค่า api ใน js/data.js)'); return; }
    if (!session) { screen('auth'); return; }
    busy = true;
    if (!quiet) msg('กำลังโหลดคะแนน…', 'info');
    try {
      // the page's own refreshes ask only for what is new (with two minutes of overlap); the button and the first load ask for everything
      const newest = quiet && rows.reduce((m, x) => (String(x.at) > m ? String(x.at) : m), '');
      const since = newest ? '?since=' + encodeURIComponent(new Date(Date.parse(newest) - 120e3).toISOString()) : '';
      const r = await fetch(API + '/api/results' + since, { headers: { Authorization: 'Bearer ' + session.token }, cache: 'no-store' });
      if (r.status === 401) { logout('หมดเวลาเข้าสู่ระบบแล้ว กรุณาเข้าสู่ระบบอีกครั้ง'); return; }
      if (r.status === 503) { msg('ระบบเก็บคะแนนยังตั้งค่าไม่ครบ (SESSION_SECRET) แจ้งผู้ดูแลเว็บ', 'err'); return; }
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const data = await r.json();
      const got = Array.isArray(data.rows) ? data.rows.filter(x => x && typeof x === 'object') : [];
      for (const x of got) x.cls = clsOf(x.cls);
      rows = data.partial ? [...new Map([...rows, ...got].map(x => [x.id || `${x.cid}#${x.attempt}#${x.at}`, x])).values()] : got;
      if (data.poll && data.poll !== every) { every = data.poll; arm(); }
      const was = fresh.size, first = !seen;
      fresh = new Set(seen ? rows.map(x => String(x.at)).filter(t => !seen.has(t)) : []);
      seen = new Set(rows.map(x => String(x.at)));
      // a refresh that started before the button was pressed must not bring the old state back
      if (data.settings && (!gate || String(data.settings.at || '') >= String(gate.at || ''))) gate = data.settings;
      screen('board'); gateUI();
      if (first || !quiet || was || fresh.size || $('#msg').dataset.k === 'err') view(); // nothing new: leave the table alone while someone is using it
      $('#upd').textContent = 'อัปเดตล่าสุด ' + new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch (e) {
      msg('เชื่อมต่อระบบเก็บคะแนนไม่ได้ ตรวจอินเทอร์เน็ตแล้วกดรีเฟรช', 'err');
    } finally { busy = false; }
  }

  /* ---------- open or close the worksheet for every room ---------- */
  function gateUI(note) {
    $('#gate').hidden = !gate;
    if (!gate) return;
    const on = gate.open, t = gate.at ? ` (${on ? 'เปิด' : 'ปิด'}เมื่อ ${when(gate.at)} น.)` : '';
    $('#gate').dataset.s = on ? 'open' : 'closed';
    $('#gIco').setAttribute('href', on ? '#i-unlock' : '#i-lock');
    $('#gT').textContent = on ? 'ใบงานเปิดอยู่' : 'ใบงานปิดอยู่';
    $('#gM').textContent = note || (on ? 'นักเรียนทุกห้องเริ่มทำและส่งงานได้' : 'นักเรียนเริ่มทำหรือส่งงานไม่ได้ งานที่ทำค้างไว้ยังอยู่และหยุดเวลาให้') + t;
    $('#gM').classList.toggle('err', !!note);
    $('#bGate').textContent = on ? 'ปิดใบงาน' : 'เปิดใบงาน';
    $('#bGate').className = 'btn ' + (on ? 'btn-ghost' : 'btn-go');
  }
  $('#bGate').addEventListener('click', async () => {
    const b = $('#bGate');
    b.disabled = true; b.textContent = gate.open ? 'กำลังปิด…' : 'กำลังเปิด…';
    let note = '';
    try {
      const { status, data } = await post('/api/settings', { open: !gate.open }, true);
      if (status === 401) { b.disabled = false; logout('หมดเวลาเข้าสู่ระบบแล้ว กรุณาเข้าสู่ระบบอีกครั้ง'); return; }
      if (status !== 200) throw new Error('HTTP ' + status);
      gate = data;
    } catch (e) { note = 'เปลี่ยนสถานะไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง'; }
    b.disabled = false; gateUI(note);
  });

  /* ---------- teacher accounts ---------- */
  async function post(path, body, signed) {
    const headers = { 'Content-Type': 'application/json' };
    if (signed && session) headers.Authorization = 'Bearer ' + session.token;
    const r = await fetch(API + path, { method: 'POST', headers, body: JSON.stringify(body) });
    let data = {};
    try { data = await r.json(); } catch (e) { /* ไม่มีเนื้อหา */ }
    return { status: r.status, data };
  }
  function start(data) {
    session = { token: data.token, teacher: data.teacher, exp: Date.now() + (data.hours || 12) * 3600e3 - 60e3 };
    sess.set(session);
    $('#inPass').value = '';
    screen('board'); load(false);
  }
  function logout(note) {
    session = null; sess.set(null); rows = []; gate = null; seen = null;
    screen('auth', note); aerr('in', '');
  }
  function aerr(form, text, focus) {
    $(`#${form}Err`).textContent = text || '';
    if (focus) $(focus).focus();
  }
  function lock(form, on) {
    for (const el of $(form).querySelectorAll('input,button')) el.disabled = on;
  }
  $('#fIn').addEventListener('submit', async e => {
    e.preventDefault();
    const u = $('#inUser').value.trim(), p = $('#inPass').value;
    if (!u || !p) return aerr('in', 'กรอกชื่อผู้ใช้และรหัสผ่าน', u ? '#inPass' : '#inUser');
    aerr('in', ''); lock('#fIn', true);
    try {
      const { status, data } = await post('/api/login', { username: u, password: p });
      if (status === 200) { lock('#fIn', false); return start(data); }
      if (status === 401) aerr('in', 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
      else if (status === 429) aerr('in', `ใส่รหัสผ่านผิดหลายครั้ง บัญชีนี้ถูกพักไว้ ลองใหม่ในอีก ${Math.ceil((data.retryAfter || 300) / 60)} นาที`);
      else if (status === 503) aerr('in', 'ระบบยังตั้งค่าไม่ครบ แจ้งผู้ดูแลเว็บ');
      else aerr('in', 'เข้าสู่ระบบไม่ได้ ลองใหม่อีกครั้ง');
    } catch (err) { aerr('in', 'เชื่อมต่อระบบไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่'); }
    lock('#fIn', false);
    if ($('#inErr').textContent) $('#inPass').focus();
  });

  /* ---------- export: one row per student, the first submission of the latest sheet is the official score ---------- */
  const HEAD = ['ชั้น', 'เลขที่', 'ชื่อ-สกุล', 'คะแนน (เต็ม 12)', 'S1 ระดับ', 'S1 ผล', 'A1 ระดับ', 'A1 ผล', 'ผ่านเกณฑ์',
    'เวลาที่ใช้ (นาที:วินาที)', 'สถานะการส่ง', 'ส่งเมื่อ', 'ทำกี่ใบ', 'คะแนนใบก่อนหน้า', 'คะแนนหลังแก้',
    ...T.flatMap(t => [`${t.name} (เข้า)`, `${t.name} (ออก)`])];
  const numOr = v => /^\d+$/.test(String(v ?? '').trim()) ? +v : String(v ?? '').trim();
  const stamp = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' }); };
  const byNo = (a, b) => (parseInt(a.f.no, 10) || 999) - (parseInt(b.f.no, 10) || 999) || a.f.name.localeCompare(b.f.name, 'th');
  const verdict = s => s.pS1 && s.pA1 ? 'ผ่าน' : s.pS1 ? 'ไม่ผ่าน A1' : s.pA1 ? 'ไม่ผ่าน S1' : 'ไม่ผ่าน S1 และ A1';
  const rowOf = s => [s.f.cls, numOr(s.f.no), s.f.name, s.f.score, s.s1.level, s.s1.label, s.a1.level, s.a1.label, verdict(s),
    fmt(s.f.used), s.late ? 'Late' : 'ตรงเวลา', stamp(s.f.at), s.old.length + 1, s.old.length ? s.old[s.old.length - 1].score : '', s.fix ? s.fix.score : '',
    ...T.flatMap(t => ['in', 'out'].map(sd => s.f.marks && s.f.marks[`${t.key}-${sd}`] ? 1 : 0))];

  function sheetOf(cls, list) {
    const n = list.length, p1 = list.filter(s => s.pS1).length, pa = list.filter(s => s.pA1).length, nl = list.filter(s => s.late).length;
    const avg = n ? (list.reduce((t, s) => t + s.f.score, 0) / n).toFixed(1) : '0';
    return {
      name: cls || 'ไม่ระบุห้อง',
      title: `คะแนนใบงานที่ 11 ข้อมูลเข้า–ข้อมูลออก · ${cls ? 'ห้อง ' + cls : 'ไม่ระบุห้อง'}`,
      note: `ส่งงาน ${n} คน · คะแนนเฉลี่ย ${avg}/12 · ผ่าน S1 ${p1} คน · ผ่าน A1 ${pa} คน · ส่ง Late ${nl} คน (เกิน ${D.minutes} นาที) · คะแนนใช้การส่งครั้งแรกของใบล่าสุด`
        + ` · เกณฑ์ S1 ผ่านระดับ ${R.passS1} ขึ้นไป, A1 ผ่านระดับ ${R.passA1} ขึ้นไป · ดาวน์โหลดเมื่อ ${new Date().toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short' })}`,
      head: HEAD,
      rows: list.map(rowOf),
      cols: [10, 7, 30, 10, 8, 16, 8, 20, 18, 13, 12, 18, 8, 12, 11, ...T.flatMap(() => [13, 13])],
      center: [0, 1, 3, 4, 6, 8, 9, 10, 12, 13, 14, ...T.flatMap((_, i) => [15 + i * 2, 16 + i * 2])]
    };
  }

  function downloadXlsx() {
    const want = $('#fCls').value;
    const all = (view.all || []).filter(s => !want || s.f.cls.trim() === want);
    if (!all.length) return;
    const groups = new Map();
    for (const s of all) { const c = s.f.cls.trim(); if (!groups.has(c)) groups.set(c, []); groups.get(c).push(s); }
    const sheets = [...groups].sort((a, b) => (a[0] ? 0 : 1) - (b[0] ? 0 : 1) || a[0].localeCompare(b[0], 'th', { numeric: true })).map(([c, l]) => sheetOf(c, l.sort(byNo)));
    const blob = window.XLSX.book(sheets);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `คะแนนใบงาน11-${(want || 'ทุกห้อง').replace(/[\\/:*?"<>|]/g, '-')}-${new Date().toLocaleDateString('en-CA')}.xlsx`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  /* ---------- one student's checked worksheet, the same file the student gets ---------- */
  $('#rows').addEventListener('click', async e => {
    const b = e.target.closest('[data-pdf]'), s = b && view.list[+b.dataset.pdf];
    if (!s) return;
    const sp = b.querySelector('span');
    b.disabled = true; sp.textContent = 'กำลังสร้าง…';
    try {
      await window.PDF.save({ name: s.f.name, cls: s.f.cls, no: s.f.no, minutes: s.f.minutes || D.minutes,
        attempts: s.sheet.map(r => ({ score: r.score, at: r.at, used: r.used, place: r.place || {} })) });
      sp.textContent = 'PDF';
    } catch (err) { console.error(err); sp.textContent = 'ลองอีกครั้ง'; }
    b.disabled = false;
  });
  $('#bRefresh').addEventListener('click', () => load(false));
  $('#bOut').addEventListener('click', () => logout('ออกจากระบบแล้ว'));
  $('#fCls').addEventListener('change', view);
  $('#fQ').addEventListener('input', view);
  $('#bCopy').addEventListener('click', async () => {
    const sp = $('#bCopy span');
    const cellTxt = v => String(v ?? '').replace(/[\t\r\n]+/g, ' ');
    const tsv = [HEAD, ...(view.list || []).map(rowOf)].map(r => r.map(cellTxt).join('\t')).join('\n');
    try { await navigator.clipboard.writeText(tsv); sp.textContent = 'คัดลอกแล้ว'; }
    catch (e) { sp.textContent = 'คัดลอกไม่ได้'; }
    setTimeout(() => { sp.textContent = 'คัดลอก'; }, 1800);
  });
  $('#bXlsx').addEventListener('click', downloadXlsx);
  function arm() {
    clearInterval(timer);
    if ($('#fAuto').checked) timer = setInterval(() => { if (!document.hidden && session) load(true); }, every * 1000);
  }
  // coming back to this tab shows new submissions at once
  document.addEventListener('visibilitychange', () => { if (!document.hidden && session && $('#fAuto').checked) load(true); });
  $('#fAuto').addEventListener('change', arm);

  arm();
  load(false);
}
