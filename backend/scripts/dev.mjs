// Local API server: runs the real handlers on http://127.0.0.1:8812 with an in-memory store.
//   npm run dev            (from backend/)
// Point js/data.js `api` at http://127.0.0.1:8812 while testing, and serve the site on port 8811.
import http from 'node:http';
import { readdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { randomBytes } from 'node:crypto';

process.env.WS_STORE = 'memory';
process.env.SESSION_SECRET ||= randomBytes(32).toString('hex');
const DEV_PASSWORD = process.env.DEV_TEACHER_PASSWORD || 'dev-teacher-pass';

const { setUser, TEACHER } = await import('../lib/auth.js');
await setUser({ username: TEACHER, name: 'Teacher', password: DEV_PASSWORD });

const root = join(dirname(fileURLToPath(import.meta.url)), '..', 'api');
const handlers = {};
for (const f of readdirSync(root).filter(f => f.endsWith('.js'))) {
  handlers[f.slice(0, -3)] = (await import(pathToFileURL(join(root, f)))).default;
}

export function adapt(req, res) {
  const out = {
    statusCode: 200,
    setHeader: (k, v) => res.setHeader(k, v),
    status(c) { this.statusCode = c; return this; },
    json(o) { res.writeHead(this.statusCode, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); return this; },
    end() { res.writeHead(this.statusCode); res.end(); return this; }
  };
  return out;
}

const port = Number(process.env.PORT || 8812);
http.createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString('utf8');
  req.body = /json/.test(req.headers['content-type'] || '') && raw ? (() => { try { return JSON.parse(raw); } catch { return raw; } })() : raw;
  const name = (req.url.match(/^\/api\/(\w+)/) || [])[1];
  if (!handlers[name]) { res.writeHead(404); return res.end(); }
  try { await handlers[name](req, adapt(req, res)); }
  catch (e) { console.error(e); res.writeHead(500); res.end(); }
}).listen(port, '127.0.0.1', () => console.log(`score API (memory) on http://127.0.0.1:${port} · login: ${TEACHER} / ${DEV_PASSWORD} (local only)`));
