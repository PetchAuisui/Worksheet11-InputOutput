// GET /api/results — every submission, for a signed-in teacher (Authorization: Bearer <token>).
import { listJson } from '../lib/store.js';
import { sessionOf } from '../lib/auth.js';
import { cors, PREFIX } from '../lib/common.js';

export default async function handler(req, res) {
  if (cors(req, res, 'GET,OPTIONS')) return;
  if (req.method !== 'GET') return res.status(405).json({ error: 'method' });

  const s = sessionOf(req);
  if (!s.user) return res.status(s.status).json({ error: s.status === 503 ? 'setup' : 'auth' });

  try {
    const rows = await listJson(PREFIX);
    rows.sort((a, b) => String(a.at).localeCompare(String(b.at)));
    return res.status(200).json({ rows, teacher: s.user });
  } catch (e) {
    console.error('list failed', e && e.message);
    return res.status(500).json({ error: 'store' });
  }
}
