/* หน้ารวมคะแนนสำหรับครู: ดึงผลส่งงานจาก API บน Vercel แล้วสรุปตามเกณฑ์ S1 / A1 */
{
  const D = window.WS, T = D.topics, R = D.rubric;
  const API = (D.api || '').replace(/\/$/, '');
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const KK = 'ws11-teacher-key';
  const store = {
    get() { try { return sessionStorage.getItem(KK) || ''; } catch (e) { return ''; } },
    set(v) { try { v ? sessionStorage.setItem(KK, v) : sessionStorage.removeItem(KK); } catch (e) { /* ไม่บันทึกก็ใช้ได้ */ } }
  };
  let key = store.get(), rows = [], timer = 0, busy = false;

  const lvS1 = n => R.s1.find(r => n >= r.min);
  const lvA1 = late => R.a1.find(r => late <= r.lateMax);
  const fmt = s => { s = Math.max(0, Math.round(s)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  const when = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); };
  const norm = s => String(s ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
  const pct = (a, b) => b ? Math.round(a / b * 100) : 0;

  function msg(t, kind) {
    const m = $('#msg'); m.textContent = t; m.dataset.k = kind || ''; m.hidden = !t;
  }
  function authed(on) {
    $('#keyF').hidden = on; $('#liveBar').hidden = !on;
  }

  /* one row per student: the first attempt is official, later ones are re-submissions */
  function students(list) {
    const g = new Map();
    for (const r of list) {
      const k = [norm(r.cls), norm(r.no), norm(r.name)].join('|');
      const s = g.get(k) || { all: [] };
      s.all.push(r); g.set(k, s);
    }
    return [...g.values()].map(s => {
      s.all.sort((a, b) => (a.attempt - b.attempt) || String(a.at).localeCompare(String(b.at)));
      const f = s.all[0], l = s.all[s.all.length - 1];
      const s1 = lvS1(f.score), a1 = lvA1(Math.max(0, f.used - f.minutes * 60));
      return { f, l, n: s.all.length, seen: s.all.some(r => r.seen), s1, a1, pS1: s1.level >= R.passS1, pA1: a1.level >= R.passA1 };
    });
  }

  function view() {
    const all = students(rows);
    const classes = [...new Set(all.map(s => s.f.cls.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'th', { numeric: true }));
    const selEl = $('#fCls'), cur = selEl.value;
    selEl.innerHTML = '<option value="">ทุกชั้น</option>' + classes.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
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
    const p1 = list.filter(s => s.pS1).length, pa = list.filter(s => s.pA1).length;
    const scope = selEl.value ? `ชั้น ${selEl.value}` : 'ทุกชั้น';
    $('#find').textContent = n ? `${scope}: ผ่าน S1 ${pct(p1, n)}% จากนักเรียน ${n} คน` : `${scope}: ยังไม่มีผลส่งงาน`;
    $('#figs').innerHTML = [
      [n, 'คน', 'ส่งงานแล้ว'],
      [avg.toFixed(1), '/12', 'คะแนนเฉลี่ย'],
      [pct(p1, n), '%', `ผ่าน S1 (${p1} คน)`],
      [pct(pa, n), '%', `ผ่าน A1 (${pa} คน)`]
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

    $('#rows').innerHTML = list.length ? list.map(s => {
      const f = s.f;
      const dots = T.map(t => `<span class="pair">${['in', 'out'].map(sd => `<i class="${f.marks && f.marks[`${t.key}-${sd}`] ? 'y' : 'n'}"></i>`).join('')}</span>`).join('');
      return `<tr>
        <td>${esc(f.cls) || '–'}</td><td class="num">${esc(f.no) || '–'}</td><td class="nm">${esc(f.name)}${s.seen ? ' <span class="seen" title="เปิดเฉลยบนเครื่องนี้ก่อนส่งงานครั้งแรก แล้วกดเริ่มใหม่">เคยเปิดเฉลย</span>' : ''}</td>
        <td class="num"><b>${f.score}</b>/12</td><td><span class="dots" role="img" aria-label="ถูก ${f.score} จาก 12 ช่อง">${dots}</span></td>
        <td><span class="lvb ${s.pS1 ? 'p' : 'f'}">${s.s1.level} ${esc(s.s1.label)}</span></td>
        <td><span class="lvb ${s.pA1 ? 'p' : 'f'}">${s.a1.level} ${esc(s.a1.label)}</span></td>
        <td class="num">${fmt(f.used)}</td><td>${esc(when(f.at))}</td>
        <td>${s.n > 1 ? `${s.n} ครั้ง · ล่าสุด ${s.l.score}/12` : '–'}</td></tr>`;
    }).join('') : `<tr><td colspan="10" class="empty">${rows.length ? 'ไม่พบนักเรียนตามที่กรอง' : 'ยังไม่มีนักเรียนส่งงาน'}</td></tr>`;
    view.list = list;
  }

  async function load(quiet) {
    if (busy) return;
    if (!API) { msg('ยังไม่ได้ตั้งที่อยู่ระบบเก็บคะแนน (ค่า api ใน js/data.js)', 'err'); return; }
    if (!key) { authed(false); msg('ใส่รหัสครูด้านบนเพื่อดูคะแนนของนักเรียน'); return; }
    busy = true;
    if (!quiet) msg('กำลังโหลดคะแนน…', 'info');
    try {
      const r = await fetch(API + '/api/results', { headers: { 'x-teacher-key': key }, cache: 'no-store' });
      if (r.status === 401) { key = ''; store.set(''); authed(false); $('#board').hidden = true; msg('รหัสครูไม่ถูกต้อง ลองใหม่อีกครั้ง', 'err'); $('#fKey').focus(); return; }
      if (r.status === 503) { authed(false); msg('ยังไม่ได้ตั้งรหัสครูบน Vercel (ตัวแปร TEACHER_KEY)', 'err'); return; }
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const data = await r.json();
      rows = Array.isArray(data.rows) ? data.rows.filter(x => x && typeof x === 'object') : [];
      authed(true); view();
      $('#upd').textContent = 'อัปเดตล่าสุด ' + new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    } catch (e) {
      msg('เชื่อมต่อระบบเก็บคะแนนไม่ได้ ตรวจอินเทอร์เน็ตแล้วกดรีเฟรช', 'err');
    } finally { busy = false; }
  }

  function csv() {
    const head = ['ชั้น', 'เลขที่', 'ชื่อ-สกุล', 'คะแนนครั้งแรก', 'S1', 'A1', 'เวลาที่ใช้', 'ส่งเมื่อ', 'จำนวนครั้งที่ส่ง', 'คะแนนครั้งล่าสุด', 'เปิดเฉลยก่อนส่ง'];
    const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = (view.list || []).map(s => [s.f.cls, s.f.no, s.f.name, s.f.score, `${s.s1.level} ${s.s1.label}`, `${s.a1.level} ${s.a1.label}`, fmt(s.f.used), when(s.f.at), s.n, s.l.score, s.seen ? 'ใช่' : ''].map(q).join(','));
    return [head.map(q).join(','), ...lines].join('\r\n');
  }

  $('#keyF').addEventListener('submit', e => {
    e.preventDefault();
    const v = $('#fKey').value.trim();
    if (!v) { $('#fKey').focus(); return; }
    key = v; store.set(v); $('#fKey').value = ''; load(false);
  });
  $('#bRefresh').addEventListener('click', () => load(false));
  $('#bOut').addEventListener('click', () => { key = ''; store.set(''); rows = []; authed(false); $('#board').hidden = true; msg('ออกจากหน้ารวมคะแนนแล้ว'); });
  $('#fCls').addEventListener('change', view);
  $('#fQ').addEventListener('input', view);
  $('#bCopy').addEventListener('click', async () => {
    const sp = $('#bCopy span');
    try { await navigator.clipboard.writeText(csv().replace(/"/g, '').replace(/,/g, '\t')); sp.textContent = 'คัดลอกแล้ว'; }
    catch (e) { sp.textContent = 'คัดลอกไม่ได้'; }
    setTimeout(() => { sp.textContent = 'คัดลอก'; }, 1800);
  });
  $('#bCsv').addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob(['﻿' + csv()], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = `ใบงาน11-คะแนน-${new Date().toLocaleDateString('en-CA')}.csv`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  });
  function arm() {
    clearInterval(timer);
    if ($('#fAuto').checked) timer = setInterval(() => { if (!document.hidden && key) load(true); }, 20000);
  }
  $('#fAuto').addEventListener('change', arm);

  arm();
  load(false);
}
