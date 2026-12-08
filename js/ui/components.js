// Shared UI pieces: coin pill, goal ring, progress bar, egg, toast, confirm
// dialog and bottom sheet. Dialogs are real <dialog> elements: the keyboard
// handling of the lesson and the update prompt (js/pwa.js) look for dialog[open].
import { getCoins } from '../core/wallet.js';
import { esc, el } from './dom.js';
import { icon } from './icons.js';

/* ---------- coins ---------- */
// Whoever creates a [data-coins] element fills it; the shell keeps every one in
// the document current afterwards (app/shell.js).
export function coinPill(opts = {}) {
  const { className = '', size = 22 } = opts;
  return `<span class="coin-pill ${esc(className)}">${icon('coin', size)}<b data-coins>${getCoins()}</b><span class="sr-only"> Münzen</span></span>`;
}

export function fillCoins(root = document) {
  const n = String(getCoins());
  for (const b of root.querySelectorAll('[data-coins]')) if (b.textContent !== n) b.textContent = n;
}

/* ---------- daily goal ring ---------- */
export function goalRing(count, goal, size = 30) {
  const c = 2 * Math.PI * 14;
  const part = goal > 0 ? Math.min(1, Math.max(0, count / goal)) : 0;
  const arc = part > 0 ? `<circle cx="18" cy="18" r="14" fill="none" stroke="var(--c-primary)" stroke-width="6" stroke-linecap="round" stroke-dasharray="${(c * part).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 18 18)"/>` : '';
  return `<svg class="goal-ring" width="${size}" height="${size}" viewBox="0 0 36 36" role="img" aria-label="Tagesziel: ${count} von ${goal} Fragen">` +
    `<circle cx="18" cy="18" r="14" fill="none" stroke="var(--c-track)" stroke-width="6"/>${arc}</svg>`;
}

/* ---------- progress bar ---------- */
export function progressBar(value, max, label) {
  const v = Math.max(0, Math.min(Number(value) || 0, Number(max) || 0));
  const pct = max > 0 ? (100 * v / max).toFixed(1) : 0;
  return `<div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="${Number(max) || 0}" aria-valuenow="${v}"${label ? ` aria-label="${esc(label)}"` : ''}><span style="width:${pct}%"></span></div>`;
}

/* ---------- eggs ---------- */
const EGG = {
  normal: { fill: '#FFF4DE', stroke: '#A98042', spot: '#D2B079' },
  rare: { fill: '#CFE6FF', stroke: '#2F6FB5', spot: '#5C9CE0' },
  epic: { fill: '#DCC8FF', stroke: '#6B35B8', spot: '#9A66E0' },
};
export function eggSvg(tier, size = 46, { cracked } = {}) {
  const c = EGG[tier] || EGG.normal;
  const h = Math.round(size * 56 / 46);
  const crack = cracked ? `<path d="M4 27l9 6 7-8 7 9 7-7 8 5" fill="none" stroke="${c.stroke}" stroke-width="3" stroke-linejoin="round"/>` : '';
  return `<svg class="egg egg-${esc(tier)}" width="${size}" height="${h}" viewBox="0 0 46 56" aria-hidden="true" focusable="false">` +
    `<path d="M23 2C35 2 44 22 44 34c0 12-9 20-21 20S2 46 2 34C2 22 11 2 23 2z" fill="${c.fill}" stroke="${c.stroke}" stroke-width="3"/>` +
    `<circle cx="16" cy="24" r="4" fill="${c.spot}"/><circle cx="30" cy="36" r="5.5" fill="${c.spot}"/><circle cx="15" cy="41" r="3" fill="${c.spot}"/>${crack}</svg>`;
}

/* ---------- toast ---------- */
let toastHost = null;
export function toast(text, { ms = 2800 } = {}) {
  if (!toastHost || !toastHost.isConnected) {
    toastHost = el('<div class="toast-host" role="status" aria-live="polite"></div>');
    document.body.appendChild(toastHost);
  }
  const t = el(`<div class="toast">${esc(text)}</div>`);
  toastHost.appendChild(t);
  setTimeout(() => {
    t.classList.add('is-leaving');
    setTimeout(() => t.remove(), 250);
  }, ms);
  return t;
}

/* ---------- dialogs ---------- */
let dlgSeq = 0;
// a tap on the dimmed backdrop (outside the dialog box)
function onBackdrop(dialog, fn) {
  dialog.addEventListener('click', e => {
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) fn();
  });
}

// → Promise<boolean>. Esc and the backdrop cancel. With `danger`, the safe
// choice (cancel) is the highlighted default. The highlighted button comes
// last in the markup, like the update prompt of js/pwa.js (phones stack it on top).
export function confirmDialog({ title, text = '', ok = 'OK', cancel = 'Abbrechen', danger = false } = {}) {
  return new Promise(resolve => {
    const id = `cfm${++dlgSeq}`;
    const okBtn = `<button class="btn ${danger ? 'ghost danger' : 'primary'}" type="button" value="ok"${danger ? '' : ' autofocus'}>${esc(ok)}</button>`;
    const cancelBtn = `<button class="btn ${danger ? 'primary' : 'ghost'}" type="button" value="cancel"${danger ? ' autofocus' : ''}>${esc(cancel)}</button>`;
    const d = el(`<dialog class="exit-dlg confirm-dlg" aria-labelledby="${id}">
      <div class="exit-ttl" id="${id}">${esc(title)}</div>
      ${text ? `<p class="exit-txt">${esc(text)}</p>` : ''}
      <div class="exit-btns">${danger ? okBtn + cancelBtn : cancelBtn + okBtn}</div>
    </dialog>`);
    let answer = false;
    d.addEventListener('click', e => {
      const b = e.target.closest('button[value]');
      if (!b) return;
      answer = b.value === 'ok';
      d.close();
    });
    onBackdrop(d, () => d.close());
    d.addEventListener('close', () => { d.remove(); resolve(answer); }, { once: true });
    document.body.appendChild(d);
    d.showModal();
  });
}

// Bottom sheet on phones, centred box when wide. → {dialog, body, close(), onClose(fn)}
export function openSheet({ title = '', className = '' } = {}) {
  const id = `sheet${++dlgSeq}`;
  const dialog = el(`<dialog class="sheet ${esc(className)}" aria-labelledby="${id}" autofocus>
    <div class="sheet-head">
      <h2 class="sheet-title" id="${id}">${esc(title)}</h2>
      <button class="sheet-close icon-btn" type="button" aria-label="Schließen">${icon('close', 22)}</button>
    </div>
    <div class="sheet-body"></div>
  </dialog>`);
  const body = dialog.querySelector('.sheet-body');
  const fns = [];
  const close = () => { if (dialog.open) dialog.close(); };
  dialog.querySelector('.sheet-close').addEventListener('click', close);
  onBackdrop(dialog, close);
  dialog.addEventListener('close', () => {
    for (const fn of fns.splice(0)) { try { fn(); } catch (e) { console.error(e); } }
    dialog.remove();
  }, { once: true });
  document.body.appendChild(dialog);
  dialog.showModal();
  return { dialog, body, close, onClose(fn) { fns.push(fn); } };
}
