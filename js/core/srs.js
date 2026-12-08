// Spaced repetition / mastery tracking, one map per course:
//   { <questionId>: {level, due, seen, correct, wrong, scoreSum, last?, aced?}, __reset?: {seen:0, due} }
// One course is open at a time. Its key is re-read before every mutation (another
// tab or the cloud sync may have written it), and a 'storage' listener keeps the
// in-memory map fresh. Format and key of neurobiologie (neuroQuizV1) are unchanged.
import { DEFAULT_COURSE, COURSE_ID_RE, srsKey } from './keys.js';
import { readJSON, writeJSON } from './storage.js';

export const MASTER_LEVEL = 4;
export const INTERVALS = [0, 1, 3, 7, 14, 30]; // days per Leitner level 0..5
const DAY = 86400000;
const RESET = '__reset';

// Questions that moved to another chapter got a new ID (IDs carry the chapter
// prefix). Map old → new so the learning progress moves with them.
// neurobiologie only.
export const ID_ALIASES = {
  // Altklausur-Fragen aus „Weitere Themen“, seit es Folien zu VL12/VL13 gibt
  'weitere-dominant-negativ': 'vl12-dominant-negativ',
  'weitere-brugada': 'vl12-brugada',
  'weitere-kanalopathie': 'vl12-kanalopathie',
  'weitere-scn1a-mauslinien': 'vl12-scn1a-mauslinien',
  'weitere-kompensation': 'vl12-kompensation',
  'weitere-cng-kanaele': 'vl13-cng-kanaele',
  'weitere-farbensehen': 'vl13-farbensehen',
  'weitere-sehbahn': 'vl13-sehbahn',
  'weitere-sehbahn-reihenfolge': 'vl13-sehbahn-reihenfolge',
  // … und weiter nach VL14, deren Folien sie direkt abdecken (vorher Lehrbuchwissen)
  'weitere-laterale-inhibition': 'vl14-laterale-inhibition',
  'weitere-rezeptive-felder': 'vl14-rezeptive-felder',
  'weitere-visuelle-verarbeitung': 'vl14-visuelle-verarbeitung',
  'weitere-cgl-zelltypen': 'vl14-cgl-zelltypen',
  'weitere-parvozellulaer': 'vl14-parvozellulaer',
  'weitere-complex-cells': 'vl14-complex-cells',
  'weitere-hyperkolumne': 'vl14-hyperkolumne',
  'weitere-visuelle-mechanismen': 'vl14-visuelle-mechanismen',
  'vl13-laterale-inhibition': 'vl14-laterale-inhibition',
  'vl13-rezeptive-felder': 'vl14-rezeptive-felder',
  'vl13-visuelle-verarbeitung': 'vl14-visuelle-verarbeitung',
  'vl13-cgl-zelltypen': 'vl14-cgl-zelltypen',
  'vl13-parvozellulaer': 'vl14-parvozellulaer',
  'vl13-complex-cells': 'vl14-complex-cells',
  'vl13-hyperkolumne': 'vl14-hyperkolumne',
  'vl13-visuelle-mechanismen': 'vl14-visuelle-mechanismen',
  // Altklausur-Fragen aus „Weitere Themen“, seit es Folien zu VL15/VL16 gibt
  'weitere-tms-therapie': 'vl15-tms-therapie',
  'weitere-tms-falsch': 'vl15-tms-falsch',
  'weitere-hirnstimulation': 'vl15-hirnstimulation',
  'weitere-schlaganfall-aetiologie': 'vl15-schlaganfall-aetiologie',
  'weitere-schlaganfall-ursache': 'vl15-schlaganfall-ursache',
  'weitere-aphasie': 'vl15-aphasie',
  'weitere-modellorganismen-entwicklung': 'vl16-modellorganismen-entwicklung',
  'weitere-modellorganismen-transmitter': 'vl16-modellorganismen-transmitter',
  'weitere-modellorganismen-fakten': 'vl16-modellorganismen-fakten',
  'weitere-modellorganismen-eignung': 'vl16-modellorganismen-eignung',
};

const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v);
const isMeta = id => id.startsWith('__');        // __reset and future bookkeeping entries

// When an entry was last answered: both the old and the new build set
// due = now + INTERVALS[level] days on every answer.
function answeredAt(e) {
  if (!e || !(e.seen > 0)) return 0;
  return (+e.due || 0) - (INTERVALS[e.level] || 0) * DAY;
}

/* ---------- pure helpers ---------- */

// The cloud merge rule, per entry: more answers seen wins, then the later due.
// Pure; applies no reset marker (a composed map may hold several courses).
export function mergeSrsMaps(a, b) {
  const out = { ...(isMap(a) ? a : {}) };
  for (const [id, e] of Object.entries(isMap(b) ? b : {})) {
    const mine = out[id];
    if (!mine || (e?.seen || 0) > (mine.seen || 0) || ((e?.seen || 0) === (mine.seen || 0) && (e?.due || 0) > (mine.due || 0))) out[id] = e;
  }
  return out;
}

// Drops the entries answered at or before the map's reset marker. Pure (returns
// the same object when nothing is dropped). Ids with ':' (entries of other
// courses packed by an old build) and '__' bookkeeping entries are left alone.
export function applyReset(map) {
  if (!isMap(map)) return {};
  const r = map[RESET];
  const at = r && Number.isFinite(+r.due) ? +r.due : null;
  if (at == null) return map;
  let out = null;
  for (const [id, e] of Object.entries(map)) {
    if (isMeta(id) || id.includes(':')) continue;
    if (answeredAt(e) <= at) { out = out || { ...map }; delete out[id]; }
  }
  return out || map;
}

// The reset marker of a map of one course (null if none or unusable), the newer
// of two markers, a map with another marker (kept in place, else first), and
// whether a marker would drop any entry of a map.
function resetOf(map) {
  const r = isMap(map) ? map[RESET] : null;
  return r && Number.isFinite(+r.due) ? r : null;
}
function newerReset(x, y) { return !x ? y : !y ? x : (+y.due > +x.due ? y : x); }
function withReset(map, r) { return RESET in map ? { ...map, [RESET]: r } : { [RESET]: r, ...map }; }
function dropsAny(map, r) { const m = withReset(map, r); return applyReset(m) !== m; }

// Two maps of ONE course that share their history (this device and the cloud
// copy it is linked to, or two copies on this device): the newer reset marker of
// both is applied to each side BEFORE entries are compared, so answers given
// after a reset survive even with a lower `seen` than the entry it reset.
// Without a marker this is mergeSrsMaps. Pure.
export function mergeSharedMaps(a, b) {
  a = isMap(a) ? a : {}; b = isMap(b) ? b : {};
  const r = newerReset(resetOf(a), resetOf(b));
  if (!r) return mergeSrsMaps(a, b);
  return mergeSrsMaps(applyReset(withReset(a, r)), applyReset(withReset(b, r)));
}

// Two maps of ONE course with unrelated histories (a device linked to an account
// for the first time): a reset on one side says nothing about the other. Each
// side is settled with its own marker only; a marker is kept only if it drops
// nothing the other side holds (the newer one if both may stay). Pure.
export function mergeUnrelatedMaps(a, b) {
  a = isMap(a) ? a : {}; b = isMap(b) ? b : {};
  const ra = resetOf(a), rb = resetOf(b);
  const A = applyReset(a), B = applyReset(b);
  if (!ra && !rb) return mergeSrsMaps(A, B);
  const r = newerReset(ra && !dropsAny(B, ra) ? ra : null, rb && !dropsAny(A, rb) ? rb : null);
  const strip = m => { const o = { ...m }; delete o[RESET]; return o; };
  const merged = mergeSrsMaps(strip(A), strip(B));
  return r ? { [RESET]: r, ...merged } : merged;
}

function migrateAliases(map) {
  let changed = false;
  for (const [oldId, newId] of Object.entries(ID_ALIASES)) {
    if (!map[oldId]) continue;
    if (!map[newId]) map[newId] = map[oldId];
    delete map[oldId];
    changed = true;
  }
  return changed;
}

// The stored map of a course, cleaned (aliases, reset marker). Writes back only
// the alias migration of neurobiologie, as the old build did.
function loadMap(courseId, { write = true } = {}) {
  let map = readJSON(srsKey(courseId), {});
  if (!isMap(map)) map = {};
  if (courseId === DEFAULT_COURSE && migrateAliases(map) && write) writeJSON(srsKey(courseId), map);
  return applyReset(map);
}

/* ---------- packed entries ----------
 * An old build writes the whole cloud string, with '<courseId>:<qid>' entries of
 * other courses, into neuroQuizV1. Move them into their own keys: target first,
 * the source is stripped only if that write succeeded. Idempotent. */
export function adoptPackedProgress() {
  const srcKey = srsKey(DEFAULT_COURSE);
  const src = readJSON(srcKey, null);
  if (!isMap(src)) return;
  const byCourse = {};
  for (const [id, e] of Object.entries(src)) {
    const i = id.indexOf(':');
    if (i < 0) continue;
    const cid = id.slice(0, i), qid = id.slice(i + 1);
    if (!COURSE_ID_RE.test(cid) || cid === DEFAULT_COURSE || !qid) continue;
    (byCourse[cid] = byCourse[cid] || {})[qid] = e;
  }
  const courses = Object.keys(byCourse);
  if (!courses.length) return;
  const strip = [];
  for (const cid of courses) {
    let target = readJSON(srsKey(cid), {});
    if (!isMap(target)) target = {};
    const merged = mergeSharedMaps(target, byCourse[cid]);
    const ok = JSON.stringify(merged) === JSON.stringify(target) || writeJSON(srsKey(cid), merged);
    if (ok) strip.push(cid);
  }
  if (strip.length) {
    const fresh = readJSON(srcKey, null);
    if (isMap(fresh)) {
      for (const id of Object.keys(fresh)) {
        const i = id.indexOf(':');
        if (i > 0 && strip.includes(id.slice(0, i))) delete fresh[id];
      }
      writeJSON(srcKey, fresh);
    }
  }
  if (openId && (openId === DEFAULT_COURSE || courses.includes(openId))) srs = loadMap(openId);
}

/* ---------- the open course ---------- */
let openId = null;
let srs = {};

export function openProgress(courseId) {
  adoptPackedProgress();
  openId = courseId;
  srs = loadMap(courseId);
}
export function progressCourseId() { return openId; }
export function reloadProgress() {
  if (!openId) return;
  adoptPackedProgress();
  srs = loadMap(openId);
}
// A copy of the map of any course (never writes).
export function readProgress(courseId) {
  adoptPackedProgress();
  if (courseId === openId) return JSON.parse(JSON.stringify(srs));
  return loadMap(courseId, { write: false });
}
function save() { if (openId) writeJSON(srsKey(openId), srs); }

if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('storage', e => {
    if (!openId) return;
    if (e.key === null || e.key === srsKey(openId)) reloadProgress();
    else if (e.key === srsKey(DEFAULT_COURSE)) adoptPackedProgress();
  });
}

export function getSRS() { return srs; }

export function cardState(id) {
  return srs[id] || { level: 0, due: 0, seen: 0, correct: 0, wrong: 0, scoreSum: 0 };
}
export function isNew(id) { return !srs[id] || srs[id].seen === 0; }
export function isDue(id) { return !isNew(id) && srs[id].due <= Date.now(); }
export function isWeak(id) {
  const s = srs[id];
  if (!s || !s.seen) return false;
  return s.level <= 1 || (s.scoreSum / s.seen) < 0.6;
}
export function masteryLevel(id) {
  const s = srs[id];
  if (!s || !s.seen) return 'new';
  if (s.level >= MASTER_LEVEL) return 'mastered';
  if (s.level >= 2) return 'learning';
  return 'weak';
}
export function lastAnsweredAt(id) { return answeredAt(srs[id]); }

// Grades one answer of the open course. No course open → nothing is written.
export function gradeScore(id, score) {
  if (!openId) return { firstFullCorrect: false };
  srs = loadMap(openId);
  const s = srs[id] || (srs[id] = { level: 0, due: 0, seen: 0, correct: 0, wrong: 0, scoreSum: 0 });
  const wasAced = !!s.aced;
  s.seen++;
  s.scoreSum += score;
  s.last = score;
  if (score >= 0.999) { s.correct++; s.level = Math.min(s.level + 1, 5); s.aced = true; }
  else if (score >= 0.5) { s.correct++; /* partial — hold level */ }
  else { s.wrong++; s.level = Math.max(s.level - 1, 0); }
  s.due = Date.now() + INTERVALS[s.level] * DAY;
  save();
  return { firstFullCorrect: score >= 0.999 && !wasAced };
}

// Open course only. A marker instead of {}: entries answered before it are
// dropped wherever they come from (other devices, old builds, the cloud).
export function resetProgress() {
  if (!openId) return;
  srs = { [RESET]: { seen: 0, due: Date.now() } };
  save();
}
