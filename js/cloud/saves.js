// The local save as the cloud sync sees it, and how two versions of it are
// merged. No Firebase in here (sync.js does the talking), so this can be tested
// in Node: tools/test-cloud-saves.mjs.
//
// The save is the three localStorage entries the app already writes. They stay
// the working copy (offline play, see the save-compatibility notes in engine.js
// and garden-store.js) and are synced as raw JSON text, unchanged:
//   srs    neuroQuizV1      learning progress, one entry per question id
//   wallet microbioCoinsV1  coins and their running totals
//   garden microbioBirdsV1  birds, eggs, decor
//
// META_KEY remembers which account this device is linked to, the cloud
// revision it last saw, and `base`: the save exactly as it was at that
// revision. local ≠ base means there are changes that are not in the cloud
// yet; base is also the common ancestor for a three-way merge of the coins.

export const KEYS = { srs: 'neuroQuizV1', wallet: 'microbioCoinsV1', garden: 'microbioBirdsV1' };
export const PARTS = Object.keys(KEYS);
const META_KEY = 'neuroCloudV1';
// What this device had before it was linked to an account (or the account's
// cloud save, if the device's save was kept instead). Nothing reads it; it is
// there so a wrong choice can be undone by hand.
const BACKUP_KEY = 'neuroCloudBackupV1';
// Other per-player data that is wiped on sign-out along with the save.
const PLAYER_EXTRA_KEYS = ['microbioBirdsV1-backup'];

const EMPTY = '{}';
const WALLET_ZERO ={ coins: 0, streak: 0, bestStreak: 0, earnedTotal: 0, spentTotal: 0, soldTotal: 0 };

/* ---------- reading and writing the device ---------- */
const ls = () => globalThis.localStorage;

// A part the app has not written yet (no answer given, no coin earned) reads
// as '{}', which is also how the app itself treats a missing entry.
export function readLocal() {
  const out = {};
  for (const p of PARTS) { try { out[p] = ls().getItem(KEYS[p]) ?? EMPTY; } catch (e) { out[p] = EMPTY; } }
  return out;
}
// Writes only the parts that differ; returns the names of the parts it wrote.
export function writeLocal(save) {
  const cur = readLocal(), wrote = [];
  for (const p of PARTS) {
    if (save[p] == null || save[p] === cur[p]) continue;
    try { ls().setItem(KEYS[p], save[p]); wrote.push(p); } catch (e) { }
  }
  return wrote;
}
export function clearLocal() {
  for (const k of [...Object.values(KEYS), ...PLAYER_EXTRA_KEYS, META_KEY]) { try { ls().removeItem(k); } catch (e) { } }
}

export function readMeta() {
  try { const m = JSON.parse(ls().getItem(META_KEY)); return m && typeof m === 'object' ? m : null; } catch (e) { return null; }
}
export function writeMeta(m) { try { ls().setItem(META_KEY, JSON.stringify(m)); } catch (e) { } }
export function clearMeta() { try { ls().removeItem(META_KEY); } catch (e) { } }

export function backup(what) {
  try { ls().setItem(BACKUP_KEY, JSON.stringify({ at: Date.now(), ...what })); } catch (e) { }
}

/* ---------- comparing ---------- */
export function sameSave(a, b) { return !!a && !!b && PARTS.every(p => (a[p] ?? EMPTY) === (b[p] ?? EMPTY)); }
export function pick(save) {
  const o = {};
  for (const p of PARTS) o[p] = typeof save?.[p] === 'string' ? save[p] : EMPTY;
  return o;
}

function parse(s, fallback) { try { const v = JSON.parse(s); return v && typeof v === 'object' ? v : fallback; } catch (e) { return fallback; } }
function walletOf(s) { return { ...WALLET_ZERO, ...parse(s, {}) }; }

// Nothing worth keeping: no question answered, no coin ever earned. (A fresh
// garden only holds the starter bird, and nothing can be bought without coins.)
export function isEmptySave(save) {
  const srs = parse(save?.srs, {});
  const answered = Object.values(srs).some(e => e && e.seen > 0);
  const w = walletOf(save?.wallet);
  return !answered && !w.earnedTotal && !w.coins && !w.soldTotal;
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

// Learning progress, per question: the entry that has seen more answers wins
// (`seen` only ever grows, so that one includes everything the other has).
export function mergeSrs(a, b) {
  const A = parse(a, {}), B = parse(b, {});
  const out = { ...A };
  for (const [id, e] of Object.entries(B)) {
    const mine = out[id];
    if (!mine || (e?.seen || 0) > (mine.seen || 0) || ((e?.seen || 0) === (mine.seen || 0) && (e?.due || 0) > (mine.due || 0))) out[id] = e;
  }
  return JSON.stringify(out);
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
  return JSON.stringify(out);
}

// Both this device and the cloud changed since `base`. Learning progress is
// merged per question. The garden can't be merged piece by piece (both sides
// number new birds from the same counter), so if only one side changed it,
// that side's garden is kept; if both did, the cloud's garden wins and this
// device keeps only the coins it earned by answering.
export function mergeChanged(base, local, remote) {
  const out = { srs: mergeSrs(remote.srs, local.srs) };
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
// keep ('cloud' or 'device'); learning progress is always merged.
export function mergeFirstLink(local, remote, keep) {
  const g = keep === 'device' ? local : remote;
  return { srs: mergeSrs(remote.srs, local.srs), wallet: g.wallet ?? null, garden: g.garden ?? null };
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
export function plan(local, remote, meta) {
  local = pick(local);
  const linked = !!meta && Number.isInteger(meta.rev) && meta.base;
  if (!remote) return { result: local, push: true };                // first upload
  const r = pick(remote);
  if (!linked) {
    if (sameSave(local, r) || isEmptySave(local)) return { result: r, push: false };
    if (isEmptySave(r)) return { result: local, push: true };
    return { needsChoice: true };
  }
  const base = pick(meta.base);
  const localChanged = !sameSave(local, base);
  const remoteChanged = remote.rev !== meta.rev;
  if (!remoteChanged) return { result: local, push: localChanged };
  if (!localChanged) return { result: r, push: false };
  const merged = mergeChanged(base, local, r);
  return { result: merged, push: !sameSave(merged, r) };
}
