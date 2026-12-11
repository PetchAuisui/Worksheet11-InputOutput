// Shared helpers for the worksheet 11 score API (Vercel Functions, Node runtime).

// Answer key: each slot's correct card has the same id as the slot. Must match js/data.js.
export const KEYS = ['gap', 'walk', 'light', 'curve', 'sun', 'voice'];
export const SLOTS = KEYS.flatMap(k => [`${k}-in`, `${k}-out`]);
export const PREFIX = 'ws11/subs/';
// The time limit is fixed at 8 minutes; a sheet sent after that is Late. Must match `minutes` in js/data.js.
export const MINUTES = 8;

const ORIGINS = () => (process.env.ALLOWED_ORIGINS
  || 'https://petchauisui.github.io,http://127.0.0.1:8811,http://localhost:8811')
  .split(',').map(s => s.trim()).filter(Boolean);

// Returns true when the request was a preflight and has been answered.
export function cors(req, res, methods = 'GET,POST,OPTIONS') {
  const origin = req.headers.origin;
  if (origin && ORIGINS().includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', methods);
  res.setHeader('Access-Control-Allow-Headers', 'content-type,authorization');
  res.setHeader('Access-Control-Max-Age', '600');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') { res.status(204).end(); return true; }
  return false;
}

// The worksheet posts JSON as text/plain so the browser skips the preflight; the teacher page sends application/json.
export function readBody(req) {
  let b = req.body;
  if (Buffer.isBuffer(b)) b = b.toString('utf8');
  if (typeof b === 'string') {
    if (b.length > 4096) return null;
    try { b = JSON.parse(b); } catch { return null; }
  }
  return b && typeof b === 'object' && !Array.isArray(b) ? b : null;
}

export const text = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
export const int = (v, lo, hi) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : lo;
};

// Every class is ม.4/<room>; keep only the room number the student typed.
export const cls = v => { const m = String(v ?? '').match(/(\d{1,2})\s*$/); return m ? `ม.4/${+m[1]}` : ''; };

/** Score a submission from where the cards were placed. Never trusts a score sent by the browser. */
export function score(rawPlace) {
  const raw = rawPlace && typeof rawPlace === 'object' ? rawPlace : {};
  const place = {};
  for (const k of SLOTS) if (SLOTS.includes(raw[k])) place[k] = raw[k];
  const marks = Object.fromEntries(SLOTS.map(k => [k, place[k] === k]));
  return { place, marks, score: SLOTS.filter(k => marks[k]).length };
}
