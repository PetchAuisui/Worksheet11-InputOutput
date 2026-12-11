// Post-deploy smoke test against the live services. Read-only: it never creates accounts or submissions.
//   node scripts/smoke.mjs            both
//   node scripts/smoke.mjs api|site   one of them
// Env: API_URL, SITE_URL (defaults below), EXPECT_SHA (site: the commit that should be live).
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const API = (process.env.API_URL || 'https://worksheet11-scores.vercel.app').replace(/\/$/, '');
const SITE = (process.env.SITE_URL || 'https://petchauisui.github.io/Worksheet11-InputOutput').replace(/\/$/, '');
const ORIGIN = new URL(SITE).origin;
const which = process.argv[2] || 'all';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let failed = 0;

async function check(name, fn, { tries = 1, wait = 10000 } = {}) {
  for (let i = 1; i <= tries; i++) {
    try { await fn(); console.log(`✔ ${name}`); return; }
    catch (e) {
      if (i === tries) { failed++; console.log(`::error title=Smoke test failed::${name}: ${e.message}`); return; }
      console.log(`… ${name}: ${e.message} (retry ${i}/${tries - 1})`);
      await sleep(wait);
    }
  }
}
const expect = (cond, msg) => { if (!cond) throw new Error(msg); };
const get = (url, init) => fetch(url, { cache: 'no-store', ...init });

if (which === 'all' || which === 'api') {
  await check('API health: storage, session secret and Teacher account set up, 5-minute limit', async () => {
    const r = await get(`${API}/api/health`);
    expect(r.ok, `HTTP ${r.status}`);
    const h = await r.json();
    expect(h.ok && h.storage, 'storage not configured');
    expect(h.sessionSecret, 'SESSION_SECRET missing');
    expect(h.teacherAccount === true, 'the teacher account is not set (backend/scripts/set-teacher.mjs)');
    expect(h.minutes === 5, `minutes is ${h.minutes}`);
  }, { tries: 6 });
  await check('results need a teacher login', async () => {
    const r = await get(`${API}/api/results`);
    expect(r.status === 401, `expected 401, got ${r.status}`);
  });
  await check('a forged token is refused', async () => {
    const r = await get(`${API}/api/results`, { headers: { Authorization: 'Bearer eyJ1IjoiYWRtaW4ifQ.forged' } });
    expect(r.status === 401, `expected 401, got ${r.status}`);
  });
  await check('the open/closed setting can be read by anyone', async () => {
    const r = await get(`${API}/api/settings`, { headers: { Origin: ORIGIN } });
    expect(r.ok, `HTTP ${r.status}`);
    expect(typeof (await r.json()).open === 'boolean', 'no open flag');
    expect(r.headers.get('access-control-allow-origin') === ORIGIN, 'the site is not allowed to read it');
  }, { tries: 3 });
  await check('only a teacher can open or close the worksheet', async () => {
    const r = await get(`${API}/api/settings`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"open":true}' });
    expect(r.status === 401, `expected 401, got ${r.status}`);
  });
  await check('unknown user cannot log in', async () => {
    const r = await get(`${API}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'smoke-no-such-user', password: 'not-a-real-password' }) });
    expect(r.status === 401, `expected 401, got ${r.status}`);
  });
  await check('sign-up is gone', async () => {
    const r = await get(`${API}/api/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    expect(r.status === 404, `expected 404, got ${r.status}`);
  });
  await check(`CORS allows ${ORIGIN}`, async () => {
    const r = await get(`${API}/api/results`, { method: 'OPTIONS', headers: { Origin: ORIGIN, 'Access-Control-Request-Method': 'GET', 'Access-Control-Request-Headers': 'authorization' } });
    expect(r.headers.get('access-control-allow-origin') === ORIGIN, `allow-origin is ${r.headers.get('access-control-allow-origin')}`);
    expect(/authorization/i.test(r.headers.get('access-control-allow-headers') || ''), 'authorization header not allowed');
  });
  await check('CORS refuses other sites', async () => {
    const r = await get(`${API}/api/results`, { method: 'OPTIONS', headers: { Origin: 'https://example.com' } });
    expect(!r.headers.get('access-control-allow-origin'), 'other origins must not be allowed');
  });
}

if (which === 'all' || which === 'site') {
  // GitHub Pages can take a minute to serve a new deploy: compare the live data.js with this checkout's.
  const local = (() => { try { return createHash('sha256').update(readFileSync(new URL('../js/data.js', import.meta.url))).digest('hex'); } catch { return null; } })();
  await check('site serves this commit', async () => {
    const r = await get(`${SITE}/js/data.js?v=${Date.now()}`);
    expect(r.ok, `HTTP ${r.status}`);
    const body = Buffer.from(await r.arrayBuffer());
    if (local) expect(createHash('sha256').update(body).digest('hex') === local, 'live js/data.js differs from the repo');
    expect(body.toString('utf8').includes(`api: '${API}'`), `data.js does not point at ${API}`);
  }, { tries: 12, wait: 10000 });
  const ver = (process.env.EXPECT_SHA || '').slice(0, 7);
  if (ver) {
    for (const page of ['/', '/teacher/']) {
      await check(`site ${page} links this commit's scripts (?v=${ver})`, async () => {
        const html = await (await get(`${SITE}${page}?v=${Date.now()}`)).text();
        const refs = [...html.matchAll(/(?:src|href)="((?:\.\.\/)?(?:js|css)\/[^"]+)"/g)].map(m => m[1]);
        expect(refs.length > 2, 'no script links found');
        const stale = refs.filter(r => !r.endsWith(`?v=${ver}`));
        expect(!stale.length, `not versioned: ${stale.join(', ')}`);
      }, { tries: 12, wait: 10000 });
    }
  }
  for (const [path, marker] of [['/', 'id="bStart"'], ['/teacher', 'teacher'], ['/teacher/', 'id="bGate"'], ['/teacher.html', 'url=teacher/'], ['/js/roster.js', 'window.ROSTER'], ['/js/pdf.js', 'window.PDF'], ['/js/app.js', 'sendAll'], ['/js/teacher.js', '/api/login'], ['/js/xlsx.js', 'window.XLSX'], ['/css/style.css', '.clock'], ['/css/teacher.css', '.auth-card']]) {
    await check(`site ${path}`, async () => {
      const r = await get(`${SITE}${path}?v=${Date.now()}`);
      expect(r.ok, `HTTP ${r.status}`);
      expect((await r.text()).includes(marker), `missing ${marker}`);
    }, { tries: 3, wait: 5000 });
  }
  await check('backend code is not published on the site', async () => {
    const r = await get(`${SITE}/backend/api/login.js`);
    expect(r.status === 404, `expected 404, got ${r.status}`);
  });
}

console.log(failed ? `${failed} check(s) failed` : 'all checks passed');
process.exit(failed ? 1 : 0);
