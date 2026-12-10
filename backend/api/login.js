// POST /api/login { username, password } -> { token, teacher } for the teacher score page.
import { cors, readBody } from '../lib/common.js';
import { checkLogin, sessionSecret, signToken, SESSION_HOURS } from '../lib/auth.js';

export default async function handler(req, res) {
  if (cors(req, res, 'POST,OPTIONS')) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  const secret = sessionSecret();
  if (!secret) return res.status(503).json({ error: 'setup' });

  const b = readBody(req);
  if (!b || !b.username || !b.password) return res.status(400).json({ error: 'body' });

  try {
    const r = await checkLogin(b.username, b.password);
    if (!r.ok) {
      if (r.reason === 'locked') res.setHeader('Retry-After', String(r.retryAfter));
      return res.status(r.reason === 'locked' ? 429 : 401).json({ error: r.reason, retryAfter: r.retryAfter });
    }
    const teacher = { u: r.user.u, name: r.user.name };
    return res.status(200).json({ token: signToken({ u: teacher.u, n: teacher.name }, secret), teacher, hours: SESSION_HOURS });
  } catch (e) {
    console.error('login failed', e && e.message);
    return res.status(500).json({ error: 'store' });
  }
}
