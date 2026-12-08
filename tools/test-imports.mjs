#!/usr/bin/env node
// Checks the module graph without running any browser code: every relative
// static import, re-export and literal dynamic import() under js/ and tools/
// must point to an existing file, and every named (or default) binding it asks
// for must be exported there (following `export * from`). Also checks that the
// scripts and stylesheets index.html links exist.
//   node tools/test-imports.mjs [projectDir]
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, dirname, resolve, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = process.argv[2] ? resolve(process.argv[2]) : resolve(dirname(fileURLToPath(import.meta.url)), '..');
const rel = p => relative(ROOT, p).split(sep).join('/');

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.') || e.name === 'node_modules') continue;
    const full = join(dir, e.name);
    if (e.isDirectory()) walk(full, out);
    else if (/\.(m?js)$/.test(e.name)) out.push(full);
  }
  return out;
}

/* ---------- tokenizer: just enough JS to find imports and exports ---------- */
const KEYWORDS_BEFORE_REGEX = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void',
  'throw', 'case', 'do', 'else', 'yield', 'await']);

function tokenize(src) {
  const toks = [];
  let i = 0, line = 1;
  const n = src.length;
  const prevSig = () => toks[toks.length - 1];
  const regexAllowed = () => {
    const p = prevSig();
    if (!p) return true;
    if (p.t === 'num' || p.t === 'str' || p.t === 'tpl' || p.t === 're') return false;
    if (p.t === 'id') return KEYWORDS_BEFORE_REGEX.has(p.v);
    return !(p.v === ')' || p.v === ']' || p.v === '}');
  };
  // template literal from i (at the backtick); returns index after it
  const readTemplate = start => {
    let j = start + 1, raw = '', literal = true;
    while (j < n) {
      const c = src[j];
      if (c === '\\') { raw += src.slice(j, j + 2); j += 2; continue; }
      if (c === '`') return { end: j + 1, raw, literal };
      if (c === '$' && src[j + 1] === '{') {
        literal = false;
        j = skipBraces(j + 2);
        continue;
      }
      if (c === '\n') line++;
      raw += c; j++;
    }
    throw new Error(`unterminated template literal (line ${line})`);
  };
  // skip a ${ … } expression (handles nested strings, templates, braces)
  const skipBraces = start => {
    let depth = 1, j = start;
    while (j < n && depth > 0) {
      const c = src[j];
      if (c === '{') depth++;
      else if (c === '}') depth--;
      else if (c === '"' || c === "'") { j = skipString(j); continue; }
      else if (c === '`') { j = readTemplate(j).end; continue; }
      else if (c === '/' && src[j + 1] === '/') { while (j < n && src[j] !== '\n') j++; continue; }
      else if (c === '/' && src[j + 1] === '*') { j = src.indexOf('*/', j + 2) + 2; continue; }
      else if (c === '\n') line++;
      j++;
    }
    return j;
  };
  const skipString = start => {
    const q = src[start];
    let j = start + 1;
    while (j < n && src[j] !== q) { if (src[j] === '\\') j++; j++; }
    return j + 1;
  };
  while (i < n) {
    const c = src[i];
    if (c === '\n') { line++; i++; continue; }
    if (/\s/.test(c)) { i++; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') {
      const e = src.indexOf('*/', i + 2);
      if (e < 0) throw new Error(`unterminated comment (line ${line})`);
      line += (src.slice(i, e).match(/\n/g) || []).length;
      i = e + 2; continue;
    }
    if (c === '"' || c === "'") {
      const e = skipString(i);
      toks.push({ t: 'str', v: src.slice(i + 1, e - 1).replace(/\\(.)/g, '$1'), line });   // module paths need no more
      i = e; continue;
    }
    if (c === '`') {
      const r = readTemplate(i);
      toks.push({ t: 'tpl', v: r.literal ? r.raw : null, line });
      i = r.end; continue;
    }
    if (/[A-Za-z_$À-￿]/.test(c)) {
      let j = i + 1;
      while (j < n && /[\w$À-￿]/.test(src[j])) j++;
      toks.push({ t: 'id', v: src.slice(i, j), line });
      i = j; continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1]))) {
      let j = i + 1;
      while (j < n && /[\w.]/.test(src[j])) j++;
      toks.push({ t: 'num', v: src.slice(i, j), line });
      i = j; continue;
    }
    if (c === '/' && regexAllowed()) {
      let j = i + 1, cls = false;
      while (j < n) {
        const d = src[j];
        if (d === '\\') { j += 2; continue; }
        if (d === '[') cls = true;
        else if (d === ']') cls = false;
        else if (d === '/' && !cls) break;
        else if (d === '\n') throw new Error(`unterminated regex (line ${line})`);
        j++;
      }
      j++;
      while (j < n && /[a-z]/i.test(src[j])) j++;
      toks.push({ t: 're', v: src.slice(i, j), line });
      i = j; continue;
    }
    if (c === '.' && src[i + 1] === '.' && src[i + 2] === '.') { toks.push({ t: 'p', v: '...', line }); i += 3; continue; }
    toks.push({ t: 'p', v: c, line });
    i++;
  }
  return toks;
}

/* ---------- imports and exports of one module ---------- */
function analyse(file) {
  const src = readFileSync(file, 'utf8');
  const toks = tokenize(src);
  const imports = [];         // {spec, names:[...], line, dynamic}
  const exports = new Set();
  const stars = [];           // specs of `export * from`
  let depth = 0;              // brace depth: import/export declarations live at 0
  const at = k => toks[k] || {};
  // {a, b as c, default as d} → imported (left) names; returns [names, nextIndex]
  const readSpecifiers = k => {
    const left = [], right = [];
    k++;                      // after '{'
    while (k < toks.length && at(k).v !== '}') {
      if (at(k).t === 'id' || at(k).t === 'str') {
        const a = at(k).v;
        let b = a;
        if (at(k + 1).v === 'as') { b = at(k + 2).v; k += 2; }
        left.push(a); right.push(b);
      }
      k++;
    }
    return [left, right, k + 1];
  };
  for (let k = 0; k < toks.length; k++) {
    const t = toks[k];
    if (t.t === 'p') {
      if (t.v === '{') depth++;
      else if (t.v === '}') depth--;
      continue;
    }
    if (t.t !== 'id') continue;
    const prev = at(k - 1);
    if (prev.t === 'p' && prev.v === '.') continue;      // obj.import / obj.export
    if (t.v === 'import') {
      const nx = at(k + 1);
      if (nx.v === '(') {                                 // dynamic import()
        const arg = at(k + 2);
        if ((arg.t === 'str' || (arg.t === 'tpl' && arg.v !== null)) && at(k + 3).v === ')') {
          imports.push({ spec: arg.v, names: [], line: t.line, dynamic: true });
        }
        continue;
      }
      if (nx.v === '.' || depth !== 0) continue;         // import.meta
      if (nx.t === 'str') { imports.push({ spec: nx.v, names: [], line: t.line }); continue; }
      const names = [];
      let j = k + 1;
      while (j < toks.length && at(j).v !== 'from') {
        if (at(j).t === 'id' && j === k + 1) names.push('default');            // import x from
        if (at(j).v === '*') { j += 2; }                                       // * as ns
        else if (at(j).v === '{') { const [l, , nj] = readSpecifiers(j); names.push(...l); j = nj; continue; }
        j++;
      }
      const s = at(j + 1);
      if (s.t === 'str') imports.push({ spec: s.v, names, line: t.line });
      k = j + 1;
      continue;
    }
    if (t.v === 'export' && depth === 0) {
      const nx = at(k + 1);
      if (nx.v === 'default') { exports.add('default'); continue; }
      if (nx.v === '*') {
        if (at(k + 2).v === 'as') { exports.add(at(k + 3).v); const s = at(k + 5); if (s.t === 'str') imports.push({ spec: s.v, names: [], line: t.line }); }
        else { const s = at(k + 3); if (s.t === 'str') { imports.push({ spec: s.v, names: [], line: t.line }); stars.push(s.v); } }
        continue;
      }
      if (nx.v === '{') {
        const [l, r, nj] = readSpecifiers(k + 1);
        r.forEach(x => exports.add(x));
        if (at(nj).v === 'from' && at(nj + 1).t === 'str') imports.push({ spec: at(nj + 1).v, names: l, line: t.line });
        continue;
      }
      let j = k + 1;
      if (at(j).v === 'async') j++;
      if (at(j).v === 'function' || at(j).v === 'class') {
        j++;
        if (at(j).v === '*') j++;
        if (at(j).t === 'id') exports.add(at(j).v);
        continue;
      }
      if (['const', 'let', 'var'].includes(at(j).v)) {
        // declarators: `a = …, {b, c: d} = …, [e] = …` up to ';' at this level
        j++;
        for (;;) {
          const u = at(j);
          if (u.t === 'id') { exports.add(u.v); j++; }
          else if (u.v === '{' || u.v === '[') {               // destructuring pattern
            let d = 0;
            for (; j < toks.length; j++) {
              const w = at(j);
              if (w.t === 'p' && '([{'.includes(w.v)) d++;
              else if (w.t === 'p' && ')]}'.includes(w.v)) { if (--d === 0) { j++; break; } }
              else if (w.t === 'id' && [',', '}', ']', '='].includes(at(j + 1).v) && at(j - 1).v !== '=') exports.add(w.v);
            }
          } else break;
          if (at(j).v !== '=') { if (at(j).v === ',') { j++; continue; } break; }
          let d = 0;                                           // skip the initializer
          for (j++; j < toks.length; j++) {
            const w = at(j);
            if (w.t === 'p' && '([{'.includes(w.v)) d++;
            else if (w.t === 'p' && ')]}'.includes(w.v)) d--;
            else if (d === 0 && (w.v === ',' || w.v === ';')) break;
            if (d < 0) break;
          }
          if (at(j).v === ',') { j++; continue; }
          break;
        }
      }
    }
  }
  return { imports, exports, stars };
}

/* ---------- resolve and check ---------- */
const files = [...walk(join(ROOT, 'js')), ...walk(join(ROOT, 'tools'))];
const cache = new Map();
const problems = [];
function info(file) {
  if (!cache.has(file)) {
    try { cache.set(file, analyse(file)); }
    catch (e) { problems.push(`${rel(file)}: cannot parse: ${e.message}`); cache.set(file, { imports: [], exports: new Set(), stars: [] }); }
  }
  return cache.get(file);
}
function exportsOf(file, seen = new Set()) {
  if (seen.has(file)) return new Set();
  seen.add(file);
  const m = info(file);
  const all = new Set(m.exports);
  for (const s of m.stars) {
    const target = resolve(dirname(file), s);
    if (existsSync(target)) for (const x of exportsOf(target, seen)) if (x !== 'default') all.add(x);
  }
  return all;
}

let checked = 0;
for (const file of files) {
  for (const imp of info(file).imports) {
    if (!imp.spec.startsWith('./') && !imp.spec.startsWith('../')) continue;   // bare ('three') or URL
    checked++;
    const target = resolve(dirname(file), imp.spec.split(/[?#]/)[0]);
    const where = `${rel(file)}:${imp.line}`;
    if (!existsSync(target) || !statSync(target).isFile()) {
      problems.push(`${where}: '${imp.spec}' does not exist`);
      continue;
    }
    if (!/\.m?js$/.test(target)) continue;
    const have = exportsOf(target);
    for (const name of imp.names) {
      if (!have.has(name)) problems.push(`${where}: '${imp.spec}' has no export '${name}'`);
    }
  }
}

// index.html: scripts and stylesheets
const html = existsSync(join(ROOT, 'index.html')) ? readFileSync(join(ROOT, 'index.html'), 'utf8') : '';
for (const m of html.matchAll(/<(?:script|link)\b[^>]*?\s(?:src|href)="([^"]+)"/g)) {
  const ref = m[1];
  if (/^[a-z]+:|^\/\//i.test(ref)) continue;
  checked++;
  if (!existsSync(join(ROOT, ref.split(/[?#]/)[0]))) problems.push(`index.html: '${ref}' does not exist`);
}

if (problems.length) {
  console.error(problems.join('\n'));
  console.error(`\n${problems.length} problem(s) in ${checked} references (${files.length} files)`);
  process.exit(1);
}
console.log(`imports ok: ${checked} references in ${files.length} files`);
