#!/usr/bin/env node
// Writes the precache list into sw.js: every file the app loads, with its git
// blob hash as revision. That list is what makes a deploy a "new version":
// sw.js changes, the browser installs the new worker, the worker downloads
// only files whose hash changed and checks each download against its hash.
//
//   node tools/build-sw.mjs                 from the git index = what the next commit holds
//                                           (the pre-commit hook in .githooks runs this)
//   node tools/build-sw.mjs --check <rev>   exit 1 if sw.js in commit <rev> lists other files
//                                           or hashes than <rev> has (pre-push hook, before deploys)
//   node tools/build-sw.mjs --dir <path>    from the files in <path> as they are, writes <path>/sw.js
//                                           (to test uncommitted work on a copy)
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

// what the app loads: not tools/, docs, Firebase config, .ase/.gif sources or sw.js itself
const ROOT_FILES = new Set(['index.html', 'manifest.webmanifest']);
const DIRS = /^(css|js|data|assets|icons)\//;
const EXT = /\.(html|css|js|json|png|webp|jpg|svg|ttf|woff2?)$/i;
const wanted = p => ROOT_FILES.has(p) || (DIRS.test(p) && EXT.test(p));

const BLOCK = /\/\/ <precache>[\s\S]*?\/\/ <\/precache>/;
const git = (...args) => execFileSync('git', args, { maxBuffer: 64 << 20 });

function fromIndex() {               // "<mode> <sha> <stage>\t<path>\0" …
  return git('ls-files', '-s', '-z').toString().split('\0').filter(Boolean)
    .map(l => { const [meta, path] = l.split('\t'); return [path, meta.split(' ')[1]]; });
}
function fromCommit(rev) {           // "<mode> blob <sha>\t<path>\0" …
  return git('ls-tree', '-r', '-z', rev).toString().split('\0').filter(Boolean)
    .map(l => { const [meta, path] = l.split('\t'); return [path, meta.split(' ')[2]]; });
}
function fromDir(root) {
  const out = [];
  const walk = dir => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, e.name);
      if (e.isDirectory()) { if (!e.name.startsWith('.')) walk(full); continue; }
      const data = readFileSync(full);
      const sha = createHash('sha1').update(`blob ${data.length}\0`).update(data).digest('hex');
      out.push([relative(root, full).split(sep).join('/'), sha]);
    }
  };
  walk(root);
  return out;
}

function block(files) {
  const assets = files.filter(([p]) => wanted(p)).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const version = createHash('sha1').update(assets.map(([p, h]) => `${p} ${h}\n`).join('')).digest('hex').slice(0, 12);
  const lines = assets.map(a => JSON.stringify(a)).join(',\n');
  return {
    count: assets.length, version,
    text: `// <precache> written by tools/build-sw.mjs from the committed files – do not edit by hand\n` +
          `const VERSION = '${version}';\nconst ASSETS = [\n${lines},\n];\n// </precache>`,
  };
}

const args = process.argv.slice(2);
if (args[0] === '--check') {
  const rev = args[1] || 'HEAD';
  let sw;
  try { sw = git('show', `${rev}:sw.js`).toString(); } catch { process.exit(0); }   // no service worker in that commit
  const want = block(fromCommit(rev));
  const have = (sw.match(BLOCK) || [''])[0];
  if (have !== want.text) {
    console.error(`sw.js in ${rev} does not match the files in that commit.\n` +
                  `Run "node tools/build-sw.mjs", commit sw.js, then push again.`);
    process.exit(1);
  }
  process.exit(0);
}

const dir = args[0] === '--dir' ? args[1] : null;
const swPath = dir ? join(dir, 'sw.js') : 'sw.js';
const sw = readFileSync(swPath, 'utf8');
if (!BLOCK.test(sw)) { console.error(`${swPath}: no "// <precache> … // </precache>" block`); process.exit(1); }
const b = block(dir ? fromDir(dir) : fromIndex());
const next = sw.replace(BLOCK, () => b.text);
if (next !== sw) writeFileSync(swPath, next);
if (!args.includes('--quiet')) console.log(`${swPath}: ${b.count} files, version ${b.version}${next === sw ? ' (unchanged)' : ''}`);
