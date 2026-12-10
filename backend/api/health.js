// GET /api/health — says whether storage and the teacher password are set up (never their values).
import { cors } from '../lib/common.js';

export default function handler(req, res) {
  if (cors(req, res)) return;
  res.status(200).json({
    ok: true,
    storage: Boolean(process.env.BLOB_READ_WRITE_TOKEN),
    teacherKey: (process.env.TEACHER_KEY || '').length >= 4
  });
}
