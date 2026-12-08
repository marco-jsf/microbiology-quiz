// The local save as the cloud sync sees it, and how two versions of it are
// merged. No Firebase in here (sync.js does the talking), so this can be tested
// in Node: tools/test-cloud-saves.mjs.
//
// The save is three strings, synced as raw JSON text in saves/{uid}:
//   srs    learning progress of every course (see "composing" below)
//   wallet microbioCoinsV1  coins, their running totals, daily activity
//   garden microbioBirdsV1  birds, eggs, decor
//
// META_KEY remembers which account this device is linked to, the cloud
// revision it last saw, and `base`: the save exactly as it was at that
// revision. local ≠ base means there are changes that are not in the cloud
// yet; base is also the common ancestor for a three-way merge of the coins.
//
// Composing: neurobiologie lives in neuroQuizV1 (bare question ids), every other
// course in nq:srs:<courseId>. In the cloud they travel as ONE flat map: bare
// ids, then '<courseId>:<questionId>' per course, courses sorted by id. With no
// other course the composed string is neuroQuizV1, byte for byte, so old builds
// and devices linked before courses existed see exactly what they saw before.
// An incoming course with no entries means "no information" (an old build's
// reset writes '{}'): its local key is left alone.

import { DEFAULT_COURSE, COURSE_ID_RE, KEYS as CORE_KEYS, srsKey, listSrsCourseIds } from '../core/keys.js';
import { readRaw, writeRaw, removeKey, backupUnreadable } from '../core/storage.js';
import { adoptPackedProgress, applyReset, mergeSharedMaps, mergeUnrelatedMaps } from '../core/srs.js';
import { mergeActivity } from '../core/activity.js';

export const KEYS = { srs: srsKey(DEFAULT_COURSE), wallet: CORE_KEYS.wallet, garden: CORE_KEYS.garden };
export const PARTS = Object.keys(KEYS);
const META_KEY = CORE_KEYS.cloud;
// What this device had before it was linked to an account (or the account's
// cloud save, if the device's save was kept instead, or the device's save
// before a forced sign-out). Nothing reads it; it is there so a wrong choice can
// be undone by hand.
const BACKUP_KEY = CORE_KEYS.cloudBackup;
// Other per-player data that is wiped on sign-out along with the save.
// (microbioQuizV1, nq:course, prefs and neuroLabelMode are never touched.)
const PLAYER_EXTRA_KEYS = [CORE_KEYS.gardenBackup, CORE_KEYS.wallet + '-backup'];

const EMPTY = '{}';
const WALLET_ZERO = { coins: 0, streak: 0, bestStreak: 0, earnedTotal: 0, spentTotal: 0, soldTotal: 0 };

const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v);
function parse(s, fallback) { try { const v = JSON.parse(s); return v && typeof v === 'object' ? v : fallback; } catch (e) { return fallback; } }
function walletOf(s) { return { ...WALLET_ZERO, ...parse(s, {}) }; }

/* ---------- composing and splitting the srs string ---------- */

// '<courseId>:<qid>' of another course → [courseId, qid]; anything else → null
// (bare ids, and odd prefixes that stay in neuroQuizV1 as they are).
function courseOfEntry(id) {
  const i = id.indexOf(':');
  if (i < 0) return null;
  const cid = id.slice(0, i), qid = id.slice(i + 1);
  return COURSE_ID_RE.test(cid) && cid !== DEFAULT_COURSE && qid ? [cid, qid] : null;
}

// A flat map → { bare, courses: {courseId: map} }. Order kept within each part.
function splitMap(map) {
  const bare = {}, courses = {};
  for (const [id, e] of Object.entries(isMap(map) ? map : {})) {
    const c = courseOfEntry(id);
    if (!c) { bare[id] = e; continue; }
    (courses[c[0]] = courses[c[0]] || {})[c[1]] = e;
  }
  return { bare, courses };
}

// Bare entries first, then the courses sorted by id.
function composeMap(bare, courses) {
  const out = { ...bare };
  for (const cid of Object.keys(courses).sort()) {
    for (const [qid, e] of Object.entries(courses[cid])) out[`${cid}:${qid}`] = e;
  }
  return out;
}

// Reset markers of every course applied ('__reset' for neurobiologie,
// '<courseId>:__reset' for the others); the order is made canonical.
function settleMap(map) {
  const { bare, courses } = splitMap(map);
  const out = {};
  for (const [cid, m] of Object.entries(courses)) out[cid] = applyReset(m);
  return composeMap(applyReset(bare), out);
}

// An srs string as this device would store and re-read it. Unchanged (byte for
// byte) when there is nothing to settle.
export function normalizeSrs(str) {
  const map = parse(str, null);
  if (!isMap(map)) return str;
  const settled = settleMap(map);
  const same = Object.keys(settled).length === Object.keys(map).length &&
    Object.keys(map).every((k, i) => Object.keys(settled)[i] === k);
  return same ? str : JSON.stringify(settled);
}

// The device's progress of all courses as one string. Packed entries an old
// build left in neuroQuizV1 are moved to their course first (core/srs).
function composeLocalSrs() {
  try { adoptPackedProgress(); } catch (e) { console.error('[cloud] adopting packed progress failed', e); }
  const raw = readRaw(KEYS.srs) ?? EMPTY;
  const others = listSrsCourseIds().filter(id => id !== DEFAULT_COURSE);
  if (!others.length) return raw;
  const own = parse(raw, null);
  if (!isMap(own)) return raw;            // unreadable: sync it as it is, like before
  const { bare, courses } = splitMap(own);   // leftovers adopt could not move
  for (const cid of others) {
    const m = parse(readRaw(srsKey(cid)), {});
    courses[cid] = mergeSharedMaps(isMap(m) ? m : {}, courses[cid] || {});
  }
  for (const cid of Object.keys(courses)) if (!Object.keys(courses[cid]).length) delete courses[cid];
  return JSON.stringify(composeMap(bare, courses));
}

// Writes an incoming srs string into the course keys. Courses without entries
// are left alone. Course keys are written before neuroQuizV1, and the entries of
// a course whose key could not be written stay packed in neuroQuizV1, so a
// partial failure loses nothing. → {wrote, failed}
function writeLocalSrs(str) {
  const map = parse(str, null);
  if (!isMap(map)) {
    if (str === (readRaw(KEYS.srs) ?? EMPTY)) return { wrote: false, failed: false };
    return writeRaw(KEYS.srs, str) ? { wrote: true, failed: false } : { wrote: false, failed: true };
  }
  const { bare, courses } = splitMap(map);
  let wrote = false, failed = false;
  // entries still packed in neuroQuizV1 (adopting them failed): they stay there
  // unless their course is written now
  const keepPacked = splitMap(parse(readRaw(KEYS.srs), {})).courses;
  for (const cid of Object.keys(courses).sort()) {
    const next = JSON.stringify(applyReset(courses[cid]));
    if (next !== readRaw(srsKey(cid))) {
      if (!writeRaw(srsKey(cid), next)) {
        failed = true;
        keepPacked[cid] = mergeSharedMaps(keepPacked[cid] || {}, courses[cid]);
        continue;
      }
      wrote = true;
    }
    delete keepPacked[cid];
  }
  const settledBare = applyReset(bare);
  const plain = !Object.keys(courses).length && !Object.keys(keepPacked).length && settledBare === bare;
  const next = plain ? str : JSON.stringify(composeMap(settledBare, keepPacked));
  if (next !== (readRaw(KEYS.srs) ?? EMPTY)) {
    if (writeRaw(KEYS.srs, next)) wrote = true; else failed = true;
  }
  return { wrote, failed };
}

/* ---------- reading and writing the device ---------- */

// A part the app has not written yet (no answer given, no coin earned) reads
// as '{}', which is also how the app itself treats a missing entry.
export function readLocal() {
  return {
    srs: composeLocalSrs(),
    wallet: readRaw(KEYS.wallet) ?? EMPTY,
    garden: readRaw(KEYS.garden) ?? EMPTY,
  };
}

// Writes only the parts that differ. → {wrote: [parts], failed: [parts]}
export function writeLocal(save) {
  const cur = readLocal(), wrote = [], failed = [];
  for (const p of PARTS) {
    if (save[p] == null || save[p] === cur[p]) continue;
    if (p === 'srs') {
      const r = writeLocalSrs(save.srs);
      if (r.wrote) wrote.push(p);
      if (r.failed) failed.push(p);
    } else if (backupUnreadable(KEYS[p]) && writeRaw(KEYS[p], save[p])) wrote.push(p);
    else failed.push(p);   // (an unreadable string is copied to '<key>-backup' first)
  }
  return { wrote, failed };
}

// The player's data on this device: the save, the garden backup, the link and
// the progress of every course found in storage. Never microbioQuizV1, never
// nq:course, prefs or the label mode.
export function clearLocal() {
  const keys = [...Object.values(KEYS), ...PLAYER_EXTRA_KEYS, META_KEY];
  for (const id of listSrsCourseIds()) keys.push(srsKey(id));
  for (const k of keys) if (k !== 'microbioQuizV1') removeKey(k);
}

export function readMeta() {
  const m = parse(readRaw(META_KEY), null);
  return m && !Array.isArray(m) ? m : null;
}
export function writeMeta(m) { return writeRaw(META_KEY, JSON.stringify(m)); }
export function clearMeta() { removeKey(META_KEY); }

export function backup(what) { return writeRaw(BACKUP_KEY, JSON.stringify({ at: Date.now(), ...what })); }
export function dropBackup() { removeKey(BACKUP_KEY); }

/* ---------- comparing ---------- */
export function sameSave(a, b) { return !!a && !!b && PARTS.every(p => (a[p] ?? EMPTY) === (b[p] ?? EMPTY)); }
export function pick(save) {
  const o = {};
  for (const p of PARTS) o[p] = typeof save?.[p] === 'string' ? save[p] : EMPTY;
  return o;
}

// Nothing worth keeping: no question answered, no coin ever earned. (A fresh
// garden only holds the starter bird, and nothing can be bought without coins.)
export function isEmptySave(save) {
  const srs = parse(save?.srs, {});
  const answered = Object.values(srs).some(e => e && e.seen > 0);
  const w = walletOf(save?.wallet);
  return !answered && !w.earnedTotal && !w.coins && !w.soldTotal;
}

// Changes on this device the cloud does not have. Without a base (linked, but
// no sync ever finished) anything worth keeping counts.
export function hasUnsynced() {
  const meta = readMeta(), local = readLocal();
  return meta?.base ? !sameSave(local, pick(meta.base)) : !isEmptySave(local);
}

// A few numbers to tell two saves apart (for the "which one?" question).
export function summarize(save) {
  const srs = parse(save?.srs, {});
  const garden = parse(save?.garden, {});
  return {
    answered: Object.values(srs).filter(e => e && e.seen > 0).length,
    coins: walletOf(save?.wallet).coins,
    birds: Array.isArray(garden.birds) ? garden.birds.length : 0,
  };
}

/* ---------- merging ---------- */

// Learning progress, per course (bare ids, then each '<courseId>:' group), then
// per question: the entry that has seen more answers wins (`seen` only ever
// grows, so that one includes everything the other has). Reset markers (core/srs):
//   mergeSrs           this device and the cloud copy it is linked to, or two
//                      copies on this device: the newer marker of a course
//                      settles both sides before entries are compared
//   mergeFirstLinkSrs  a device meeting an account for the first time: each
//                      side's marker settles only that side and never drops
//                      an entry of the other
// Courses keep a fixed order.
function mergeSrsBy(a, b, mergeCourse) {
  const A = splitMap(parse(a, {})), B = splitMap(parse(b, {}));
  const courses = {};
  for (const cid of new Set([...Object.keys(A.courses), ...Object.keys(B.courses)])) {
    courses[cid] = mergeCourse(A.courses[cid], B.courses[cid]);
  }
  return JSON.stringify(composeMap(mergeCourse(A.bare, B.bare), courses));
}
export function mergeSrs(a, b) { return mergeSrsBy(a, b, mergeSharedMaps); }
export function mergeFirstLinkSrs(a, b) { return mergeSrsBy(a, b, mergeUnrelatedMaps); }

// A reset marker this device already had at `base` is no news: the cloud has
// decided on it since (a first link drops a marker that would delete the other
// side's entries, and a failed write can leave it here). Per course, local is
// settled with its own marker, and a marker equal to base's is replaced by the
// remote's (or dropped). A reset made after base stays and applies to both.
function rebaseResets(baseSrs, localSrs, remoteSrs) {
  const lm = parse(localSrs, null);
  if (!isMap(lm)) return localSrs;
  const B = splitMap(parse(baseSrs, {})), L = splitMap(lm), R = splitMap(parse(remoteSrs, {}));
  let changed = false;
  const fix = (l, b, r) => {
    if (!l.__reset || !isMap(b) || JSON.stringify(l.__reset) !== JSON.stringify(b.__reset)) return l;
    const out = { ...applyReset(l) };
    if (isMap(r) && r.__reset) out.__reset = r.__reset; else delete out.__reset;
    changed = true;
    return out;
  };
  const bare = fix(L.bare, B.bare, R.bare);
  for (const cid of Object.keys(L.courses)) L.courses[cid] = fix(L.courses[cid], B.courses[cid], R.courses[cid]);
  return changed ? JSON.stringify(composeMap(bare, L.courses)) : localSrs;
}

// Only the cloud changed, so this device would simply take it. But an old build
// merges by `seen` alone and can put an entry from before a reset over one
// answered after it, which the marker then drops. Per course with a marker in
// the cloud: if this device holds answers after that marker which the cloud
// lost, that course is merged as shared history (the old entry is dropped, the
// new one kept). Courses without a marker are taken as they are, so without
// resets this is exactly the remote string.
function keepAnswersAfterReset(baseSrs, localSrs, remoteSrs) {
  const rm = parse(remoteSrs, null);
  if (!isMap(rm)) return remoteSrs;
  const R = splitMap(rm), L = splitMap(parse(rebaseResets(baseSrs, localSrs, remoteSrs), {}));
  let changed = false;
  const fix = (r, l) => {
    if (!isMap(r) || !r.__reset || !isMap(l)) return r;
    const kept = applyReset(r);
    const after = applyReset({ ...l, __reset: r.__reset });
    const lost = Object.keys(after).some(id => !id.startsWith('__') && after[id]?.seen > 0 && !kept[id]);
    if (!lost) return r;
    changed = true;
    return mergeSharedMaps(r, l);
  };
  const bare = fix(R.bare, L.bare);
  for (const cid of Object.keys(R.courses)) R.courses[cid] = fix(R.courses[cid], L.courses[cid]);
  return changed ? JSON.stringify(composeMap(bare, R.courses)) : remoteSrs;
}

// Daily activity (days, dayStreak) only grows: both sides are merged whichever
// wallet wins. Fields neither side has stay absent.
function withActivity(target, a, b) {
  const act = mergeActivity(a, b);
  if (act.days) target.days = act.days; else delete target.days;
  if (act.dayStreak) target.dayStreak = act.dayStreak; else delete target.dayStreak;
  return target;
}
const canon = v => JSON.stringify(v ?? null, (k, x) => (isMap(x) ? Object.fromEntries(Object.entries(x).sort(([p], [q]) => (p < q ? -1 : 1))) : x));
function sameActivity(w, act) {
  return canon(isMap(w.days) ? w.days : undefined) === canon(act.days) && canon(w.dayStreak) === canon(act.dayStreak);
}

// An incoming wallet string with this device's activity added. Unchanged (byte
// for byte) when the device adds nothing.
export function keepActivity(incoming, local) {
  const I = parse(incoming, null);
  if (!I) return incoming;
  const act = mergeActivity(I, parse(local, {}));
  if (sameActivity(I, act)) return incoming;
  return JSON.stringify(withActivity({ ...I }, I, parse(local, {})));
}

// Coins, three-way: the remote wallet plus what this device changed since the
// common base. With keepLocalSpend false, only the coins this device earned by
// answering are carried over (its purchases and sales are dropped together with
// its garden changes, so coins and garden stay consistent).
export function mergeWallet(base, local, remote, { keepLocalSpend }) {
  const B = walletOf(base), L = walletOf(local), R = walletOf(remote);
  const earned = Math.max(0, L.earnedTotal - B.earnedTotal);
  const out = { ...R, streak: L.streak, bestStreak: Math.max(L.bestStreak, R.bestStreak) };
  out.earnedTotal = R.earnedTotal + earned;
  if (keepLocalSpend) {
    out.spentTotal = R.spentTotal + Math.max(0, L.spentTotal - B.spentTotal);
    out.soldTotal = R.soldTotal + Math.max(0, L.soldTotal - B.soldTotal);
    out.coins = R.coins + (L.coins - B.coins);
  } else {
    out.coins = R.coins + earned;
  }
  out.coins = Math.max(0, Math.round(out.coins));
  return JSON.stringify(withActivity(out, L, R));
}

// Both this device and the cloud changed since `base`. Learning progress is
// merged per question. The garden can't be merged piece by piece (both sides
// number new birds from the same counter), so if only one side changed it,
// that side's garden is kept; if both did, the cloud's garden wins and this
// device keeps only the coins it earned by answering.
export function mergeChanged(base, local, remote) {
  const out = { srs: mergeSrs(remote.srs, rebaseResets(base.srs, local.srs, remote.srs)) };
  const gardenLocal = (local.garden ?? null) !== (base.garden ?? null);
  const gardenRemote = (remote.garden ?? null) !== (base.garden ?? null);
  if (gardenLocal && !gardenRemote) {
    out.garden = local.garden;
    out.wallet = mergeWallet(base.wallet, local.wallet, remote.wallet, { keepLocalSpend: true });
  } else {
    out.garden = remote.garden;
    out.wallet = mergeWallet(base.wallet, local.wallet, remote.wallet, { keepLocalSpend: !gardenLocal });
  }
  return out;
}

// First time this device meets an account that already has a cloud save, and
// the device has a save of its own: the player picks whose garden and coins to
// keep ('cloud' or 'device'); learning progress and daily activity are always
// merged. The two histories are unrelated: a reset on one side drops nothing of
// the other (mergeFirstLinkSrs).
export function mergeFirstLink(local, remote, keep) {
  const g = keep === 'device' ? local : remote;
  const other = keep === 'device' ? remote : local;
  const wallet = g.wallet == null ? null : keepActivity(g.wallet, other.wallet);
  return { srs: mergeFirstLinkSrs(remote.srs, local.srs), wallet, garden: g.garden ?? null };
}

/* ---------- what a sync should do ----------
 * local:  the device's save now
 * remote: the cloud document ({srs, wallet, garden, rev}) or null
 * meta:   this device's link ({uid, rev, base}) — must belong to this account
 * Returns { result, push, needsChoice }:
 *   result       the save both sides should hold afterwards
 *   push         the cloud has to be written (result ≠ remote)
 *   needsChoice  first link with two different saves: ask the player
 */
const isLinked = meta => !!meta && Number.isInteger(meta.rev) && !!meta.base;
export function plan(local, remote, meta) {
  local = pick(local);
  const linked = isLinked(meta);
  if (!remote) return { result: local, push: true };                // first upload
  const r = pick(remote);
  if (!linked) {
    if (sameSave(local, r) || isEmptySave(local)) return { result: r, push: false };
    if (isEmptySave(r)) return { result: local, push: true };
    return { needsChoice: true };
  }
  // The device already holds exactly the cloud's save: nothing to merge, whatever
  // a stale base says (the link could not be saved after the last push).
  if (sameSave(local, r)) return { result: r, push: false };
  const base = pick(meta.base);
  const localChanged = !sameSave(local, base);
  const remoteChanged = remote.rev !== meta.rev;
  if (!remoteChanged) return { result: local, push: localChanged };
  if (!localChanged) {
    const srs = keepAnswersAfterReset(base.srs, local.srs, r.srs);
    return srs === r.srs ? { result: r, push: false } : { result: { ...r, srs }, push: true };
  }
  const merged = mergeChanged(base, local, r);
  return { result: merged, push: !sameSave(merged, r) };
}

// One sync inside the cloud transaction: what to write. keep = a pending
// first-link choice ('cloud' | 'device'); it is void once the device is linked
// (another tab answered it first). → plan() result; firstLink: the choice was used.
export function decide(local, remote, meta, keep) {
  if (keep && remote && !isLinked(meta)) return { result: mergeFirstLink(pick(local), pick(remote), keep), push: true, firstLink: true };
  return plan(local, remote, meta);
}

/* ---------- after a sync: bring the device to the cloud's save ----------
 * The cloud now holds `result` at revision `rev`; localAtSync is what the
 * transaction read (and what `result` was built from). Anything the player did
 * meanwhile is merged on top, and the device's daily activity is kept.
 * → {wrote, failed, metaOk}
 *   failed  parts that could not be written. The link gets rev 0, so the next
 *           sync merges with the cloud again instead of pushing; a failed part
 *           keeps localAtSync as its base: only what changed on the device since
 *           then counts as new, the stale rest is never pushed and nothing the
 *           player did meanwhile is dropped.
 *   metaOk  false when even the link could not be saved: stop syncing. The old
 *           link (its base is from before this sync) is then replaced by one
 *           without base, so the next sync asks "which save?" instead of
 *           counting what was just pushed a second time; if even that cannot
 *           be written, the link is removed (the save stays). */
export function applyResult(localAtSync, result, rev, link) {
  const now = readLocal(), atSync = pick(localAtSync);
  let final = sameSave(now, atSync) ? pick(result) : mergeChanged(atSync, now, pick(result));
  final = { ...final, wallet: keepActivity(final.wallet, now.wallet) };
  const { wrote, failed } = writeLocal(final);
  const after = readLocal();
  const base = { srs: expected(result, 'srs'), wallet: result.wallet ?? EMPTY, garden: result.garden ?? EMPTY };
  // the recomposed string, when it is the same progress (only the order or
  // settled resets differ): no push just for a different spelling. The device may
  // also hold the cloud's string itself, unsettled (an old build wrote it; equal
  // strings are not rewritten): that is the base too, not a change to push.
  if (base.srs !== after.srs && (sameSrs(base.srs, after.srs) || after.srs === (result.srs ?? EMPTY))) base.srs = after.srs;
  for (const p of failed) base[p] = atSync[p];
  const meta = { uid: link.uid, user: link.user, rev: failed.length ? 0 : rev, base, at: Date.now() };
  let metaOk = writeMeta(meta);
  if (!metaOk) { dropBackup(); metaOk = writeMeta(meta); }
  if (!metaOk && !writeMeta({ uid: link.uid, user: link.user })) clearMeta();
  return { wrote, failed, metaOk };
}
function expected(result, p) { return p === 'srs' ? normalizeSrs(result.srs ?? EMPTY) : (result[p] ?? EMPTY); }
function sameSrs(a, b) { return canon(parse(a, null)) === canon(parse(b, null)); }
