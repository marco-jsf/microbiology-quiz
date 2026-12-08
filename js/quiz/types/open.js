// Open questions: write (optional, nothing is stored or graded), show the
// model answer, tick off what you had. Points are strings, or {t, g} when the
// question asks for one point from each of several categories (g).
import { pointGroups, scoreOpen } from '../../core/scoring.js';
import { esc } from '../../ui/dom.js';
import { icon } from '../../ui/icons.js';

const ptText = p => typeof p === 'string' ? p : p.t;
const ptGroup = p => typeof p === 'string' ? null : (p.g || null);

// Point indices in the order they are shown (grouped under their categories).
function visualOrder(item) {
  const groups = pointGroups(item);
  const all = item.points.map((p, i) => i);
  if (!groups) return all;
  const seen = groups.flatMap(g => all.filter(i => ptGroup(item.points[i]) === g));
  return seen.concat(all.filter(i => !seen.includes(i)));
}

function needOf(item) {
  const groups = pointGroups(item);
  return groups ? groups.length : Math.min(item.need || item.points.length, item.points.length);
}
// how many of the asked-for points are ticked (per category when grouped)
function tally(item, state) {
  const groups = pointGroups(item);
  if (groups) return groups.filter(g => item.points.some((p, i) => ptGroup(p) === g && state.checked.has(i))).length;
  return Math.min(state.checked.size, needOf(item));
}

export function createState(item) { return { phase: 'write', checked: new Set(), text: '' }; }

export function hint(item, state) {
  const groups = pointGroups(item);
  if (groups) return `Je ein Punkt aus: ${groups.join(' · ')}.`;
  if (item.need && item.need < item.points.length) return `Gefragt sind ${item.need} Punkte.`;
  return state.phase === 'write' ? 'Überleg dir die Antwort, dann deck die Lösung auf.' : '';
}

function pointBtn(item, i, k) {
  return `<button class="pt" type="button" data-p="${i}" role="checkbox" aria-checked="false">
      <span class="pt-box" aria-hidden="true">${icon('check', 18)}</span><span class="pt-text">${ptText(item.points[i])}</span>
      <kbd class="pt-key" aria-hidden="true">${k < 9 ? k + 1 : ''}</kbd></button>`;
}

function solutionHTML(item) {
  const groups = pointGroups(item);
  const order = visualOrder(item);
  let pts = '';
  if (groups) {
    for (const g of groups) {
      pts += `<div class="pt-group" role="group" aria-label="${esc(g)}"><div class="pt-group-h">${g}</div>`
        + order.map((i, k) => ptGroup(item.points[i]) === g ? pointBtn(item, i, k) : '').join('') + '</div>';
    }
    pts += order.map((i, k) => ptGroup(item.points[i]) ? '' : pointBtn(item, i, k)).join('');
  } else pts = order.map((i, k) => pointBtn(item, i, k)).join('');
  return `<div class="open-sol">
      <div class="open-sol-head"><h2>Was hattest du?</h2><span class="open-tally" aria-live="polite"></span></div>
      <div class="pts">${pts}</div>
      ${item.answer ? `<div class="sol-text">${item.answer}</div>` : ''}
      ${item.answerImage ? `<button class="zoom-img sol-img" type="button" data-zoom aria-label="Lösungsbild vergrößern"><img src="${esc(item.answerImage)}" alt="Lösungsbild"></button>` : ''}
    </div>`;
}

export function html(item, state) {
  const typed = state.text.trim();
  if (state.phase === 'write') return `<label class="open-label" for="openTa">Deine Antwort (nur für dich)</label>
    <textarea class="open-ta" id="openTa" rows="6" placeholder="Stichpunkte reichen">${esc(state.text)}</textarea>`;
  const rows = Math.min(5, Math.max(1, Math.ceil(state.text.length / 40), state.text.split('\n').length));
  return (typed ? `<label class="open-label" for="openTa">Deine Antwort</label>
    <textarea class="open-ta is-read" id="openTa" rows="${rows}" readonly>${esc(state.text)}</textarea>` : '')
    + solutionHTML(item);
}

export function sync(item, state, root) {
  if (state.phase !== 'grade') return;
  root.querySelectorAll('.pt').forEach(el => {
    const on = state.checked.has(+el.dataset.p);   // by data-p: grouped points are shown regrouped
    el.classList.toggle('is-on', on);
    el.setAttribute('aria-checked', on ? 'true' : 'false');
  });
  const t = root.querySelector('.open-tally');
  if (t) {
    const n = tally(item, state), need = needOf(item);
    t.textContent = `${n} / ${need}`;
    t.classList.toggle('is-full', n >= need);
    t.setAttribute('aria-label', `${n} von ${need}`);
  }
}

function toggle(state, i) { state.checked.has(i) ? state.checked.delete(i) : state.checked.add(i); }

export function onClick(item, state, target) {
  if (state.revealed || state.phase !== 'grade') return false;
  const p = target.closest('.pt');
  if (!p) return false;
  toggle(state, +p.dataset.p);
  return true;
}
export function onInput(item, state, target) {
  if (state.phase === 'write' && target.id === 'openTa') state.text = target.value;
}
export function onDigit(item, state, n) {
  if (state.revealed || state.phase !== 'grade') return false;
  const i = visualOrder(item)[n - 1];
  if (i === undefined) return false;
  toggle(state, i);
  return true;
}

export function actionLabel(item, state) { return state.phase === 'write' ? 'Lösung zeigen' : 'Auswerten'; }
export function canAct(item, state) { return true; }
// First press only shows the solution (the lesson re-renders the body).
export function preSubmit(item, state, root) {
  if (state.phase !== 'write') return false;
  state.phase = 'grade';
  return true;
}
export function score(item, state) { return scoreOpen(item, state.checked); }

export function reveal(item, state, root) {
  state.revealed = true;
  root.querySelectorAll('.pt').forEach(el => { el.classList.add('is-done'); el.setAttribute('aria-disabled', 'true'); });
  root.querySelector('.open-ta')?.setAttribute('readonly', '');
}

// the tally next to "Was hattest du?" already says how many points were ticked
export function verdict(item, state, score) { return null; }
