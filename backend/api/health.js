// GET /api/health — says whether storage and the secrets are set up (never their values). Used by the deploy smoke test.
import { cors, MINUTES } from '../lib/common.js';
import { sessionSecret } from '../lib/auth.js';

export default function handler(req, res) {
  if (cors(req, res, 'GET,OPTIONS')) return;
  res.status(200).json({
    ok: true,
    storage: process.env.WS_STORE === 'memory' || Boolean(process.env.BLOB_READ_WRITE_TOKEN),
    sessionSecret: Boolean(sessionSecret()),
    registerCode: (process.env.TEACHER_KEY || '').length >= 8,
    minutes: MINUTES,
    commit: (process.env.VERCEL_GIT_COMMIT_SHA || process.env.WS_COMMIT || '').slice(0, 7) || null
  });
}
