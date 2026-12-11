// JSON storage. Production: Firebase Firestore when FIREBASE_SERVICE_ACCOUNT is set, otherwise Vercel Blob (the first version's store).
// Tests and local dev: memory (WS_STORE=memory).
import * as blob from '@vercel/blob';
import * as fire from './firestore.js';

const mem = globalThis.__ws11mem || (globalThis.__ws11mem = new Map());
const memory = () => process.env.WS_STORE === 'memory';
export const memoryStore = mem;

export class Exists extends Error {}

export const storeName = () => memory() ? 'memory' : fire.configured() ? 'firestore' : process.env.BLOB_READ_WRITE_TOKEN ? 'blob' : null;

/* A pathname names a Firestore document: ws11/subs/<id>.json → submissions/<id>, ws11/users/<u>.json → users/<u>, ws11/settings.json → config/settings */
const COLS = { subs: 'submissions', users: 'users' };
export function place(pathname) {
  const p = pathname.replace(/^ws11\//, '').replace(/\.json$/, '').split('/');
  return p.length > 1 ? [COLS[p[0]] || p[0], p.slice(1).join('-')] : ['config', p[0]];
}

/** Write a JSON document. random: add a unique suffix (immutable records); overwrite: replace an existing one. */
export async function putJson(pathname, obj, { overwrite = false, random = false } = {}) {
  const body = JSON.stringify(obj);
  if (memory()) {
    const key = random ? `${pathname.replace(/\.json$/, '')}-${Math.random().toString(36).slice(2, 10)}.json` : pathname;
    if (!overwrite && mem.has(key)) throw new Exists(key);
    mem.set(key, body);
    return key;
  }
  if (fire.configured()) {
    const [col, id] = place(pathname); // ids already hold a timestamp and a uuid, so `random` needs no suffix
    try { await fire.write(col, id, obj, { create: !overwrite }); return `${col}/${id}`; }
    catch (e) { if (e.code === 'ALREADY_EXISTS') throw new Exists(pathname); throw e; }
  }
  try {
    const r = await blob.put(pathname, body, {
      access: 'private', addRandomSuffix: random, allowOverwrite: overwrite, contentType: 'application/json'
    });
    return r.pathname;
  } catch (e) {
    if (!overwrite && /exist/i.test(String(e && e.message))) throw new Exists(pathname);
    throw e;
  }
}

/** Read a JSON document by pathname or blob URL; null when missing. fresh: skip the CDN cache (mutable documents). */
export async function getJson(pathnameOrUrl, { fresh = false } = {}) {
  if (memory()) {
    const v = mem.get(pathnameOrUrl);
    return v ? JSON.parse(v) : null;
  }
  if (fire.configured()) return fire.read(...place(pathnameOrUrl));
  const r = await blob.get(pathnameOrUrl, { access: 'private', useCache: !fresh });
  if (!r || r.statusCode !== 200 || !r.stream) return null;
  return JSON.parse(await new Response(r.stream).text());
}

/** Every JSON document under a prefix, or only those with `at` >= since. Submission records never change, so cached reads are safe. */
export async function listJson(prefix, { since } = {}) {
  const recent = r => !since || String(r.at) >= since;
  if (memory()) {
    return [...mem].filter(([k]) => k.startsWith(prefix)).map(([, v]) => JSON.parse(v)).filter(recent);
  }
  if (fire.configured()) return fire.list(place(prefix + 'x')[0], { since });
  return (await listBlobs(prefix)).filter(recent);
}

/** The same, always from Vercel Blob (also used by scripts/move-to-firebase.mjs). named: [pathname, record] pairs. */
export async function listBlobs(prefix, { named = false } = {}) {
  const found = [];
  let cursor;
  do {
    const r = await blob.list({ prefix, cursor, limit: 1000 });
    found.push(...r.blobs);
    cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor);
  const out = [];
  for (let i = 0; i < found.length; i += 20) {
    const part = await Promise.all(found.slice(i, i + 20).map(async b => {
      try {
        const r = await blob.get(b.url, { access: 'private', useCache: !named });
        return [b.pathname, JSON.parse(await new Response(r.stream).text())];
      } catch (e) { if (named) throw e; return null; } // a copy must not skip anything silently
    }));
    out.push(...part.filter(Boolean));
  }
  return named ? out : out.map(([, rec]) => rec);
}
