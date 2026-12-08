// Tests for the label question type (js/quiz/types/label.js) without a browser:
// state, word bank rules (duplicates, move, tap-to-clear), Freitext, scoring,
// mode persistence and pin geometry of every label question in every course.
//
// Run from the project root:   node tools/test-label.mjs

import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const mem = new Map();
globalThis.localStorage = {
  get length() { return mem.size; },
  key: i => [...mem.keys()][i] ?? null,
  getItem: k => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => { mem.set(k, String(v)); },
  removeItem: k => { mem.delete(k); },
};
globalThis.window = new EventTarget();
globalThis.document = { activeElement: null };

const T = await import('../js/quiz/types/label.js');

/* ---------- helpers: fake click targets (closest() over a tiny ancestor chain) ---------- */
function target(cls, data = {}, ancestors = []) {
  const node = { classList: { contains: c => c === cls }, dataset: data, matches: s => s === cls, parent: null };
  const chain = [node, ...ancestors];
  node.closest = sel => {
    for (const n of chain) {
      if (sel === '.lab' && n.isLab) return n;
      if (sel === '.lab-mode [data-mode]' && n.dataset && n.dataset.mode && n.inMode) return n;
      if (sel === '.lab-step' && n.cls === 'lab-step') return n;
      if (sel === '.chipb' && n.cls === 'chipb') return n;
      if (sel === '[data-b]' && n.dataset && n.dataset.b !== undefined) return n;
    }
    return null;
  };
  node.cls = cls;
  return node;
}
const lab = { isLab: true, contains: () => true, querySelector: () => null, querySelectorAll: () => [], classList: { contains: c => c === 'lab', toggle() { } }, style: { setProperty() { } }, dataset: {}, addEventListener() { } };
const pin = i => target('lab-pin', { b: String(i) }, [lab]);
const chipFor = (item, st, term) => target('chipb', { k: String((item.bankItems || st.bank).indexOf(term)) }, [lab]);
const modeBtn = m => Object.assign(target('mt', { mode: m }, [lab]), { inMode: true });
const step = d => target('lab-step', { step: String(d) }, [lab]);

/* ---------- all label questions ---------- */
const reg = JSON.parse(readFileSync('data/courses.json', 'utf8'));
// the catalogue may have no figure-labelling questions at all: the type is tested with fixtures as well
const items = JSON.parse(readFileSync('tools/fixtures/label-questions.json', 'utf8')).questions.map(q => ({ ...q }));
for (const c of reg) for (const f of c.chapters) {
  const p = `data/${c.id}/${f}`;
  if (!existsSync(p)) continue;
  for (const q of JSON.parse(readFileSync(p, 'utf8')).questions) if (q.type === 'label') items.push({ ...q });
}

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('ok', name); };

test('state: bank of unique terms plus distractors, mode from storage', () => {
  mem.clear();
  for (const item of items) {
    const st = T.createState(item);
    assert.equal(st.mode, 'bank');
    assert.equal(st.active, 0);
    assert.deepEqual(st.fills, item.labels.map(() => ''));
    const want = new Set([...item.labels.map(l => l.answer), ...(item.bank || [])]);
    assert.equal(st.bank.length, want.size);
    assert.deepEqual(new Set(st.bank), want);
  }
  mem.set('neuroLabelMode', 'text');
  assert.equal(T.createState(items[0]).mode, 'text');
  mem.set('neuroLabelMode', 'garbage');
  assert.equal(T.createState(items[0]).mode, 'bank');
  const pre = { ...items[0], bankItems: ['x', 'y'] };
  assert.equal(T.createState(pre).bank, undefined, 'a prepared bank is used as is');
});

test('every question scores 1 in both modes with the correct terms', () => {
  for (const item of items) {
    for (const mode of ['bank', 'text']) {
      mem.set('neuroLabelMode', mode);
      const st = T.createState(item);
      item.labels.forEach((l, i) => {
        if (mode === 'bank') { T.onClick(item, st, pin(i)); T.onClick(item, st, chipFor(item, st, l.answer)); }
        else T.onInput(item, st, Object.assign(target('linput', { b: String(i) }), { value: l.answer }));
      });
      assert.ok(T.canAct(item, st));
      assert.equal(T.score(item, st), 1, `${item.id} ${mode}`);
      assert.equal(T.verdict(item, st, 1), null);
    }
  }
  mem.delete('neuroLabelMode');
});

test('bank: chip fills the active field and moves on; tapping the filled active field clears it', () => {
  const item = items.find(q => q.labels.length >= 4);
  const st = T.createState(item);
  const a = item.labels.map(l => l.answer);
  assert.equal(T.onClick(item, st, chipFor(item, st, a[0])), true);
  assert.equal(st.fills[0], a[0]);
  assert.equal(st.active, 1);
  const last = a.length - 1;
  T.onClick(item, st, pin(last));
  T.onClick(item, st, chipFor(item, st, a[last]));
  assert.equal(st.active, 1, 'no empty field after the last → first empty');
  T.onClick(item, st, pin(0));
  assert.equal(st.fills[0], a[0], 'first tap only selects');
  T.onClick(item, st, pin(0));
  assert.equal(st.fills[0], '', 'second tap clears');
  // a used term moves instead of being duplicated
  T.onClick(item, st, pin(2));
  T.onClick(item, st, chipFor(item, st, a[last]));
  assert.equal(st.fills[2], a[last]);
  assert.equal(st.fills[last], '');
  assert.equal(T.actionLabel(item, st), `Prüfen · 1/${item.labels.length}`);
});

test('bank: duplicate answers can be used as often as they occur', () => {
  const item = items.find(q => new Set(q.labels.map(l => l.answer)).size < q.labels.length);
  assert.ok(item, 'a question with duplicate answers exists');
  const st = T.createState(item);
  const dup = item.labels.map(l => l.answer).find((t, i, arr) => arr.indexOf(t) !== i);
  const idx = item.labels.map((l, i) => l.answer === dup ? i : -1).filter(i => i >= 0);
  for (const i of idx) { T.onClick(item, st, pin(i)); T.onClick(item, st, chipFor(item, st, dup)); }
  for (const i of idx) assert.equal(st.fills[i], dup);
  // one more use moves the first one
  const other = item.labels.findIndex((l, i) => !idx.includes(i));
  T.onClick(item, st, pin(other));
  T.onClick(item, st, chipFor(item, st, dup));
  assert.equal(st.fills[other], dup);
  assert.equal(st.fills.filter(f => f === dup).length, idx.length);
});

test('mode switch rerenders, keeps fills, persists; locked after grading', () => {
  mem.clear();
  const item = items[0];
  const st = T.createState(item);
  T.onClick(item, st, chipFor(item, st, item.labels[0].answer));
  assert.equal(T.onClick(item, st, modeBtn('text')), 'rerender');
  assert.equal(st.mode, 'text');
  assert.equal(mem.get('neuroLabelMode'), 'text');
  assert.equal(st.fills[0], item.labels[0].answer);
  assert.equal(T.onClick(item, st, modeBtn('text')), false);
  st.revealed = true;
  assert.equal(T.onClick(item, st, modeBtn('bank')), false);
  assert.equal(st.mode, 'text');
  // after grading a tap only changes which field is shown
  const before = [...st.fills];
  assert.equal(T.onClick(item, st, pin(1)), true);
  assert.equal(st.active, 1);
  assert.equal(T.onClick(item, st, chipFor(item, st, item.labels[1].answer)), false);
  assert.deepEqual(st.fills, before);
  mem.clear();
});

test('text: tolerant typing, wrong terms, Enter chain, prev/next wrap', () => {
  mem.set('neuroLabelMode', 'text');
  const plain = l => l.answer.replace(/\s*\(.*\)\s*/, '');
  const item = items.find(q => q.labels.some(l => plain(l).length >= 8) && q.labels.length >= 3);
  const st = T.createState(item);
  const i = item.labels.findIndex(l => plain(l).length >= 8);
  const typo = plain(item.labels[i]).slice(0, -1);
  T.onInput(item, st, Object.assign(target('linput', { b: String(i) }), { value: typo }));
  assert.equal(st.active, i);
  assert.ok(T.score(item, st) > 0, `typo "${typo}" accepted`);
  assert.equal(T.canAct(item, st), true);
  const fresh = T.createState(item);
  assert.equal(T.canAct(item, fresh), false);
  T.onInput(item, fresh, Object.assign(target('linput', { b: '0' }), { value: '   ' }));
  assert.equal(T.canAct(item, fresh), false, 'whitespace only');
  // Enter: next field, false on the last one (the lesson checks)
  const inp = k => Object.assign(target('linput', { b: String(k) }, [lab]), { closest: sel => sel === '.lab' ? lab : null });
  assert.equal(T.onEnter(item, fresh, inp(0)), true);
  assert.equal(fresh.active, 1);
  assert.equal(T.onEnter(item, fresh, inp(item.labels.length - 1)), false);
  fresh.revealed = true;
  assert.equal(T.onEnter(item, fresh, inp(0)), false);
  fresh.revealed = false;
  fresh.active = 0;
  T.onClick(item, fresh, step(-1));
  assert.equal(fresh.active, item.labels.length - 1);
  T.onClick(item, fresh, step(1));
  assert.equal(fresh.active, 0);
  // verdict names the count when not everything is right
  const v = T.verdict(item, st, T.score(item, st));
  assert.match(v.detail, new RegExp(`^1 von ${item.labels.length} Feldern richtig$`));
  mem.clear();
});

test('pins: every figure keeps pins apart at the width it asks for', () => {
  const worst = [];
  for (const item of items) {
    const { pins, minWidth } = T.pinLayout(item);
    assert.ok(minWidth <= T.PIN_MAX_W);
    const W = Math.max(minWidth, 1), H = W * item.ih / item.iw;
    let min = Infinity;
    for (let i = 0; i < pins.length; i++) for (let j = i + 1; j < pins.length; j++)
      min = Math.min(min, Math.hypot((pins[i][0] - pins[j][0]) * W / 100, (pins[i][1] - pins[j][1]) * H / 100));
    assert.ok(min >= T.PIN_GAP - 0.5, `${item.id}: ${min.toFixed(1)}px at ${W}px`);
    for (const [x, y] of pins) assert.ok(Number.isFinite(x) && Number.isFinite(y));
    if (T.pinWidth(item) > T.PIN_MAX_W) worst.push(item.id);
  }
  console.log('   pins nudged apart in', worst.length ? worst.join(', ') : 'no figure');
});

test('html: both layouts in one markup, mode toggle, no ids', () => {
  for (const mode of ['bank', 'text']) {
    mem.set('neuroLabelMode', mode);
    const item = items[0];
    const st = T.createState(item);
    const h = T.html(item, st);
    const count = re => (h.match(re) || []).length;
    assert.equal(count(/class="lab-pin"/g), item.labels.length);
    assert.equal(count(/class="lab-box"/g), item.labels.length);
    assert.equal(count(/class="lrow"/g), item.labels.length);
    assert.equal(count(/class="linput"/g), mode === 'text' ? item.labels.length : 0);
    assert.equal(count(/class="chipb"/g), mode === 'bank' ? st.bank.length : 0);
    assert.match(h, /data-mode="bank" aria-pressed="(true|false)"/);
    assert.doesNotMatch(h, /\sid="/);
  }
  mem.clear();
});

console.log(`\n${passed} label tests passed (${items.length} questions)`);
