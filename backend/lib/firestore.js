// A small Firestore client over REST, signed with the project's service account (no SDK, so functions start fast).
// FIREBASE_SERVICE_ACCOUNT holds the key file's JSON. With FIRESTORE_EMULATOR_HOST set, talks to the local emulator instead.
import { createSign } from 'node:crypto';

const emulator = () => process.env.FIRESTORE_EMULATOR_HOST || '';
export const configured = () => Boolean(process.env.FIREBASE_SERVICE_ACCOUNT || emulator());

let account = null, token = null;
function acct() {
  if (emulator()) return { project_id: process.env.FIREBASE_PROJECT || 'worksheet11-scores' };
  if (!account) {
    try { account = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT); } catch { throw new Error('FIREBASE_SERVICE_ACCOUNT is not valid JSON'); }
    if (!account.project_id || !account.client_email || !account.private_key) { account = null; throw new Error('FIREBASE_SERVICE_ACCOUNT is not a service account key'); }
  }
  return account;
}

const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
async function bearer() {
  if (emulator()) return 'owner';
  if (token && token.exp > Date.now() + 60e3) return token.value;
  const a = acct(), t = Math.floor(Date.now() / 1000), aud = 'https://oauth2.googleapis.com/token';
  const head = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: a.client_email, scope: 'https://www.googleapis.com/auth/datastore', aud, iat: t, exp: t + 3600 })}`;
  const jwt = `${head}.${createSign('RSA-SHA256').update(head).sign(a.private_key, 'base64url')}`;
  const r = await fetch(aud, { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt }) });
  if (!r.ok) throw new Error(`google sign-in: HTTP ${r.status}`);
  const d = await r.json();
  token = { value: d.access_token, exp: Date.now() + d.expires_in * 1000 };
  return token.value;
}

const base = () => `${emulator() ? `http://${emulator()}` : 'https://firestore.googleapis.com'}/v1/projects/${acct().project_id}/databases/(default)/documents`;
async function call(path, { method = 'GET', body } = {}) {
  const headers = { Authorization: `Bearer ${await bearer()}` };
  if (body) headers['Content-Type'] = 'application/json';
  const r = await fetch(base() + path, { method, headers, body: body && JSON.stringify(body) });
  if (r.ok) return r.json();
  const e = new Error(`firestore: HTTP ${r.status}`);
  e.status = r.status;
  try { const j = await r.json(); e.code = ((Array.isArray(j) ? j[0] : j).error || {}).status; } catch { /* no detail */ }
  throw e;
}

/* ---------- plain JSON <-> Firestore values ---------- */
export function toValue(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toValue) } };
  if (typeof v === 'object') return { mapValue: { fields: toFields(v) } };
  return { stringValue: String(v) };
}
export const toFields = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [k, toValue(v)]));
export function fromValue(v) {
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('mapValue' in v) return fromFields(v.mapValue.fields);
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromValue);
  return null;
}
export const fromFields = f => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, fromValue(v)]));

/* ---------- documents ---------- */
const ref = (col, id) => `/${encodeURIComponent(col)}/${encodeURIComponent(id)}`;

/** Write a document. create: fail with code ALREADY_EXISTS when it is already there. */
export async function write(col, id, obj, { create = false } = {}) {
  const body = { fields: toFields(obj) };
  if (create) await call(`/${encodeURIComponent(col)}?documentId=${encodeURIComponent(id)}`, { method: 'POST', body });
  else await call(ref(col, id), { method: 'PATCH', body });
}
export async function read(col, id) {
  try { return fromFields((await call(ref(col, id))).fields); }
  catch (e) { if (e.status === 404) return null; throw e; }
}
/** Every document of a collection, or only those whose `at` is `since` or later (one read is billed per document returned). */
export async function list(col, { since } = {}) {
  const q = { from: [{ collectionId: col }], orderBy: [{ field: { fieldPath: 'at' }, direction: 'ASCENDING' }] };
  if (since) q.where = { fieldFilter: { field: { fieldPath: 'at' }, op: 'GREATER_THAN_OR_EQUAL', value: { stringValue: since } } };
  return (await call(':runQuery', { method: 'POST', body: { structuredQuery: q } })).filter(x => x.document).map(x => fromFields(x.document.fields));
}
