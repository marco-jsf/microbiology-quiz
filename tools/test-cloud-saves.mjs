// Tests for the cloud-save rules in js/cloud/saves.js (and the sign-out of
// js/cloud/sync.js, which never reaches Firebase here: Node cannot import the
// SDK from its https URL, so every sync ends as 'offline').
//
// Run from the project root:   node tools/test-cloud-saves.mjs
//
// Pure logic, no browser: plan() decides what a sync does with the device's
// save, the cloud's save and the device's link (meta). localStorage is a
// Map-backed mock with length/key(); each simulated device has its own Map.
// The last test runs the cloud code of the build before courses existed (a
// copy of its saves.js rules, below) against the new one on one cloud document.

import assert from 'node:assert/strict';

/* ---------- localStorage mock, one Map per device ---------- */
let failWrite = null;                  // key → true: setItem throws (full storage)
let writeCount = 0;
function storageOf(mem) {
  return {
    get length() { return mem.size; },
    key: i => [...mem.keys()][i] ?? null,
    getItem: k => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => {
      if (failWrite && failWrite(k)) throw new Error('QuotaExceededError');
      mem.set(k, String(v)); writeCount++;
    },
    removeItem: k => { mem.delete(k); },
  };
}
let mem = new Map();
function useDevice(m) { mem = m; globalThis.localStorage = storageOf(m); }
useDevice(mem);

// what sync.js needs around it (it never gets past the Firebase import)
globalThis.window = new EventTarget();
globalThis.document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
let reloads = 0;
globalThis.location = { reload() { reloads++; } };

const S = await import('../js/cloud/saves.js');
const srs = await import('../js/core/srs.js');
const walletMod = await import('../js/core/wallet.js');
const activity = await import('../js/core/activity.js');

const J = JSON.stringify;
const DAY = 86400000;
const realNow = Date.now;
const card = (seen, level = 1, due = 1000) => ({ level, due, seen, correct: seen, wrong: 0, scoreSum: seen });
const wallet = (coins, earned, spent = 0, sold = 0) => J({ coins, streak: 0, bestStreak: 2, earnedTotal: earned, spentTotal: spent, soldTotal: sold });
const garden = (...birds) => J({ owned: {}, birds: birds.map((sp, i) => ({ uid: 'b' + (i + 1), species: sp })), eggs: [] });
const save = (srsMap, w, g) => ({ srs: J(srsMap), wallet: w, garden: g });
const parse = s => JSON.parse(s);

let n = 0;
async function test(name, fn) { await fn(); n++; console.log('ok', name); }

const base = save({ q1: card(2) }, wallet(10, 10), garden('spatz'));

/* ================= the rules as before courses ================= */

await test('fresh device, no cloud save: upload it', () => {
  const p = S.plan(base, null, null);
  assert.equal(p.push, true);
  assert.ok(S.sameSave(p.result, base));
});

await test('not linked, empty device: take the cloud', () => {
  const empty = save({}, '{}', garden('spatz'));
  const p = S.plan(empty, { ...base, rev: 3 }, null);
  assert.equal(p.push, false);
  assert.ok(S.sameSave(p.result, base));
});

await test('not linked, empty cloud: device save goes up', () => {
  const emptyCloud = { ...save({}, '{}', garden('spatz')), rev: 1 };
  const p = S.plan(base, emptyCloud, null);
  assert.equal(p.push, true);
  assert.ok(S.sameSave(p.result, base));
});

await test('not linked, two different saves: ask', () => {
  const other = save({ q2: card(1) }, wallet(3, 3), garden('meise'));
  assert.equal(S.plan(other, { ...base, rev: 1 }, null).needsChoice, true);
});

await test('first link keeps the chosen garden, merges progress', () => {
  const dev = save({ q1: card(5), q2: card(1) }, wallet(3, 30), garden('meise'));
  const cloud = save({ q1: card(2), q3: card(4) }, wallet(10, 10), garden('spatz'));
  const k1 = S.mergeFirstLink(dev, cloud, 'cloud');
  assert.equal(k1.garden, cloud.garden); assert.equal(k1.wallet, cloud.wallet);
  assert.deepEqual(Object.keys(parse(k1.srs)).sort(), ['q1', 'q2', 'q3']);
  assert.equal(parse(k1.srs).q1.seen, 5);
  const k2 = S.mergeFirstLink(dev, cloud, 'device');
  assert.equal(k2.garden, dev.garden); assert.equal(k2.wallet, dev.wallet);
});

const meta = { uid: 'u', rev: 4, base };

await test('nothing changed anywhere: no write', () => {
  const p = S.plan(base, { ...base, rev: 4 }, meta);
  assert.equal(p.push, false);
});

await test('only this device changed: push it', () => {
  const local = save({ q1: card(3) }, wallet(14, 14), garden('spatz'));
  const p = S.plan(local, { ...base, rev: 4 }, meta);
  assert.equal(p.push, true);
  assert.ok(S.sameSave(p.result, local));
});

await test('only the cloud changed: take it, no write', () => {
  const remote = save({ q1: card(6) }, wallet(30, 30), garden('spatz', 'meise'));
  const p = S.plan(base, { ...remote, rev: 5 }, meta);
  assert.equal(p.push, false);
  assert.ok(S.sameSave(p.result, remote));
});

await test('both answered questions offline: progress merged, coins added up', () => {
  // device: answered q1 twice more, +6 coins. cloud (other device): answered q2, +4 coins.
  const local = save({ q1: card(4) }, wallet(16, 16), garden('spatz'));
  const remote = save({ q1: card(2), q2: card(1) }, wallet(14, 14), garden('spatz'));
  const p = S.plan(local, { ...remote, rev: 5 }, meta);
  assert.equal(p.push, true);
  const m = parse(p.result.srs);
  assert.equal(m.q1.seen, 4); assert.equal(m.q2.seen, 1);
  const w = parse(p.result.wallet);
  assert.equal(w.coins, 20); assert.equal(w.earnedTotal, 20);
});

await test('device bought a bird, cloud only answered: device garden kept, both coin changes count', () => {
  // device: spent 8 on a bird. cloud: earned 5.
  const local = save({ q1: card(2) }, wallet(2, 10, 8), garden('spatz', 'meise'));
  const remote = save({ q1: card(3) }, wallet(15, 15), garden('spatz'));
  const p = S.plan(local, { ...remote, rev: 5 }, meta);
  assert.equal(p.result.garden, local.garden);
  const w = parse(p.result.wallet);
  assert.equal(w.coins, 7); assert.equal(w.spentTotal, 8); assert.equal(w.earnedTotal, 15);
});

await test('both changed the garden: cloud garden wins, device keeps only earned coins', () => {
  // device: earned 6 and bought a bird for 8 (16-8=8 coins). cloud: bought another for 5.
  const local = save({ q1: card(3) }, wallet(8, 16, 8), garden('spatz', 'meise'));
  const remote = save({ q1: card(2) }, wallet(5, 10, 5), garden('spatz', 'fink'));
  const p = S.plan(local, { ...remote, rev: 5 }, meta);
  assert.equal(p.result.garden, remote.garden);
  const w = parse(p.result.wallet);
  assert.equal(w.coins, 11); assert.equal(w.earnedTotal, 16); assert.equal(w.spentTotal, 5);
  assert.equal(parse(p.result.srs).q1.seen, 3);
});

await test('coins never go negative', () => {
  const local = save({}, wallet(0, 10, 10), garden('spatz', 'meise'));
  const remote = save({}, wallet(0, 10, 10), garden('spatz'));
  const w = parse(S.mergeChanged(base, local, remote).wallet);
  assert.ok(w.coins >= 0);
});

await test('missing parts read as {} and compare equal', () => {
  mem.clear();
  const l = S.readLocal();
  assert.deepEqual(l, { srs: '{}', wallet: '{}', garden: '{}' });
  assert.ok(S.sameSave(l, S.pick({})));
  assert.ok(S.isEmptySave(l));
});

await test('writeLocal only writes what differs; clearLocal wipes the player', () => {
  mem.clear();
  mem.set('neuroQuizV1', base.srs);
  const { wrote, failed } = S.writeLocal(base);
  assert.deepEqual(wrote.sort(), ['garden', 'wallet']);
  assert.deepEqual(failed, []);
  S.writeMeta({ uid: 'u' });
  mem.set('neuroQuizPrefs', '{"size":15}');
  S.clearLocal();
  assert.equal(mem.get('neuroQuizV1'), undefined);
  assert.equal(S.readMeta(), null);
  assert.equal(mem.get('neuroQuizPrefs'), '{"size":15}');   // device preferences stay
});

/* ================= courses ================= */

// the real save made by the build before courses, when it is around
async function loadFixture() {
  const { readFileSync, existsSync } = await import('node:fs');
  const p = process.env.SAVE_FIXTURE;
  if (p && existsSync(p)) return JSON.parse(readFileSync(p, 'utf8'));
  // a stand-in with the same shape
  const m = {};
  for (let i = 0; i < 120; i++) m[`vl0${i % 9 + 1}-frage-${i}`] = { level: i % 6, due: 1796000000000 + i * 3600000, seen: 1 + i % 4, correct: i % 3, wrong: i % 2, scoreSum: (i % 4) * 0.75, last: 1, ...(i % 5 ? { aced: true } : {}) };
  return {
    neuroQuizV1: J(m),
    microbioCoinsV1: J({ coins: 412, streak: 3, bestStreak: 17, earnedTotal: 900, spentTotal: 488, soldTotal: 0 }),
    microbioBirdsV1: garden('pigeon', 'cockatiel'),
    microbioQuizV1: '{"old":"micro"}',
    neuroQuizPrefs: '{"size":30}',
  };
}

await test('single course: composed string is neuroQuizV1 byte for byte, nothing is written', async () => {
  const fx = await loadFixture();
  const dev = new Map(Object.entries(fx));
  useDevice(dev);
  const before = new Map(dev);
  writeCount = 0;
  const l = S.readLocal();
  assert.equal(l.srs, fx.neuroQuizV1);
  assert.equal(l.wallet, fx.microbioCoinsV1);
  assert.equal(l.garden, fx.microbioBirdsV1);
  assert.equal(S.normalizeSrs(l.srs), l.srs);
  assert.equal(S.mergeSrs(l.srs, l.srs), l.srs);
  assert.deepEqual(S.writeLocal(l), { wrote: [], failed: [] });
  // a device linked before courses existed stays clean
  const m = { uid: 'u', user: 's', rev: 7, base: { ...l } };
  assert.equal(S.plan(S.readLocal(), { ...l, rev: 7 }, m).push, false);
  assert.equal(writeCount, 0);
  assert.deepEqual([...dev], [...before]);
  // applying the same save from the cloud writes nothing either
  const r = S.applyResult(l, l, 7, m);
  assert.deepEqual(r.wrote, []);
  assert.equal(S.readMeta().base.srs, fx.neuroQuizV1);
  assert.equal(dev.get('neuroQuizV1'), fx.neuroQuizV1);
});

await test('compose/split round trip is stable; courses sorted after the bare ids', () => {
  const dev = new Map();
  useDevice(dev);
  dev.set('neuroQuizV1', J({ n1: card(3), n2: card(1) }));
  dev.set('nq:srs:zell', J({ z1: card(2) }));
  dev.set('nq:srs:anat', J({ a1: card(4), a2: card(1) }));
  dev.set('microbioQuizV1', '{"x":1}');
  const s1 = S.readLocal().srs;
  assert.deepEqual(Object.keys(parse(s1)), ['n1', 'n2', 'anat:a1', 'anat:a2', 'zell:z1']);
  assert.equal(S.normalizeSrs(s1), s1);
  const snapshot = new Map(dev);
  // a new device receives it
  const other = new Map();
  useDevice(other);
  assert.deepEqual(S.writeLocal({ srs: s1 }).failed, []);
  for (const k of ['neuroQuizV1', 'nq:srs:zell', 'nq:srs:anat']) assert.equal(other.get(k), snapshot.get(k), k);
  assert.equal(S.readLocal().srs, s1);
  // the same progress in an old build's order settles to the same string
  const shuffled = J({ 'zell:z1': card(2), n2: card(1), 'anat:a2': card(1), n1: card(3), 'anat:a1': card(4) });
  const third = new Map();
  useDevice(third);
  S.writeLocal({ srs: shuffled });
  const s3 = S.readLocal().srs;
  assert.deepEqual(parse(s3), parse(s1));
  assert.equal(S.normalizeSrs(shuffled), s3);
  assert.equal(S.readLocal().srs, s3);   // stable on re-read
});

await test('old build pulls the composed string, then updates: nothing is lost', () => {
  // device A (new) has course x in the cloud with seen 10
  const cloudSrs = J({ n1: card(2), 'xkurs:q': card(10, 3, 5000) });
  const B = new Map();
  useDevice(B);
  // old build B: writeLocal wrote the cloud string verbatim, meta.base = it
  B.set('neuroQuizV1', cloudSrs);
  B.set('microbioCoinsV1', wallet(5, 5));
  const cloudSave = { srs: cloudSrs, wallet: wallet(5, 5), garden: '{}' };
  S.writeMeta({ uid: 'u', user: 's', rev: 3, base: cloudSave });
  // B updates: boot adopts the packed entries
  srs.adoptPackedProgress();
  assert.equal(parse(B.get('nq:srs:xkurs')).q.seen, 10);
  assert.equal(parse(B.get('neuroQuizV1'))['xkurs:q'], undefined);
  // the recomposed save is the cloud save: no push, no choice
  assert.equal(S.readLocal().srs, cloudSrs);
  assert.equal(S.plan(S.readLocal(), { ...cloudSave, rev: 3 }, S.readMeta()).push, false);
  // answering in course x continues from seen 10
  srs.openProgress('xkurs');
  srs.gradeScore('q', 1);
  assert.equal(srs.readProgress('xkurs').q.seen, 11);
  const p = S.plan(S.readLocal(), { ...cloudSave, rev: 3 }, S.readMeta());
  assert.equal(p.push, true);
  assert.equal(parse(p.result.srs)['xkurs:q'].seen, 11);
});

await test('an old build\'s reset ({}) does not erase other courses', () => {
  const D = new Map();
  useDevice(D);
  D.set('neuroQuizV1', J({ n1: card(4) }));
  D.set('nq:srs:xkurs', J({ q: card(6) }));
  const local = S.readLocal();
  const link = { uid: 'u', user: 's', rev: 2, base: local };
  S.writeMeta(link);
  // an old device reset everything and pushed '{}'
  const remote = { srs: '{}', wallet: local.wallet, garden: local.garden, rev: 3 };
  const p = S.plan(S.readLocal(), remote, S.readMeta());
  assert.equal(p.push, false);
  const r = S.applyResult(local, p.result, 3, link);
  assert.deepEqual(r.failed, []);
  assert.equal(D.get('neuroQuizV1'), '{}');                 // neurobiologie: reset as before
  assert.equal(parse(D.get('nq:srs:xkurs')).q.seen, 6);      // no information about x: kept
  // and x goes back to the cloud with the next push
  const next = S.plan(S.readLocal(), remote, S.readMeta());
  assert.equal(next.push, true);
  assert.equal(parse(next.result.srs)['xkurs:q'].seen, 6);
  assert.equal(parse(next.result.srs).n1, undefined);
});

await test('a new reset beats activity from before it, not after it', () => {
  const D = new Map();
  useDevice(D);
  Date.now = () => 1000 * DAY;
  D.set('nq:srs:xkurs', J({ q1: card(5, 1, 990 * DAY), q2: card(2, 1, 990 * DAY) }));
  D.set('neuroQuizV1', J({ n1: card(3, 1, 990 * DAY) }));
  const base0 = S.readLocal();
  S.writeMeta({ uid: 'u', user: 's', rev: 1, base: base0 });
  srs.openProgress('xkurs');
  Date.now = () => 1000 * DAY + 5000;
  srs.resetProgress();                                       // marker at 1000 days + 5 s
  const local = S.readLocal();
  assert.ok(parse(local.srs)['xkurs:__reset']);
  // meanwhile the other device answered q1 once more (before the reset) and q3 (after it)
  const remote = {
    srs: J({ n1: card(3, 1, 990 * DAY), 'xkurs:q1': card(6, 1, 1000 * DAY), 'xkurs:q2': card(2, 1, 990 * DAY), 'xkurs:q3': card(1, 1, 1001 * DAY + 10000) }),
    wallet: base0.wallet, garden: base0.garden, rev: 2,
  };
  const p = S.plan(local, remote, S.readMeta());
  assert.equal(p.push, true);
  const m = parse(p.result.srs);
  assert.equal(m['xkurs:q1'], undefined);
  assert.equal(m['xkurs:q2'], undefined);
  assert.equal(m['xkurs:q3'].seen, 1);
  assert.ok(m['xkurs:__reset']);
  assert.equal(m.n1.seen, 3);                                // other courses untouched
  // neurobiologie's marker is bare and only touches bare ids
  const nm = parse(S.mergeSrs(J({ __reset: { seen: 0, due: 995 * DAY }, 'xkurs:q9': card(1, 1, 900 * DAY) }), J({ n1: card(3, 1, 990 * DAY), n2: card(1, 1, 1000 * DAY) })));
  assert.equal(nm.n1, undefined); assert.equal(nm.n2.seen, 1); assert.equal(nm['xkurs:q9'].seen, 1);
  // an old build carries the marker along: a later merge still drops the old entry
  const old = parse(S.mergeSrs(p.result.srs, J({ 'xkurs:q1': card(5, 1, 990 * DAY) })));
  assert.equal(old['xkurs:q1'], undefined);
  Date.now = realNow;
});

await test('daily activity survives mergeWallet and mergeFirstLink, whichever side wins', () => {
  const w = (coins, extra) => J({ coins, streak: 0, bestStreak: 0, earnedTotal: coins, spentTotal: 0, soldTotal: 0, ...extra });
  // the stale device answered first: streak 3 (to 12-01) + today vs. the cloud's 10 (to 12-07)
  const phone = w(50, { days: { '2026-12-06': 8, '2026-12-07': 20 }, dayStreak: { count: 10, last: '2026-12-07' } });
  const laptop = w(12, { days: { '2026-12-01': 4, '2026-12-08': 1 }, dayStreak: { count: 1, last: '2026-12-08' } });
  const laptopBase = w(10, { days: { '2026-12-01': 4 }, dayStreak: { count: 3, last: '2026-12-01' } });
  const m = parse(S.mergeWallet(laptopBase, laptop, phone, { keepLocalSpend: true }));
  assert.deepEqual(m.days, { '2026-12-01': 4, '2026-12-06': 8, '2026-12-07': 20, '2026-12-08': 1 });
  assert.deepEqual(m.dayStreak, { count: 11, last: '2026-12-08' });
  assert.equal(m.coins, 52);
  // first link, both choices keep both sides' activity
  const dev = { srs: '{}', wallet: laptop, garden: garden('meise') };
  const cloud = { srs: '{}', wallet: phone, garden: garden('spatz') };
  for (const keep of ['cloud', 'device']) {
    const k = S.mergeFirstLink(dev, cloud, keep);
    const kw = parse(k.wallet);
    assert.equal(kw.coins, keep === 'cloud' ? 50 : 12);
    assert.equal(kw.days['2026-12-07'], 20); assert.equal(kw.days['2026-12-08'], 1);
    assert.deepEqual(kw.dayStreak, { count: 11, last: '2026-12-08' });
  }
  // wallets without activity stay as they were
  assert.equal(S.mergeFirstLink({ wallet: wallet(1, 1) }, { wallet: wallet(2, 2) }, 'cloud').wallet, wallet(2, 2));
  assert.equal(parse(S.mergeWallet(wallet(1, 1), wallet(1, 1), wallet(2, 2), { keepLocalSpend: true })).days, undefined);
  // taking a cloud wallet that lacks activity (old build) keeps the device's, and pushes it
  const D = new Map();
  useDevice(D);
  D.set('microbioCoinsV1', laptop);
  const local = S.readLocal();
  const link = { uid: 'u', user: 's', rev: 1, base: local };
  S.writeMeta(link);
  const remote = { srs: '{}', wallet: wallet(30, 30), garden: '{}', rev: 2 };
  const p = S.plan(S.readLocal(), remote, S.readMeta());
  S.applyResult(local, p.result, 2, link);
  const after = parse(D.get('microbioCoinsV1'));
  assert.equal(after.coins, 30);
  assert.equal(after.days['2026-12-08'], 1);
  assert.ok(S.hasUnsynced());
});

await test('a failed local write never pushes stale data', () => {
  const D = new Map();
  useDevice(D);
  D.set('neuroQuizV1', J({ n1: card(1) }));
  D.set('nq:srs:xkurs', J({ q: card(1) }));
  D.set('microbioCoinsV1', wallet(10, 10));
  D.set('microbioBirdsV1', garden('spatz'));
  const local = S.readLocal();
  const link = { uid: 'u', user: 's', rev: 4, base: local };
  S.writeMeta(link);
  // the cloud moved on: more progress in both courses, a bird bought
  const remote = {
    srs: J({ n1: card(3), 'xkurs:q': card(4), 'xkurs:r': card(1) }),
    wallet: wallet(2, 12, 10), garden: garden('spatz', 'meise'), rev: 5,
  };
  failWrite = k => k === 'microbioBirdsV1' || k === 'nq:srs:xkurs';
  const r = S.applyResult(local, S.pick(remote), 5, link);
  failWrite = null;
  assert.deepEqual(r.failed.sort(), ['garden', 'srs']);
  assert.ok(r.metaOk);
  const m = S.readMeta();
  assert.equal(m.rev, 0);
  // the course entries that could not get their key wait packed in neuroQuizV1
  assert.equal(parse(D.get('neuroQuizV1'))['xkurs:q'].seen, 4);
  assert.equal(parse(S.readLocal().srs)['xkurs:q'].seen, 4);
  // next sync: the cloud is taken again; the old garden is never pushed
  const p = S.plan(S.readLocal(), remote, m);
  if (p.push) assert.equal(p.result.garden, remote.garden);
  assert.equal(p.result.garden, remote.garden);
  assert.equal(parse(p.result.wallet).coins, 2);
  S.applyResult(S.readLocal(), p.result, 5, m);
  assert.equal(D.get('microbioBirdsV1'), remote.garden);
  assert.equal(parse(D.get('nq:srs:xkurs')).q.seen, 4);
  assert.equal(parse(D.get('neuroQuizV1'))['xkurs:q'], undefined);
  assert.equal(S.readMeta().rev, 5);
  // the link itself can't be saved: the old backup makes room, else stop
  D.set('neuroCloudBackupV1', J({ at: 1, device: local }));
  let tries = 0;
  failWrite = k => k === 'neuroCloudV1' && tries++ === 0;
  const r2 = S.applyResult(S.readLocal(), remote, 5, link);
  failWrite = null;
  assert.ok(r2.metaOk);
  assert.equal(D.get('neuroCloudBackupV1'), undefined);
  failWrite = k => k === 'neuroCloudV1';
  const r3 = S.applyResult(S.readLocal(), remote, 5, link);
  failWrite = null;
  assert.equal(r3.metaOk, false);
});

await test('clearLocal wipes the player (all courses) but never microbioQuizV1, nq:course or prefs', () => {
  const D = new Map(Object.entries({
    neuroQuizV1: '{}', 'nq:srs:xkurs': '{}', 'nq:srs:anat': '{"a":1}', microbioCoinsV1: '{}', microbioBirdsV1: '{}',
    'microbioBirdsV1-backup': '{}', neuroCloudV1: '{}', neuroCloudBackupV1: '{"at":1}',
    microbioQuizV1: '{"old":1}', 'nq:course': 'xkurs', neuroQuizPrefs: '{}', 'nq:prefs:xkurs': '{}', neuroLabelMode: 'text',
  }));
  useDevice(D);
  S.clearLocal();
  assert.deepEqual([...D.keys()].sort(), ['microbioQuizV1', 'neuroCloudBackupV1', 'neuroLabelMode', 'neuroQuizPrefs', 'nq:course', 'nq:prefs:xkurs']);
});

await test('sign-out of a never-synced device warns, then backs up before the wipe', async () => {
  const sync = await import('../js/cloud/sync.js');
  const D = new Map();
  useDevice(D);
  D.set('neuroQuizV1', J({ n1: card(2) }));
  D.set('nq:srs:xkurs', J({ q: card(1) }));
  D.set('microbioQuizV1', '{"old":1}');
  S.writeMeta({ uid: 'u', user: 's' });                     // linked, no sync ever finished
  assert.ok(S.hasUnsynced());
  const r1 = await sync.signOut();
  assert.deepEqual(r1, { unsynced: true });
  assert.ok(D.get('neuroQuizV1') && D.get('neuroCloudV1'));
  // the backup cannot be written: nothing is wiped
  failWrite = k => k === 'neuroCloudBackupV1';
  const r2 = await sync.signOut({ force: true });
  failWrite = null;
  assert.ok(r2.error);
  assert.ok(D.get('neuroQuizV1') && D.get('nq:srs:xkurs'));
  const r3 = await sync.signOut({ force: true });
  assert.deepEqual(r3, { ok: true });
  assert.equal(reloads, 1);
  const b = parse(D.get('neuroCloudBackupV1'));
  assert.equal(parse(b.device.srs)['xkurs:q'].seen, 1);
  assert.equal(D.get('neuroQuizV1'), undefined);
  assert.equal(D.get('nq:srs:xkurs'), undefined);
  assert.equal(D.get('microbioQuizV1'), '{"old":1}');
  // an empty device (or one whose changes are all in the cloud) signs out without asking
  const E = new Map();
  useDevice(E);
  S.writeMeta({ uid: 'u', user: 's' });
  assert.equal(S.hasUnsynced(), false);
  E.set('neuroQuizV1', J({ n1: card(1) }));
  S.writeMeta({ uid: 'u', user: 's', rev: 1, base: S.readLocal() });
  assert.equal(S.hasUnsynced(), false);
  assert.deepEqual(await sync.signOut(), { ok: true });
});

/* ================= reset markers: shared history vs. first link ================= */

// an entry answered at time t (level 1: due = t + 1 day)
const ans = (seen, t) => card(seen, 1, t + DAY);
const answeredIds = m => Object.keys(m).filter(k => m[k] && m[k].seen > 0);
const resetAt = due => ({ seen: 0, due });

await test('shared history: answers after a reset survive a merge with a pre-reset copy (both directions, two courses)', () => {
  const T = 1000 * DAY;
  const pre = J({ q1: ans(7, T - 20 * DAY), q2: ans(3, T - 5 * DAY), 'xkurs:k1': ans(6, T - 9 * DAY), 'xkurs:k2': ans(2, T - 9 * DAY) });
  const post = J({ __reset: resetAt(T), q1: ans(1, T + 1000), 'xkurs:__reset': resetAt(T), 'xkurs:k1': ans(2, T + 2000) });
  for (const [a, b] of [[pre, post], [post, pre]]) {
    const m = parse(S.mergeSrs(a, b));
    assert.equal(m.q1.seen, 1); assert.equal(m.q2, undefined);
    assert.equal(m['xkurs:k1'].seen, 2); assert.equal(m['xkurs:k2'], undefined);
    assert.ok(m.__reset && m['xkurs:__reset']);
  }
  // the full sync of a linked device: another device pushed its pre-reset copy meanwhile
  const D = new Map();
  useDevice(D);
  D.set('neuroQuizV1', J({ q1: ans(7, T - 20 * DAY) }));
  D.set('nq:srs:xkurs', J({ k1: ans(6, T - 9 * DAY) }));
  const base0 = S.readLocal();
  const link = { uid: 'u', user: 's', rev: 1, base: base0 };
  S.writeMeta(link);
  D.set('neuroQuizV1', J({ __reset: resetAt(T), q1: ans(1, T + 1000) }));
  D.set('nq:srs:xkurs', J({ __reset: resetAt(T), k1: ans(2, T + 2000) }));
  const remote = { srs: J({ q1: ans(8, T - DAY), q2: ans(1, T - DAY), 'xkurs:k1': ans(7, T - DAY) }), wallet: base0.wallet, garden: base0.garden, rev: 2 };
  const local = S.readLocal();
  const p = S.plan(local, remote, S.readMeta());
  assert.equal(p.push, true);
  S.applyResult(local, p.result, 3, link);
  srs.openProgress('neurobiologie');
  assert.equal(srs.cardState('q1').seen, 1); assert.equal(srs.isNew('q2'), true);
  srs.openProgress('xkurs');
  assert.equal(srs.cardState('k1').seen, 2);
});

// The account holds a reset, the device the real save (review F4) — and the other way round.
async function firstLinkCase({ markerIn, keep, meta }) {
  const fx = await loadFixture();
  const T = Date.now();
  const real = { neuro: parse(fx.neuroQuizV1), xkurs: { q: ans(4, T - 3 * DAY), r: ans(2, T - DAY) } };
  const resetSide = { neuro: { __reset: resetAt(T - 3600000), 'vl99-neu': ans(1, T - 1000) }, xkurs: { __reset: resetAt(T - 3600000), z: ans(1, T - 500) } };
  const dev = markerIn === 'account' ? real : resetSide;
  const acc = markerIn === 'account' ? resetSide : real;
  const D = new Map(Object.entries(fx));
  useDevice(D);
  D.set('neuroQuizV1', J(dev.neuro));
  D.set('nq:srs:xkurs', J(dev.xkurs));
  const accSrs = { ...acc.neuro };
  for (const [k, e] of Object.entries(acc.xkurs)) accSrs['xkurs:' + k] = e;
  const remote = { srs: J(accSrs), wallet: wallet(3, 3), garden: garden('spatz'), rev: 1 };
  if (meta) S.writeMeta(meta); else S.clearMeta();
  const local = S.readLocal();
  const m = S.readMeta();
  assert.equal(S.plan(local, remote, m).needsChoice, true, 'not linked yet: the player is asked');
  const p = S.decide(local, remote, m, keep);
  assert.equal(p.push, true);
  const want = { neuro: [...answeredIds(real.neuro), 'vl99-neu'], xkurs: ['q', 'r', 'z'] };
  const res = parse(p.result.srs);
  for (const id of want.neuro) assert.ok(res[id]?.seen > 0, `${markerIn}/${keep}: ${id} kept in the cloud`);
  for (const id of want.xkurs) assert.ok(res['xkurs:' + id]?.seen > 0, `${markerIn}/${keep}: xkurs:${id} kept in the cloud`);
  assert.equal(res.__reset, undefined); assert.equal(res['xkurs:__reset'], undefined);
  return { D, local, result: p.result, want, real, remote };
}

await test('first link: a reset on one side never drops the other side\'s progress (both sides, both choices, two courses)', async () => {
  for (const markerIn of ['account', 'device']) {
    for (const keep of ['device', 'cloud']) {
      // just signed in, after "Gerät trennen" (no link), or switching accounts (the other link is not passed on)
      for (const meta of [{ uid: 'u', user: 's' }, null]) {
        const { local, result, want } = await firstLinkCase({ markerIn, keep, meta });
        const link = { uid: 'u', user: 's' };
        const r = S.applyResult(local, result, 2, link);
        assert.deepEqual(r.failed, []);
        srs.openProgress('neurobiologie');
        for (const id of want.neuro) assert.equal(srs.isNew(id), false, `${markerIn}/${keep}: ${id} on the device`);
        srs.openProgress('xkurs');
        for (const id of want.xkurs) assert.equal(srs.isNew(id), false, `${markerIn}/${keep}: xkurs ${id} on the device`);
        // settled: the next sync has nothing to do
        const next = S.plan(S.readLocal(), { ...result, rev: 2 }, S.readMeta());
        assert.equal(next.push, false, `${markerIn}/${keep}: settled`);
      }
    }
  }
});

await test('first link: a write that fails, or answers given during the sync, do not turn it into shared history', async () => {
  // the device's srs could not be written: its old marker stays here, base = the device's save
  for (const markerIn of ['device', 'account']) {
    const { D, local, result, want } = await firstLinkCase({ markerIn, keep: 'cloud', meta: { uid: 'u', user: 's' } });
    failWrite = k => k === 'neuroQuizV1';
    const r = S.applyResult(local, result, 2, { uid: 'u', user: 's' });
    failWrite = null;
    assert.deepEqual(r.failed, ['srs']);
    const m = S.readMeta();
    assert.equal(m.rev, 0);
    const p = S.plan(S.readLocal(), { ...result, rev: 2 }, m);
    const res = parse(p.result.srs);
    for (const id of want.neuro) assert.ok(res[id]?.seen > 0, `${markerIn}: ${id} kept after the failed write`);
    S.applyResult(S.readLocal(), p.result, 3, m);
    const dev = parse(D.get('neuroQuizV1'));
    for (const id of want.neuro) assert.ok(dev[id]?.seen > 0, `${markerIn}: ${id} on the device`);
  }
  // the player answered while the first-link sync ran
  for (const markerIn of ['device', 'account']) {
    const { D, local, result, want } = await firstLinkCase({ markerIn, keep: 'device', meta: { uid: 'u', user: 's' } });
    D.set('neuroQuizV1', J({ ...parse(D.get('neuroQuizV1')), 'vl98-neu': ans(1, Date.now()) }));
    S.applyResult(local, result, 2, { uid: 'u', user: 's' });
    const dev = parse(D.get('neuroQuizV1'));
    for (const id of [...want.neuro, 'vl98-neu']) assert.ok(dev[id]?.seen > 0, `${markerIn}: ${id} kept with answers during the sync`);
  }
  // a link without rev or base is not shared history
  const { local, remote } = await firstLinkCase({ markerIn: 'account', keep: 'cloud', meta: null });
  for (const meta of [{ uid: 'u', user: 's' }, { uid: 'u', user: 's', rev: 3 }, { uid: 'u', user: 's', base: local }]) {
    assert.equal(S.plan(local, remote, meta).needsChoice, true);
  }
  // a reset made on a linked device after its last sync still applies to both
  const T = Date.now();
  const D = new Map();
  useDevice(D);
  D.set('neuroQuizV1', J({ a: ans(3, T - 5 * DAY) }));
  const b0 = S.readLocal();
  S.writeMeta({ uid: 'u', user: 's', rev: 1, base: b0 });
  D.set('neuroQuizV1', J({ __reset: resetAt(T - 1000), c: ans(1, T) }));
  const p = S.plan(S.readLocal(), { srs: J({ a: ans(4, T - 2 * DAY), b: ans(1, T - 2 * DAY) }), wallet: b0.wallet, garden: b0.garden, rev: 2 }, S.readMeta());
  assert.deepEqual(answeredIds(parse(p.result.srs)), ['c']);
});

await test('the link could not be saved after a push: the next start does not count the coins twice', () => {
  const D = new Map();
  useDevice(D);
  D.set('microbioCoinsV1', wallet(100, 100));
  D.set('microbioBirdsV1', garden('spatz'));
  const b0 = S.readLocal();
  const link = { uid: 'u', user: 's', rev: 4, base: b0 };
  S.writeMeta(link);
  D.set('microbioCoinsV1', wallet(110, 110));
  const local = S.readLocal();
  const p = S.plan(local, { ...b0, rev: 4 }, S.readMeta());
  assert.equal(p.push, true);
  const cloud = { ...S.pick(p.result), rev: 5 };
  // storage full: the link with its base does not fit (twice), a link without base does
  let metaFails = 2;
  failWrite = k => k === 'neuroCloudV1' && metaFails-- > 0;
  assert.equal(S.applyResult(local, p.result, 5, link).metaOk, false);
  failWrite = null;
  assert.deepEqual(S.readMeta(), { uid: 'u', user: 's' }, 'the stale base is gone');
  const next = S.plan(S.readLocal(), cloud, S.readMeta());
  assert.equal(next.push, false);
  assert.equal(parse(next.result.wallet).coins, 110);
  assert.equal(parse(next.result.wallet).earnedTotal, 110);
  // the player earned 5 more before the app was opened again: asked, never counted twice
  D.set('microbioCoinsV1', wallet(115, 115));
  assert.equal(S.plan(S.readLocal(), cloud, S.readMeta()).needsChoice, true);
  for (const keep of ['device', 'cloud']) {
    const w = parse(S.decide(S.readLocal(), cloud, S.readMeta(), keep).result.wallet);
    assert.ok(w.earnedTotal <= 115 && w.coins <= 115, `keep ${keep}: ${w.coins} coins, ${w.earnedTotal} earned`);
  }
  // not even that fits: the link is removed, the save stays
  S.writeMeta(link);
  failWrite = k => k === 'neuroCloudV1';
  const pushed = S.readLocal();
  assert.equal(S.applyResult(pushed, pushed, 6, link).metaOk, false);
  failWrite = null;
  assert.equal(S.readMeta(), null);
  assert.equal(parse(D.get('microbioCoinsV1')).coins, 115);
});

await test('a "which save?" answer given in a second tab after the first tab linked the device is void', () => {
  const D = new Map();
  useDevice(D);
  D.set('neuroQuizV1', J({ a: card(2) }));
  D.set('microbioCoinsV1', wallet(20, 20));
  S.writeMeta({ uid: 'u', user: 's' });
  let cloud = { ...save({ b: card(3) }, wallet(50, 50), garden('spatz', 'meise')), rev: 1 };
  const link = { uid: 'u', user: 's' };
  assert.equal(S.decide(S.readLocal(), cloud, S.readMeta(), null).needsChoice, true);
  // tab A answers 'cloud'
  const local = S.readLocal();
  const p = S.decide(local, cloud, S.readMeta(), 'cloud');
  assert.equal(p.firstLink, true);
  cloud = { ...S.pick(p.result), rev: 2 };
  S.applyResult(local, p.result, 2, link);
  // another device earns 30, this one 5; then the dialog still open in tab B is answered
  cloud = { ...cloud, wallet: wallet(80, 80), rev: 3 };
  D.set('microbioCoinsV1', wallet(55, 55));
  for (const keep of ['device', 'cloud']) {
    const q = S.decide(S.readLocal(), cloud, S.readMeta(), keep);
    assert.equal(q.firstLink, undefined, 'no first-link merge (and no backup) on a linked device');
    assert.equal(parse(q.result.wallet).coins, 85, `keep ${keep}`);
    assert.equal(parse(q.result.wallet).earnedTotal, 85, `keep ${keep}`);
  }
});

await test('only the cloud changed, but it lost answers given after a reset: this device puts them back', () => {
  const T = 1000 * DAY;
  const D = new Map();
  useDevice(D);
  D.set('microbioCoinsV1', wallet(5, 5));
  const linkAt = (rev, extra = {}) => { const b = S.readLocal(); S.writeMeta({ uid: 'u', user: 's', rev, base: b, ...extra }); return b; };
  // an old build merged its copy from before the reset (q seen 7) over this device's answer after it
  D.set('neuroQuizV1', J({ __reset: resetAt(T), q: ans(1, T + 1000) }));
  D.set('nq:srs:xkurs', J({ __reset: resetAt(T), k: ans(1, T + 1000) }));
  const b0 = linkAt(2);
  const oldMerge = J({ __reset: resetAt(T), q: ans(7, T - 20 * DAY), r: ans(2, T + 5000), 'xkurs:__reset': resetAt(T), 'xkurs:k': ans(6, T - 9 * DAY) });
  const p = S.plan(S.readLocal(), { ...b0, srs: oldMerge, rev: 3 }, S.readMeta());
  assert.equal(p.push, true);
  S.applyResult(S.readLocal(), p.result, 4, { uid: 'u', user: 's' });
  srs.openProgress('neurobiologie');
  assert.equal(srs.cardState('q').seen, 1); assert.equal(srs.cardState('r').seen, 2);
  srs.openProgress('xkurs');
  assert.equal(srs.cardState('k').seen, 1);
  // three new devices: another one's older entry (more seen) won, then a reset made before this
  // device's answer arrived and dropped it
  D.clear();
  D.set('microbioCoinsV1', wallet(5, 5));
  D.set('neuroQuizV1', J({ q: ans(1, T + 2000) }));
  const b1 = linkAt(5);
  const p2 = S.plan(S.readLocal(), { ...b1, srs: J({ __reset: resetAt(T) }), rev: 7 }, S.readMeta());
  assert.equal(p2.push, true);
  assert.equal(parse(p2.result.srs).q.seen, 1);
  // a marker that drops this device's entries (they are older) is simply taken; no marker: as before
  D.set('neuroQuizV1', J({ q: ans(4, T - DAY) }));
  const b2 = linkAt(5);
  for (const remoteSrs of [J({ __reset: resetAt(T), z: ans(1, T + 10) }), J({ z: ans(1, T + 10) })]) {
    const p3 = S.plan(S.readLocal(), { ...b2, srs: remoteSrs, rev: 6 }, S.readMeta());
    assert.equal(p3.push, false);
    assert.equal(p3.result.srs, remoteSrs);
  }
});

await test('the device holds the cloud\'s string unsettled (written by an old build): no endless pending push', () => {
  const T = 1000 * DAY;
  const D = new Map();
  useDevice(D);
  const cloudSrs = J({ __reset: resetAt(T), old: ans(3, T - DAY), q: ans(1, T + 1000) });
  D.set('neuroQuizV1', cloudSrs);
  D.set('microbioCoinsV1', wallet(5, 5));
  S.writeMeta({ uid: 'u', user: 's', rev: 2, base: save({ a: card(1) }, wallet(5, 5), '{}') });
  const remote = { ...S.readLocal(), rev: 3 };
  const local = S.readLocal();
  const p = S.plan(local, remote, S.readMeta());
  assert.equal(p.push, false);
  S.applyResult(local, p.result, 3, { uid: 'u', user: 's' });
  assert.equal(S.hasUnsynced(), false);
  assert.equal(S.plan(S.readLocal(), remote, S.readMeta()).push, false);
});

await test('writeLocal copies an unreadable wallet or garden to its backup key before the cloud\'s replaces it', () => {
  const D = new Map();
  useDevice(D);
  D.set('microbioCoinsV1', '{"coins":36');
  D.set('microbioBirdsV1', '{"owned":{"pig');
  const r = S.writeLocal({ wallet: wallet(5, 5), garden: garden('spatz') });
  assert.deepEqual(r.wrote.sort(), ['garden', 'wallet']);
  assert.equal(D.get('microbioCoinsV1-backup'), '{"coins":36');
  assert.equal(D.get('microbioBirdsV1-backup'), '{"owned":{"pig');
  assert.equal(D.get('microbioCoinsV1'), wallet(5, 5));
  // readable strings are not backed up; a used backup key is kept
  D.set('microbioCoinsV1', '[1');
  S.writeLocal({ wallet: wallet(6, 6), garden: garden('meise') });
  assert.equal(D.get('microbioCoinsV1-backup'), '{"coins":36');
  assert.equal(D.get('microbioBirdsV1-backup'), '{"owned":{"pig');
  // the copy fails: the part fails, the string stays
  D.delete('microbioCoinsV1-backup');
  D.set('microbioCoinsV1', '{"coins":9');
  failWrite = k => k === 'microbioCoinsV1-backup';
  const r2 = S.writeLocal({ wallet: wallet(7, 7) });
  failWrite = null;
  assert.deepEqual(r2.failed, ['wallet']);
  assert.equal(D.get('microbioCoinsV1'), '{"coins":9');
  // sign-out wipes the wallet backup with the player's data
  D.set('microbioCoinsV1-backup', 'x');
  S.clearLocal();
  assert.equal(D.get('microbioCoinsV1-backup'), undefined);
});

/* ================= old and new cloud code on one cloud document ================= */

// The rules of js/cloud/saves.js and the apply() of sync.js as they were before
// courses (the build still installed on some devices). Copied, not imported.
const OLD = (() => {
  const KEYS = { srs: 'neuroQuizV1', wallet: 'microbioCoinsV1', garden: 'microbioBirdsV1' };
  const PARTS = Object.keys(KEYS);
  const EMPTY = '{}';
  const WALLET_ZERO = { coins: 0, streak: 0, bestStreak: 0, earnedTotal: 0, spentTotal: 0, soldTotal: 0 };
  const ls = () => globalThis.localStorage;
  function readLocal() {
    const out = {};
    for (const p of PARTS) { try { out[p] = ls().getItem(KEYS[p]) ?? EMPTY; } catch (e) { out[p] = EMPTY; } }
    return out;
  }
  function writeLocal(s) {
    const cur = readLocal(), wrote = [];
    for (const p of PARTS) {
      if (s[p] == null || s[p] === cur[p]) continue;
      try { ls().setItem(KEYS[p], s[p]); wrote.push(p); } catch (e) { }
    }
    return wrote;
  }
  function readMeta() { try { const m = JSON.parse(ls().getItem('neuroCloudV1')); return m && typeof m === 'object' ? m : null; } catch (e) { return null; } }
  function writeMeta(m) { try { ls().setItem('neuroCloudV1', JSON.stringify(m)); } catch (e) { } }
  function sameSave(a, b) { return !!a && !!b && PARTS.every(p => (a[p] ?? EMPTY) === (b[p] ?? EMPTY)); }
  function pick(s) { const o = {}; for (const p of PARTS) o[p] = typeof s?.[p] === 'string' ? s[p] : EMPTY; return o; }
  function prs(s, f) { try { const v = JSON.parse(s); return v && typeof v === 'object' ? v : f; } catch (e) { return f; } }
  function walletOf(s) { return { ...WALLET_ZERO, ...prs(s, {}) }; }
  function isEmptySave(s) {
    const m = prs(s?.srs, {});
    const answered = Object.values(m).some(e => e && e.seen > 0);
    const w = walletOf(s?.wallet);
    return !answered && !w.earnedTotal && !w.coins && !w.soldTotal;
  }
  function mergeSrs(a, b) {
    const A = prs(a, {}), B = prs(b, {});
    const out = { ...A };
    for (const [id, e] of Object.entries(B)) {
      const mine = out[id];
      if (!mine || (e?.seen || 0) > (mine.seen || 0) || ((e?.seen || 0) === (mine.seen || 0) && (e?.due || 0) > (mine.due || 0))) out[id] = e;
    }
    return JSON.stringify(out);
  }
  function mergeWallet(b, l, r, { keepLocalSpend }) {
    const B = walletOf(b), L = walletOf(l), R = walletOf(r);
    const earned = Math.max(0, L.earnedTotal - B.earnedTotal);
    const out = { ...R, streak: L.streak, bestStreak: Math.max(L.bestStreak, R.bestStreak) };
    out.earnedTotal = R.earnedTotal + earned;
    if (keepLocalSpend) {
      out.spentTotal = R.spentTotal + Math.max(0, L.spentTotal - B.spentTotal);
      out.soldTotal = R.soldTotal + Math.max(0, L.soldTotal - B.soldTotal);
      out.coins = R.coins + (L.coins - B.coins);
    } else out.coins = R.coins + earned;
    out.coins = Math.max(0, Math.round(out.coins));
    return JSON.stringify(out);
  }
  function mergeChanged(b, l, r) {
    const out = { srs: mergeSrs(r.srs, l.srs) };
    const gl = (l.garden ?? null) !== (b.garden ?? null), gr = (r.garden ?? null) !== (b.garden ?? null);
    if (gl && !gr) { out.garden = l.garden; out.wallet = mergeWallet(b.wallet, l.wallet, r.wallet, { keepLocalSpend: true }); }
    else { out.garden = r.garden; out.wallet = mergeWallet(b.wallet, l.wallet, r.wallet, { keepLocalSpend: !gl }); }
    return out;
  }
  function mergeFirstLink(l, r, keep) {
    const g = keep === 'device' ? l : r;
    return { srs: mergeSrs(r.srs, l.srs), wallet: g.wallet ?? null, garden: g.garden ?? null };
  }
  function plan(local, remote, m) {
    local = pick(local);
    const linked = !!m && Number.isInteger(m.rev) && m.base;
    if (!remote) return { result: local, push: true };
    const r = pick(remote);
    if (!linked) {
      if (sameSave(local, r) || isEmptySave(local)) return { result: r, push: false };
      if (isEmptySave(r)) return { result: local, push: true };
      return { needsChoice: true };
    }
    const b = pick(m.base);
    const lc = !sameSave(local, b), rc = remote.rev !== m.rev;
    if (!rc) return { result: local, push: lc };
    if (!lc) return { result: r, push: false };
    const merged = mergeChanged(b, local, r);
    return { result: merged, push: !sameSave(merged, r) };
  }
  function decide(local, remote, m, keep) {
    if (keep && remote) return { result: mergeFirstLink(local, pick(remote), keep), push: true };
    return plan(local, remote, m);
  }
  function applyResult(localAtSync, result, rev, link) {
    const now = readLocal();
    const final = sameSave(now, localAtSync) ? result : mergeChanged(localAtSync, now, result);
    writeLocal(final);
    writeMeta({ uid: link.uid, user: link.user, rev, base: result, at: Date.now() });
  }
  return { readLocal, readMeta, decide, applyResult, pick };
})();

// deterministic random numbers
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const COURSES = ['neurobiologie', 'zellbio', 'anatomie'];
const keyOfCourse = c => (c === 'neurobiologie' ? 'neuroQuizV1' : `nq:srs:${c}`);

function runSimulation(seed, steps) {
  const rand = rng(seed);
  const pickOne = a => a[Math.floor(rand() * a.length)];
  let clock = Date.UTC(2026, 11, 1, 8);
  Date.now = () => clock;
  const devices = [0, 1].map(i => ({ name: 'D' + i, mem: new Map(), build: rand() < 0.6 ? 'old' : 'new', mine: new Map() }));
  let cloud = null;                    // {srs, wallet, garden, rev, user}
  const truth = new Map();             // 'course:qid' → highest seen any device ever had
  let cloudEarned = 0;
  let failing = false;

  const entryKey = (c, q) => (c === 'neurobiologie' ? q : `${c}:${q}`);
  // what the device holds for (course, qid), whatever build wrote it
  function localSeen(d, c, q) {
    useDevice(d.mem);
    const own = JSON.parse(d.mem.get(keyOfCourse(c)) || '{}')[q]?.seen || 0;
    const packed = c === 'neurobiologie' ? 0 : JSON.parse(d.mem.get('neuroQuizV1') || '{}')[`${c}:${q}`]?.seen || 0;
    return Math.max(own, packed);
  }
  function answer(d) {
    useDevice(d.mem);
    const c = d.build === 'old' ? 'neurobiologie' : pickOne(COURSES);
    const q = 'q' + Math.floor(rand() * 6);
    const score = pickOne([0, 0.5, 1, 1]);
    if (d.build === 'old') {
      // the old engine: neuroQuizV1, re-read, mutated, written
      const m = JSON.parse(d.mem.get('neuroQuizV1') || '{}');
      const s = m[q] || (m[q] = { level: 0, due: 0, seen: 0, correct: 0, wrong: 0, scoreSum: 0 });
      s.seen++; s.scoreSum += score; s.last = score;
      if (score >= 0.999) { s.correct++; s.level = Math.min(s.level + 1, 5); s.aced = true; }
      else if (score >= 0.5) s.correct++;
      else { s.wrong++; s.level = Math.max(s.level - 1, 0); }
      s.due = clock + srs.INTERVALS[s.level] * DAY;
      d.mem.set('neuroQuizV1', JSON.stringify(m));
      const w = JSON.parse(d.mem.get('microbioCoinsV1') || '{"coins":0,"streak":0,"bestStreak":0,"earnedTotal":0,"spentTotal":0}');
      const got = Math.round(score * 5);
      w.coins += got; w.earnedTotal += got;
      d.mem.set('microbioCoinsV1', JSON.stringify(w));
    } else {
      srs.openProgress(c);
      const { firstFullCorrect } = srs.gradeScore(q, score);
      walletMod.awardCoins(score, { firstFullCorrect });
      activity.recordAnswer(new Date(clock));
    }
    const k = `${c}:${q}`, seen = localSeen(d, c, q);
    truth.set(k, Math.max(truth.get(k) || 0, seen));
    d.mine.set(k, Math.max(d.mine.get(k) || 0, seen));
  }
  function transaction(d) {
    useDevice(d.mem);
    const code = d.build === 'old' ? OLD : S;
    const m = code.readMeta();
    if (!m?.uid) return null;
    const local = code.readLocal();
    let p = code.decide(local, cloud, m.uid === 'u' ? m : null, d.keep);
    if (p.needsChoice) { d.keep = rand() < 0.5 ? 'cloud' : 'device'; return null; }   // the player answers next time
    let rev = cloud ? cloud.rev : 0;
    if (p.push) {
      rev += 1;
      const next = { ...code.pick(p.result), rev, user: 's' };
      checkCloud(next, !!(d.keep && cloud), d);
      cloud = next;
    }
    d.keep = null;
    return { local, result: code.pick(p.result), rev, link: m };
  }
  function checkCloud(next, chosen, d) {
    // the cloud never loses an answer it had, and never forgets coins earned
    // (unless the player chose the device's coins on the first link)
    if (cloud) {
      const before = JSON.parse(cloud.srs), after = JSON.parse(next.srs);
      for (const [id, e] of Object.entries(before)) {
        if (id.includes('__')) continue;
        assert.ok((after[id]?.seen || 0) >= (e.seen || 0), `seed ${seed}: cloud lost ${id} (${e.seen} → ${after[id]?.seen})`);
      }
    }
    const earned = JSON.parse(next.wallet).earnedTotal || 0;
    if (!chosen) assert.ok(earned >= cloudEarned, `seed ${seed}: cloud earnedTotal went down (${cloudEarned} → ${earned}, ${d.build})`);
    cloudEarned = earned;
  }
  function applyPart(d, t) {
    if (!t) return;
    useDevice(d.mem);
    if (d.build === 'old') { OLD.applyResult(t.local, t.result, t.rev, t.link); return; }
    if (failing && rand() < 0.3) {
      const k = pickOne(['neuroQuizV1', 'nq:srs:zellbio', 'nq:srs:anatomie', 'microbioCoinsV1', 'microbioBirdsV1']);
      failWrite = key => key === k;
    }
    S.applyResult(t.local, t.result, t.rev, t.link);
    failWrite = null;
  }
  function checkDevices() {
    for (const d of devices) {
      for (const [k, seen] of d.mine) {
        const [c, q] = k.split(':');
        assert.ok(localSeen(d, c, q) >= seen, `seed ${seed}: ${d.name} (${d.build}) lost ${k}`);
      }
    }
  }

  for (const d of devices) { useDevice(d.mem); d.mem.set('neuroCloudV1', JSON.stringify({ uid: 'u', user: 's' })); }
  for (let i = 0; i < steps; i++) {
    clock += Math.floor(rand() * 3 * 3600000);
    const d = pickOne(devices);
    const r = rand();
    failing = rand() < 0.15;
    if (r < 0.45) answer(d);
    else if (r < 0.75) applyPart(d, transaction(d));
    else if (r < 0.9) {                                   // answers while the sync runs
      const t = transaction(d);
      answer(d);
      if (rand() < 0.5) answer(d);
      applyPart(d, t);
    } else if (r < 0.95 && d.build === 'old') {
      d.build = 'new';                                    // the update; boot adopts packed entries
      useDevice(d.mem);
      srs.adoptPackedProgress();
    } else if (d.build === 'new') {
      useDevice(d.mem);
      srs.adoptPackedProgress();                          // a reload
      for (const c of COURSES) srs.readProgress(c);
    }
    checkDevices();
  }
  // everyone updates and syncs until it settles
  failing = false;
  for (const d of devices) { if (d.build === 'old') { d.build = 'new'; useDevice(d.mem); srs.adoptPackedProgress(); } }
  for (let round = 0; round < 4; round++) for (const d of devices) applyPart(d, transaction(d));
  checkDevices();
  const final = JSON.parse(cloud.srs);
  for (const [k, seen] of truth) {
    const [c, q] = k.split(':');
    const id = entryKey(c, q);
    assert.ok((final[id]?.seen || 0) >= seen, `seed ${seed}: ${k} lost in the cloud (${seen} → ${final[id]?.seen})`);
    for (const d of devices) assert.ok(localSeen(d, c, q) >= seen, `seed ${seed}: ${k} lost on ${d.name}`);
  }
  // settled: both devices hold the cloud's save
  for (const d of devices) {
    useDevice(d.mem);
    assert.equal(S.readLocal().srs, cloud.srs, `seed ${seed}: ${d.name} did not settle`);
    assert.equal(S.hasUnsynced(), false, `seed ${seed}: ${d.name} still has changes`);
  }
  // nothing packed is left behind on any device
  for (const d of devices) assert.ok(!Object.keys(JSON.parse(d.mem.get('neuroQuizV1') || '{}')).some(id => id.includes(':')), `seed ${seed}: packed entries left on ${d.name}`);
  Date.now = realNow;
  return truth.size;
}

await test('old and new cloud code sync one cloud document: no answer is ever lost', () => {
  const runs = Number(process.env.SIM_RUNS) || 300;
  let answered = 0;
  for (let seed = 1; seed <= runs; seed++) answered += runSimulation(seed, 80);
  assert.ok(answered > runs * 5);
});

console.log(`\n${n} tests passed`);
