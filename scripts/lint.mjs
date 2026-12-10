// Syntax-check every script in the repo (no dependencies). Run: npm run lint
import { readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(import.meta.url), '..', '..');
const skip = new Set(['node_modules', '.git', '.vercel', '_site']);
const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (skip.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(m?js)$/.test(name)) files.push(p);
  }
})(root);

let bad = 0;
for (const f of files) {
  try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); }
  catch (e) {
    bad++;
    const msg = String(e.stderr || e.message).trim().split('\n').slice(0, 5).join('\n');
    console.error(`::error file=${relative(root, f)}::syntax error\n${msg}`);
  }
}
console.log(`${files.length - bad}/${files.length} scripts OK`);
process.exit(bad ? 1 : 0);
