// Scoring of every question type and free-text matching of figure labels.
// Pure: no DOM, no storage. Same results as the old qtypes.js, except that a
// typed answer with a negating prefix ("un…", "nicht …") no longer matches.

/* ---------------- free-text matching ---------------- */
function base(s, ae) {
  s = String(s || '').toLowerCase();
  if (ae) s = s.replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue');
  return s.replace(/ß/g, 'ss').normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[α]/g, 'alpha').replace(/[β]/g, 'beta').replace(/[γ]/g, 'gamma').replace(/[δ]/g, 'delta')
    .replace(/[^a-z0-9+]/g, '');
}
function variants(lab) {
  const raw = [lab.answer, ...(lab.accept || [])];
  const out = new Set();
  for (const r of raw) {
    const noPar = r.replace(/\([^)]*\)/g, ' ');
    const pars = [...r.matchAll(/\(([^)]*)\)/g)].map(m => m[1]);
    for (const s of [r, noPar, ...pars]) {
      for (const ae of [false, true]) { const b = base(s, ae); if (b.length >= 2) out.add(b); }
    }
  }
  return [...out];
}
function lev(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
const digits = s => s.replace(/[^0-9]/g, '');

// Words that turn the term after them into its opposite (normalized: no spaces),
// and prefixes that do so only on their own ("un" + "myelinisiert").
const NEG_WORDS = ['nicht', 'kein', 'keine', 'keinen', 'keiner', 'keines', 'keinem', 'ohne', 'non', 'not', 'anti'];
const NEG_PREFIXES = ['un', 'no'];
function negated(u, v) {
  const i = u.indexOf(v);
  if (i <= 0) return false;
  const pre = u.slice(0, i);
  return NEG_PREFIXES.includes(pre) || NEG_WORDS.some(n => pre.endsWith(n));
}

// Fuzzy only for longer words, never across different numbers (D1 ≠ D2) or first letters.
export function matchesLabel(lab, input) {
  const u = base(input, false);
  if (!u) return false;
  const vs = variants(lab);
  if (vs.includes(u)) return true;
  return vs.some(v => {
    if (negated(u, v)) return false;
    // "Ranvierscher Schnürring" ⊃ "Schnürring": long variant contained in a slightly longer input
    if (v.length >= 8 && u.includes(v) && u.length <= v.length + 8 && digits(v) === digits(u)) return true;
    const tol = v.length >= 10 ? 2 : v.length >= 6 ? 1 : 0;
    return tol > 0 && v[0] === u[0] && digits(v) === digits(u) && lev(u, v) <= tol;
  });
}

// Is blank i filled correctly? mode 'bank': only the exact term; 'text': typed, tolerant.
export function labelOk(item, i, fill, mode) {
  const f = (fill || '').trim();
  if (!f) return false;
  const lab = item.labels[i];
  if (f === lab.answer) return true;
  if (mode === 'bank') return false;
  // typing exactly another blank's term is wrong, even if it is "close"
  const u = base(f, false);
  if (!variants(lab).includes(u) && item.labels.some((l, k) => k !== i && variants(l).includes(u))) return false;
  return matchesLabel(lab, f);
}

/* ---------------- scores (0 … 1) ---------------- */
// Open-question points are strings, or {t, g} objects when the question asks for
// "je ein …" from several categories (g = category name).
const ptGroup = p => typeof p === 'string' ? null : (p.g || null);
export function pointGroups(item) {
  const gs = [...new Set(item.points.map(ptGroup).filter(Boolean))];
  return gs.length ? gs : null;
}

// single: all or nothing; multi (and combo, asked as multi): share of options judged right.
export function scoreChoice(item, selectedSet) {
  const options = item.options || item.statements || [];
  if (item.type === 'single') {
    const ci = options.findIndex(o => o.correct);
    return selectedSet.size === 1 && selectedSet.has(ci) ? 1 : 0;
  }
  let ok = 0;
  options.forEach((o, i) => { if (selectedSet.has(i) === !!o.correct) ok++; });
  return ok / options.length;
}

export function scoreOpen(item, checkedSet) {
  const groups = pointGroups(item);
  if (groups) return groups.reduce((s, g) =>
    s + (item.points.some((p, i) => ptGroup(p) === g && checkedSet.has(i)) ? 1 : 0), 0) / groups.length;
  const need = item.need || item.points.length;
  return Math.min(checkedSet.size, need) / need;
}

export function scoreLabel(item, fills, mode) {
  let ok = 0;
  item.labels.forEach((l, i) => { if (labelOk(item, i, fills[i], mode)) ok++; });
  return ok / item.labels.length;
}

// seq: item indices in the order chosen; points for right neighbours and ends.
export function scoreOrder(n, seq) {
  let ok = 0;
  for (let k = 0; k < n - 1; k++) if (seq[k + 1] === seq[k] + 1) ok++;
  if (seq[0] === 0) ok += 0.5;
  if (seq[n - 1] === n - 1) ok += 0.5;
  return Math.min(1, ok / n);
}
