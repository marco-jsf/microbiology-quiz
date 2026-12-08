// Question types: one module per kind of interaction. prepare() runs once per
// round and turns a content question into an item the modules can show.
//   single · multi   → choice.js (combo is asked as a lettered multi)
//   open             → open.js
//   label            → label.js
//   order            → order.js
import { shuffle } from '../../core/rounds.js';
import * as choice from './choice.js';
import * as open from './open.js';
import * as label from './label.js';
import * as order from './order.js';

const TYPES = { choice, open, label, order };

// A copy of the question; the original stays untouched. Idempotent: a prepared
// item (e.g. from summary.wrong) can be prepared again.
export function prepare(question) {
  const it = { ...question };
  // Aussagenkombinationen („nur A und C“) werden nicht als Kombination gewählt,
  // sondern jede Aussage wird einzeln angekreuzt (= multi, Teilpunkte pro Aussage).
  // Die Buchstaben bleiben, weil Erklärungen sich darauf beziehen („Aussage C …“).
  if (question.type === 'combo') {
    it.type = 'multi';
    it.options = question.statements;
    it.lettered = true;
  }
  if (it.type === 'label') {
    it.bankItems = shuffle([...new Set([...it.labels.map(l => l.answer), ...(it.bank || [])])]);
    it.answerCount = {};
    for (const l of it.labels) it.answerCount[l.answer] = (it.answerCount[l.answer] || 0) + 1;
  }
  if (it.type === 'order') {
    let s = shuffle(it.items.map((t, i) => i));
    if (s.length > 1 && s.every((v, i) => v === i)) s = s.reverse();
    it.shuffled = s;
  }
  return it;
}

export function typeFor(item) {
  if (item.type === 'open') return TYPES.open;
  if (item.type === 'label') return TYPES.label;
  if (item.type === 'order') return TYPES.order;
  return TYPES.choice;
}
