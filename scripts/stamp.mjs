// Give every local script and stylesheet link in the built pages a version, e.g. js/app.js → js/app.js?v=1a2b3c4.
// Browsers cache GitHub Pages files for 10 minutes; without this a fresh page can run an old cached script and break.
//   node scripts/stamp.mjs <site dir> <version>        (the deploy workflow runs it on _site with the commit)
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const REF = /\b(src|href)="((?:\.\.\/)?(?:js|css)\/[^"?#]+\.(?:js|css))"/g;

export function stamp(html, version) {
  let n = 0;
  const out = html.replace(REF, (_, attr, path) => { n++; return `${attr}="${path}?v=${version}"`; });
  return { html: out, count: n };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [dir, raw] = process.argv.slice(2);
  const version = String(raw || '').slice(0, 12);
  if (!dir || !/^[0-9a-zA-Z._-]+$/.test(version)) {
    console.error('usage: node scripts/stamp.mjs <site dir> <version>');
    process.exit(2);
  }
  for (const f of readdirSync(dir, { recursive: true }).filter(f => f.endsWith('.html'))) {
    const p = join(dir, f), src = readFileSync(p, 'utf8');
    if (/http-equiv="refresh"/.test(src)) continue; // an old address that only forwards
    const { html, count } = stamp(src, version);
    if (!count) { console.error(`${f}: no js/css links found`); process.exit(1); }
    writeFileSync(p, html);
    console.log(`${f}: ${count} links → ?v=${version}`);
  }
}
