// Set (or reset) the teacher account in the live store. Run from backend/:
//   node --env-file=.env.local scripts/set-teacher.mjs            (asks for the password; nothing is echoed)
//   TEACHER_PASSWORD=… node --env-file=.env.local scripts/set-teacher.mjs
// Optional: TEACHER_USER (default "teacher"), TEACHER_NAME (default "Teacher").
// .env.local comes from `vercel env pull` and holds BLOB_READ_WRITE_TOKEN. The password is stored only as a scrypt hash.
import { createInterface } from 'node:readline';
import { readFileSync } from 'node:fs';
import { storeName } from '../lib/store.js';
import { setUser, getUser, verifyPassword, TEACHER, normUser } from '../lib/auth.js';

// Since the move to Firebase, add the service account key: node scripts/set-teacher.mjs --key <service account key.json>
const at = process.argv.indexOf('--key');
if (at > 0) process.env.FIREBASE_SERVICE_ACCOUNT = readFileSync(process.argv[at + 1], 'utf8');
if (!storeName()) {
  console.error('No store: pass --key <service account key.json> (Firebase), or run `vercel env pull .env.local` for the old Blob store.');
  process.exit(1);
}
if (storeName() === 'blob') {
  // the password must land in the store the live API reads
  const live = await fetch('https://worksheet11-scores.vercel.app/api/health').then(r => r.json()).catch(() => ({}));
  if (live.store === 'firestore') { console.error('The live API uses Firebase now: pass --key <service account key.json>.'); process.exit(1); }
}

async function askHidden(q) {
  if (!process.stdin.isTTY) { let s = ''; for await (const c of process.stdin) s += c; return s.replace(/\r?\n$/, ''); }
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  rl._writeToOutput = s => { if (s.includes(q)) process.stdout.write(s); };
  const a = await new Promise(r => rl.question(q, r));
  rl.close(); process.stdout.write('\n');
  return a;
}

const username = normUser(process.env.TEACHER_USER || TEACHER);
const name = process.env.TEACHER_NAME || 'Teacher';
const password = process.env.TEACHER_PASSWORD ?? await askHidden(`Password for ${username}: `);

try {
  await setUser({ username, name, password });
  const back = await getUser(username);
  if (!back || !(await verifyPassword(password, back.hash))) throw new Error('read-back check failed');
  console.log(`✔ account "${username}" (${back.name}) is set; the password was checked against the stored hash`);
} catch (e) {
  console.error(`✖ ${e.message}`);
  process.exit(1);
}
