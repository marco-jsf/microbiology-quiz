// Tests for the pure logic in js/core (keys, storage, srs, wallet, activity,
// rounds, scoring, stats).
//
// Run from the project root:   node tools/test-core.mjs
//
// No test framework and no browser: localStorage is a Map-backed mock with
// length/key() (listSrsCourseIds enumerates it) that exists BEFORE the modules
// are imported, and `window` is a bare EventTarget so the 'storage' listeners
// and 'save:failed' events can be exercised.

import assert from 'node:assert/strict';

/* ---------- localStorage + window mock ---------- */
const mem = new Map();
const writes = {};                 // key → number of setItem calls
let failWrites = null;             // key → true: setItem throws (full storage)
globalThis.localStorage = {
  get length() { return mem.size; },
  key: i => [...mem.keys()][i] ?? null,
  getItem: k => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => {
    if (failWrites && failWrites(k)) throw new Error('QuotaExceededError');
    mem.set(k, String(v)); writes[k] = (writes[k] || 0) + 1;
  },
  removeItem: k => { mem.delete(k); },
};
globalThis.window = new EventTarget();
const storageEvent = key => window.dispatchEvent(Object.assign(new Event('storage'), { key }));

const keys = await import('../js/core/keys.js');
const storage = await import('../js/core/storage.js');
const srs = await import('../js/core/srs.js');
const wallet = await import('../js/core/wallet.js');
const activity = await import('../js/core/activity.js');
const rounds = await import('../js/core/rounds.js');
const scoring = await import('../js/core/scoring.js');
const stats = await import('../js/core/stats.js');

const DAY = 86400000;
const NEURO = 'neurobiologie';
function reset() {
  mem.clear(); failWrites = null;
  for (const k of Object.keys(writes)) delete writes[k];
}
const json = k => JSON.parse(mem.get(k));
// Run fn with Date.now() fixed at t.
function at(t, fn) {
  const real = Date.now;
  Date.now = () => t;
  try { return fn(); } finally { Date.now = real; }
}
// Math.random from a seed (mulberry32).
function seeded(seed) {
  return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
function withRandom(seed, fn) {
  const real = Math.random;
  Math.random = seeded(seed);
  try { return fn(); } finally { Math.random = real; }
}
const entry = (o = {}) => ({ level: 1, due: 1000, seen: 1, correct: 1, wrong: 0, scoreSum: 1, ...o });

/* ---------- runner ---------- */
const results = [];
async function scenario(name, fn) {
  try {
    reset();
    await fn();
    results.push(true);
    console.log(`ok    ${name}`);
  } catch (e) {
    results.push(false);
    console.log(`FAIL  ${name}\n      ${String(e.stack || e).split('\n').slice(0, 5).join('\n      ')}`);
  }
}

/* ---------- keys / storage ---------- */
await scenario('keys: per-course keys, neurobiologie keeps the old ones, enumeration via length/key()', () => {
  assert.equal(keys.srsKey(NEURO), 'neuroQuizV1');
  assert.equal(keys.srsKey('mikro'), 'nq:srs:mikro');
  assert.equal(keys.prefsKey(NEURO), 'neuroQuizPrefs');
  assert.equal(keys.prefsKey('mikro'), 'nq:prefs:mikro');
  assert.equal(keys.courseIdOfSrsKey('neuroQuizV1'), NEURO);
  assert.equal(keys.courseIdOfSrsKey('nq:srs:mikro'), 'mikro');
  for (const k of ['microbioQuizV1', 'nq:srs:', 'nq:srs:Bad', 'nq:srs:neurobiologie', 'nq:prefs:mikro', 'microbioCoinsV1', null])
    assert.equal(keys.courseIdOfSrsKey(k), null, String(k));
  assert.deepEqual(keys.listSrsCourseIds(), []);
  for (const k of ['microbioQuizV1', 'nq:srs:zeta', 'neuroQuizV1', 'nq:srs:alpha', 'nq:prefs:beta', 'nq:srs:X!']) mem.set(k, '{}');
  assert.deepEqual(keys.listSrsCourseIds(), ['alpha', NEURO, 'zeta']);
  assert.ok(keys.COURSE_ID_RE.test('a1') && !keys.COURSE_ID_RE.test('a') && !keys.COURSE_ID_RE.test('-ab') && !keys.COURSE_ID_RE.test('a:b'));
  assert.equal(keys.KEYS.wallet, 'microbioCoinsV1');
  assert.equal(keys.KEYS.garden, 'microbioBirdsV1');
});

await scenario('storage: never throws, failed writes return false and dispatch save:failed', () => {
  assert.equal(storage.readJSON('nope', 7), 7);
  mem.set('bad', '{oops'); assert.deepEqual(storage.readJSON('bad', { a: 1 }), { a: 1 });
  mem.set('nul', 'null'); assert.equal(storage.readJSON('nul', 'fb'), 'fb');
  assert.equal(storage.writeJSON('k', { a: 1 }), true);
  assert.equal(mem.get('k'), '{"a":1}');
  const seen = [];
  const on = e => seen.push(e.detail.key);
  window.addEventListener('save:failed', on);
  failWrites = k => k === 'k';
  assert.equal(storage.writeRaw('k', 'x'), false);
  assert.equal(storage.writeJSON('k', { b: 2 }), false);
  window.removeEventListener('save:failed', on);
  assert.deepEqual(seen, ['k', 'k']);
  assert.equal(mem.get('k'), '{"a":1}', 'old value kept');
  storage.removeKey('k'); assert.equal(storage.readRaw('k'), null);
});

/* ---------- srs ---------- */
await scenario('srs: grading as before (levels, due, counters, firstFullCorrect, aced)', () => {
  srs.openProgress(NEURO);
  assert.equal(srs.progressCourseId(), NEURO);
  const t0 = 1_800_000_000_000;
  assert.equal(srs.isNew('q'), true);
  assert.deepEqual(at(t0, () => srs.gradeScore('q', 1)), { firstFullCorrect: true });
  assert.deepEqual(json('neuroQuizV1').q, { level: 1, due: t0 + DAY, seen: 1, correct: 1, wrong: 0, scoreSum: 1, last: 1, aced: true });
  assert.deepEqual(at(t0, () => srs.gradeScore('q', 1)), { firstFullCorrect: false });
  at(t0, () => srs.gradeScore('q', 0.5));                      // partial: level held
  assert.equal(srs.cardState('q').level, 2);
  at(t0, () => srs.gradeScore('q', 0.2));                      // wrong: level down
  const s = srs.cardState('q');
  assert.equal(s.level, 1); assert.equal(s.seen, 4); assert.equal(s.correct, 3); assert.equal(s.wrong, 1);
  assert.equal(s.due, t0 + DAY);
  assert.equal(srs.lastAnsweredAt('q'), t0);
  assert.equal(srs.lastAnsweredAt('never'), 0);
  assert.equal(srs.masteryLevel('q'), 'weak');
  assert.equal(srs.isWeak('q'), true);
  assert.equal(at(t0 + DAY, () => srs.isDue('q')), true);
  for (let i = 0; i < 4; i++) at(t0, () => srs.gradeScore('q', 1));
  assert.equal(srs.cardState('q').level, 5);
  assert.equal(srs.masteryLevel('q'), 'mastered');
  assert.equal(srs.cardState('q').due, t0 + 30 * DAY);
  assert.equal(srs.MASTER_LEVEL, 4);
  assert.deepEqual(srs.INTERVALS, [0, 1, 3, 7, 14, 30]);
  assert.equal(srs.getSRS().q.seen, 8);
});

await scenario('srs: per-course keys; switching courses; nothing written while no course is open', async () => {
  srs.openProgress('mikro');
  srs.gradeScore('m1', 1);
  assert.ok(json('nq:srs:mikro').m1);
  assert.equal(mem.has('neuroQuizV1'), false, 'neurobiologie untouched');
  srs.openProgress(NEURO);
  assert.equal(srs.isNew('m1'), true);
  srs.gradeScore('n1', 0);
  assert.deepEqual(Object.keys(json('neuroQuizV1')), ['n1']);
  assert.deepEqual(Object.keys(json('nq:srs:mikro')), ['m1']);
  assert.equal(srs.readProgress('mikro').m1.seen, 1);
  assert.equal(srs.readProgress(NEURO).n1.seen, 1);
  srs.readProgress(NEURO).n1.seen = 99;                        // a copy
  assert.equal(srs.cardState('n1').seen, 1);
});

await scenario('srs: re-reads before grading (no lost answers from another tab) and follows storage events', () => {
  srs.openProgress(NEURO);
  srs.gradeScore('a', 1);
  // another tab answers 'b' and writes the key
  const other = json('neuroQuizV1'); other.b = entry({ seen: 3 });
  mem.set('neuroQuizV1', JSON.stringify(other));
  srs.gradeScore('a', 1);
  assert.equal(json('neuroQuizV1').b.seen, 3, "other tab's answer kept");
  assert.equal(json('neuroQuizV1').a.seen, 2);
  // a storage event refreshes the in-memory map
  const o2 = json('neuroQuizV1'); o2.c = entry({ seen: 2 });
  mem.set('neuroQuizV1', JSON.stringify(o2));
  assert.equal(srs.isNew('c'), true);
  storageEvent('neuroQuizV1');
  assert.equal(srs.isNew('c'), false);
  mem.set('neuroQuizV1', JSON.stringify({ d: entry() }));
  storageEvent(null);                                          // localStorage.clear() elsewhere
  assert.equal(srs.isNew('a'), true); assert.equal(srs.isNew('d'), false);
  mem.set('neuroQuizV1', JSON.stringify({}));
  storageEvent('microbioCoinsV1');                             // other keys ignored
  assert.equal(srs.isNew('d'), false);
  srs.reloadProgress();
  assert.equal(srs.isNew('d'), true);
});

await scenario('srs: ID_ALIASES move old ids (neurobiologie only, written once)', () => {
  mem.set('neuroQuizV1', JSON.stringify({ 'weitere-brugada': entry({ seen: 4 }), 'vl13-hyperkolumne': entry({ seen: 2 }), 'vl14-hyperkolumne': entry({ seen: 5 }) }));
  mem.set('nq:srs:mikro', JSON.stringify({ 'weitere-brugada': entry({ seen: 4 }) }));
  srs.openProgress(NEURO);
  const m = json('neuroQuizV1');
  assert.equal(m['vl12-brugada'].seen, 4);
  assert.equal(m['weitere-brugada'], undefined);
  assert.equal(m['vl14-hyperkolumne'].seen, 5, 'existing new id wins');
  assert.equal(m['vl13-hyperkolumne'], undefined);
  const w = writes.neuroQuizV1;
  srs.openProgress(NEURO);
  assert.equal(writes.neuroQuizV1, w, 'no second write');
  srs.openProgress('mikro');
  assert.ok(json('nq:srs:mikro')['weitere-brugada'], 'other course untouched');
  assert.ok(srs.ID_ALIASES['weitere-brugada']);
});

await scenario('srs: reset writes a marker; older entries are dropped after load and merge, newer kept', () => {
  const t0 = 1_800_000_000_000;
  mem.set('nq:srs:mikro', JSON.stringify({ keep: entry() }));
  srs.openProgress(NEURO);
  at(t0, () => srs.gradeScore('old', 1));
  at(t0 + 1000, () => srs.resetProgress());
  assert.deepEqual(json('neuroQuizV1'), { __reset: { seen: 0, due: t0 + 1000 } });
  assert.equal(srs.isNew('old'), true);
  assert.deepEqual(json('nq:srs:mikro'), { keep: entry() }, 'other course untouched');
  at(t0 + 2000, () => srs.gradeScore('new', 0));
  // the cloud / another device brings the old entry back
  const cloud = { old: { level: 1, due: t0 + DAY, seen: 5, correct: 5, wrong: 0, scoreSum: 5 } };
  const merged = srs.mergeSrsMaps(json('neuroQuizV1'), cloud);
  assert.ok(merged.old, 'mergeSrsMaps is a plain merge');
  const cleaned = srs.applyReset(merged);
  assert.equal(cleaned.old, undefined, 'answered before the reset → dropped');
  assert.ok(cleaned.new && cleaned.__reset);
  mem.set('neuroQuizV1', JSON.stringify(merged));
  srs.reloadProgress();
  assert.equal(srs.isNew('old'), true);
  assert.equal(srs.isNew('new'), false);
  assert.equal(srs.readProgress(NEURO).old, undefined);
  // packed entries of other courses are never touched by a bare reset marker
  const packed = srs.applyReset({ __reset: { seen: 0, due: t0 }, 'x:q': entry({ due: 5 }), q: entry({ due: 5 }) });
  assert.ok(packed['x:q']); assert.equal(packed.q, undefined);
  const same = { a: entry() };
  assert.equal(srs.applyReset(same), same, 'no marker → same object');
  // the marker is ignored by the statistics
  assert.deepEqual(stats.distribution([{ id: 'new' }]), { new: 0, weak: 1, learning: 0, mastered: 0 });
  // old build: reset to {} on another course only resets that course
  mem.set('nq:srs:mikro', '{}');
  srs.openProgress('mikro');
  assert.deepEqual(srs.getSRS(), {});
});

await scenario('srs: mergeSrsMaps rule (more seen, then later due)', () => {
  const a = { x: entry({ seen: 2, due: 5 }), y: entry({ seen: 1, due: 9 }), z: entry({ seen: 1 }) };
  const b = { x: entry({ seen: 1, due: 99 }), y: entry({ seen: 1, due: 10 }), w: entry() };
  const m = srs.mergeSrsMaps(a, b);
  assert.equal(m.x.seen, 2); assert.equal(m.y.due, 10); assert.ok(m.z && m.w);
  assert.deepEqual(srs.mergeSrsMaps(null, undefined), {});
  assert.equal(a.y.due, 9, 'pure');
});

await scenario('srs: adoptPackedProgress moves "<course>:<id>" out of neuroQuizV1 (target first)', () => {
  mem.set('neuroQuizV1', JSON.stringify({ n1: entry(), 'mikro:q1': entry({ seen: 10, due: 50 }), 'mikro:q2': entry({ seen: 1 }), 'bio-2:a': entry(), 'Bad:x': entry() }));
  mem.set('nq:srs:mikro', JSON.stringify({ q1: entry({ seen: 1, due: 999 }), q3: entry() }));
  srs.adoptPackedProgress();
  assert.deepEqual(Object.keys(json('neuroQuizV1')).sort(), ['Bad:x', 'n1'], 'invalid prefixes are left alone');
  const m = json('nq:srs:mikro');
  assert.equal(m.q1.seen, 10); assert.ok(m.q2 && m.q3);
  assert.ok(json('nq:srs:bio-2').a);
  const w = { ...writes };
  srs.adoptPackedProgress();
  assert.deepEqual(writes, w, 'idempotent: no writes the second time');
  // target write fails → the source keeps the entries
  reset();
  mem.set('neuroQuizV1', JSON.stringify({ n1: entry(), 'mikro:q1': entry({ seen: 10 }) }));
  failWrites = k => k === 'nq:srs:mikro';
  srs.adoptPackedProgress();
  assert.ok(json('neuroQuizV1')['mikro:q1'], 'not stripped');
  failWrites = null;
  srs.adoptPackedProgress();
  assert.equal(json('neuroQuizV1')['mikro:q1'], undefined);
  assert.equal(json('nq:srs:mikro').q1.seen, 10);
  // a packed reset marker travels too and applies to that course
  reset();
  mem.set('nq:srs:mikro', JSON.stringify({ q1: entry({ due: 10 }), q2: entry({ due: 5000 + DAY }) }));
  mem.set('neuroQuizV1', JSON.stringify({ 'mikro:__reset': { seen: 0, due: 4000 } }));
  srs.adoptPackedProgress();
  assert.deepEqual(Object.keys(json('nq:srs:mikro')).sort(), ['__reset', 'q2']);
  assert.deepEqual(json('neuroQuizV1'), {});
});

await scenario('srs: old build pulls packed progress, then updates: nothing is lost', () => {
  // device A (new build) learned course mikro; the cloud string holds "mikro:q" (seen 10)
  const cloud = { n1: entry({ seen: 2 }), 'mikro:q': entry({ seen: 10, due: 2_000_000 }) };
  // device B, still on the old build, writes the whole cloud string into neuroQuizV1
  mem.set('neuroQuizV1', JSON.stringify(cloud));
  // ... and updates: boot opens course mikro
  srs.openProgress('mikro');
  assert.equal(srs.cardState('q').seen, 10, 'packed progress is visible');
  srs.gradeScore('q', 1);
  assert.equal(json('nq:srs:mikro').q.seen, 11, 'the new answer builds on it');
  assert.deepEqual(Object.keys(json('neuroQuizV1')), ['n1']);
  // the same through reloadProgress / readProgress / a storage event while open
  mem.set('neuroQuizV1', JSON.stringify({ n1: entry({ seen: 2 }), 'mikro:r': entry({ seen: 4 }) }));
  assert.equal(srs.readProgress('mikro').r.seen, 4);
  mem.set('neuroQuizV1', JSON.stringify({ n1: entry({ seen: 2 }), 'mikro:s': entry({ seen: 3 }) }));
  storageEvent('neuroQuizV1');
  assert.equal(srs.cardState('s').seen, 3);
  assert.equal(srs.cardState('q').seen, 11);
});

// e answered at time t (level 1: due = t + 1 day)
const answered = (seen, t) => entry({ seen, correct: seen, scoreSum: seen, due: t + DAY });
const T0 = 1_800_000_000_000, R0 = { seen: 0, due: T0 };

await scenario('srs: shared history: the newer reset applies to both sides before entries are compared', () => {
  const pre = { q1: answered(7, T0 - 20 * DAY), q2: answered(3, T0 - 5 * DAY) };
  const post = { __reset: R0, q1: answered(1, T0 + 1000) };
  for (const [a, b] of [[pre, post], [post, pre]]) {
    const m = srs.mergeSharedMaps(a, b);
    assert.equal(m.q1.seen, 1, 'answer after the reset survives a lower seen');
    assert.equal(m.q2, undefined, 'answered before the reset → dropped');
    assert.deepEqual(m.__reset, R0);
  }
  // the newer marker of the two settles both sides
  const older = { __reset: { seen: 0, due: T0 - 30 * DAY }, q3: answered(2, T0 - 10 * DAY), q4: answered(9, T0 + 5) };
  for (const [a, b] of [[older, post], [post, older]]) {
    const m = srs.mergeSharedMaps(a, b);
    assert.equal(m.q3, undefined); assert.equal(m.q4.seen, 9); assert.equal(m.q1.seen, 1); assert.equal(m.__reset.due, T0);
  }
  // no marker: exactly mergeSrsMaps (same key order)
  const x = { q1: answered(2, T0) };
  assert.equal(JSON.stringify(srs.mergeSharedMaps(pre, x)), JSON.stringify(srs.mergeSrsMaps(pre, x)));
  assert.equal(pre.q1.seen, 7, 'pure');
});

await scenario('srs: unrelated histories (first link): a reset never drops what the other side holds', () => {
  const pre = { q1: answered(7, T0 - 20 * DAY), q2: answered(3, T0 - 5 * DAY) };
  const post = { __reset: R0, q1: answered(1, T0 + 1000), q5: answered(1, T0 + 2000) };
  for (const [a, b] of [[pre, post], [post, pre]]) {
    const m = srs.mergeUnrelatedMaps(a, b);
    assert.equal(m.q1.seen, 7); assert.equal(m.q2.seen, 3); assert.equal(m.q5.seen, 1);
    assert.equal(m.__reset, undefined, 'a marker that would drop an entry of the other side does not stay');
    assert.equal(srs.applyReset(m), m, 'nothing left to drop on the next load');
  }
  // each side still settles itself with its own marker; a harmless marker stays
  const own = { __reset: R0, stale: answered(4, T0 - DAY), q9: answered(1, T0 + 9) };
  const later = { q8: answered(2, T0 + 50) };
  for (const [a, b] of [[later, own], [own, later]]) {
    const m = srs.mergeUnrelatedMaps(a, b);
    assert.equal(m.stale, undefined); assert.equal(m.q9.seen, 1); assert.equal(m.q8.seen, 2);
    assert.deepEqual(m.__reset, R0);
  }
  // markers on both sides: each drops only its own side's old entries. b's would
  // drop a2 (answered at it) and goes; a's drops nothing of b and stays.
  const a = { __reset: { seen: 0, due: T0 - 9 * DAY }, a1: answered(2, T0 - 10 * DAY), a2: answered(1, T0) };
  const b = { __reset: R0, b1: answered(5, T0 - DAY), b2: answered(1, T0 + 1) };
  for (const [x, y] of [[a, b], [b, a]]) {
    const m = srs.mergeUnrelatedMaps(x, y);
    assert.equal(m.a1, undefined); assert.equal(m.b1, undefined);
    assert.ok(m.a2 && m.b2);
    assert.equal(m.__reset.due, T0 - 9 * DAY);
    assert.equal(srs.applyReset(m), m);
  }
  // both harmless: the newer stays
  const c = { __reset: { seen: 0, due: T0 - 9 * DAY }, c1: answered(1, T0 + 7) };
  assert.equal(srs.mergeUnrelatedMaps(c, { __reset: R0, d1: answered(1, T0 + 8) }).__reset.due, T0);
});

await scenario('srs: merge rules hold for random maps with and without markers (fuzz)', () => {
  withRandom(7, () => {
    const r = n => Math.floor(Math.random() * n);
    const side = () => {
      const m = {};
      if (r(2)) m.__reset = { seen: 0, due: T0 + r(10) * DAY };
      for (let i = 0; i < 6; i++) if (r(3)) m['q' + i] = answered(1 + r(8), T0 + r(12) * DAY - DAY / 2);
      return m;
    };
    const at = e => e.due - DAY;
    for (let k = 0; k < 3000; k++) {
      const a = side(), b = side();
      const A = srs.applyReset(a), B = srs.applyReset(b);
      // first link: nothing either side keeps for itself is lost, nothing is left to drop
      const u = srs.mergeUnrelatedMaps(a, b);
      for (const id of [...Object.keys(A), ...Object.keys(B)]) if (id !== '__reset') assert.ok(u[id], `unrelated lost ${id}`);
      assert.equal(srs.applyReset(u), u);
      // shared: exactly the entries after the newer marker, each side's own answers after it kept
      const s = srs.mergeSharedMaps(a, b);
      const due = Math.max(a.__reset?.due ?? -Infinity, b.__reset?.due ?? -Infinity);
      for (const m of [a, b]) for (const [id, e] of Object.entries(m)) {
        if (id === '__reset') continue;
        assert.equal(!!s[id], at(e) > due || !!s[id] && at(s[id]) > due, `shared ${id}`);
        if (at(e) > due) assert.ok(s[id].seen >= e.seen || at(s[id]) > due);
      }
      assert.equal(srs.applyReset(s), s);
      assert.deepEqual(Object.keys(srs.mergeSharedMaps(b, a)).sort(), Object.keys(s).sort(), 'same entries either way');
    }
  });
});

await scenario('srs: adoptPackedProgress settles with the newer marker on both sides (marker in target or packed)', () => {
  // marker in the course key, an old pre-reset copy packed in neuroQuizV1
  mem.set('nq:srs:mikro', JSON.stringify({ __reset: R0, q1: answered(1, T0 + 1000) }));
  mem.set('neuroQuizV1', JSON.stringify({ n1: entry(), 'mikro:q1': answered(7, T0 - 20 * DAY), 'mikro:q2': answered(2, T0 - DAY) }));
  srs.adoptPackedProgress();
  assert.deepEqual(json('nq:srs:mikro'), { __reset: R0, q1: answered(1, T0 + 1000) });
  assert.deepEqual(json('neuroQuizV1'), { n1: entry() });
  // marker and new answer packed, the old progress in the course key
  reset();
  mem.set('nq:srs:mikro', JSON.stringify({ q1: answered(7, T0 - 20 * DAY), q3: answered(1, T0 + 5) }));
  mem.set('neuroQuizV1', JSON.stringify({ 'mikro:__reset': R0, 'mikro:q1': answered(1, T0 + 1000) }));
  srs.adoptPackedProgress();
  const m = json('nq:srs:mikro');
  assert.equal(m.q1.seen, 1); assert.equal(m.q3.seen, 1); assert.deepEqual(m.__reset, R0);
  srs.openProgress('mikro');
  assert.equal(srs.cardState('q1').seen, 1);
});

await scenario('srs: no course open → reads are empty and nothing is written', async () => {
  const fresh = await import('../js/core/srs.js?fresh=1');
  assert.equal(fresh.progressCourseId(), null);
  assert.deepEqual(fresh.gradeScore('q', 1), { firstFullCorrect: false });
  fresh.resetProgress();
  fresh.reloadProgress();
  assert.equal(mem.size, 0);
  assert.equal(fresh.isNew('q'), true);
});

/* ---------- wallet ---------- */
await scenario('wallet: awardCoins, spend, sale, updateWallet keeps unknown fields, change listeners', () => {
  mem.set('microbioCoinsV1', JSON.stringify({ coins: 10, streak: 0, bestStreak: 2, earnedTotal: 10, spentTotal: 0, days: { '2026-12-01': 3 } }));
  const seen = [];
  const off = wallet.onWalletChange(w => seen.push(w.coins));
  assert.deepEqual(wallet.awardCoins(1, { firstFullCorrect: true }), { base: 5, streakBonus: 0, milestone: 3, total: 8, streak: 1 });
  assert.deepEqual(wallet.awardCoins(1), { base: 5, streakBonus: 1, milestone: 0, total: 6, streak: 2 });
  assert.deepEqual(wallet.awardCoins(0.5, { weight: 2 }), { base: 5, streakBonus: 0, milestone: 0, total: 5, streak: 0 });
  for (let i = 0; i < 6; i++) wallet.awardCoins(1);
  assert.equal(wallet.getWallet().bestStreak, 6);
  const c = wallet.getCoins();
  assert.equal(wallet.spendCoins(c + 1), false);
  assert.equal(wallet.spendCoins(4.4), true);
  assert.equal(wallet.addSaleCoins(2.6), 3);
  const w = wallet.getWallet();
  assert.equal(w.coins, c - 4 + 3); assert.equal(w.spentTotal, 4); assert.equal(w.soldTotal, 3);
  assert.deepEqual(w.days, { '2026-12-01': 3 }, 'unknown fields kept');
  const u = wallet.updateWallet(x => { x.coins += 1; });
  assert.equal(u.coins, w.coins + 1);
  assert.equal(seen.at(-1), w.coins + 1);
  const n = seen.length;
  mem.set('microbioCoinsV1', JSON.stringify({ coins: 77 }));
  storageEvent('microbioCoinsV1');
  assert.equal(seen.at(-1), 77, 'other tab');
  wallet.notifyWalletChanged();
  assert.equal(seen.length, n + 2);
  off();
  wallet.notifyWalletChanged();
  assert.equal(seen.length, n + 2, 'unsubscribed');
  reset();
  assert.deepEqual(wallet.getWallet(), { coins: 0, streak: 0, bestStreak: 0, earnedTotal: 0, spentTotal: 0 });
  assert.equal(mem.size, 0, 'reading never writes');
});

/* ---------- activity ---------- */
await scenario('activity: recordAnswer counts the day, the goal and the day streak', () => {
  const d = (s, h = 10) => new Date(`${s}T${String(h).padStart(2, '0')}:00:00`);
  let r;
  for (let i = 0; i < 19; i++) r = activity.recordAnswer(d('2026-12-06'));
  assert.deepEqual(r, { today: 19, dayStreak: 1, goalJustReached: false });
  r = activity.recordAnswer(d('2026-12-06', 23));
  assert.deepEqual(r, { today: 20, dayStreak: 1, goalJustReached: true });
  assert.equal(activity.recordAnswer(d('2026-12-06')).goalJustReached, false);
  r = activity.recordAnswer(d('2026-12-07', 0));
  assert.deepEqual(r, { today: 1, dayStreak: 2, goalJustReached: false });
  assert.equal(activity.todayCount(d('2026-12-07')), 1);
  assert.equal(activity.dayStreak(d('2026-12-08')), 2, 'still alive the next day');
  assert.equal(activity.dayStreak(d('2026-12-09')), 0, 'a whole day skipped');
  r = activity.recordAnswer(d('2026-12-09'));
  assert.equal(r.dayStreak, 1);
  assert.deepEqual(activity.lastDays(4, d('2026-12-09')).map(x => x.count), [21, 1, 0, 1]);
  assert.equal(activity.lastDays(4, d('2026-12-09'))[0].date, '2026-12-06');
  assert.equal(activity.dateKey(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
  assert.equal(activity.DAILY_GOAL, 20);
  // only the newest 30 days are kept; coins untouched
  for (let i = 0; i < 40; i++) activity.recordAnswer(new Date(2027, 0, 1 + i, 12));
  const w = wallet.getWallet();
  assert.equal(Object.keys(w.days).length, 30);
  assert.equal(Object.keys(w.days).sort()[0], '2027-01-11');
  assert.equal(w.dayStreak.count, 40);
  assert.equal(w.coins, 0);
});

await scenario('activity: mergeActivity unites touching streak ranges (stale device answered first → 11)', () => {
  const phone = { coins: 5, days: { '2026-12-07': 20, '2026-12-06': 5 }, dayStreak: { count: 10, last: '2026-12-07' } };
  const laptop = { coins: 9, days: { '2026-12-08': 1, '2026-12-06': 7 }, dayStreak: { count: 1, last: '2026-12-08' } };
  const m = activity.mergeActivity(phone, laptop);
  assert.deepEqual(m.dayStreak, { count: 11, last: '2026-12-08' });
  assert.deepEqual(activity.mergeActivity(laptop, phone).dayStreak, { count: 11, last: '2026-12-08' }, 'symmetric');
  assert.deepEqual(m.days, { '2026-12-06': 7, '2026-12-07': 20, '2026-12-08': 1 });
  // overlapping ranges
  assert.deepEqual(activity.mergeActivity({ dayStreak: { count: 5, last: '2026-12-08' } }, { dayStreak: { count: 10, last: '2026-12-06' } }).dayStreak,
    { count: 12, last: '2026-12-08' });
  // a gap: the later one wins
  assert.deepEqual(activity.mergeActivity({ dayStreak: { count: 10, last: '2026-12-05' } }, { dayStreak: { count: 1, last: '2026-12-08' } }).dayStreak,
    { count: 1, last: '2026-12-08' });
  // one side only / neither
  assert.deepEqual(activity.mergeActivity({}, { dayStreak: { count: 3, last: '2026-12-01' } }).dayStreak, { count: 3, last: '2026-12-01' });
  const none = activity.mergeActivity({ coins: 1 }, { coins: 2 });
  assert.equal(none.days, undefined); assert.equal(none.dayStreak, undefined);
  assert.equal(JSON.stringify({ coins: 1, ...none }), '{"coins":1}', 'old wallets stay byte-identical');
  // 30 newest days kept
  const many = {}; for (let i = 1; i <= 31; i++) many[`2026-10-${String(i).padStart(2, '0')}`] = i;
  const kept = activity.mergeActivity({ days: many }, { days: { '2026-11-01': 1 } }).days;
  assert.equal(Object.keys(kept).length, 30);
  assert.equal(kept['2026-10-01'], undefined); assert.equal(kept['2026-10-02'], undefined); assert.equal(kept['2026-11-01'], 1);
});

await scenario('activity: backfillActivity adds days answered on an old build, writes only on change', () => {
  const now = new Date(2026, 11, 8, 18);
  const ans = (y, m, d, level = 1) => entry({ level, due: new Date(y, m, d, 9).getTime() + srs.INTERVALS[level] * DAY });
  mem.set('microbioCoinsV1', JSON.stringify({ coins: 3, streak: 0, bestStreak: 0, earnedTotal: 3, spentTotal: 0,
    days: { '2026-12-05': 4 }, dayStreak: { count: 2, last: '2026-12-05' } }));
  const maps = {
    neurobiologie: { a: ans(2026, 11, 6), b: ans(2026, 11, 6, 3), c: ans(2026, 11, 7, 0), __reset: { seen: 0, due: 1 }, old: ans(2026, 9, 1) },
    mikro: { d: ans(2026, 11, 8, 5), e: entry({ seen: 0, due: 0 }) },
  };
  assert.equal(activity.backfillActivity(maps, now), true);
  const w = json('microbioCoinsV1');
  assert.deepEqual(w.days, { '2026-12-05': 4, '2026-12-06': 2, '2026-12-07': 1, '2026-12-08': 1 });
  assert.deepEqual(w.dayStreak, { count: 5, last: '2026-12-08' });
  assert.equal(w.coins, 3);
  const n = writes.microbioCoinsV1;
  assert.equal(activity.backfillActivity(maps, now), false);
  assert.equal(activity.backfillActivity(Object.values(maps), now), false, 'array form');
  assert.equal(writes.microbioCoinsV1, n, 'no write when nothing changes');
  reset();
  assert.equal(activity.backfillActivity([{}], now), false);
  assert.equal(mem.size, 0, 'fresh player: nothing written');
});

await scenario('wallet: an unreadable stored wallet is copied to microbioCoinsV1-backup before it is replaced', () => {
  const now = new Date(2026, 11, 8, 12);
  const today = [{ q1: entry({ due: now.getTime() + DAY }) }];
  for (const bad of ['{"coins":36', 'null', '[5,6]', '"x"', '7']) {
    reset();
    mem.set('microbioCoinsV1', bad);
    assert.equal(activity.backfillActivity(today, now), true, 'boot backfill writes the wallet');
    assert.equal(mem.get('microbioCoinsV1-backup'), bad, bad);
    const w = json('microbioCoinsV1');
    assert.equal(w.coins, 0); assert.equal(w['0'], undefined, 'no array fields copied in');
  }
  // the backup key already holds something: it is kept as it was
  reset();
  mem.set('microbioCoinsV1', '{"coins":3');
  mem.set('microbioCoinsV1-backup', 'earlier');
  wallet.addSaleCoins(2);
  assert.equal(mem.get('microbioCoinsV1-backup'), 'earlier');
  assert.equal(json('microbioCoinsV1').coins, 2);
  // the copy fails: the unreadable string is not overwritten
  reset();
  mem.set('microbioCoinsV1', '{"coins":3');
  failWrites = k => k === 'microbioCoinsV1-backup';
  wallet.awardCoins(1);
  failWrites = null;
  assert.equal(mem.get('microbioCoinsV1'), '{"coins":3');
  // a readable wallet (or none) never gets a backup
  reset();
  mem.set('microbioCoinsV1', JSON.stringify({ coins: 4, streak: 0, bestStreak: 0, earnedTotal: 4, spentTotal: 0 }));
  wallet.awardCoins(1);
  reset();
  wallet.awardCoins(1);
  assert.equal(mem.get('microbioCoinsV1-backup'), undefined);
  assert.equal(storage.backupUnreadable('nothing-here'), true);
});

/* ---------- rounds ---------- */
const CHAPTERS = [
  { id: 'c1', title: 'VL01 · Eins', short: 'Eins', color: '#111', topics: ['T1', 'T2', 'Leer'], questions: [
    { id: 'c1-a', type: 'single', topic: 'T1', source: 'exam' }, { id: 'c1-b', type: 'combo', topic: 'T1', source: 'slides' },
    { id: 'c1-c', type: 'open', topic: 'T2', source: 'slides' }, { id: 'c1-d', type: 'label', topic: 'T2', source: 'exam' }] },
  { id: 'c2', title: 'VL03 + VL06 · Zwei', short: 'Zwei', color: '#222', topics: ['U1'], questions: [
    { id: 'c2-a', type: 'order', topic: 'U1', source: 'slides' }, { id: 'c2-b', type: 'multi', topic: 'U1', source: 'exam' }] },
];
await scenario('rounds: filterQuestions, scopeCounts, buildQueue, chapterLabel', () => {
  srs.openProgress(NEURO);
  const ids = it => it.map(q => q.id);
  assert.deepEqual(ids(rounds.filterQuestions(CHAPTERS)), ['c1-a', 'c1-b', 'c1-c', 'c1-d', 'c2-a', 'c2-b']);
  const one = rounds.filterQuestions(CHAPTERS, { chapterSel: 'c1', topicSel: 'T2' });
  assert.deepEqual(ids(one), ['c1-c', 'c1-d']);
  assert.deepEqual({ ...one[0], id: 0, type: 0, topic: 0, source: 0 },
    { id: 0, type: 0, topic: 0, source: 0, chapter: 'c1', chapterTitle: 'VL01 · Eins', chapterShort: 'Eins', chapterColor: '#111' });
  assert.notEqual(one[0], CHAPTERS[0].questions[2], 'copies');
  assert.deepEqual(ids(rounds.filterQuestions(CHAPTERS, { topicSel: 'T2' })).length, 6, 'topic ignored when mixed');
  assert.deepEqual(ids(rounds.filterQuestions(CHAPTERS, { format: 'mc' })), ['c1-a', 'c1-b', 'c2-b']);
  assert.deepEqual(ids(rounds.filterQuestions(CHAPTERS, { format: 'mc', examOnly: true })), ['c1-a', 'c2-b']);
  assert.equal(rounds.filterQuestions(CHAPTERS, { format: 'gone' }).length, 6);
  assert.deepEqual(Object.keys(rounds.FORMAT_GROUPS), ['mc', 'open', 'label', 'order']);
  const t0 = 1_800_000_000_000;
  at(t0, () => { srs.gradeScore('c1-a', 0); srs.gradeScore('c1-b', 1); srs.gradeScore('c2-a', 1); srs.gradeScore('c2-a', 1); srs.gradeScore('c2-a', 1); });
  const all = rounds.filterQuestions(CHAPTERS);
  at(t0 + 2 * DAY, () => assert.deepEqual(rounds.scopeCounts(all), { all: 6, new: 3, weak: 2, due: 2 }));
  at(t0 + 2 * DAY, () => {
    const q = withRandom(1, () => rounds.buildQueue(all, { scope: 'all', size: 2 }));
    assert.deepEqual(ids(q).sort(), ['c1-a', 'c1-b'], 'weak+due first, then due');
    assert.deepEqual(ids(withRandom(2, () => rounds.buildQueue(all, { scope: 'new', size: 0 }))).sort(), ['c1-c', 'c1-d', 'c2-b']);
    assert.deepEqual(ids(rounds.buildQueue(all, { scope: 'due', size: 0 })).sort(), ['c1-a', 'c1-b']);
    assert.deepEqual(ids(rounds.buildQueue(all, { scope: 'weak', size: 0 })).sort(), ['c1-a', 'c1-b']);
    const a = withRandom(7, () => rounds.buildQueue(all, { scope: 'all', size: 0 }));
    const b = withRandom(7, () => rounds.buildQueue(all, { scope: 'all', size: 0 }));
    assert.deepEqual(ids(a), ids(b), 'deterministic under the same Math.random');
  });
  const arr = [1, 2, 3, 4, 5];
  assert.deepEqual(rounds.shuffle(arr).sort(), [1, 2, 3, 4, 5]); assert.deepEqual(arr, [1, 2, 3, 4, 5]);
  assert.deepEqual(rounds.chapterLabel({ title: 'VL13 · Visuelles System' }), { no: '13', name: 'Visuelles System' });
  assert.deepEqual(rounds.chapterLabel({ title: 'VL03 + VL06 · Energetik & Mitochondrien' }), { no: '3+6', name: 'Energetik & Mitochondrien' });
  assert.deepEqual(rounds.chapterLabel({ title: 'Grundlagen' }), { no: '', name: 'Grundlagen' });
  assert.deepEqual(rounds.chapterLabel({ title: 'Teil A · Zellen' }), { no: '', name: 'Zellen' });
  assert.deepEqual(rounds.chapterLabel({ title: 'VL01 · X', no: 'I', name: 'Eigen' }), { no: 'I', name: 'Eigen' });
});

await scenario('rounds: savedRoundSize reads Üben size per course, never writes', () => {
  reset();
  assert.equal(rounds.savedRoundSize(NEURO), 30, 'no prefs → 30');
  mem.set('neuroQuizPrefs', JSON.stringify({ chapterSel: 'mixed', size: 15 }));
  mem.set('nq:prefs:botanik', JSON.stringify({ size: 0 }));
  assert.equal(rounds.savedRoundSize(NEURO), 15);
  assert.equal(rounds.savedRoundSize('botanik'), 0, '0 = Alle is kept');
  assert.equal(rounds.savedRoundSize('chemie'), 30);
  for (const bad of ['{"size":7}', '{"size":null}', 'null', '[1]', '{bro', '"x"']) {
    mem.set('neuroQuizPrefs', bad);
    assert.equal(rounds.savedRoundSize(NEURO), 30, bad);
  }
  mem.set('neuroQuizPrefs', '{"size":"60"}');
  assert.equal(rounds.savedRoundSize(NEURO), 60, 'string size as practice read it');
  assert.equal(Object.keys(writes).length, 0, 'read only');
});

/* ---------- scoring ---------- */
await scenario('scoring: choice, open, label, order', () => {
  const single = { type: 'single', options: [{ t: 'a' }, { t: 'b', correct: true }, { t: 'c' }] };
  assert.equal(scoring.scoreChoice(single, new Set([1])), 1);
  assert.equal(scoring.scoreChoice(single, new Set([0])), 0);
  assert.equal(scoring.scoreChoice(single, new Set([0, 1])), 0);
  const multi = { type: 'multi', options: [{ t: 'a', correct: true }, { t: 'b', correct: true }, { t: 'c' }, { t: 'd' }] };
  assert.equal(scoring.scoreChoice(multi, new Set([0])), 0.75);
  assert.equal(scoring.scoreChoice(multi, new Set([0, 1])), 1);
  assert.equal(scoring.scoreChoice({ type: 'combo', statements: multi.options }, new Set([2])), 0.25);
  const open = { points: ['a', 'b', 'c', 'd'], need: 2 };
  assert.equal(scoring.scoreOpen(open, new Set([0])), 0.5);
  assert.equal(scoring.scoreOpen(open, new Set([0, 1, 3])), 1);
  assert.equal(scoring.scoreOpen({ points: ['a', 'b'] }, new Set([1])), 0.5);
  const grouped = { points: [{ t: 'x', g: 'G1' }, { t: 'y', g: 'G1' }, { t: 'z', g: 'G2' }] };
  assert.deepEqual(scoring.pointGroups(grouped), ['G1', 'G2']);
  assert.equal(scoring.pointGroups(open), null);
  assert.equal(scoring.scoreOpen(grouped, new Set([0, 1])), 0.5);
  assert.equal(scoring.scoreOrder(4, [0, 1, 2, 3]), 1);
  assert.equal(scoring.scoreOrder(4, [3, 2, 1, 0]), 0);
  assert.equal(scoring.scoreOrder(4, [0, 2, 1, 3]), 0.25);
  const lab = { labels: [
    { answer: 'Ranvier-Schnürring', accept: ['Node of Ranvier', 'Schnürring'] },
    { answer: 'Axon' }, { answer: 'Dendrit (Fortsatz)' }, { answer: 'Myelinscheide' }] };
  assert.equal(scoring.scoreLabel(lab, ['Ranvier-Schnürring', 'Axon', '', 'x'], 'bank'), 0.5);
  assert.equal(scoring.scoreLabel(lab, ['ranvierschnurring', 'axon', 'Fortsatz', 'Myelinschede'], 'text'), 1);
  assert.equal(scoring.scoreLabel(lab, ['ranvierschnurring', 'axon', 'Fortsatz', 'Myelinschede'], 'bank'), 0);
  assert.equal(scoring.labelOk(lab, 1, 'Dendrit', 'text'), false, "another blank's term is wrong");
});

await scenario('scoring: free text keeps its tolerance but rejects negated answers', () => {
  const l = { answer: 'Ranvier-Schnürring', accept: ['Schnürring'] };
  for (const ok of ['Ranvier-Schnürring', 'ranvier schnuerring', 'Ranviers Schnürring', 'Schnurring', 'Ranvier-Schnürrung'])
    assert.equal(scoring.matchesLabel(l, ok), true, ok);
  const m = { answer: 'myelinisiert', accept: ['Oligodendrozyt'] };
  for (const bad of ['unmyelinisiert', 'nicht myelinisiert', 'nicht-myelinisiert', 'kein Oligodendrozyt', 'Nicht Oligodendrozyt', 'ohne Oligodendrozyt'])
    assert.equal(scoring.matchesLabel(m, bad), false, bad);
  assert.equal(scoring.matchesLabel({ answer: 'Unterkiefer-Muskel' }, 'ununterkiefermuskel'), false);
  assert.equal(scoring.matchesLabel({ answer: 'unmyelinisiertes Axon' }, 'unmyelinisiertes Axon'), true, 'a negated term as the answer itself');
  assert.equal(scoring.matchesLabel({ answer: 'Nicht-NMDA-Rezeptor' }, 'Nicht-NMDA-Rezeptoren'), true);
  assert.equal(scoring.matchesLabel({ answer: 'D1-Rezeptor' }, 'D2-Rezeptor'), false, 'numbers never fuzzy');
  assert.equal(scoring.matchesLabel({ answer: 'Ax' }, ''), false);
});

/* ---------- stats ---------- */
await scenario('stats: distribution, accuracy, topic stops and the current stop', () => {
  srs.openProgress(NEURO);
  const qs = CHAPTERS[0].questions;
  assert.deepEqual(stats.distribution(qs), { new: 4, weak: 0, learning: 0, mastered: 0 });
  assert.deepEqual(stats.accuracy(qs), { acc: 0, answered: 0, scoreSum: 0 });
  assert.deepEqual(stats.topicStops(CHAPTERS[0]).map(s => [s.topic, s.status]), [['T1', 'new'], ['T2', 'new']]);
  assert.equal(stats.currentStop(CHAPTERS).topic, 'T1', 'no progress → first stop');
  const t0 = 1_800_000_000_000;
  at(t0, () => { srs.gradeScore('c1-c', 0.5); srs.gradeScore('c1-c', 0.25); });
  assert.deepEqual(stats.accuracy(qs), { acc: 38, answered: 2, scoreSum: 0.75 });
  const st = stats.topicStops(CHAPTERS[0]);
  assert.equal(st[1].status, 'started'); assert.equal(st[1].seen, 1); assert.equal(st[1].total, 2);
  assert.equal(st[1].chapterId, 'c1'); assert.deepEqual(st[1].questions.map(q => q.id), ['c1-c', 'c1-d']);
  assert.equal(stats.currentStop(CHAPTERS).topic, 'T2');
  at(t0 + 1, () => srs.gradeScore('c1-d', 0));
  assert.equal(stats.topicStops(CHAPTERS[0])[1].status, 'done');
  // master U1 (latest) → the next unmastered stop after it, wrapping to T1
  at(t0 + 5, () => { for (let i = 0; i < 4; i++) { srs.gradeScore('c2-a', 1); srs.gradeScore('c2-b', 1); } });
  assert.equal(stats.topicStops(CHAPTERS[1])[0].status, 'mastered');
  assert.equal(stats.currentStop(CHAPTERS).topic, 'T1');
  at(t0 + 9, () => { for (let i = 0; i < 4; i++) for (const q of qs) srs.gradeScore(q.id, 1); });
  at(t0 + 10, () => srs.gradeScore('c1-d', 1));
  assert.equal(stats.currentStop(CHAPTERS).topic, 'T2', 'all mastered → the latest stop');
  assert.equal(stats.currentStop([]), null);
});

const failed = results.filter(r => !r).length;
console.log(`\n${results.length - failed}/${results.length} scenarios passed`);
process.exit(failed ? 1 : 0);
