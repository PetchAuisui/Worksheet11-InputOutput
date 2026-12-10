// GET /api/results — every submission, for the teacher page. Needs the x-teacher-key header.
import { list, get } from '@vercel/blob';
import { cors, teacherKey, PREFIX } from '../lib/common.js';

async function fetchAll(blobs) {
  const out = [];
  for (let i = 0; i < blobs.length; i += 20) {
    const part = await Promise.all(blobs.slice(i, i + 20).map(async b => {
      try {
        const r = await get(b.url, { access: 'private', useCache: false });
        if (r.statusCode !== 200 || !r.stream) return null;
        return JSON.parse(await new Response(r.stream).text());
      } catch { return null; }
    }));
    out.push(...part.filter(Boolean));
  }
  return out;
}

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (req.method !== 'GET') return res.status(405).json({ error: 'method' });

  const k = teacherKey(req);
  if (k === 'unset') return res.status(503).json({ error: 'no-key' });
  if (k === 'bad') return res.status(401).json({ error: 'key' });

  try {
    const blobs = [];
    let cursor;
    do {
      const r = await list({ prefix: PREFIX, cursor, limit: 1000 });
      blobs.push(...r.blobs);
      cursor = r.hasMore ? r.cursor : undefined;
    } while (cursor);
    const rows = await fetchAll(blobs);
    rows.sort((a, b) => String(a.at).localeCompare(String(b.at)));
    return res.status(200).json({ rows });
  } catch (e) {
    console.error('blob list failed', e && e.message);
    return res.status(500).json({ error: 'store' });
  }
}
