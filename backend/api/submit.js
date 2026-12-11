// POST /api/submit — a student's worksheet submission.
// The server scores the placements itself and decides Late from the time limit (MINUTES).
// Refused with 403 while the teacher has the worksheet closed. `ago` = seconds since the student pressed submit.
import { randomUUID } from 'node:crypto';
import { putJson } from '../lib/store.js';
import { getSettings, closedAt } from '../lib/settings.js';
import { cors, readBody, text, int, cls, score, MINUTES, PREFIX } from '../lib/common.js';

export default async function handler(req, res) {
  if (cors(req, res, 'POST,OPTIONS')) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });

  const b = readBody(req);
  if (!b) return res.status(400).json({ error: 'body' });
  const name = text(b.name, 60);
  if (!name) return res.status(400).json({ error: 'name' });

  // if the setting cannot be read, take the work rather than lose it
  const set = await getSettings().catch(e => { console.error('settings failed', e && e.message); return { open: true }; });
  if (closedAt(set, Date.now() - int(b.ago, 0, 30 * 86400) * 1000)) return res.status(403).json({ error: 'closed' });

  const s = score(b.place);
  const used = int(b.used, 0, 86400);
  const rec = {
    v: 2,
    id: randomUUID(),
    at: new Date().toISOString(),
    name,
    cls: cls(b.cls),
    no: text(b.no, 4).replace(/\D/g, ''),
    cid: text(b.cid, 40).replace(/[^a-zA-Z0-9-]/g, ''),
    attempt: int(b.attempt, 1, 99),
    used,
    minutes: MINUTES,
    late: used > MINUTES * 60,
    seen: b.seen === true,
    score: s.score,
    marks: s.marks,
    place: s.place
  };

  try {
    await putJson(`${PREFIX}${Date.now()}-${rec.id}.json`, rec, { random: true });
  } catch (e) {
    console.error('store failed', e && e.message);
    return res.status(500).json({ error: 'store' });
  }
  return res.status(200).json({ ok: true, id: rec.id, score: rec.score, late: rec.late, at: rec.at });
}
