// One-off white-label scan/replace helper (safe: dry-run unless --apply is passed).
// Usage: node scripts/brand-scan.mjs [--apply]
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, extname } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const SKIP_DIRS = new Set(['node_modules', '.git', '.next', '.vercel', 'dist', 'out']);
const TEXT_EXT = new Set(['.ts', '.tsx', '.js', '.mjs', '.cjs', '.json', '.md', '.sql', '.yaml', '.yml', '.css', '.sh', '.example', '.nvmrc', '.dockerignore', '.gitattributes']);

// Longest patterns first so "ONE 2 1 EIGHT LUXE" never becomes "SRM LUXE" twice.
const RULES = [
  ['ONE 2 1 EIGHT LUXE', 'SRM LUXE'],
  ['One 2 1 Eight Luxe', 'SRM Luxe'],
  ['ONE 2 1 EIGHT — ', 'SRM — '],
  ['ONE 2 1 EIGHT', 'SRM'],
  ['One 2 1 Eight', 'SRM'],
  ['one 2 1 eight', 'srm'],
  ['one-2-1-eight-luxe', 'srm-luxe'],
  ['one21eight@gmail.com', 'support@srm.store'],
  ['orders@send.one21eight.com', 'orders@send.srm.store'],
  ['send.one21eight.com', 'send.srm.store'],
  ['www.one21eight.com', 'www.srm.store'],
  ['one21eight.com', 'srm.store'],
  ['one2oneight-staging', 'srm-staging'],
  ['one2oneight-web', 'srm-web'],
  ['one2oneight-email-retry', 'srm-email-retry'],
  ['one2oneight', 'srm'],
  ['one21eight-web', 'srm-web'],
  ['one21eight-email-retry', 'srm-email-retry'],
  ['one21eight', 'srm'],
  ['one2oneight-storefront', 'srm-storefront'],
  ['o218_admin_session', 'srm_admin_session'],
  ['o218_session', 'srm_session'],
  ['o218_csrf', 'srm_csrf'],
  ['o218_cart', 'srm_cart'],
  ['o218-wishlist', 'srm-wishlist'],
  ['__o218_', '__srm_'],
  ['o218-video', 'srm-video'],
  ['X-O218-Origin-Secret', 'X-SRM-Origin-Secret'],
  ['x-o218-origin-secret', 'x-srm-origin-secret'],
  ['o218-m8', 'srm-m8'], ['o218-m9', 'srm-m9'], ['o218-m10', 'srm-m10'],
  ['o218-', 'srm-'],
  ['o218', 'srm'],
  ['O218', 'SRM'],
];
// `1218` is also a substring of a test phone number (…9344301218), so it is only replaced when it is a standalone token.
const TOKEN_1218 = /(?<!\d)1218(?!\d)/g;

const apply = process.argv.includes('--apply');
const counts = new Map();
const files = [];

const SKIP_FILES = new Set(['brand-scan.mjs']);

async function walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) await walk(join(dir, entry.name));
    } else {
      const ext = extname(entry.name) || entry.name;
      if (TEXT_EXT.has(ext) && !SKIP_FILES.has(entry.name)) files.push(join(dir, entry.name));
    }
  }
}

await walk(ROOT);
for (const file of files) {
  let text;
  try { text = await readFile(file, 'utf8'); } catch { continue; }
  let changed = text;
  for (const [from, to] of RULES) changed = changed.split(from).join(to);
  changed = changed.replace(TOKEN_1218, 'SRM');
  if (changed !== text) {
    for (const [from] of RULES) {
      const hits = text.split(from).length - 1;
      if (hits > 0) counts.set(from, (counts.get(from) ?? 0) + hits);
    }
    if (apply) await writeFile(file, changed, 'utf8');
  }
}
console.log(apply ? 'APPLIED' : 'DRY RUN');
console.log('files scanned:', files.length);
console.log([...counts.entries()].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${String(v).padStart(5)}  ${k}`).join('\n'));
