// API tests: run the real handlers against the in-memory store.  npm test (from backend/)
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

process.env.WS_STORE = 'memory';
process.env.SESSION_SECRET = 'test-secret-'.padEnd(40, 'x');
process.env.ALLOWED_ORIGINS = 'https://petchauisui.github.io';

const { memoryStore } = await import('../lib/store.js');
const { score, cls, SLOTS, MINUTES, PREFIX } = await import('../lib/common.js');
const { signToken, verifyToken, MAX_FAILS, setUser, TEACHER } = await import('../lib/auth.js');
const submit = (await import('../api/submit.js')).default;
const results = (await import('../api/results.js')).default;
const login = (await import('../api/login.js')).default;
const me = (await import('../api/me.js')).default;
const health = (await import('../api/health.js')).default;
const settings = (await import('../api/settings.js')).default;
const { SETTINGS, GRACE_MS } = await import('../lib/settings.js');

async function call(handler, { method = 'GET', headers = {}, body } = {}) {
  const res = {
    statusCode: 200, headers: {}, body: undefined,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    status(c) { this.statusCode = c; return this; },
    json(o) { this.body = o; return this; },
    end() { return this; }
  };
  await handler({ method, headers, body }, res);
  return res;
}
const ALL = Object.fromEntries(SLOTS.map(k => [k, k]));
const bearer = t => ({ authorization: `Bearer ${t}` });
const PASS = 'correct horse';
const setTeacher = () => setUser({ username: TEACHER, name: 'Teacher', password: PASS });
const signIn = async () => (await call(login, { method: 'POST', body: { username: 'Teacher', password: PASS } })).body.token;

beforeEach(() => memoryStore.clear());

/* ---------- scoring ---------- */
test('score: all correct is 12, swapped pair loses both', () => {
  assert.equal(score(ALL).score, 12);
  const swapped = { ...ALL, 'sun-in': 'voice-in', 'voice-in': 'sun-in' };
  const s = score(swapped);
  assert.equal(s.score, 10);
  assert.equal(s.marks['sun-in'], false);
});
test('score: ignores unknown slots and cards', () => {
  const s = score({ 'gap-in': 'gap-in', 'x': 'gap-out', 'gap-out': '<b>' });
  assert.deepEqual(s.place, { 'gap-in': 'gap-in' });
  assert.equal(s.score, 1);
  assert.equal(score(null).score, 0);
});
test('class is always ม.4/<room>', () => {
  assert.equal(cls('3'), 'ม.4/3');
  assert.equal(cls('4/3'), 'ม.4/3');
  assert.equal(cls('ม.4/12'), 'ม.4/12');
  assert.equal(cls('03'), 'ม.4/3');
  assert.equal(cls(''), '');
});

/* ---------- submit ---------- */
test('submit: stores a server-scored record, on time', async () => {
  const r = await call(submit, { method: 'POST', headers: { origin: 'https://petchauisui.github.io' }, body: JSON.stringify({ name: 'กานดา', cls: '2', no: '7', used: 250, score: 99, place: ALL }) });
  assert.equal(r.statusCode, 200);
  assert.equal(r.body.score, 12);
  assert.equal(r.body.late, false);
  assert.equal(r.headers['access-control-allow-origin'], 'https://petchauisui.github.io');
  const [rec] = [...memoryStore.values()].map(v => JSON.parse(v));
  assert.equal(rec.cls, 'ม.4/2');
  assert.equal(rec.minutes, MINUTES);
  assert.ok([...memoryStore.keys()][0].startsWith(PREFIX));
});
test('submit: over the time limit is Late, whatever minutes the browser sends', async () => {
  const r = await call(submit, { method: 'POST', body: { name: 'ภูมิ', used: MINUTES * 60 + 1, minutes: 60, place: ALL } });
  assert.equal(r.body.late, true);
  const edge = await call(submit, { method: 'POST', body: { name: 'มุก', used: MINUTES * 60, place: ALL } });
  assert.equal(edge.body.late, false);
});
test('submit: rejects a missing name or bad body; no CORS for other sites', async () => {
  assert.equal((await call(submit, { method: 'POST', body: { place: ALL } })).statusCode, 400);
  assert.equal((await call(submit, { method: 'POST', body: '{not json' })).statusCode, 400);
  assert.equal((await call(submit, { method: 'GET' })).statusCode, 405);
  const r = await call(submit, { method: 'OPTIONS', headers: { origin: 'https://evil.example' } });
  assert.equal(r.statusCode, 204);
  assert.equal(r.headers['access-control-allow-origin'], undefined);
});

/* ---------- accounts ---------- */
test('there is no sign-up endpoint', async () => {
  await assert.rejects(import('../api/register.js'));
});
test('the teacher account stores only a hash, and setting it again replaces the password', async () => {
  await setTeacher();
  const stored = JSON.parse(memoryStore.get('ws11/users/teacher.json'));
  assert.ok(stored.hash.startsWith('scrypt$'));
  assert.ok(!JSON.stringify(stored).includes(PASS), 'password is not stored in plain text');
  await setUser({ username: TEACHER, password: 'a new password' });
  assert.equal((await call(login, { method: 'POST', body: { username: 'teacher', password: PASS } })).statusCode, 401);
  assert.equal((await call(login, { method: 'POST', body: { username: 'teacher', password: 'a new password' } })).statusCode, 200);
  await assert.rejects(setUser({ username: TEACHER, password: 'short' }));
});
test('login: "Teacher" with the right password gives a token; wrong password and unknown user do not', async () => {
  await setTeacher();
  const ok = await call(login, { method: 'POST', body: { username: ' Teacher ', password: PASS } });
  assert.equal(ok.statusCode, 200);
  assert.equal(verifyToken(ok.body.token, process.env.SESSION_SECRET).u, 'teacher');
  assert.equal(ok.body.teacher.name, 'Teacher');
  assert.equal((await call(login, { method: 'POST', body: { username: 'teacher', password: 'wrong pass' } })).statusCode, 401);
  assert.equal((await call(login, { method: 'POST', body: { username: 'nobody', password: 'whatever1' } })).statusCode, 401);
});
test(`login: ${MAX_FAILS} wrong passwords lock the account for a while; setting the password again unlocks it`, async () => {
  await setTeacher();
  for (let i = 0; i < MAX_FAILS - 1; i++) {
    assert.equal((await call(login, { method: 'POST', body: { username: 'teacher', password: 'nope-nope' } })).statusCode, 401);
  }
  const locked = await call(login, { method: 'POST', body: { username: 'teacher', password: 'nope-nope' } });
  assert.equal(locked.statusCode, 429);
  assert.ok(Number(locked.headers['retry-after']) > 0);
  const evenRight = await call(login, { method: 'POST', body: { username: 'teacher', password: PASS } });
  assert.equal(evenRight.statusCode, 429);
  await setTeacher();
  assert.equal((await call(login, { method: 'POST', body: { username: 'teacher', password: PASS } })).statusCode, 200);
});

/* ---------- results need a teacher session ---------- */
test('results: 401 without a token, with a forged one, or an expired one', async () => {
  assert.equal((await call(results)).statusCode, 401);
  const forged = signToken({ u: 'krupetch' }, 'some-other-secret-'.padEnd(40, 'y'));
  assert.equal((await call(results, { headers: bearer(forged) })).statusCode, 401);
  const old = signToken({ u: 'krupetch' }, process.env.SESSION_SECRET, Date.now() - 13 * 3600e3);
  assert.equal((await call(results, { headers: bearer(old) })).statusCode, 401);
  const [body, sig] = signToken({ u: 'krupetch' }, process.env.SESSION_SECRET).split('.');
  const tampered = Buffer.from(JSON.stringify({ u: 'admin', exp: Date.now() + 1e9 })).toString('base64url') + '.' + sig;
  assert.equal((await call(results, { headers: bearer(tampered) })).statusCode, 401);
  assert.ok(body);
});
test('results: a signed-in teacher gets every submission, oldest first', async () => {
  await setTeacher();
  const token = await signIn();
  await call(submit, { method: 'POST', body: { name: 'หนึ่ง', cls: '1', no: '1', used: 100, place: ALL } });
  await call(submit, { method: 'POST', body: { name: 'สอง', cls: '1', no: '2', used: MINUTES * 60 + 100, place: {} } });
  const r = await call(results, { headers: bearer(token) });
  assert.equal(r.statusCode, 200);
  assert.equal(r.body.rows.length, 2);
  assert.equal(r.body.teacher.u, 'teacher');
  assert.ok(r.body.rows.every(x => !('hash' in x)), 'no account data in results');
  assert.deepEqual(r.body.rows.map(x => x.late).sort(), [false, true]);
  const who = await call(me, { headers: bearer(token) });
  assert.equal(who.body.teacher.name, 'Teacher');
});
test('results and login refuse to run without SESSION_SECRET', async () => {
  const keep = process.env.SESSION_SECRET;
  delete process.env.SESSION_SECRET;
  try {
    assert.equal((await call(results)).statusCode, 503);
    assert.equal((await call(login, { method: 'POST', body: { username: 'a', password: 'b' } })).statusCode, 503);
  } finally { process.env.SESSION_SECRET = keep; }
});
test('health reports setup without revealing secrets', async () => {
  assert.equal((await call(health)).body.teacherAccount, false);
  await setTeacher();
  const r = await call(health);
  assert.equal(r.body.ok, true);
  assert.equal(r.body.sessionSecret, true);
  assert.equal(r.body.teacherAccount, true);
  assert.equal(r.body.minutes, MINUTES);
  assert.ok(!/scrypt|correct/.test(JSON.stringify(r.body)));
  assert.ok(!JSON.stringify(r.body).includes(process.env.SESSION_SECRET));
});

/* ---------- open / closed worksheet ---------- */
const asTeacher = async () => { await setTeacher(); return bearer(await signIn()); };
const toggle = (headers, open) => call(settings, { method: 'POST', headers, body: { open } });
const send = (extra = {}) => call(submit, { method: 'POST', body: { name: 'กานดา', cls: '2', no: '7', used: 100, place: ALL, ...extra } });

test('settings: open until a teacher closes it; anyone can read, briefly cached', async () => {
  const r = await call(settings);
  assert.equal(r.statusCode, 200);
  assert.equal(r.body.open, true);
  assert.match(r.headers['cache-control'], /s-maxage=10\b/);
  assert.equal((await call(settings, { method: 'DELETE' })).statusCode, 405);
});
test('settings: only a signed-in teacher can change it, and only with a real boolean', async () => {
  assert.equal((await toggle({}, false)).statusCode, 401);
  assert.equal((await toggle(bearer('forged.token'), false)).statusCode, 401);
  const h = await asTeacher();
  for (const bad of ['false', 0, undefined]) assert.equal((await toggle(h, bad)).statusCode, 400);
  assert.equal((await call(settings)).body.open, true);
  const r = await toggle(h, false);
  assert.equal(r.statusCode, 200);
  assert.equal(r.headers['cache-control'], 'no-store');
  assert.equal((await call(settings)).body.open, false);
  const all = await call(results, { headers: h });
  assert.equal(all.body.settings.open, false);
  assert.equal(all.body.settings.at, r.body.at);
});
test('closed: submissions are refused and nothing is stored; reopening accepts them again', async () => {
  const h = await asTeacher();
  await toggle(h, false);
  const rec = JSON.parse(memoryStore.get(SETTINGS));
  memoryStore.set(SETTINGS, JSON.stringify({ ...rec, at: new Date(Date.now() - 10 * 60e3).toISOString() }));
  const r = await send();
  assert.equal(r.statusCode, 403);
  assert.equal(r.body.error, 'closed');
  assert.ok(![...memoryStore.keys()].some(k => k.startsWith(PREFIX)));
  await toggle(h, true);
  assert.equal((await send()).statusCode, 200);
});
test('closed: work finished before the close still counts when it arrives late', async () => {
  const h = await asTeacher();
  await toggle(h, false);
  const rec = JSON.parse(memoryStore.get(SETTINGS));
  memoryStore.set(SETTINGS, JSON.stringify({ ...rec, at: new Date(Date.now() - 10 * 60e3).toISOString() }));
  assert.equal((await send({ ago: 11 * 60 })).statusCode, 200);
  assert.equal((await send({ ago: 10 * 60 - GRACE_MS / 1000 + 5 })).statusCode, 200, 'inside the grace period');
  assert.equal((await send({ ago: 5 * 60 })).statusCode, 403);
  assert.equal((await send({ ago: -999 })).statusCode, 403);
});
