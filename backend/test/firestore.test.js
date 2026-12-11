// Firestore store tests: the real handlers against a tiny stand-in for the Firestore REST API (the calls lib/firestore.js makes).
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

delete process.env.WS_STORE;
delete process.env.BLOB_READ_WRITE_TOKEN;
process.env.SESSION_SECRET = 'test-secret-'.padEnd(40, 'x');

const docs = new Map(); // "collection/id" → fields
let reads = 0;
const server = http.createServer(async (req, res) => {
  let raw = ''; for await (const c of req) raw += c;
  const body = raw ? JSON.parse(raw) : null;
  const url = new URL(req.url, 'http://x');
  const send = (s, o) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
  const root = '/v1/projects/worksheet11-scores/databases/(default)/documents';
  if (!decodeURIComponent(url.pathname).startsWith(root)) return send(404, {});
  const path = decodeURIComponent(url.pathname).slice(root.length);
  if (req.method === 'POST' && path === ':runQuery') {
    const q = body.structuredQuery, col = q.from[0].collectionId, min = q.where ? q.where.fieldFilter.value.stringValue : '';
    const hit = [...docs].filter(([k, f]) => k.startsWith(col + '/') && f.at && f.at.stringValue >= min)
      .sort((a, b) => (a[1].at.stringValue < b[1].at.stringValue ? -1 : 1));
    reads += hit.length;
    return send(200, hit.length ? hit.map(([, fields]) => ({ document: { fields } })) : [{ readTime: 'now' }]);
  }
  const key = path.slice(1);
  if (req.method === 'POST') {
    const k = `${key}/${url.searchParams.get('documentId')}`;
    if (docs.has(k)) return send(409, { error: { code: 409, status: 'ALREADY_EXISTS' } });
    docs.set(k, body.fields); return send(200, { fields: body.fields });
  }
  if (req.method === 'PATCH') { docs.set(key, body.fields); return send(200, { fields: body.fields }); }
  return docs.has(key) ? send(200, { fields: docs.get(key) }) : send(404, { error: { code: 404, status: 'NOT_FOUND' } });
});
before(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  process.env.FIRESTORE_EMULATOR_HOST = `127.0.0.1:${server.address().port}`;
});
after(() => server.close());
beforeEach(() => { docs.clear(); reads = 0; });

const { putJson, getJson, place, storeName, Exists } = await import('../lib/store.js');
const { toFields, fromFields } = await import('../lib/firestore.js');
const { setUser, TEACHER } = await import('../lib/auth.js');
const { SLOTS } = await import('../lib/common.js');
const load = async n => (await import(`../api/${n}.js`)).default;
async function call(name, { method = 'GET', headers = {}, body, url = '/' } = {}) {
  const res = { statusCode: 200, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(o) { this.body = o; return this; }, end() { return this; } };
  await (await load(name))({ method, headers, body, url }, res);
  return res;
}

test('records survive the trip through Firestore values', () => {
  const r = { v: 2, name: 'กานดา "ใจดี"', score: 9, late: false, half: 1.5, none: null, marks: { 'gap-in': true }, list: [1, 'ก'], empty: {} };
  assert.deepEqual(fromFields(JSON.parse(JSON.stringify(toFields(r)))), r);
});
test('pathnames map to readable collections', () => {
  assert.deepEqual(place('ws11/subs/17-abc.json'), ['submissions', '17-abc']);
  assert.deepEqual(place('ws11/users/teacher.json'), ['users', 'teacher']);
  assert.deepEqual(place('ws11/settings.json'), ['config', 'settings']);
});
test('create refuses to replace a document; overwrite replaces it; a missing one is null', async () => {
  assert.equal(storeName(), 'firestore');
  await putJson('ws11/users/x.json', { a: 1 });
  await assert.rejects(putJson('ws11/users/x.json', { a: 2 }), Exists);
  await putJson('ws11/users/x.json', { a: 3 }, { overwrite: true });
  assert.deepEqual(await getJson('ws11/users/x.json'), { a: 3 });
  assert.equal(await getJson('ws11/users/none.json'), null);
});
test('a student submits, the teacher signs in, sees it, closes the worksheet, and only new work is read afterwards', async () => {
  await setUser({ username: TEACHER, name: 'Teacher', password: 'correct horse' });
  const place = Object.fromEntries(SLOTS.map(k => [k, k]));
  const sub = (name, cid) => call('submit', { method: 'POST', body: JSON.stringify({ name, cls: '2', no: '1', cid, attempt: 1, used: 60, place }) });
  assert.equal((await sub('กานดา', 'a')).body.score, 12);
  const headers = { authorization: `Bearer ${(await call('login', { method: 'POST', body: { username: 'Teacher', password: 'correct horse' } })).body.token}` };
  const all = (await call('results', { headers })).body;
  assert.ok(all.rows.length === 1 && all.rows[0].name === 'กานดา' && all.rows[0].cls === 'ม.4/2' && all.partial === false && all.poll === 10);

  await new Promise(r => setTimeout(r, 5));
  const since = new Date().toISOString();
  await sub('ปิติ', 'b');
  reads = 0;
  const part = (await call('results', { headers, url: `/api/results?since=${encodeURIComponent(since)}` })).body;
  assert.ok(part.partial && part.rows.length === 1 && part.rows[0].name === 'ปิติ');
  assert.equal(reads, 1, 'only the new submission is read');
  assert.equal((await call('results', { headers, url: '/api/results?since=nonsense' })).body.rows.length, 2);

  assert.equal((await call('settings', { method: 'POST', headers, body: { open: false } })).body.open, false);
  // closed a minute ago: past the 30 seconds of grace
  await putJson('ws11/settings.json', { open: false, at: new Date(Date.now() - 60e3).toISOString() }, { overwrite: true });
  assert.equal((await sub('มานะ', 'c')).statusCode, 403);
  assert.equal((await call('health')).body.store, 'firestore');
});
