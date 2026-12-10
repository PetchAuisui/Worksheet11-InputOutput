// POST /api/submit — a student's worksheet submission.
// The server scores the placements itself, so the stored score never comes from the browser.
import { randomUUID } from 'node:crypto';
import { put } from '@vercel/blob';
import { cors, readBody, text, int, SLOTS, PREFIX } from '../lib/common.js';

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });

  const b = readBody(req);
  if (!b) return res.status(400).json({ error: 'body' });
  const name = text(b.name, 60);
  if (!name) return res.status(400).json({ error: 'name' });

  const raw = b.place && typeof b.place === 'object' ? b.place : {};
  const place = {};
  for (const k of SLOTS) if (SLOTS.includes(raw[k])) place[k] = raw[k];
  const marks = Object.fromEntries(SLOTS.map(k => [k, place[k] === k]));
  const score = SLOTS.filter(k => marks[k]).length;

  const rec = {
    v: 1,
    id: randomUUID(),
    at: new Date().toISOString(),
    name,
    cls: text(b.cls, 12),
    no: text(b.no, 4),
    cid: text(b.cid, 40).replace(/[^a-zA-Z0-9-]/g, ''),
    attempt: int(b.attempt, 1, 99),
    used: int(b.used, 0, 86400),
    minutes: int(b.minutes, 1, 60),
    seen: b.seen === true,
    score,
    marks,
    place
  };

  try {
    await put(`${PREFIX}${Date.now()}-${rec.id}.json`, JSON.stringify(rec), {
      access: 'private', addRandomSuffix: true, contentType: 'application/json'
    });
  } catch (e) {
    console.error('blob put failed', e && e.message);
    return res.status(500).json({ error: 'store' });
  }
  return res.status(200).json({ ok: true, id: rec.id, score, at: rec.at });
}
