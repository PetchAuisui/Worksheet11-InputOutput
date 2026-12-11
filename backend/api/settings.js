// GET  /api/settings — is the worksheet open? Public and cached for a few seconds: every open student page asks.
// POST /api/settings {open} — open or close it, for a signed-in teacher (Authorization: Bearer <token>).
import { getSettings, setOpen } from '../lib/settings.js';
import { sessionOf } from '../lib/auth.js';
import { cors, readBody } from '../lib/common.js';

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).json({ error: 'method' });

  try {
    if (req.method === 'GET') {
      const s = await getSettings();
      res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=10');
      return res.status(200).json(s);
    }
    const who = sessionOf(req);
    if (!who.user) return res.status(who.status).json({ error: who.status === 503 ? 'setup' : 'auth' });
    const b = readBody(req);
    if (!b || typeof b.open !== 'boolean') return res.status(400).json({ error: 'open' });
    return res.status(200).json(await setOpen(b.open, who.user.u));
  } catch (e) {
    console.error('settings failed', e && e.message);
    return res.status(500).json({ error: 'store' });
  }
}
