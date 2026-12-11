/* ใบงานที่ตรวจแล้วเป็น PDF: วาดหน้า A4 ลง canvas (เบราว์เซอร์จัดสระและวรรณยุกต์ไทยให้ถูก) แล้วห่อเป็นไฟล์ PDF ในเครื่อง ไม่ต้องใช้ไลบรารี
   ไฟล์บอกเฉพาะคำตอบของนักเรียนกับเครื่องหมายถูก/ผิด ไม่บอกคำตอบที่ถูกของช่องที่ผิด */
window.PDF = (() => {
  /* ---------- the file: one full-page JPEG per page ---------- */
  const hex16 = s => 'FEFF' + [...Array(s.length).keys()].map(i => s.charCodeAt(i).toString(16).padStart(4, '0')).join('').toUpperCase();
  function build(images, title) {
    const enc = new TextEncoder(), parts = [], at = [];
    let size = 0;
    const put = x => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); size += b.length; };
    const obj = (n, body, stream) => {
      at[n] = size;
      put(`${n} 0 obj\n${body}\n`);
      if (stream) { put('stream\n'); put(stream); put('\nendstream\n'); }
      put('endobj\n');
    };
    const page = i => 4 + i * 3;
    put('%PDF-1.4\n'); put(new Uint8Array([37, 226, 227, 207, 211, 10]));
    obj(1, '<< /Type /Catalog /Pages 2 0 R /Lang (th) /ViewerPreferences << /DisplayDocTitle true >> >>');
    obj(2, `<< /Type /Pages /Count ${images.length} /Kids [${images.map((_, i) => `${page(i)} 0 R`).join(' ')}] >>`);
    obj(3, `<< /Title <${hex16(title)}> >>`);
    images.forEach((m, i) => {
      const n = page(i), draw = enc.encode('q 595.28 0 0 841.89 0 0 cm /Im0 Do Q');
      obj(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im0 ${n + 2} 0 R >> >> /Contents ${n + 1} 0 R >>`);
      obj(n + 1, `<< /Length ${draw.length} >>`, draw);
      obj(n + 2, `<< /Type /XObject /Subtype /Image /Width ${m.w} /Height ${m.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${m.bytes.length} >>`, m.bytes);
    });
    const start = size, count = at.length;
    put(`xref\n0 ${count}\n0000000000 65535 f \n` + at.slice(1).map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join(''));
    put(`trailer\n<< /Size ${count} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${start}\n%%EOF\n`);
    return new Blob(parts, { type: 'application/pdf' });
  }

  /* ---------- the page ---------- */
  const W = 1654, H = 2339, M = 120; // A4 at 200 dpi
  const FONT = '"IBM Plex Sans Thai Looped","Sukhumvit Set","Noto Sans Thai",sans-serif', NUM = `"Chakra Petch",${FONT}`;
  const C = { ink: '#121a2b', muted: '#56627c', line: '#c9d2e2', sign: '#0b4aa8', in: '#1559c7', out: '#c2410c', ok: '#13803a', bad: '#c62828', okBg: '#eef9f1', badBg: '#fdf0f0', head: '#eef3fb' };
  const mmss = s => { s = Math.max(0, Math.round(s)); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };

  function fonts() {
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    const want = ['400', '600', '700'].map(w => document.fonts.load(`${w} 40px "IBM Plex Sans Thai Looped"`, 'กขAb1')).concat(document.fonts.load('700 40px "Chakra Petch"', '12'));
    return Promise.race([Promise.all(want).catch(() => {}), new Promise(r => setTimeout(r, 4000))]);
  }
  /* Thai has no spaces between words: break where the browser's dictionary says */
  const seg = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('th', { granularity: 'word' }) : null;
  const words = t => seg ? [...seg.segment(t)].map(x => x.segment) : (t.match(/\S+\s*|\s+/g) || []);
  function wrap(g, text, max) {
    const out = []; let cur = '';
    for (const w of words(text)) {
      if (cur && g.measureText(cur + w.trimEnd()).width > max) { out.push(cur.trimEnd()); cur = w.trimStart(); }
      else cur += w;
      while (g.measureText(cur).width > max && cur.length > 1) { // one very long word
        let n = cur.length - 1;
        while (n > 1 && g.measureText(cur.slice(0, n)).width > max) n--;
        out.push(cur.slice(0, n)); cur = cur.slice(n);
      }
    }
    if (cur.trim()) out.push(cur.trimEnd());
    return out.length ? out : [''];
  }

  function draw(rec, i) {
    const D = window.WS, R = D.rubric, a = rec.attempts[i], first = rec.attempts[0];
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    const text = (s, x, y, size, o = {}) => {
      g.font = `${o.w || 400} ${size}px ${o.num ? NUM : FONT}`; g.fillStyle = o.c || C.ink; g.textAlign = o.a || 'left';
      g.fillText(s, x, y, o.max); return g.measureText(s).width;
    };
    const box = (x, y, w, h, r, fill, stroke) => {
      g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h);
      if (fill) { g.fillStyle = fill; g.fill(); }
      if (stroke) { g.strokeStyle = stroke; g.lineWidth = 3; g.stroke(); }
    };
    const mark = (x, y, ok) => { // a tick or a cross: readable in black and white too
      g.beginPath(); g.arc(x, y, 27, 0, 7); g.fillStyle = ok ? C.ok : C.bad; g.fill();
      g.beginPath(); g.strokeStyle = '#fff'; g.lineWidth = 7; g.lineCap = 'round'; g.lineJoin = 'round';
      if (ok) { g.moveTo(x - 12, y + 1); g.lineTo(x - 3, y + 10); g.lineTo(x + 13, y - 9); }
      else { g.moveTo(x - 10, y - 10); g.lineTo(x + 10, y + 10); g.moveTo(x + 10, y - 10); g.lineTo(x - 10, y + 10); }
      g.stroke();
    };
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);

    // title
    text('ใบงานที่ 11 ข้อมูลเข้า–ข้อมูลออก', M, 190, 66, { w: 700, c: C.sign });
    text('ระบบรถยนต์อัตโนมัติ · รายวิชาเทคโนโลยีและวิทยาการคำนวณ ม.4', M, 252, 34, { c: C.muted });
    g.fillStyle = C.sign; g.fillRect(M, 290, W - 2 * M, 6);

    // who, when, and the score
    const sx = W - M - 330;
    text('ชื่อ-สกุล', M, 368, 32, { c: C.muted });
    g.font = `600 48px ${FONT}`;
    text(rec.name, M, 428, Math.min(48, 48 * (sx - M - 50) / g.measureText(rec.name).width), { w: 600 }); // a long name gets smaller, never cut
    let x = M;
    for (const [k, v] of [['ชั้น', rec.cls], ['เลขที่', rec.no]]) { x += text(k + ' ', x, 494, 36, { c: C.muted }); x += text(v, x, 494, 40, { w: 600 }) + 60; }
    const late = a0 => a0.used > rec.minutes * 60;
    const when = new Date(a.at).toLocaleString('th-TH', { dateStyle: 'long', timeStyle: 'short' });
    text(`ส่งเมื่อ ${when} น.`, M, 556, 34);
    if (i === 0) {
      const w = text(`ใช้เวลา ${mmss(a.used)} จาก ${rec.minutes} นาที · `, M, 608, 34);
      text(late(a) ? `ส่ง Late (เกิน ${mmss(a.used - rec.minutes * 60)})` : 'ส่งตรงเวลา', M + w, 608, 34, { w: 600, c: late(a) ? C.bad : C.ok });
    } else text(`คะแนนที่ใช้คือผลการส่งครั้งแรก ${first.score}/12`, M, 608, 34, { w: 600 });

    box(sx, 330, 330, 292, 24, C.head, C.sign);
    text(i === 0 ? 'คะแนน' : `ส่งแก้ครั้งที่ ${i + 1}`, sx + 165, 388, 34, { w: 600, a: 'center', c: C.sign });
    const sw = (g.font = `700 140px ${NUM}`, g.measureText(String(a.score)).width), tw = (g.font = `600 56px ${NUM}`, g.measureText('/12').width);
    text(String(a.score), sx + 165 - (sw + tw) / 2, 528, 140, { w: 700, num: 1, c: C.sign });
    text('/12', sx + 165 - (sw + tw) / 2 + sw, 528, 56, { w: 600, num: 1, c: C.muted });
    text('ตรวจแล้ว', sx + 165, 592, 34, { w: 600, a: 'center', c: C.ok });

    let y = 664;
    if (i === 0) {
      const s1 = R.s1.find(r => a.score >= r.min), a1 = R.a1.find(r => Math.max(0, a.used - rec.minutes * 60) <= r.lateMax), half = (W - 2 * M - 24) / 2;
      [['S1 วิเคราะห์และระบุข้อมูลเข้า–ออก', s1, s1.level >= R.passS1], ['A1 ส่งงานตรงต่อเวลา', a1, a1.level >= R.passA1]].forEach(([k, l, ok], j) => {
        const bx = M + j * (half + 24);
        box(bx, y, half, 112, 18, null, C.line);
        text(k, bx + 28, y + 46, 32, { c: C.muted });
        text(`ระดับ ${l.level} ${l.label}${ok ? '' : ' · ยังไม่ผ่านเกณฑ์'}`, bx + 28, y + 92, 36, { w: 600, c: ok ? C.ink : C.bad });
      });
      y += 148;
    }

    // the worksheet, as the student filled it in
    const cols = [392, 511, 511], card = Object.fromEntries(D.topics.flatMap(t => [[t.key + '-in', t.input], [t.key + '-out', t.output]]));
    const left = [M, M + cols[0], M + cols[0] + cols[1]], size = 40, lh = 60;
    g.fillStyle = C.head; g.fillRect(M, y, W - 2 * M, 84);
    text('หัวข้อ', left[0] + 24, y + 55, 36, { w: 600 });
    text('ข้อมูลเข้า (Input)', left[1] + 24, y + 55, 36, { w: 600, c: C.in });
    text('ข้อมูลออก (Output)', left[2] + 24, y + 55, 36, { w: 600, c: C.out });
    const top = y; y += 84;
    for (const t of D.topics) {
      g.font = `600 ${size}px ${FONT}`;
      const name = wrap(g, t.name, cols[0] - 48);
      g.font = `400 ${size}px ${FONT}`;
      const cells = ['in', 'out'].map(s => { const k = `${t.key}-${s}`, id = a.place[k]; return { ok: id === k, id, lines: wrap(g, card[id] || 'ไม่ได้วาง', cols[1] - 116) }; });
      const h = Math.max(192, Math.max(name.length, ...cells.map(q => q.lines.length)) * lh + 44);
      const line = (arr, lx, o) => arr.forEach((s, n) => text(s, lx, y + h / 2 - (arr.length * lh) / 2 + n * lh + 43, size, o));
      cells.forEach((q, j) => { g.fillStyle = q.ok ? C.okBg : C.badBg; g.fillRect(left[j + 1], y, cols[j + 1], h); });
      line(name, left[0] + 24, { w: 600 });
      cells.forEach((q, j) => { mark(left[j + 1] + 50, y + h / 2, q.ok); line(q.lines, left[j + 1] + 94, { c: q.id ? C.ink : C.muted }); });
      g.strokeStyle = C.line; g.lineWidth = 3; g.beginPath(); g.moveTo(M, y); g.lineTo(W - M, y); g.stroke();
      y += h;
    }
    g.strokeStyle = C.line; g.lineWidth = 3; g.strokeRect(M, top, W - 2 * M, y - top);
    g.beginPath(); for (const lx of left.slice(1)) { g.moveTo(lx, top); g.lineTo(lx, y); } g.stroke();

    const pages = rec.attempts.length > 1 ? 2 : 1;
    if (pages > 1) text(i === 0 ? `หน้า 1/2 · ส่งครั้งแรก (ใช้เป็นคะแนน)` : `หน้า 2/2 · ส่งแก้ครั้งที่ ${i + 1}`, W - M, H - 90, 30, { a: 'right', c: C.muted });
    return c;
  }

  const clean = s => String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').replace(/\s+/g, ' ').trim();
  const fileName = rec => `ใบงาน11-${clean(rec.cls)}-เลขที่${clean(rec.no)}-${clean(rec.name)}.pdf`;

  /* first submission, then the latest correction if there is one */
  async function make(rec) {
    await fonts();
    const images = [];
    for (const i of rec.attempts.length > 1 ? [0, rec.attempts.length - 1] : [0]) {
      const c = draw(rec, i);
      const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .9));
      if (!b) throw new Error('canvas');
      images.push({ w: W, h: H, bytes: new Uint8Array(await b.arrayBuffer()) });
      c.width = c.height = 0; // Safari keeps canvas memory until it is emptied
    }
    return build(images, `ใบงานที่ 11 ${rec.name}`);
  }
  async function save(rec) {
    const url = URL.createObjectURL(await make(rec));
    const a = document.createElement('a');
    a.href = url; a.download = fileName(rec);
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  return { build, make, save, fileName };
})();
