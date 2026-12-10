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
test('time limit is 5 minutes on both the page and the API', () => {
  assert.equal(WS.minutes, 5);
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

/* ---------- pages ---------- */
for (const page of ['index.html', 'teacher.html']) {
  test(`${page}: every local script, stylesheet and link exists`, () => {
    const html = read(page);
    const refs = [...html.matchAll(/(?:src|href)="([^"#:]+?)"/g)].map(m => m[1]).filter(r => !r.startsWith('//'));
    assert.ok(refs.length > 2);
    for (const r of refs) assert.ok(existsSync(join(root, r)), `${page} → ${r}`);
    assert.match(html, /<html lang="th">/);
    assert.match(html, /name="viewport"/);
  });
}
test('deploy versions every script and style link, and nothing else', () => {
  for (const page of ['index.html', 'teacher.html']) {
    const src = read(page);
    const { html, count } = stamp(src, 'abc1234');
    const refs = [...html.matchAll(/(?:src|href)="((?:js|css)\/[^"]+)"/g)].map(m => m[1]);
    assert.ok(count >= 2 && count === refs.length, page);
    for (const r of refs) {
      assert.match(r, /\?v=abc1234$/);
      assert.ok(existsSync(join(root, r.split('?')[0])), r);
    }
    assert.equal(html.replace(/\?v=abc1234/g, ''), src, `${page}: only the links change`);
  }
});
test('teacher page is a login form only: no sign-up', () => {
  const html = read('teacher.html'), js = read('js/teacher.js');
  assert.ok(html.includes('id="fIn"'));
  assert.ok(!html.includes('id="fUp"') && !html.includes('สร้างบัญชี') && !html.includes('id="fKey"'));
  assert.ok(!js.includes('/api/register'));
  assert.match(html, /autocomplete="username"/);
  assert.match(html, /autocomplete="current-password"/);
});
test('student page has no time-limit picker', () => {
  assert.ok(!read('index.html').includes('id="fMin"'));
});
test('student page has no answer key, and a teacher login button instead', () => {
  const html = read('index.html'), js = read('js/app.js');
  assert.ok(!html.includes('id="bReveal"') && !html.includes('เฉลย (ครู)'));
  assert.ok(!/toggleReveal|bReveal|class="ans"/.test(js));
  assert.match(html, /<aside class="teach"[\s\S]*?<a class="btn[^"]*" href="teacher\.html">[\s\S]*?เข้าสู่ระบบครู/);
});
test('the ม.4/ prefix never shrinks into the room number', () => {
  const css = read('css/style.css');
  assert.match(css, /\.pre b\{flex:none;/);
  assert.match(css, /\.f \.pre input\{flex:1 1 0;min-width:0;width:auto;/);
});
