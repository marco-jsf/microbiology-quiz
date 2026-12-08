// Label a figure: word bank (exact terms) or Freitext (typed, tolerant).
// Both layouts are in the markup: pins + one active slot on phones, boxes with
// their text on wide screens; body.is-compact / body.is-wide pick one in CSS,
// so turning the device never rebuilds the question.
import { esc } from '../../ui/dom.js';
import { icon } from '../../ui/icons.js';
import { KEYS } from '../../core/keys.js';
import { readRaw, writeRaw } from '../../core/storage.js';
import { shuffle } from '../../core/rounds.js';
import { labelOk, scoreLabel } from '../../core/scoring.js';

/* ---------------- figure geometry (pure) ---------------- */
export const PIN_GAP = 28;          // px between pin centres (pins are 24px)
export const PIN_MAX_W = 760;       // phones: widest a figure gets to keep pins apart
const PIN_EDGE = 13;                // keep whole pins inside the figure

const centre = l => [l.x + l.w / 2, l.y + l.h / 2];

// Width (px) at which no two pin centres are closer than PIN_GAP.
export function pinWidth(item) {
  const r = item.iw / item.ih;
  const c = item.labels.map(centre);
  let need = 0;
  for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) {
    const d = Math.hypot(c[i][0] - c[j][0], (c[i][1] - c[j][1]) / r);
    need = Math.max(need, 100 * PIN_GAP / Math.max(d, 0.01));
  }
  return Math.ceil(need);
}

// Pin positions in % of the figure, and the smallest figure width (px) at which
// they are PIN_GAP apart. Pins stay whole inside the figure; figures that would
// need more than PIN_MAX_W get that width and their pins nudged apart (the active
// field's box shows where it really is).
export function pinLayout(item) {
  const r = item.iw / item.ih;
  const W = Math.max(Math.min(pinWidth(item), PIN_MAX_W), 4 * PIN_EDGE);
  const H = W / r;
  const p = item.labels.map(centre).map(([x, y]) => [x * W / 100, y * H / 100]);
  const clampP = q => {
    q[0] = Math.min(W - PIN_EDGE, Math.max(PIN_EDGE, q[0]));
    q[1] = Math.min(Math.max(H - PIN_EDGE, PIN_EDGE), Math.max(PIN_EDGE, q[1]));
  };
  p.forEach(clampP);
  for (let round = 0; round < 400; round++) {
    let moved = false;
    for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) {
      let dx = p[j][0] - p[i][0], dy = p[j][1] - p[i][1];
      let d = Math.hypot(dx, dy);
      if (d >= PIN_GAP) continue;
      if (d < 0.01) { dx = 0; dy = 1; d = 1; }
      const push = (PIN_GAP + 1 - d) / 2;
      p[i][0] -= dx / d * push; p[i][1] -= dy / d * push;
      p[j][0] += dx / d * push; p[j][1] += dy / d * push;
      clampP(p[i]); clampP(p[j]);
      moved = true;
    }
    if (!moved) break;
  }
  return { pins: p.map(([x, y]) => [x / W * 100, y / H * 100]), minWidth: W };
}

/* ---------------- mode (persisted, raw string as before) ---------------- */
export function labelMode() { return readRaw(KEYS.labelMode) === 'text' ? 'text' : 'bank'; }
function setLabelMode(m) { writeRaw(KEYS.labelMode, m); }

/* ---------------- state ---------------- */
function bankOf(item, state) {
  return item.bankItems || state.bank;
}
function answerCount(item) {
  const n = {};
  for (const l of item.labels) n[l.answer] = (n[l.answer] || 0) + 1;
  return n;
}

export function createState(item) {
  const state = { fills: item.labels.map(() => ''), active: 0, mode: labelMode(), revealed: false };
  if (!item.bankItems) state.bank = shuffle([...new Set([...item.labels.map(l => l.answer), ...(item.bank || [])])]);
  return state;
}

/* ---------------- markup ---------------- */
const pct = v => `${+v.toFixed(3)}%`;

export function html(item, state) {
  const n = item.labels.length;
  const r = item.iw / item.ih;
  const { pins, minWidth } = pinLayout(item);
  const text = state.mode === 'text';
  const boxes = item.labels.map((l, i) => {
    const w = Math.min(l.w, 100), h = Math.min(l.h, 100);
    const x = Math.min(Math.max(l.x, 0), 100 - w), y = Math.min(Math.max(l.y, 0), 100 - h);
    const right = x + w / 2 > 50;
    const side = right ? `right:${pct(100 - x - w)};--room:${(x + w).toFixed(2)}` : `left:${pct(x)};--room:${(100 - x).toFixed(2)}`;
    return `
      <button type="button" class="lab-box" data-b="${i}" style="${side};top:${pct(y)};width:${pct(w)};height:${pct(h)}"><span class="bn">${i + 1}</span><span class="bt"></span></button>`;
  }).join('');
  const pinBtns = pins.map(([x, y], i) => `
      <button type="button" class="lab-pin" data-b="${i}" style="left:clamp(13px,${pct(x)},calc(100% - 13px));top:clamp(13px,${pct(y)},calc(100% - 13px))">${i + 1}</button>`).join('');
  const rows = item.labels.map((l, i) => `
      <li class="lrow" data-b="${i}"><span class="bn">${i + 1}</span><span class="lmark" aria-hidden="true"></span>${text
        ? `<input class="linput" data-b="${i}" type="text" enterkeyhint="${i < n - 1 ? 'next' : 'done'}" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="Tippfehler sind okay" aria-label="Feld ${i + 1}">`
        : `<span class="lval"></span>`}<span class="lfix"></span></li>`).join('');
  const bank = bankOf(item, state);
  const chips = text ? '' : `<div class="lab-bank">${bank.map((t, k) =>
    `<button type="button" class="chipb" data-k="${k}">${esc(t)}</button>`).join('')}</div>`;
  // wide layout: very wide figures keep box text readable and scroll sideways
  const boxWidth = Math.round(Math.min(1100, 150 * r));
  return `<div class="lab${text ? ' is-text' : ' is-bank'}${r > 2.6 ? ' is-pano' : ''}${state.revealed ? ' is-done' : ''}" style="--r:${r.toFixed(4)};--pin-w:${minWidth}px;--box-w:${boxWidth}px">
  <div class="lab-stage">
    <div class="lab-fig"><div class="lab-scroll"><div class="lab-figure${r > 1.3 ? ' is-wide-fig' : ''}" style="aspect-ratio:${item.iw}/${item.ih}">
      <img src="${esc(item.image)}" alt="Schaubild mit ${n} Feldern" draggable="false">${boxes}${pinBtns}
    </div></div></div>
    <div class="lab-nav">
      <button type="button" class="lab-step" data-step="-1" aria-label="Vorheriges Feld">${icon('chevron-left', 20)}</button>
      <ol class="lab-rows">${rows}
      </ol>
      <button type="button" class="lab-step" data-step="1" aria-label="Nächstes Feld">${icon('chevron-right', 20)}</button>
    </div>
  </div>
  <div class="lab-side">
    <div class="seg lab-mode" role="group" aria-label="Eingabeart">
      <button type="button" data-mode="bank" aria-pressed="${!text}">Wortbank</button>
      <button type="button" data-mode="text" aria-pressed="${text}">Freitext</button>
    </div>${chips}
  </div>
</div>`;
}

/* ---------------- sync ---------------- */
const labOf = root => !root ? null : root.classList && root.classList.contains('lab') ? root : root.querySelector('.lab');

export function sync(item, state, root) {
  const lab = labOf(root);
  if (!lab) return;
  bindFocus(item, state, lab);
  const n = item.labels.length;
  const done = state.revealed;
  const ok = done ? item.labels.map((l, i) => labelOk(item, i, state.fills[i], state.mode)) : null;
  lab.classList.toggle('is-done', done);
  lab.style.setProperty('--active', state.active);

  lab.querySelectorAll('.lab-box').forEach(el => {
    const i = +el.dataset.b, f = state.fills[i] || '';
    el.querySelector('.bt').textContent = done ? item.labels[i].answer : f;
    el.classList.toggle('filled', !!f);
    el.classList.toggle('active', state.active === i);
    el.classList.toggle('ok', !!done && ok[i]);
    el.classList.toggle('bad', !!done && !ok[i]);
    el.title = done ? (ok[i] ? item.labels[i].answer : `Richtig: ${item.labels[i].answer}${f ? ' · deine Antwort: ' + f : ''}`) : f;
    el.setAttribute('aria-label', fieldLabel(item, state, i, ok));
  });
  lab.querySelectorAll('.lab-pin').forEach(el => {
    const i = +el.dataset.b;
    el.classList.toggle('filled', !!state.fills[i]);
    el.classList.toggle('active', state.active === i);
    el.classList.toggle('ok', !!done && ok[i]);
    el.classList.toggle('bad', !!done && !ok[i]);
    el.setAttribute('aria-label', fieldLabel(item, state, i, ok));
    el.setAttribute('aria-current', state.active === i ? 'true' : 'false');
  });
  lab.querySelectorAll('.lrow').forEach(el => {
    const i = +el.dataset.b, f = state.fills[i] || '';
    el.classList.toggle('active', state.active === i);
    el.classList.toggle('ok', !!done && ok[i]);
    el.classList.toggle('bad', !!done && !ok[i]);
    const v = el.querySelector('.lval');
    if (v) { v.textContent = f || (done ? '—' : 'Welcher Begriff?'); v.classList.toggle('empty', !f); }
    const inp = el.querySelector('.linput');
    if (inp) {
      if (document.activeElement !== inp && inp.value !== f) inp.value = f;
      inp.readOnly = done;
      if (done) inp.placeholder = '—';
    }
    el.querySelector('.lmark').textContent = done ? (ok[i] ? '✓' : '✗') : '';
    el.querySelector('.lfix').textContent = done && !ok[i] ? `Richtig: ${item.labels[i].answer}` : '';
  });
  const bank = bankOf(item, state);
  const counts = answerCount(item);
  lab.querySelectorAll('.chipb').forEach(el => {
    const t = bank[+el.dataset.k];
    const used = state.fills.filter(f => f === t).length;
    const full = used > 0 && used >= (counts[t] || 1);
    el.classList.toggle('used', full);
    el.disabled = done;
  });
  lab.querySelectorAll('.lab-mode button').forEach(el => { el.disabled = done; });
  lab.querySelectorAll('.lab-step').forEach(el => { el.disabled = done || n < 2; });

  if (lab.dataset.shown !== String(state.active)) {
    const first = lab.dataset.shown === undefined;
    lab.dataset.shown = state.active;
    if (!first) scrollToActive(lab, state.active);
  }
}

function fieldLabel(item, state, i, ok) {
  const f = state.fills[i];
  if (ok) return `Feld ${i + 1}: ${ok[i] ? 'richtig, ' + item.labels[i].answer : 'falsch, richtig ist ' + item.labels[i].answer}`;
  return `Feld ${i + 1}${f ? ': ' + f : ', leer'}`;
}

// Keep the active pin / box visible inside a figure that scrolls (sideways, or
// both ways on a phone held sideways). The page itself is never scrolled.
function scrollToActive(lab, i) {
  const sc = lab.querySelector('.lab-scroll');
  if (!sc || (sc.scrollWidth <= sc.clientWidth + 1 && sc.scrollHeight <= sc.clientHeight + 1)) return;
  const el = [...lab.querySelectorAll(`.lab-pin[data-b="${i}"], .lab-box[data-b="${i}"]`)].find(e => e.offsetParent);
  if (!el) return;
  const a = el.getBoundingClientRect(), s = sc.getBoundingClientRect();
  const m = 28;
  const delta = (lo, hi, slo, shi) => {
    if (hi - lo > shi - slo - 2 * m) return lo - slo - m;            // larger than the view: show its start
    if (lo < slo + m) return lo - slo - m;
    if (hi > shi - m) return hi - shi + m;
    return 0;
  };
  const dx = delta(a.left, a.right, s.left, s.right), dy = delta(a.top, a.bottom, s.top, s.bottom);
  if (!dx && !dy) return;
  const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  sc.scrollTo({ left: Math.max(0, sc.scrollLeft + dx), top: Math.max(0, sc.scrollTop + dy), behavior: smooth ? 'smooth' : 'auto' });
}

// Focus moving into another input (Tab, tapping it) makes that field active.
function bindFocus(item, state, lab) {
  if (lab._labBound) return;
  lab._labBound = true;
  lab.addEventListener('focusin', e => {
    const t = e.target;
    if (!t.classList || !t.classList.contains('linput')) return;
    const i = +t.dataset.b;
    if (state.active !== i) { state.active = i; sync(item, state, lab); }
  });
}

function focusInput(lab, i) {
  const inp = lab && lab.querySelector(`.linput[data-b="${i}"]`);
  if (inp && document.activeElement !== inp) inp.focus({ preventScroll: true });
}

/* ---------------- interaction ---------------- */
export function onClick(item, state, target) {
  const n = item.labels.length;
  const lab = target.closest('.lab');
  const mt = target.closest('.lab-mode [data-mode]');
  if (mt) {
    if (state.revealed || mt.dataset.mode === state.mode) return false;
    state.mode = mt.dataset.mode === 'text' ? 'text' : 'bank';
    setLabelMode(state.mode);
    return 'rerender';
  }
  const step = target.closest('.lab-step');
  if (step) {
    if (state.revealed) return false;
    state.active = (state.active + +step.dataset.step + n) % n;
    if (state.mode === 'text') { sync(item, state, lab); focusInput(lab, state.active); }
    return true;
  }
  const chip = target.closest('.chipb');
  if (chip) {
    if (state.revealed || state.mode !== 'bank') return false;
    const t = bankOf(item, state)[+chip.dataset.k];
    if (t === undefined) return false;
    const used = state.fills.filter(f => f === t).length;
    if (used >= (answerCount(item)[t] || 1)) {           // move, don't duplicate
      const prev = state.fills.indexOf(t);
      if (prev >= 0) state.fills[prev] = '';
    }
    state.fills[state.active] = t;
    const nextEmpty = state.fills.findIndex((f, k) => !f && k > state.active);
    const anyEmpty = state.fills.findIndex(f => !f);
    state.active = nextEmpty >= 0 ? nextEmpty : anyEmpty >= 0 ? anyEmpty : state.active;
    return true;
  }
  const field = target.closest('[data-b]');
  if (field && lab && lab.contains(field)) {
    const i = +field.dataset.b;
    if (state.revealed) { state.active = i; return true; }
    if (state.mode === 'bank') {
      if (state.active === i && state.fills[i]) state.fills[i] = '';   // tap again clears
      state.active = i;
      return true;
    }
    state.active = i;
    sync(item, state, lab);
    focusInput(lab, i);
    return true;
  }
  return false;
}

export function onInput(item, state, target) {
  if (state.revealed || !target.classList || !target.classList.contains('linput')) return;
  const i = +target.dataset.b;
  state.fills[i] = target.value;
  state.active = i;
  sync(item, state, target.closest('.lab'));
}

// Enter in a Freitext field: next field; on the last one the lesson checks.
export function onEnter(item, state, target) {
  if (state.revealed || !target || !target.classList || !target.classList.contains('linput')) return false;
  const i = +target.dataset.b;
  if (i >= item.labels.length - 1) return false;
  state.active = i + 1;
  const lab = target.closest('.lab');
  sync(item, state, lab);
  focusInput(lab, i + 1);
  return true;
}

export function onDigit(item, state, n) { return false; }

/* ---------------- phases / scoring ---------------- */
export function hint(item, state) { return ''; }

export function actionLabel(item, state) {
  const filled = state.fills.filter(f => f && f.trim()).length;
  return `Prüfen · ${filled}/${item.labels.length}`;
}
export function canAct(item, state) { return state.fills.some(f => f && f.trim()); }
export function preSubmit(item, state, root) { return false; }
export function score(item, state) { return scoreLabel(item, state.fills, state.mode); }

export function reveal(item, state, root) {
  state.revealed = true;
  const lab = labOf(root);
  if (lab && lab.contains(document.activeElement) && document.activeElement.classList.contains('linput')) document.activeElement.blur();
  sync(item, state, root);
}

export function verdict(item, state, s) {
  const n = item.labels.length;
  const ok = item.labels.filter((l, i) => labelOk(item, i, state.fills[i], state.mode)).length;
  if (ok === n) return null;
  return { detail: `${ok} von ${n} Feldern richtig` };
}
