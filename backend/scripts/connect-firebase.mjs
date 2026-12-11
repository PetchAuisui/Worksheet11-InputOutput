// Move the live score store from Vercel Blob to Firebase Firestore. Run once from backend/:
//   node --env-file=.env.local scripts/connect-firebase.mjs <service account key.json>
// The key: Firebase console → Project settings → Service accounts → Generate new private key. Never put it in the repo.
// 1. checks the key by writing to Firestore and reading back   2. copies every submission, the teacher account and the setting
// 3. stores the key in Vercel (production, sensitive) and deploys   4. copies once more, for work handed in meanwhile
// Safe to run again: it only adds what is missing and never changes or deletes anything in either store.
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PROJECT = JSON.parse(readFileSync(new URL('../.firebaserc', import.meta.url), 'utf8')).projects.default;
const API = 'https://worksheet11-scores.vercel.app';
const copyOnly = process.argv.includes('--copy-only');
const file = process.argv.slice(2).find(a => !a.startsWith('--'));
const stop = m => { console.error(`✖ ${m}`); process.exit(1); };

if (!process.env.BLOB_READ_WRITE_TOKEN) stop('BLOB_READ_WRITE_TOKEN is missing: run `vercel env pull .env.local` in backend/ first.');
let key;
try { key = JSON.parse(readFileSync(file, 'utf8')); } catch { stop('give the path of the service account key (.json)'); }
if (key.type !== 'service_account' || key.project_id !== PROJECT) stop(`this key is not a service account key of the project ${PROJECT}`);
process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify(key);

const { listBlobs, place } = await import('../lib/store.js');
const fire = await import('../lib/firestore.js');

async function copy() {
  const docs = await listBlobs('ws11/', { named: true });
  let added = 0;
  for (const [path, rec] of docs) {
    const [col, id] = place(path);
    try { await fire.write(col, id, rec, { create: true }); added++; }
    catch (e) { if (e.code !== 'ALREADY_EXISTS') throw e; }
    if (!(await fire.read(col, id))) throw new Error(`${col}/${id} did not read back`);
  }
  const have = new Set((await fire.list('submissions')).map(r => r.id));
  const missing = docs.filter(([p, r]) => p.startsWith('ws11/subs/') && !have.has(r.id));
  if (missing.length) throw new Error(`${missing.length} submission(s) are missing in Firestore`);
  console.log(`✔ copied ${added} new of ${docs.length} documents; Firestore has ${have.size} submission(s)`);
}
const vercel = (args, input) => spawnSync('npx', ['--yes', 'vercel@65.7.0', ...args],
  { cwd: fileURLToPath(new URL('..', import.meta.url)), input, stdio: [input ? 'pipe' : 'inherit', 'pipe', 'pipe'], encoding: 'utf8' });

try {
  await fire.write('config', 'connection-check', { at: new Date().toISOString() });
  if (!(await fire.read('config', 'connection-check'))) throw new Error('could not read back from Firestore');
  console.log(`✔ the key works with ${PROJECT}`);
  await copy();
  if (!copyOnly) {
    const env = vercel(['env', 'add', 'FIREBASE_SERVICE_ACCOUNT', 'production', '--sensitive', '--force'], process.env.FIREBASE_SERVICE_ACCOUNT);
    if (env.status !== 0) throw new Error(`Vercel did not take the key: ${env.stderr.split('\n').filter(l => /error/i.test(l)).join(' ') || `exit ${env.status}`}`);
    console.log('✔ key stored in Vercel');
    const dep = vercel(['deploy', '--prod', '--yes']);
    if (dep.status !== 0) throw new Error('the deploy failed; the live API still uses the old store. Run this again.');
    const h = await (await fetch(`${API}/api/health`, { cache: 'no-store' })).json();
    if (h.store !== 'firestore' || !h.teacherAccount) throw new Error(`the live API reports store=${h.store}, teacherAccount=${h.teacherAccount}`);
    console.log('✔ the live API now uses Firestore');
    await copy();
  }
  console.log(`Done. Scores: https://console.firebase.google.com/project/${PROJECT}/firestore\nYou can delete the key file from this computer now.`);
} catch (e) { stop(e.message); }
