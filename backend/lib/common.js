// Shared helpers for the worksheet 11 score API (Vercel Functions, Node runtime).
import { createHash, timingSafeEqual } from 'node:crypto';

// Answer key: each slot's correct card has the same id as the slot.
export const KEYS = ['gap', 'walk', 'light', 'curve', 'sun', 'voice'];
export const SLOTS = KEYS.flatMap(k => [`${k}-in`, `${k}-out`]);
export const PREFIX = 'ws11/subs/';

const ORIGINS = (process.env.ALLOWED_ORIGINS
  || 'https://petchauisui.github.io,http://127.0.0.1:8811,http://localhost:8811')
  .split(',').map(s => s.trim()).filter(Boolean);

// Returns true when the request was a preflight and has been answered.
export function cors(req, res) {
  const origin = req.headers.origin;
  if (origin && ORIGINS.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'content-type,x-teacher-key');
  res.setHeader('Access-Control-Max-Age', '600');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') { res.status(204).end(); return true; }
  return false;
}

// The page posts JSON as text/plain so the browser skips the preflight.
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

const digest = s => createHash('sha256').update(String(s)).digest();

// 'ok' | 'bad' | 'unset'
export function teacherKey(req) {
  const want = process.env.TEACHER_KEY || '';
  if (want.length < 4) return 'unset';
  const got = req.headers['x-teacher-key'] || '';
  return timingSafeEqual(digest(got), digest(want)) ? 'ok' : 'bad';
}
