// Tests for the cloud-save merge rules in js/cloud/saves.js.
//
// Run from the project root:   node tools/test-cloud-saves.mjs
//
// Pure logic, no Firebase: plan() decides what a sync does with the device's
// save, the cloud's save and the device's link (meta).

import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = {
  getItem: k => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)); },
  removeItem: k => { mem.delete(k); },
};
const S = await import('../js/cloud/saves.js');

const J = JSON.stringify;
const card = (seen, level = 1, due = 1000) => ({ level, due, seen, correct: seen, wrong: 0, scoreSum: seen });
const wallet = (coins, earned, spent = 0, sold = 0) => J({ coins, streak: 0, bestStreak: 2, earnedTotal: earned, spentTotal: spent, soldTotal: sold });
const garden = (...birds) => J({ owned: {}, birds: birds.map((sp, i) => ({ uid: 'b' + (i + 1), species: sp })), eggs: [] });
const save = (srs, w, g) => ({ srs: J(srs), wallet: w, garden: g });
const parse = s => JSON.parse(s);

let n = 0;
function test(name, fn) { fn(); n++; console.log('ok', name); }

const base = save({ q1: card(2) }, wallet(10, 10), garden('spatz'));

test('fresh device, no cloud save: upload it', () => {
  const p = S.plan(base, null, null);
  assert.equal(p.push, true);
  assert.ok(S.sameSave(p.result, base));
});

test('not linked, empty device: take the cloud', () => {
  const empty = save({}, '{}', garden('spatz'));
  const p = S.plan(empty, { ...base, rev: 3 }, null);
  assert.equal(p.push, false);
  assert.ok(S.sameSave(p.result, base));
});

test('not linked, empty cloud: device save goes up', () => {
  const emptyCloud = { ...save({}, '{}', garden('spatz')), rev: 1 };
  const p = S.plan(base, emptyCloud, null);
  assert.equal(p.push, true);
  assert.ok(S.sameSave(p.result, base));
});

test('not linked, two different saves: ask', () => {
  const other = save({ q2: card(1) }, wallet(3, 3), garden('meise'));
  assert.equal(S.plan(other, { ...base, rev: 1 }, null).needsChoice, true);
});

test('first link keeps the chosen garden, merges progress', () => {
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

test('nothing changed anywhere: no write', () => {
  const p = S.plan(base, { ...base, rev: 4 }, meta);
  assert.equal(p.push, false);
});

test('only this device changed: push it', () => {
  const local = save({ q1: card(3) }, wallet(14, 14), garden('spatz'));
  const p = S.plan(local, { ...base, rev: 4 }, meta);
  assert.equal(p.push, true);
  assert.ok(S.sameSave(p.result, local));
});

test('only the cloud changed: take it, no write', () => {
  const remote = save({ q1: card(6) }, wallet(30, 30), garden('spatz', 'meise'));
  const p = S.plan(base, { ...remote, rev: 5 }, meta);
  assert.equal(p.push, false);
  assert.ok(S.sameSave(p.result, remote));
});

test('both answered questions offline: progress merged, coins added up', () => {
  // device: answered q1 twice more, +6 coins. cloud (other device): answered q2, +4 coins.
  const local = save({ q1: card(4) }, wallet(16, 16), garden('spatz'));
  const remote = save({ q1: card(2), q2: card(1) }, wallet(14, 14), garden('spatz'));
  const p = S.plan(local, { ...remote, rev: 5 }, meta);
  assert.equal(p.push, true);
  const srs = parse(p.result.srs);
  assert.equal(srs.q1.seen, 4); assert.equal(srs.q2.seen, 1);
  const w = parse(p.result.wallet);
  assert.equal(w.coins, 20); assert.equal(w.earnedTotal, 20);
});

test('device bought a bird, cloud only answered: device garden kept, both coin changes count', () => {
  // device: spent 8 on a bird. cloud: earned 5.
  const local = save({ q1: card(2) }, wallet(2, 10, 8), garden('spatz', 'meise'));
  const remote = save({ q1: card(3) }, wallet(15, 15), garden('spatz'));
  const p = S.plan(local, { ...remote, rev: 5 }, meta);
  assert.equal(p.result.garden, local.garden);
  const w = parse(p.result.wallet);
  assert.equal(w.coins, 7); assert.equal(w.spentTotal, 8); assert.equal(w.earnedTotal, 15);
});

test('both changed the garden: cloud garden wins, device keeps only earned coins', () => {
  // device: earned 6 and bought a bird for 8 (16-8=8 coins). cloud: bought another for 5.
  const local = save({ q1: card(3) }, wallet(8, 16, 8), garden('spatz', 'meise'));
  const remote = save({ q1: card(2) }, wallet(5, 10, 5), garden('spatz', 'fink'));
  const p = S.plan(local, { ...remote, rev: 5 }, meta);
  assert.equal(p.result.garden, remote.garden);
  const w = parse(p.result.wallet);
  assert.equal(w.coins, 11); assert.equal(w.earnedTotal, 16); assert.equal(w.spentTotal, 5);
  assert.equal(parse(p.result.srs).q1.seen, 3);
});

test('coins never go negative', () => {
  const local = save({}, wallet(0, 10, 10), garden('spatz', 'meise'));
  const remote = save({}, wallet(0, 10, 10), garden('spatz'));
  const w = parse(S.mergeChanged(base, local, remote).wallet);
  assert.ok(w.coins >= 0);
});

test('missing parts read as {} and compare equal', () => {
  mem.clear();
  const l = S.readLocal();
  assert.deepEqual(l, { srs: '{}', wallet: '{}', garden: '{}' });
  assert.ok(S.sameSave(l, S.pick({})));
  assert.ok(S.isEmptySave(l));
});

test('writeLocal only writes what differs; clearLocal wipes the player', () => {
  mem.clear();
  mem.set('neuroQuizV1', base.srs);
  const wrote = S.writeLocal(base);
  assert.deepEqual(wrote.sort(), ['garden', 'wallet']);
  S.writeMeta({ uid: 'u' });
  mem.set('neuroQuizPrefs', '{"size":15}');
  S.clearLocal();
  assert.equal(mem.get('neuroQuizV1'), undefined);
  assert.equal(S.readMeta(), null);
  assert.equal(mem.get('neuroQuizPrefs'), '{"size":15}');   // device preferences stay
});

console.log(`\n${n} tests passed`);
