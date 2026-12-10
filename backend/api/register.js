// POST /api/register { username, name, password, code } -> { token, teacher }
// A teacher creates an account with the registration code the site owner set (env TEACHER_KEY).
import { cors, readBody, text } from '../lib/common.js';
import { Exists } from '../lib/store.js';
import { createUser, normUser, registerCodeOk, sessionSecret, signToken, USER_RE, PASSWORD_MIN, SESSION_HOURS } from '../lib/auth.js';

export default async function handler(req, res) {
  if (cors(req, res, 'POST,OPTIONS')) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const secret = sessionSecret();
  if (!secret) return res.status(503).json({ error: 'setup' });

  const b = readBody(req);
  if (!b) return res.status(400).json({ error: 'body' });
  const code = registerCodeOk(b.code);
  if (code === 'unset') return res.status(503).json({ error: 'setup' });
  if (code === 'bad') return res.status(403).json({ error: 'code' });

  const username = normUser(b.username);
  if (!USER_RE.test(username)) return res.status(400).json({ error: 'username' });
  const password = String(b.password ?? '');
  if (password.length < PASSWORD_MIN || password.length > 200) return res.status(400).json({ error: 'password' });

  try {
    const rec = await createUser({ username, name: text(b.name, 60), password });
    const teacher = { u: rec.u, name: rec.name };
    return res.status(201).json({ token: signToken({ u: teacher.u, n: teacher.name }, secret), teacher, hours: SESSION_HOURS });
  } catch (e) {
    if (e instanceof Exists) return res.status(409).json({ error: 'taken' });
    console.error('register failed', e && e.message);
    return res.status(500).json({ error: 'store' });
  }
}
