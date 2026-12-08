// Order questions: tap the items in the right sequence; tapping a placed item
// takes it back. Points go to right neighbours and right ends (scoreOrder), so
// after checking the marks show exactly that: links between right neighbours,
// items that are part of one, plus the correct sequence.
import { scoreOrder } from '../../core/scoring.js';
import { icon } from '../../ui/icons.js';

export function createState(item) { return { seq: [] }; }

export function hint(item, state) {
  return state.revealed ? '' : 'Der Reihe nach antippen – nochmal antippen nimmt es zurück.';
}

export function html(item, state) {
  return `<div class="ord">
      <ol class="ord-slots" data-list="slots" aria-label="Deine Reihenfolge"></ol>
      <div class="ord-bank" data-list="bank" role="group" aria-label="Elemente"></div>
      <div class="ord-right" hidden></div>
    </div>`;
}

// right neighbours: pair k means seq[k] → seq[k+1] is correct
function links(item, seq) {
  return seq.slice(0, -1).map((v, k) => seq[k + 1] === v + 1);
}
function itemOk(item, seq, k) {
  const n = item.items.length, l = links(item, seq);
  return !!(l[k - 1] || l[k] || (k === 0 && seq[0] === 0) || (k === n - 1 && seq[n - 1] === n - 1));
}

export function sync(item, state, root) {
  const n = item.items.length, seq = state.seq;
  const slots = root.querySelector('.ord-slots');
  const bank = root.querySelector('.ord-bank');
  if (!slots || !bank) return;
  if (state.revealed) {
    const l = links(item, seq);
    slots.innerHTML = seq.map((v, k) => {
      const ok = itemOk(item, seq, k);
      return `<li class="ord-slot is-done ${ok ? 'is-right' : 'is-wrong'}${l[k] ? ' link-right' : ''}">
        <span class="ord-n" aria-hidden="true">${k + 1}</span>
        <span class="ord-item">${item.items[v]}<span class="sr-only"> – ${ok ? 'richtig' : 'falsch'} platziert</span></span>
        <span class="ord-mark" aria-hidden="true">${icon(ok ? 'check' : 'cross', 20)}</span></li>`;
    }).join('');
    bank.hidden = true;
    const right = root.querySelector('.ord-right');
    right.hidden = false;
    right.innerHTML = `<h2 class="ord-right-h">Richtige Reihenfolge</h2>
      <ol class="ord-list">${item.items.map((t, i) => `<li><span class="ord-n" aria-hidden="true">${i + 1}</span><span>${t}</span></li>`).join('')}</ol>`;
    return;
  }
  let s = '';
  for (let k = 0; k < n; k++) {
    const v = seq[k];
    s += v === undefined
      ? `<li class="ord-slot is-empty"><span class="ord-n" aria-hidden="true">${k + 1}</span><span class="ord-gap"><span class="sr-only">Platz ${k + 1} ist leer</span></span></li>`
      : `<li class="ord-slot is-filled"><span class="ord-n" aria-hidden="true">${k + 1}</span>
          <button class="ord-item" type="button" data-r="${v}"><span class="sr-only">Platz ${k + 1}: </span>${item.items[v]}<span class="sr-only"> – entfernen</span></button></li>`;
  }
  slots.innerHTML = s;
  bank.innerHTML = item.shuffled.filter(i => !seq.includes(i))
    .map(i => `<button class="ord-chip" type="button" data-o="${i}">${item.items[i]}</button>`).join('');
  bank.hidden = seq.length === n;
}

export function onClick(item, state, target) {
  if (state.revealed) return false;
  const placed = target.closest('[data-r]');
  if (placed) { const r = +placed.dataset.r; state.seq = state.seq.filter(x => x !== r); return true; }
  const chip = target.closest('[data-o]');
  if (chip) { const o = +chip.dataset.o; if (!state.seq.includes(o)) state.seq.push(o); return true; }
  return false;
}
export function onInput(item, state, target) { }
// n-th item still in the pool
export function onDigit(item, state, n) {
  if (state.revealed) return false;
  const left = item.shuffled.filter(i => !state.seq.includes(i));
  if (n < 1 || n > left.length) return false;
  state.seq.push(left[n - 1]);
  return true;
}

export function actionLabel(item, state) { return 'Prüfen'; }
export function canAct(item, state) { return state.seq.length === item.items.length; }
export function preSubmit(item, state, root) { return false; }
export function score(item, state) { return scoreOrder(item.items.length, state.seq); }

export function reveal(item, state, root) {
  state.revealed = true;
  sync(item, state, root);
}

export function verdict(item, state, score) {
  if (score >= 0.999) return null;
  const l = links(item, state.seq), ok = l.filter(Boolean).length;
  return { detail: `Richtige Nachbarn: ${ok} von ${l.length}` };
}
