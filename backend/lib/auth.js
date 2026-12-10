// The teacher account: scrypt password hash, HMAC-signed session tokens, login lockout.
// There is no sign-up: the account is set with scripts/set-teacher.mjs (the password never goes in the repo).
import { scrypt as scryptCb, randomBytes, createHmac, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { getJson, putJson } from './store.js';

const scrypt = promisify(scryptCb);
const N = 16384, R = 8, P = 1, LEN = 32;

export const USERS = 'ws11/users/';
export const TEACHER = 'teacher';
export const SESSION_HOURS = 12;
export const MAX_FAILS = 5;
export const LOCK_MINUTES = 5; // short: the username is well known, so a long lock would let anyone keep the teacher out
export const USER_RE = /^[a-z0-9][a-z0-9._-]{2,31}$/;
export const PASSWORD_MIN = 8;

export const normUser = u => String(u ?? '').trim().toLowerCase();
const userPath = u => `${USERS}${u}.json`;

export async function hashPassword(pw) {
  const salt = randomBytes(16);
  const h = await scrypt(String(pw).normalize('NFC'), salt, LEN, { N, r: R, p: P });
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64url')}$${h.toString('base64url')}`;
}

export async function verifyPassword(pw, stored) {
  const [kind, n, r, p, salt, hash] = String(stored || '').split('$');
  if (kind !== 'scrypt' || !salt || !hash) return false;
  const want = Buffer.from(hash, 'base64url');
  const got = await scrypt(String(pw).normalize('NFC'), Buffer.from(salt, 'base64url'), want.length, { N: +n, r: +r, p: +p });
  return got.length === want.length && timingSafeEqual(got, want);
}

// Run the same work for an unknown user so timing does not reveal which usernames exist.
const DUMMY = 'scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

export function sessionSecret() {
  const s = process.env.SESSION_SECRET || '';
  return s.length >= 32 ? s : null;
}

export function signToken(payload, secret, now = Date.now()) {
  const body = Buffer.from(JSON.stringify({ ...payload, iat: now, exp: now + SESSION_HOURS * 3600e3 })).toString('base64url');
  const sig = createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifyToken(token, secret, now = Date.now()) {
  const [body, sig] = String(token || '').split('.');
  if (!body || !sig) return null;
  const want = createHmac('sha256', secret).update(body).digest();
  const got = Buffer.from(sig, 'base64url');
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return p && typeof p.u === 'string' && p.exp > now ? p : null;
  } catch { return null; }
}

/** { user } for a valid `Authorization: Bearer` token, otherwise { status } (401, or 503 when not configured). */
export function sessionOf(req) {
  const secret = sessionSecret();
  if (!secret) return { status: 503 };
  const m = String(req.headers.authorization || '').match(/^Bearer\s+(\S+)$/i);
  const p = m && verifyToken(m[1], secret);
  return p ? { user: { u: p.u, name: p.n || p.u } } : { status: 401 };
}

export const getUser = u => getJson(userPath(u), { fresh: true });

/** Create the account or replace its password (and clear any lockout). */
export async function setUser({ username, name, password }) {
  const u = normUser(username);
  if (!USER_RE.test(u)) throw new Error('username: a-z 0-9 . _ - (3–32)');
  if (String(password ?? '').length < PASSWORD_MIN) throw new Error(`password: at least ${PASSWORD_MIN} characters`);
  const old = await getUser(u);
  const rec = { v: 1, u, name: String(name || '').trim().slice(0, 60) || (old && old.name) || u, hash: await hashPassword(password),
    createdAt: (old && old.createdAt) || new Date().toISOString(), updatedAt: new Date().toISOString(), fails: 0, lockUntil: 0 };
  await putJson(userPath(u), rec, { overwrite: true });
  return rec;
}

/** { ok, user } | { ok:false, reason:'login'|'locked', retryAfter } */
export async function checkLogin(username, password, now = Date.now()) {
  const u = normUser(username);
  const rec = USER_RE.test(u) ? await getUser(u) : null;
  if (!rec) { await verifyPassword(password, DUMMY); return { ok: false, reason: 'login' }; }
  if (rec.lockUntil > now) return { ok: false, reason: 'locked', retryAfter: Math.ceil((rec.lockUntil - now) / 1000) };
  const good = await verifyPassword(password, rec.hash);
  if (good) {
    if (rec.fails || rec.lockUntil) await putJson(userPath(u), { ...rec, fails: 0, lockUntil: 0 }, { overwrite: true });
    return { ok: true, user: rec };
  }
  const fails = (rec.fails || 0) + 1;
  const lock = fails >= MAX_FAILS;
  await putJson(userPath(u), { ...rec, fails: lock ? 0 : fails, lockUntil: lock ? now + LOCK_MINUTES * 60e3 : 0 }, { overwrite: true });
  return lock ? { ok: false, reason: 'locked', retryAfter: LOCK_MINUTES * 60 } : { ok: false, reason: 'login' };
}
