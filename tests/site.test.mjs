// Site tests: the worksheet data, the Excel writer and the pages' file links.  npm test (repo root)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { KEYS, MINUTES } from '../backend/lib/common.js';
import { stamp } from '../scripts/stamp.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = f => readFileSync(join(root, f), 'utf8');

function loadScript(file, extra = {}) {
  const ctx = vm.createContext({ TextEncoder, Blob, DataView, ArrayBuffer, Uint8Array, Uint32Array, Math, Date, ...extra });
  ctx.window = ctx;
  vm.runInContext(read(file), ctx, { filename: file });
  return ctx.window;
}
const WS = loadScript('js/data.js').WS;

/* ---------- worksheet data ---------- */
test('six topics, and their keys match the API answer key', () => {
  assert.deepEqual(Array.from(WS.topics, t => t.key), KEYS);
  for (const t of WS.topics) {
    for (const f of ['icon', 'name', 'input', 'output']) assert.ok(String(t[f] || '').trim(), `${t.key}.${f}`);
  }
});
test('time limit is 8 minutes on both the page and the API', () => {
  assert.equal(WS.minutes, 8);
  const html = read('index.html');
  assert.ok(html.includes('>08:00<') && html.includes('มีเวลาทำ 8 นาที') && html.includes('เริ่มทำใบงาน (8 นาที)'), 'the page says the same limit');
  assert.equal(MINUTES, WS.minutes);
});
test('rubric levels are ordered and cover every score and delay', () => {
  const { s1, a1, passS1, passA1 } = WS.rubric;
  assert.equal(s1.at(-1).min, 0);
  assert.ok(s1.every((r, i) => !i || r.min < s1[i - 1].min));
  assert.equal(a1.at(-1).lateMax, Infinity);
  assert.ok([passS1, passA1].every(n => Number.isInteger(n) && n >= 1 && n <= 3));
});
test('the committed page talks to the live API over https', () => {
  assert.match(WS.api, /^https:\/\/[a-z0-9.-]+\.vercel\.app$/, 'js/data.js api must not point at a local test server');
});

/* ---------- Excel writer ---------- */
function unzip(buf) {
  const files = {};
  let off = 0;
  while (buf.readUInt32LE(off) === 0x04034b50) {
    const crc = buf.readUInt32LE(off + 14), size = buf.readUInt32LE(off + 18);
    const nameLen = buf.readUInt16LE(off + 26), extra = buf.readUInt16LE(off + 28);
    assert.equal(buf.readUInt16LE(off + 8), 0, 'stored, not compressed');
    const name = buf.subarray(off + 30, off + 30 + nameLen).toString('utf8');
    const data = buf.subarray(off + 30 + nameLen + extra, off + 30 + nameLen + extra + size);
    assert.equal(zlib.crc32(data), crc, `crc of ${name}`);
    files[name] = data.toString('utf8');
    off += 30 + nameLen + extra + size;
  }
  assert.equal(buf.readUInt32LE(buf.length - 22), 0x06054b50, 'end of central directory');
  assert.equal(buf.readUInt16LE(buf.length - 12), Object.keys(files).length, 'entry count');
  return files;
}
function balanced(xml) {
  const stack = [];
  for (const m of xml.replace(/<\?[^>]*\?>/g, '').matchAll(/<(\/?)([A-Za-z_][\w:.-]*)[^>]*?(\/?)>/g)) {
    if (m[3]) continue;
    if (m[1]) assert.equal(stack.pop(), m[2], 'closing tag matches');
    else stack.push(m[2]);
  }
  assert.equal(stack.length, 0, 'every tag closed');
}

test('Excel file: valid zip, one sheet per room, values escaped, numbers stay numbers', async () => {
  const { XLSX } = loadScript('js/xlsx.js');
  const blob = XLSX.book([
    { name: 'ม.4/1', title: 'ห้อง ม.4/1', note: 'n', head: ['ชั้น', 'เลขที่', 'ชื่อ'], rows: [['ม.4/1', 3, 'มุก <b>ใส</b> & "เพื่อน"'], ['ม.4/1', 12, '']], cols: [10, 7, 30], center: [0, 1] },
    { name: 'ม.4/1', title: 't', note: '', head: ['a'], rows: [] }
  ]);
  const files = unzip(Buffer.from(await blob.arrayBuffer()));
  for (const f of ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml']) {
    assert.ok(files[f], f);
    balanced(files[f]);
  }
  assert.match(files['xl/workbook.xml'], /name="ม\.4-1"/, '/ is not allowed in sheet names');
  assert.match(files['xl/workbook.xml'], /name="ม\.4-1 \(2\)"/, 'duplicate sheet names are made unique');
  const sheet = files['xl/worksheets/sheet1.xml'];
  assert.ok(sheet.includes('มุก &lt;b&gt;ใส&lt;/b&gt; &amp; &quot;เพื่อน&quot;'));
  assert.ok(!sheet.includes('<b>'));
  assert.match(sheet, /<c r="B5" s="5"><v>3<\/v><\/c>/, 'numbers are stored as numbers');
  assert.match(sheet, /<pane ySplit="4"/, 'header row is frozen');
});

/* ---------- PDF of the checked worksheet ---------- */
test('PDF file: every object is where the xref says, one A4 page per image', async () => {
  const { PDF } = loadScript('js/pdf.js');
  const jpeg = n => ({ w: 1654, h: 2339, bytes: new Uint8Array(Array.from({ length: 300 }, (_, i) => (i * 7 + n) % 256)) });
  for (const pages of [1, 2]) {
    const buf = Buffer.from(await PDF.build(Array.from({ length: pages }, (_, i) => jpeg(i)), 'ใบงานที่ 11 กานดา').arrayBuffer());
    const txt = buf.toString('latin1');
    assert.match(txt, /^%PDF-1\.4\n/);
    assert.match(txt, /%%EOF\n$/);
    const xref = +txt.match(/startxref\n(\d+)\n/)[1];
    assert.equal(txt.slice(xref, xref + 4), 'xref');
    const offs = [...txt.slice(xref).matchAll(/(\d{10}) 00000 n /g)].map(m => +m[1]);
    assert.equal(offs.length, 3 + pages * 3);
    offs.forEach((o, i) => assert.ok(txt.startsWith(`${i + 1} 0 obj\n`, o), `object ${i + 1}`));
    assert.equal((txt.match(/\/MediaBox \[0 0 595\.28 841\.89\]/g) || []).length, pages);
    assert.ok(buf.includes(Buffer.from(jpeg(pages - 1).bytes)), 'image bytes are untouched');
    assert.ok(txt.includes(`/Title <FEFF${Buffer.from('ใบงานที่ 11 กานดา', 'utf16le').swap16().toString('hex').toUpperCase()}>`), 'Thai title');
  }
});
test('PDF file name is safe and says whose sheet it is', () => {
  const { PDF } = loadScript('js/pdf.js');
  assert.equal(PDF.fileName({ name: ' กานดา  ใจดี/2 ', cls: 'ม.4/2', no: '12' }), 'ใบงาน11-ม.4-2-เลขที่12-กานดา ใจดี-2.pdf');
});

/* ---------- one row per student ---------- */
test('teacher list: a new sheet replaces the score, a correction does not', () => {
  const { ROSTER } = loadScript('js/roster.js');
  const r = (cid, attempt, score, at, name = 'กานดา') => ({ id: cid + attempt, cid, attempt, score, at: `2026-12-${at}`, name, cls: 'ม.4/2', no: '12' });
  const day1 = r('a', 1, 12, '10T18:44'), day2 = r('b', 1, 9, '11T16:25'), fix = r('b', 2, 11, '11T16:27');
  const [s, ...rest] = ROSTER.students([fix, day1, day2, day2, r('c', 1, 5, '11T10:00', 'ปิติ')]).filter(x => x.f.name === 'กานดา');
  assert.equal(rest.length, 0);
  assert.equal(s.f.score, 9, 'the first submission of the latest sheet counts');
  assert.equal(s.fix.score, 11);
  assert.deepEqual([...s.old].map(x => x.score), [12]);
  assert.equal(s.n, 3, 'a resend of the same submission is counted once');
  const [one] = ROSTER.students([day1]);
  assert.ok(one.f.score === 12 && one.fix === null && one.old.length === 0);
});

/* ---------- pages ---------- */
for (const page of ['index.html', 'teacher/index.html']) {
  test(`${page}: every local script, stylesheet and link exists`, () => {
    const html = read(page);
    const refs = [...html.matchAll(/(?:src|href)="([^"#:]+?)"/g)].map(m => m[1]).filter(r => !r.startsWith('//'));
    assert.ok(refs.length > 2);
    for (const r of refs) assert.ok(existsSync(join(root, dirname(page), r)), `${page} → ${r}`);
    assert.match(html, /<html lang="th">/);
    assert.match(html, /name="viewport"/);
  });
}
test('deploy versions every script and style link, and nothing else', () => {
  for (const page of ['index.html', 'teacher/index.html']) {
    const src = read(page);
    const { html, count } = stamp(src, 'abc1234');
    const refs = [...html.matchAll(/(?:src|href)="((?:\.\.\/)?(?:js|css)\/[^"]+)"/g)].map(m => m[1]);
    assert.ok(count >= 2 && count === refs.length, page);
    for (const r of refs) {
      assert.match(r, /\?v=abc1234$/);
      assert.ok(existsSync(join(root, dirname(page), r.split('?')[0])), r);
    }
    assert.equal(html.replace(/\?v=abc1234/g, ''), src, `${page}: only the links change`);
  }
});
test('teacher page is a login form only: no sign-up', () => {
  const html = read('teacher/index.html'), js = read('js/teacher.js');
  assert.ok(html.includes('id="fIn"'));
  assert.ok(!html.includes('id="fUp"') && !html.includes('สร้างบัญชี') && !html.includes('id="fKey"'));
  assert.ok(!js.includes('/api/register'));
  assert.match(html, /autocomplete="username"/);
  assert.match(html, /autocomplete="current-password"/);
});
test('student page has no time-limit picker', () => {
  assert.ok(!read('index.html').includes('id="fMin"'));
});
test('student page has no answer key and nothing for teachers', () => {
  const html = read('index.html'), js = read('js/app.js');
  assert.ok(!html.includes('id="bReveal"') && !html.includes('เฉลย (ครู)'));
  assert.ok(!/toggleReveal|bReveal|class="ans"/.test(js));
  assert.ok(!/href="[^"]*teacher/.test(html) && !html.includes('เข้าสู่ระบบครู'));
});
test('the ม.4/ prefix never shrinks into the room number', () => {
  const css = read('css/style.css');
  assert.match(css, /\.pre b\{flex:none;/);
  assert.match(css, /\.f \.pre input\{flex:1 1 0;min-width:0;width:auto;/);
});
test('student page starts with the how-to and the form, and the sheet can be closed by the teacher', () => {
  const html = read('index.html');
  const at = id => { const i = html.indexOf(`id="${id}"`); assert.ok(i > 0, id); return i; };
  assert.ok(at('start') < at('who') && at('who') < at('bStart') && at('bStart') < at('work') && at('work') < at('rows'));
  assert.ok(at('closed') && at('rPdf') && at('bPdf'));
  assert.match(read('js/app.js'), /\/api\/settings/);
  assert.ok(read('teacher/index.html').includes('id="bGate"'));
});
test('the lesson clip comes before the how-to and the form, and loads YouTube only when pressed', () => {
  assert.match(WS.clip.id, /^[\w-]{11}$/);
  for (const f of ['title', 'by', 'long']) assert.ok(WS.clip[f], f);
  const html = read('index.html'), js = read('js/app.js');
  assert.ok(html.indexOf('id="clip"') > 0 && html.indexOf('id="clip"') < html.indexOf('class="how"') && html.indexOf('id="clip"') < html.indexOf('id="who"'));
  assert.ok(!html.includes('<iframe'));
  assert.match(js, /youtube-nocookie\.com\/embed\//);
  assert.match(js, /if \(v !== 'start'\) stopClip\(\)/, 'the clip must not keep playing behind the worksheet');
});
test('nothing to read is smaller than 16px on either page', () => {
  for (const f of ['css/style.css', 'css/teacher.css']) {
    for (const m of read(f).matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (/svg\s*$/.test(m[1].trim())) continue; // icons
      for (const z of m[2].matchAll(/font(?:-size)?:[^;]*?(\d+(?:\.\d+)?)px/g)) assert.ok(+z[1] >= 15 && (+z[1] >= 16 || /\.late\b/.test(m[1])), `${f}: ${m[1].trim()} ${z[1]}px`);
    }
  }
});
test('no regular-expression lookbehind: older Safari cannot even load such a script', () => {
  for (const f of ['js/app.js', 'js/pdf.js', 'js/scene.js', 'js/teacher.js', 'js/xlsx.js', 'js/data.js']) assert.ok(!/\(\?<[=!]/.test(read(f)), f);
});
test('/teacher: the old address forwards there, and the page has a way back to the worksheet', () => {
  assert.match(read('teacher.html'), /http-equiv="refresh" content="0; url=teacher\/"/);
  assert.match(read('teacher/index.html'), /<a class="btn back" href="\.\.\/">[\s\S]*?กลับไปใบงาน/);
});
test('the car scene is on the page itself, not only in a dialog', () => {
  const html = read('index.html');
  assert.ok(html.indexOf('id="scene"') > html.indexOf('id="stStart"') && html.indexOf('id="scene"') < html.indexOf('id="work"'));
});
test('teacher can download one student\'s worksheet; the student page no longer shows the last student\'s result', () => {
  const t = read('teacher/index.html'), js = read('js/teacher.js');
  assert.ok(t.indexOf('js/pdf.js') > 0 && t.indexOf('js/pdf.js') < t.indexOf('js/teacher.js'));
  assert.match(js, /data-pdf=/);
  assert.match(js, /PDF\.save\(/);
  assert.ok(!read('index.html').includes('id="lastP"') && !read('js/app.js').includes('lastBox'));
});
