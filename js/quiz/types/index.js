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

// Answers that refer to the others ("Alle diese", "Keine der genannten") stay last.
const REFERS_TO_OTHERS = /^(alle|keine|beide)\b.{0,25}\b(diese[nrs]?|genannten?|obigen?|antworten|aussagen)\W*$/i;
// "498 nm", "1,5 ms": a number with an optional unit.
const NUMBER = /^\s*([−-]?\d+(?:[.,]\d+)?)\s*([^\s\d]*)\s*$/;
const plain = o => o.t.replace(/<[^>]*>/g, '').trim();

// The content files mostly list the right answer first; every round gets a new
// order so the position gives nothing away. Numbers with one shared unit are
// put in ascending order instead (their order then says nothing either).
function shuffleOptions(options) {
  const nums = options.map(o => plain(o).match(NUMBER));
  if (options.length > 1 && nums.every(m => m && m[2] === nums[0][2])) {
    const val = m => parseFloat(m[1].replace(',', '.').replace('−', '-'));
    return options.map((o, i) => [o, val(nums[i])]).sort((a, b) => a[1] - b[1]).map(p => p[0]);
  }
  const last = options.filter(o => REFERS_TO_OTHERS.test(plain(o)));
  return [...shuffle(options.filter(o => !last.includes(o))), ...last];
}

// A copy of the question; the original stays untouched. Idempotent: a prepared
// item (e.g. from summary.wrong) can be prepared again.
export function prepare(question) {
  const it = { ...question };
  // Aussagenkombinationen („nur A und C“) werden nicht als Kombination gewählt,
  // sondern jede Aussage wird einzeln angekreuzt (= multi, Teilpunkte pro Aussage).
  // Jede Aussage behält ihren Buchstaben, weil Erklärungen sich darauf beziehen
  // („Aussage C …“); choice.js zeigt ihn erst nach dem Prüfen.
  if (question.type === 'combo') {
    it.type = 'multi';
    it.options = question.statements.map((s, i) => ({ ...s, letter: choice.LETTERS[i] }));
    it.lettered = true;
  }
  if (it.type === 'single' || it.type === 'multi') it.options = shuffleOptions(it.options);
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
