// Tests for the string lights: light poles (placeable decor in the store's
// `poles`) and the strands hung between them (`strands`), with the rules in
// js/garden/lights.js.
//
// Run from the project root:   node tools/test-garden-lights.mjs
//
// Same setup as test-garden-store.mjs: a Map-backed localStorage that exists
// before the modules are imported, and a fresh garden/store.js instance per
// scenario (cache-busting query) so its load() runs against the seeded save.

import assert from 'node:assert/strict';

const mem = new Map();
const writes = {};
globalThis.localStorage = {
  getItem: k => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)); writes[k] = (writes[k] || 0) + 1; },
  removeItem: k => { mem.delete(k); },
};

const KEY = 'microbioBirdsV1';
const COIN_KEY = 'microbioCoinsV1';
const data = await import('../js/garden/data.js');
const L = await import('../js/garden/lights.js');
const wallet = await import('../js/core/wallet.js');

let instance = 0;
const freshStore = () => import(`../js/garden/store.js?l=${++instance}`);
function seed({ garden, coins = 5000 } = {}) {
  mem.clear();
  for (const k of Object.keys(writes)) delete writes[k];
  if (garden !== undefined) mem.set(KEY, typeof garden === 'string' ? garden : JSON.stringify(garden));
  mem.set(COIN_KEY, JSON.stringify({ coins, streak: 0, bestStreak: 0, earnedTotal: 0, spentTotal: 0 }));
}
const saved = () => JSON.parse(mem.get(KEY));
const clone = o => JSON.parse(JSON.stringify(o));
function record(S) {
  const ev = [];
  S.onGardenChange((type, d) => ev.push({ type, ...d }));
  return ev;
}
// A save as the live build writes it (before poles existed).
const BASE = {
  owned: { pigeon: 1 },
  birds: [{ uid: 'b1', species: 'pigeon', variant: null, name: 'Gurke', from: 'starter', at: 1000 }],
  nextUid: 3, eggs: [], decor: { lantern: { on: true, at: 1 } },
  items: [{ uid: 'd2', id: 'lantern', at: 1, pos: { x: 0.7, z: 6.3 } }],
  plants: [],
  variantsSeen: {}, discovered: { pigeon: 1000 }, hatched: 0, sinceVariant: 0,
};
// Buy a pole and put it down at (x, z). → its uid.
function polePlaced(S, x, z) {
  const it = S.buyDecor(L.POLE_ID);
  assert.ok(it, 'pole bought');
  assert.equal(S.placeDecor(it.uid, x, z), true);
  return it.uid;
}
const strandSet = S => S.listStrands().map(s => [s.a, s.b].sort().join('-')).sort();
const pair = (a, b) => [a, b].sort().join('-');

const results = [];
async function scenario(name, fn) {
  try { await fn(); results.push(true); console.log(`ok    ${name}`); } catch (e) {
    results.push(false);
    console.log(`FAIL  ${name}\n      ${String(e.stack || e).split('\n').slice(0, 4).join('\n      ')}`);
  }
}

await scenario('1. catalog: the light pole is a placeable object, not a plant; its sprite has the hook row', async () => {
  const d = data.decorById(L.POLE_ID);
  assert.ok(d && d.kind === 'object' && !d.terrain && !d.plant);
  assert.ok(data.isPlaceable(L.POLE_ID) && !data.isPlant(L.POLE_ID) && L.isPole(L.POLE_ID));
  assert.ok(d.cost > 0 && d.r > 0 && Array.isArray(d.spot));
  const { SPRITE_DATA } = await import('../js/garden/art.js');
  const spr = SPRITE_DATA.lightpole;
  assert.ok(spr, 'sprite');
  const rows = spr.frames[0];
  assert.ok(rows.every(r => r.length === rows[0].length), 'rows of equal length');
  for (const r of rows) for (const ch of r) assert.ok(ch === '.' || ch in spr.pal, `colour ${ch}`);
  const [hx, hy] = L.POLE_HOOK;
  assert.ok(rows[Math.floor(hy)][Math.floor(hx)] !== '.', 'the hook is on the pole');
});

await scenario('2. an old save loads unchanged (no write), and keeps no light fields it never had', async () => {
  seed({ garden: BASE });
  const S = await freshStore();
  assert.equal(writes[KEY] || 0, 0, 'nothing written on load');
  assert.deepEqual(S.listStrands(), []);
  assert.equal(S.decorCount(L.POLE_ID), 0);
  assert.equal(S.listDecorItems().length, 1);
});

await scenario('3. buying a pole: paid, kept in `poles` (uid l<N>), in storage, never in items/decor; place-request', async () => {
  seed({ garden: BASE, coins: 200 });
  const S = await freshStore();
  const ev = record(S);
  const it = S.buyDecor(L.POLE_ID);
  assert.match(it.uid, /^l\d+$/);
  assert.equal(it.pos, null);
  assert.equal(wallet.getCoins(), 200 - data.decorById(L.POLE_ID).cost);
  const sv = saved();
  assert.equal(sv.poles.length, 1);
  assert.ok(!sv.items.some(i => i.id === L.POLE_ID) && !(L.POLE_ID in sv.decor));
  assert.deepEqual(ev.map(e => e.type), ['decor', 'place-request']);
  assert.equal(S.storedCount(L.POLE_ID), 1);
  assert.ok(S.listDecorItems().some(i => i.uid === it.uid), 'shows in the storage list');
});

await scenario('4. poles put down one after another link up into a chain by themselves; far ones stay alone', async () => {
  seed({ garden: BASE });
  const S = await freshStore();
  const ev = record(S);
  const a = polePlaced(S, -6, 0);
  assert.equal(S.listStrands().length, 0, 'the first pole has no partner');
  assert.deepEqual(ev.filter(e => e.type === 'decor').pop(), { type: 'decor', hung: null, dropped: 0 });
  const b = polePlaced(S, -2, 0);
  assert.deepEqual(strandSet(S), [pair(a, b)]);
  const last = ev.filter(e => e.type === 'decor').pop();
  assert.equal(last.hung, S.listStrands()[0].uid);
  const c = polePlaced(S, 2, 0);                 // nearest with a free auto hook: b (1 strand)
  const d = polePlaced(S, 6, 0);                 // b holds 2 now → c
  assert.deepEqual(strandSet(S), [pair(a, b), pair(b, c), pair(c, d)].sort());
  const far = polePlaced(S, 6, -10.5);           // 10.5 from d: out of reach
  assert.equal(S.strandCount(far), 0);
  assert.equal(S.listStrands().length, 3);
  // moving a placed pole (not from storage) never links by itself
  S.placeDecor(far, 6, -8);
  assert.equal(S.strandCount(far), 0);
});

await scenario('5. hanging by hand: reasons why not, three hooks per pole, taking down', async () => {
  seed({ garden: BASE });
  const S = await freshStore();
  // put every pole down first (they link up by themselves), then start with no strands
  const a = polePlaced(S, 0, 0), b = polePlaced(S, 4, 0), c = polePlaced(S, 0, 4), d = polePlaced(S, -4, 0);
  const e = polePlaced(S, 0, -4), far = polePlaced(S, 12, 9), near = polePlaced(S, 0.6, 0.6);
  const stored = S.buyDecor(L.POLE_ID).uid;
  for (const s of S.listStrands()) assert.equal(S.takeDownStrand(s.uid), true);
  assert.deepEqual(S.listStrands(), []);
  const ev = record(S);
  const r = S.hangStrand(a, b);
  assert.match(r.uid, /^s\d+$/);
  assert.deepEqual(ev.pop(), { type: 'decor', hung: r.uid, dropped: 0 });
  assert.deepEqual(S.hangStrand(b, a), { why: 'linked' });
  assert.deepEqual(S.hangStrand(a, a), { why: 'same' });
  assert.deepEqual(S.hangStrand(a, 'l999'), { why: 'missing' });
  assert.deepEqual(S.hangStrand(a, far), { why: 'far' });
  assert.deepEqual(S.hangStrand(a, near), { why: 'near' });
  assert.deepEqual(S.hangStrand(a, stored), { why: 'stored' });
  assert.ok(S.hangStrand(a, c).uid && S.hangStrand(d, a).uid);
  assert.equal(S.strandCount(a), 3);
  assert.deepEqual(S.hangStrand(a, e), { why: 'full' });
  const s = S.strandBetween(b, a);
  assert.ok(s && S.takeDownStrand(s.uid));
  assert.equal(S.strandBetween(a, b), null);
  assert.equal(S.takeDownStrand(s.uid), false);
  assert.ok(S.hangStrand(a, e).uid, 'a hook is free again');
  assert.equal(saved().strands.length, 3);
});

await scenario('6. moving a pole: strands follow; too long or too short → they come down ({dropped})', async () => {
  seed({ garden: BASE });
  const S = await freshStore();
  const a = polePlaced(S, 0, 0), b = polePlaced(S, 5, 0), c = polePlaced(S, 10, 0);
  assert.equal(S.listStrands().length, 2);
  const ev = record(S);
  S.placeDecor(b, 5, 2);                         // still in reach of both
  assert.deepEqual(ev.pop(), { type: 'decor', hung: null, dropped: 0 });
  assert.equal(S.listStrands().length, 2);
  S.placeDecor(c, 14.5, 2);                      // 9.5 from b
  assert.deepEqual(ev.pop(), { type: 'decor', hung: null, dropped: 1 });
  assert.deepEqual(strandSet(S), [pair(a, b)]);
  S.placeDecor(b, 0.5, 0.5);                     // too close to a
  assert.equal(ev.pop().dropped, 1);
  assert.equal(S.listStrands().length, 0);
});

await scenario('7. a pole put into storage takes its strands down; a reset wipes poles and strands', async () => {
  seed({ garden: BASE });
  const S = await freshStore();
  const a = polePlaced(S, 0, 0), b = polePlaced(S, 4, 0), c = polePlaced(S, 8, 0);
  assert.equal(S.listStrands().length, 2);
  S.storeDecor(b);
  assert.equal(S.listStrands().length, 0);
  S.placeDecor(b, 4, 1);                         // back from storage: links up again (with a or c)
  assert.equal(S.strandCount(b), 1);
  assert.ok(S.strandBetween(b, a) || S.strandBetween(b, c));
  S.resetGarden();
  const sv = saved();
  assert.deepEqual(sv.poles, []);
  assert.deepEqual(sv.strands, []);
});

await scenario('8. load repairs: unknown poles, bad uids/positions, broken and duplicate strands', async () => {
  const g = clone(BASE);
  g.nextUid = 3;
  g.poles = [
    { uid: 'l10', id: 'lightpole', at: 1, pos: { x: 0, z: 0 } },
    { uid: 'l11', id: 'lightpole', at: 1, pos: { x: 4, z: 0 } },
    { uid: 'l12', id: 'lightpole', at: 1, pos: null },
    { uid: 'l11', id: 'lightpole', pos: { x: 'a' } },                 // dup uid, bad pos, no at
    { uid: 'l13', id: 'lantern', at: 1, pos: null },                  // not a pole → dropped
    null,
  ];
  g.strands = [
    { uid: 's20', a: 'l10', b: 'l11', at: 1 },                        // fine
    { uid: 's21', a: 'l11', b: 'l10', at: 1 },                        // duplicate pair → dropped
    { uid: 's22', a: 'l10', b: 'l12', at: 1 },                        // stored end → dropped
    { uid: 's23', a: 'l10', b: 'l99', at: 1 },                        // missing end → dropped
    { uid: 's24', a: 'l10', b: 'l10', at: 1 },                        // one pole → dropped
    { a: 1, b: 'l10' },                                               // malformed → dropped
  ];
  seed({ garden: g });
  const S = await freshStore();
  const sv = saved();
  assert.equal(sv.poles.length, 4);
  assert.ok(!sv.poles.some(p => p.id !== 'lightpole'));
  const fixed = sv.poles[3];
  assert.ok(fixed.uid !== 'l11' && /^l\d+$/.test(fixed.uid) && fixed.pos === null && Number.isFinite(fixed.at));
  assert.deepEqual(sv.strands.map(s => s.uid), ['s20']);
  assert.ok(sv.nextUid > 24, 'counter above every uid in the save');
  assert.equal(S.listStrands().length, 1);
  // stable from here on: loading again writes nothing
  const w = writes[KEY];
  await freshStore();
  assert.equal(writes[KEY], w);
});

await scenario('9. an older build that does not know poles keeps them (unknown top-level fields stay)', async () => {
  seed({ garden: BASE });
  let S = await freshStore();
  const a = polePlaced(S, 0, 0), b = polePlaced(S, 4, 0);
  // What the live build does with the save: parse, keep unknown fields, clean `items`, write it back.
  const old = saved();
  old.items = old.items.filter(i => ['lantern', 'feeder', 'birdbath', 'flowers', 'mushrooms', 'stones'].includes(i.id));
  mem.set(KEY, JSON.stringify(old));
  S = await freshStore();
  assert.deepEqual(strandSet(S), [pair(a, b)]);
  assert.equal(S.placedCount(L.POLE_ID), 2);
});

await scenario('10. lights.js: chain partners, bulbs along a strand, the sag', () => {
  const P = (uid, x, z) => ({ uid, pos: { x, z } });
  const poles = [P('l1', 0, 0), P('l2', 3, 0), P('l3', 6, 0), P('l4', 3, 3)];
  // l2 is the middle of a chain (2 strands): a new pole near l2 links to the nearest chain end instead
  const strands = [{ a: 'l1', b: 'l2' }, { a: 'l2', b: 'l3' }];
  assert.equal(L.autoPartner(poles, strands, 'l4'), 'l1');      // l1 and l3 both 4.24 away: the first found
  assert.equal(L.autoPartner(poles, [], 'l4'), 'l2');
  assert.equal(L.autoPartner([P('l1', 0, 0)], [], 'l1'), null);
  for (const len of [1.2, 3, 8.5]) {
    const t = L.bulbSpots(len);
    assert.ok(t.length >= 1 && t.every(v => v > 0 && v < 1));
    if (t.length > 1) assert.ok(Math.abs((t[1] - t[0]) * len - L.BULB_GAP) < 0.15, 'about BULB_GAP apart');
  }
  const p0 = { x: 0, y: 2, z: 0 }, p1 = { x: 6, y: 2, z: 0 };
  const mid = L.strandPoint(p0, p1, 0.5);
  assert.ok(Math.abs(mid.y - (2 - L.sagOf(6))) < 1e-9, 'lowest in the middle');
  assert.deepEqual(L.strandPoint(p0, p1, 0), p0);
  assert.ok(L.sagOf(8.5) > L.sagOf(2), 'longer strands sag more');
});

const failed = results.filter(r => !r).length;
console.log(`\n${results.length - failed}/${results.length} scenarios passed`);
process.exit(failed ? 1 : 0);
