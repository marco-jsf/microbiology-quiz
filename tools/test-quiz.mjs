// Tests for a round of questions (js/quiz/session.js) and the question types'
// preparation and scoring (js/quiz/types/*).
//
// Run from the project root:   node tools/test-quiz.mjs
//
// No test framework and no browser: localStorage is a Map-backed mock with
// length/key() that exists BEFORE the modules are imported (core/wallet.js and
// garden/store.js read it at import time), and `window` is a bare EventTarget.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/* ---------- localStorage + window mock ---------- */
const mem = new Map();
const writes = {};
globalThis.localStorage = {
  get length() { return mem.size; },
  key: i => [...mem.keys()][i] ?? null,
  getItem: k => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)); writes[k] = (writes[k] || 0) + 1; },
  removeItem: k => { mem.delete(k); },
};
globalThis.window = new EventTarget();

const srs = await import('../js/core/srs.js');
const activity = await import('../js/core/activity.js');
const session = await import('../js/quiz/session.js');
const types = await import('../js/quiz/types/index.js');
const choice = await import('../js/quiz/types/choice.js');
const open = await import('../js/quiz/types/open.js');
const order = await import('../js/quiz/types/order.js');

const NEURO = 'neurobiologie';
const W = 'microbioCoinsV1', G = 'microbioBirdsV1', S = 'neuroQuizV1';
const json = k => JSON.parse(mem.get(k));
function reset() {
  mem.clear();
  for (const k of Object.keys(writes)) delete writes[k];
  mem.set(W, JSON.stringify({ coins: 100, streak: 0, bestStreak: 0, earnedTotal: 0, spentTotal: 0 }));
  srs.openProgress(NEURO);
}
function gardenWithEggs(eggs) {
  mem.set(G, JSON.stringify({ owned: { taube: 1 }, birds: [{ uid: 'b1', species: 'taube', variant: null, name: '', from: 'start', at: 1 }],
    eggs, nextUid: 10, discovered: { taube: 1 } }));
}

/* ---------- sample questions ---------- */
const single = { id: 'q-single', type: 'single', stem: 'S?', options: [{ t: 'a' }, { t: 'b', correct: true }, { t: 'c' }] };
const multi = { id: 'q-multi', type: 'multi', stem: 'M?', options: [{ t: 'a', correct: true }, { t: 'b' }, { t: 'c', correct: true }, { t: 'd' }] };
const combo = { id: 'q-combo', type: 'combo', stem: 'Welche Aussagen treffen zu?', statements: [{ t: 'A', correct: true }, { t: 'B' }], combos: ['nur A'] };
const openQ = { id: 'q-open', type: 'open', stem: 'O?', points: ['x', 'y', 'z'], need: 2 };
const grouped = { id: 'q-grp', type: 'open', stem: 'G?', points: [{ t: 'p1', g: 'P' }, { t: 'w1', g: 'W' }, { t: 'w2', g: 'W' }, { t: 'p2', g: 'P' }] };
const orderQ = { id: 'q-order', type: 'order', stem: 'R?', items: ['0', '1', '2', '3', '4'] };
const labelQ = { id: 'q-label', type: 'label', stem: 'L?', image: 'x.webp', iw: 100, ih: 50,
  labels: [{ answer: 'Axon', x: 1, y: 1, w: 5, h: 5 }, { answer: 'Axon', x: 9, y: 9, w: 5, h: 5 }, { answer: 'Soma', x: 20, y: 20, w: 5, h: 5 }], bank: ['Dendrit'] };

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
    console.log(`FAIL  ${name}\n      ${String(e.stack || e).split('\n').slice(0, 6).join('\n      ')}`);
  }
}

/* ---------- prepare ---------- */
await scenario('prepare: combo → lettered multi, label bank and counts, order shuffle; never mutates; idempotent', () => {
  const frozen = JSON.stringify([combo, labelQ, orderQ]);
  const c = types.prepare(combo);
  assert.equal(c.type, 'multi'); assert.equal(c.lettered, true); assert.equal(c.options, combo.statements);
  assert.equal(types.typeFor(c), choice);
  assert.equal(types.prepare(c).type, 'multi', 'a prepared combo stays a lettered multi');
  assert.equal(types.prepare(c).lettered, true);
  const l = types.prepare(labelQ);
  assert.deepEqual([...l.bankItems].sort(), ['Axon', 'Dendrit', 'Soma']);
  assert.deepEqual(l.answerCount, { Axon: 2, Soma: 1 });
  for (let k = 0; k < 50; k++) {
    const o = types.prepare(orderQ);
    assert.deepEqual([...o.shuffled].sort(), [0, 1, 2, 3, 4]);
    assert.ok(o.shuffled.some((v, i) => v !== i), 'never already sorted');
  }
  assert.equal(JSON.stringify([combo, labelQ, orderQ]), frozen, 'inputs untouched');
  assert.equal(types.typeFor(types.prepare(openQ)), open);
  assert.equal(types.typeFor(types.prepare(orderQ)), order);
  assert.equal(types.typeFor(types.prepare(single)), choice);
});

/* ---------- type scoring (state → score) ---------- */
await scenario('types: scores as before; open grouped digits follow the shown order; order verdict counts neighbours', () => {
  const s = types.prepare(single), st = choice.createState(s);
  assert.equal(choice.canAct(s, st), false);
  choice.onDigit(s, st, 1); choice.onDigit(s, st, 2);
  assert.deepEqual([...st.selected], [1]); assert.equal(choice.score(s, st), 1);
  choice.onDigit(s, st, 3); assert.equal(choice.score(s, st), 0);
  assert.equal(choice.onDigit(s, st, 9), false, 'no option 9');
  assert.match(choice.verdict(s, st, 0).detail, /Richtig ist: b/);
  const m = types.prepare(multi), sm = choice.createState(m);
  choice.onDigit(m, sm, 1); assert.equal(choice.score(m, sm), 0.75);
  assert.equal(choice.hint(m, sm), 'Mehrere Antworten möglich.');
  const c = types.prepare(combo), sc = choice.createState(c);
  assert.equal(choice.hint(c, sc), '', 'stem says it already');
  choice.onDigit(c, sc, 2); assert.equal(choice.score(c, sc), 0);
  assert.match(choice.verdict(c, sc, 0).detail, /Zutreffend ist: A/);

  const o = types.prepare(openQ), so = open.createState(o);
  assert.equal(open.actionLabel(o, so), 'Lösung zeigen');
  assert.equal(open.onDigit(o, so, 1), false, 'no ticking before the solution');
  assert.equal(open.preSubmit(o, so), true);
  assert.equal(open.preSubmit(o, so), false, 'second press grades');
  assert.equal(open.actionLabel(o, so), 'Auswerten');
  assert.equal(open.score(o, so), 0);
  open.onDigit(o, so, 1); assert.equal(open.score(o, so), 0.5);
  open.onDigit(o, so, 3); open.onDigit(o, so, 2); assert.equal(open.score(o, so), 1, 'min(ticked, need)');

  const g = types.prepare(grouped), sg = open.createState(g);
  open.preSubmit(g, sg);
  // shown: P → p1 (0), p2 (3); W → w1 (1), w2 (2). Key 2 is p2 = data index 3.
  open.onDigit(g, sg, 2);
  assert.deepEqual([...sg.checked], [3]);
  assert.equal(open.score(g, sg), 0.5);
  open.onDigit(g, sg, 4); assert.deepEqual([...sg.checked].sort(), [2, 3]); assert.equal(open.score(g, sg), 1);
  assert.equal(open.hint(g, sg), 'Je ein Punkt aus: P · W.');

  const r = types.prepare(orderQ), sr = order.createState(r);
  for (const v of [1, 2, 3, 4, 0]) sr.seq.push(v);
  assert.equal(order.canAct(r, sr), true);
  assert.equal(order.score(r, sr), 0.6);
  assert.equal(order.verdict(r, sr, 0.6).detail, 'Richtige Nachbarn: 3 von 4');
  sr.seq = [0, 1, 2, 3, 4]; assert.equal(order.score(r, sr), 1); assert.equal(order.verdict(r, sr, 1), null);
  const sr2 = order.createState(r);
  assert.equal(order.onDigit(r, sr2, 1), true); assert.equal(sr2.seq[0], r.shuffled[0]);
  assert.equal(order.onDigit(r, sr2, 5), false, 'only 4 left');
  sr2.revealed = true; assert.equal(order.onDigit(r, sr2, 1), false, 'nothing changes after grading');
});

/* ---------- session ---------- */
await scenario('gradeCurrent: writes SRS, coins, activity and egg warmth exactly once per question', () => {
  gardenWithEggs([{ uid: 'e1', tier: 'normal', warmth: 3, need: 10, at: 1 }]);
  const s = session.createSession({ title: 'T', items: [single, multi], courseId: NEURO });
  assert.equal(s.queue.length, 2); assert.equal(s.idx, 0); assert.equal(s.answered, false);
  const res = session.gradeCurrent(s, 1);
  assert.equal(res.score, 1);
  assert.deepEqual(res.reward, { base: 5, streakBonus: 0, milestone: 3, total: 8, streak: 1 });
  assert.equal(res.activity.today, 1); assert.equal(res.activity.dayStreak, 1);
  assert.deepEqual(res.hatchReady, []);
  assert.equal(json(S)['q-single'].seen, 1);
  assert.equal(json(W).coins, 108);
  assert.equal(json(G).eggs[0].warmth, 4);
  const counts = { ...writes };
  assert.equal(session.gradeCurrent(s, 1), null, 'second grade ignored');
  assert.equal(session.gradeCurrent(s, 0), null);
  assert.deepEqual(writes, counts, 'nothing written by the repeats');
  assert.equal(json(S)['q-single'].seen, 1);
  assert.equal(s.results.length, 1); assert.equal(s.coins, 8);
  assert.equal(session.advance(s), true);
  assert.equal(s.answered, false);
  const r2 = session.gradeCurrent(s, 0.5);
  assert.equal(r2.reward.total, 3); assert.equal(r2.reward.streak, 0);
  assert.equal(json(G).eggs[0].warmth, 4.5);
  assert.equal(session.advance(s), false, 'round over');
  assert.equal(session.currentItem(s), null);
  assert.equal(session.gradeCurrent(s, 1), null, 'no question → nothing graded');
});

await scenario('gradeCurrent: label counts double; score is clamped; streak run and bestRun', () => {
  const s = session.createSession({ title: 'T', items: [labelQ, single, single, multi], courseId: NEURO });
  assert.equal(session.gradeCurrent(s, 1).reward.base, 10, 'label weight 2');
  session.advance(s); session.gradeCurrent(s, 7);
  assert.equal(s.results[1].score, 1, 'clamped to 1');
  session.advance(s); session.gradeCurrent(s, 0);
  session.advance(s); session.gradeCurrent(s, 1);
  assert.equal(s.bestRun, 2);
  assert.equal(json(W).bestStreak, 2);
});

await scenario('wrong-course guard: another course open → nothing graded or written', () => {
  const s = session.createSession({ title: 'T', items: [single], courseId: 'mikro' });
  const before = { ...writes };
  assert.equal(session.gradeCurrent(s, 1), null);
  assert.deepEqual(writes, before);
  assert.equal(s.answered, true, 'and it cannot be graded later either');
  srs.openProgress('mikro');
  assert.equal(session.gradeCurrent(s, 1), null);
  assert.equal(session.summarize(s).seen, 0);
  srs.openProgress(NEURO);
  const s2 = session.createSession({ title: 'T', items: [single], courseId: NEURO });
  srs.openProgress('mikro');
  assert.equal(session.gradeCurrent(s2, 1), null, 'course switched after the round started');
  assert.equal(mem.get(S), undefined);
  srs.openProgress(NEURO);
});

await scenario('skip: advance without grading writes nothing and keeps the answer streak', () => {
  mem.set(W, JSON.stringify({ coins: 5, streak: 4, bestStreak: 4, earnedTotal: 0, spentTotal: 0 }));
  const s = session.createSession({ title: 'T', items: [single, multi, openQ], courseId: NEURO });
  const before = { ...writes };
  assert.equal(session.advance(s), true);
  assert.equal(session.advance(s), true);
  assert.deepEqual(writes, before);
  assert.equal(json(W).streak, 4);
  assert.equal(session.currentItem(s).id, 'q-open');
  assert.equal(session.advance(s), false);
  const sum = session.summarize(s);
  assert.equal(sum.seen, 0); assert.equal(sum.total, 3); assert.equal(sum.acc, 0); assert.deepEqual(sum.wrong, []);
});

await scenario('summarize: accuracy, coins, wrong items as given (retry prepares them afresh)', () => {
  const s = session.createSession({ title: 'Runde', items: [combo, single, orderQ], courseId: NEURO });
  session.gradeCurrent(s, 0.5); session.advance(s);
  session.gradeCurrent(s, 1); session.advance(s);
  session.advance(s);                                       // skipped
  const sum = session.summarize(s);
  assert.equal(sum.title, 'Runde');
  assert.equal(sum.seen, 2); assert.equal(sum.total, 3);
  assert.equal(sum.acc, 0.75);
  assert.equal(sum.coins, s.coins);
  assert.equal(sum.bestRun, 1);
  assert.deepEqual(sum.wrong.map(q => q.id), ['q-combo']);
  assert.equal(sum.wrong[0], combo, 'the original question, not the prepared copy');
  const again = session.createSession({ title: sum.title, items: sum.wrong, courseId: NEURO });
  assert.equal(again.queue[0].type, 'multi'); assert.equal(again.queue[0].lettered, true);
});

await scenario('eggs: the answer that makes an egg ready reports it; wrong answers warm nothing', () => {
  gardenWithEggs([{ uid: 'e1', tier: 'normal', warmth: 9.5, need: 10, at: 1 }, { uid: 'e2', tier: 'rare', warmth: 0, need: 20, at: 2 }]);
  const s = session.createSession({ title: 'T', items: [single, multi, openQ], courseId: NEURO });
  assert.deepEqual(session.gradeCurrent(s, 0).hatchReady, []);
  assert.equal(json(G).eggs[0].warmth, 9.5);
  session.advance(s);
  const r = session.gradeCurrent(s, 0.5);
  assert.deepEqual(r.hatchReady.map(e => e.uid), ['e1']);
  session.advance(s);
  assert.deepEqual(session.gradeCurrent(s, 1).hatchReady, [], 'already ready');
  assert.equal(json(G).eggs[1].warmth, 1.5);
});

await scenario('activity: each graded answer counts toward the day; goalReached once the daily goal is hit', () => {
  const items = Array.from({ length: activity.DAILY_GOAL + 2 }, (_, i) => ({ ...single, id: 'g' + i }));
  const s = session.createSession({ title: 'T', items, courseId: NEURO });
  let reached = 0;
  for (let i = 0; i < items.length; i++) {
    const r = session.gradeCurrent(s, i % 2);
    if (r.activity.goalJustReached) reached++;
    if (i === activity.DAILY_GOAL - 2) assert.equal(s.goalReached, false);
    session.advance(s);
  }
  assert.equal(reached, 1);
  assert.equal(s.goalReached, true);
  assert.equal(session.summarize(s).goalReached, true);
  assert.equal(activity.todayCount(), items.length);
  assert.equal(json(W).dayStreak.count, 1);
});

await scenario('content: every question of every course prepares and scores 0 and 1 without errors', () => {
  const courses = JSON.parse(readFileSync(new URL('../data/courses.json', import.meta.url)));
  let n = 0;
  for (const c of courses) for (const f of c.chapters) {
    const ch = JSON.parse(readFileSync(new URL(`../data/${c.id}/${f}`, import.meta.url)));
    for (const q of ch.questions) {
      const it = types.prepare(q), t = types.typeFor(it);
      n++;
      if (q.type === 'label') { assert.ok(it.bankItems.length >= 1); continue; }
      const st = t.createState(it);
      if (t === choice) {
        it.options.forEach((o, i) => { if (o.correct) st.selected.add(i); });
        assert.equal(t.score(it, st), 1, q.id);
        assert.ok(typeof t.hint(it, st) === 'string');
      } else if (t === open) {
        t.preSubmit(it, st);
        it.points.forEach((p, i) => st.checked.add(i));
        assert.equal(t.score(it, st), 1, q.id);
        st.checked.clear(); assert.equal(t.score(it, st), 0, q.id);
      } else if (t === order) {
        st.seq = it.items.map((x, i) => i);
        assert.equal(t.score(it, st), 1, q.id);
        st.seq = [...it.shuffled];
        assert.ok(t.score(it, st) < 1, q.id);
      }
    }
  }
  assert.ok(n > 0, 'the courses have questions');
});

const failed = results.filter(r => !r).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed ? 1 : 0);
