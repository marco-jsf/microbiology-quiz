// Choice questions: single (one answer), multi (tick every right one) and
// combo, which prepare() turns into a lettered multi (statements A, B, C …).
import { scoreChoice } from '../../core/scoring.js';
import { icon } from '../../ui/icons.js';

export const LETTERS = 'ABCDEFGH';
const isMulti = item => item.type === 'multi';
// Lettered statements come shuffled and numbered like any multi; reveal() then
// shows each one's own letter, so no letter hints at the answer beforehand.
const letterOf = (item, i) => item.options[i].letter || LETTERS[i];

export function createState(item) { return { selected: new Set() }; }

export function hint(item, state) {
  if (!isMulti(item)) return '';
  // no hint where the question already says it ("(3 richtig)", "Welche Aussagen treffen zu?")
  if (/\(\s*\d+\s*richtig\s*\)/i.test(item.stem)) return '';
  if (item.lettered) return /treffen\b.*\bzu|trifft\b.*\bzu|richtig/i.test(item.stem) ? '' : 'Kreuze alle zutreffenden Aussagen an.';
  return 'Mehrere Antworten möglich.';
}

export function html(item, state) {
  const multi = isMulti(item);
  // short answers ("498 nm") are set larger
  const short = !item.lettered && item.options.every(o => o.t.replace(/<[^>]*>/g, '').length <= 30);
  return `<div class="opts${item.lettered ? ' is-lettered' : ''}${short ? ' is-short' : ''}" role="${multi ? 'group' : 'radiogroup'}" aria-label="Antworten">${item.options.map((o, i) => `
    <button class="opt" type="button" data-i="${i}" role="${multi ? 'checkbox' : 'radio'}" aria-checked="false">
      <span class="opt-badge" aria-hidden="true">${i + 1}</span>
      <span class="opt-text">${o.t}</span>
      <span class="opt-mark"></span>
    </button>`).join('')}</div>`;
}

export function sync(item, state, root) {
  root.querySelectorAll('.opt').forEach(el => {
    const on = state.selected.has(+el.dataset.i);
    el.classList.toggle('is-on', on);
    el.setAttribute('aria-checked', on ? 'true' : 'false');
  });
}

function pick(item, state, i) {
  if (i < 0 || i >= item.options.length) return false;
  if (isMulti(item)) state.selected.has(i) ? state.selected.delete(i) : state.selected.add(i);
  else state.selected = new Set([i]);
  return true;
}

export function onClick(item, state, target) {
  if (state.revealed) return false;
  const opt = target.closest('.opt');
  return opt ? pick(item, state, +opt.dataset.i) : false;
}
export function onInput(item, state, target) { }
export function onDigit(item, state, n) { return state.revealed ? false : pick(item, state, n - 1); }

export function actionLabel(item, state) { return 'Prüfen'; }
export function canAct(item, state) { return state.selected.size > 0; }
export function preSubmit(item, state, root) { return false; }
export function score(item, state) { return scoreChoice(item, state.selected); }

// What each row means after checking:
//   single     the right answer ✓, a wrong pick ✗
//   multi      picked and right ✓, missed (fehlt), wrong pick ✗
//   lettered   every statement: judged right ✓ / wrong ✗, plus whether it applies
function markOf(item, state, i) {
  const right = !!item.options[i].correct, on = state.selected.has(i);
  if (item.lettered) {
    const ok = on === right;
    return { cls: ok ? 'is-right' : 'is-wrong', ico: ok ? 'check' : 'cross', text: right ? 'trifft zu' : 'trifft nicht zu', sr: ok ? 'richtig beurteilt' : 'falsch beurteilt' };
  }
  if (right && on) return { cls: 'is-right', ico: 'check', text: '', sr: 'richtig, gewählt' };
  if (right) return isMulti(item)
    ? { cls: 'is-missed', ico: 'check', text: 'fehlt', sr: 'richtig, nicht gewählt' }
    : { cls: 'is-right', ico: 'check', text: '', sr: 'richtige Antwort' };
  if (on) return { cls: 'is-wrong', ico: 'cross', text: '', sr: 'falsch, gewählt' };
  return { cls: 'is-off', ico: '', text: '', sr: '' };
}

export function reveal(item, state, root) {
  state.revealed = true;
  root.querySelectorAll('.opt').forEach(el => {
    const i = +el.dataset.i, m = markOf(item, state, i);
    if (item.lettered) {
      el.querySelector('.opt-badge').textContent = letterOf(item, i);
      el.querySelector('.opt-text').insertAdjacentHTML('afterbegin', `<span class="sr-only">${letterOf(item, i)}: </span>`);
    }
    el.classList.add('is-done', m.cls);
    el.setAttribute('aria-disabled', 'true');
    el.querySelector('.opt-mark').innerHTML = (m.ico ? icon(m.ico, 22) : '')
      + (m.text ? `<span class="opt-note">${m.text}</span>` : '')
      + (m.sr ? `<span class="sr-only">${m.sr}</span>` : '');
  });
}

export function verdict(item, state, score) {
  if (score >= 0.999) return null;
  if (!isMulti(item)) {
    const right = item.options.find(o => o.correct);
    return right ? { detail: `Richtig ist: ${right.t}` } : null;
  }
  if (item.lettered) {
    const yes = item.options.map((o, i) => o.correct ? letterOf(item, i) : '').filter(Boolean).sort();
    return { detail: yes.length ? `${yes.length === 1 ? 'Zutreffend ist' : 'Zutreffend sind'}: ${yes.join(', ')}` : 'Keine Aussage trifft zu.' };
  }
  return null;
}
