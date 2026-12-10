// GET /api/health — says whether storage, the session secret and the teacher account are set up (never their values).
// Used by the deploy smoke test.
import { cors, MINUTES } from '../lib/common.js';
import { sessionSecret, getUser, TEACHER } from '../lib/auth.js';

export default async function handler(req, res) {
  if (cors(req, res, 'GET,OPTIONS')) return;
  let teacherAccount = null;
  try { teacherAccount = Boolean(await getUser(TEACHER)); } catch { teacherAccount = null; }
  res.status(200).json({
    ok: true,
    storage: process.env.WS_STORE === 'memory' || Boolean(process.env.BLOB_READ_WRITE_TOKEN),
    sessionSecret: Boolean(sessionSecret()),
    teacherAccount,
    minutes: MINUTES,
    commit: (process.env.VERCEL_GIT_COMMIT_SHA || process.env.WS_COMMIT || '').slice(0, 7) || null
  });
}
