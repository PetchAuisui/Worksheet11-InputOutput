// JSON storage. Production: Vercel Blob (private store). Tests and local dev: memory (WS_STORE=memory).
import * as blob from '@vercel/blob';

const mem = globalThis.__ws11mem || (globalThis.__ws11mem = new Map());
const memory = () => process.env.WS_STORE === 'memory';
export const memoryStore = mem;

export class Exists extends Error {}

/** Write a JSON document. random: add a unique suffix (immutable records); overwrite: replace an existing one. */
export async function putJson(pathname, obj, { overwrite = false, random = false } = {}) {
  const body = JSON.stringify(obj);
  if (memory()) {
    const key = random ? `${pathname.replace(/\.json$/, '')}-${Math.random().toString(36).slice(2, 10)}.json` : pathname;
    if (!overwrite && mem.has(key)) throw new Exists(key);
    mem.set(key, body);
    return key;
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
  const r = await blob.get(pathnameOrUrl, { access: 'private', useCache: !fresh });
  if (!r || r.statusCode !== 200 || !r.stream) return null;
  return JSON.parse(await new Response(r.stream).text());
}

/** Every JSON document under a prefix. Submission records never change, so cached reads are safe. */
export async function listJson(prefix) {
  if (memory()) {
    return [...mem].filter(([k]) => k.startsWith(prefix)).map(([, v]) => JSON.parse(v));
  }
  const urls = [];
  let cursor;
  do {
    const r = await blob.list({ prefix, cursor, limit: 1000 });
    urls.push(...r.blobs.map(b => b.url));
    cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor);
  const out = [];
  for (let i = 0; i < urls.length; i += 20) {
    const part = await Promise.all(urls.slice(i, i + 20).map(u => getJson(u).catch(() => null)));
    out.push(...part.filter(Boolean));
  }
  return out;
}
