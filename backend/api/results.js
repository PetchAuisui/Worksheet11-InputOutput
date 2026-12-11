// GET /api/results[?since=<ISO time>] — submissions and the open/closed setting, for a signed-in teacher (Authorization: Bearer <token>).
// since: only what arrived from then on, so a page that refreshes itself does not read the whole store every time.
import { listJson, storeName } from '../lib/store.js';
import { getSettings } from '../lib/settings.js';
import { sessionOf } from '../lib/auth.js';
import { cors, PREFIX } from '../lib/common.js';

export default async function handler(req, res) {
  if (cors(req, res, 'GET,OPTIONS')) return;
  if (req.method !== 'GET') return res.status(405).json({ error: 'method' });

  const s = sessionOf(req);
  if (!s.user) return res.status(s.status).json({ error: s.status === 503 ? 'setup' : 'auth' });

  try {
    const q = new URL(req.url || '/', 'http://x').searchParams.get('since') || '';
    const since = /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(q) ? q : undefined;
    const [rows, settings] = await Promise.all([listJson(PREFIX, { since }), getSettings()]);
    rows.sort((a, b) => String(a.at).localeCompare(String(b.at)));
    return res.status(200).json({ rows, partial: Boolean(since), poll: storeName() === 'blob' ? 30 : 10, settings, teacher: s.user });
  } catch (e) {
    console.error('list failed', e && e.message);
    return res.status(500).json({ error: 'store' });
  }
}
