// GET /api/me — who the session token belongs to; the teacher page uses it to resume a session.
import { cors } from '../lib/common.js';
import { sessionOf } from '../lib/auth.js';

export default function handler(req, res) {
  if (cors(req, res, 'GET,OPTIONS')) return;
  if (req.method !== 'GET') return res.status(405).json({ error: 'method' });
  const s = sessionOf(req);
  if (!s.user) return res.status(s.status).json({ error: s.status === 503 ? 'setup' : 'auth' });
  return res.status(200).json({ teacher: s.user });
}
