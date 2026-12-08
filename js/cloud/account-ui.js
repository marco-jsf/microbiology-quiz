// The Konto dialog: sign in, register, see whether everything is saved, sign
// out, and — on the first sign-in on a device that has its own save — choose
// which garden to keep. The buttons that open it belong to the shell and the
// path header (they draw the status from onAccountStatus). The syncing itself
// is in sync.js.

import {
  startCloud, onStatus, getStatus, signIn, signOut, unlinkDevice, syncNow, resolveChoice, normalizeUsername,
} from './sync.js';
import { esc } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { confirmDialog } from '../ui/components.js';

let dlg = null, view = 'signin', busy = false, formError = '', started = false;
let choiceDismissed = false;   // "Später": the question does not pop up again by itself

function ago(t) {
  if (!t) return '';
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 45) return 'gerade eben';
  const m = Math.round(s / 60);
  if (m < 60) return `vor ${m} Min.`;
  const h = Math.round(m / 60);
  return h < 24 ? `vor ${h} Std.` : new Date(t).toLocaleDateString('de-DE');
}

const STATE_TEXT = {
  ok: st => `Alles gespeichert · ${ago(st.at)}`,
  pending: () => 'Änderungen werden gleich hochgeladen …',
  syncing: () => 'Wird synchronisiert …',
  offline: () => 'Offline – deine Änderungen werden hochgeladen, sobald du wieder online bist.',
  error: st => `Synchronisieren hat nicht geklappt (${st.error}). Es wird später erneut versucht.`,
  expired: () => 'Du bist abgemeldet worden. Bitte melde dich erneut an.',
  choice: () => 'Bitte wähle, welcher Spielstand gelten soll.',
};
const DOT = { ok: 'ok', pending: 'busy', syncing: 'busy', offline: 'off', error: 'bad', expired: 'bad', choice: 'bad' };

/* ---------- artwork (static markup) ---------- */
const svg = (box, body) => `<svg viewBox="0 0 ${box} ${box}" aria-hidden="true" focusable="false">${body}</svg>`;
const LINE = 'fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"';
// the sync state in its round badge: shape and colour both say it
const STATE_ICON = {
  ok: svg(24, `<path d="M5 12.5l4.5 4.5L19 7.5" ${LINE}/>`),
  busy: svg(24, `<path d="M19 12a7 7 0 0 1-12 4.9M5 12a7 7 0 0 1 12-4.9M17 3.5V7.5h-4M7 20.5v-4h4" ${LINE}/>`),
  off: svg(24, `<path d="M5 12h14" ${LINE}/>`),
  bad: svg(24, `<path d="M12 6v7.5M12 18h.01" ${LINE}/>`),
};
const stateLine = (dot, text) =>
  `<p class="acct-state" data-dot="${dot}"><i class="acct-dot" aria-hidden="true">${STATE_ICON[dot] || ''}</i><span>${esc(text)}</span></p>`;
const CLOUD_ART = svg(32, '<path d="M9 25a7 7 0 0 1-.8-13.95A8.5 8.5 0 0 1 24.6 12.5 6.3 6.3 0 0 1 23.5 25z" fill="#9AD0F5" stroke="#0D79C9" stroke-width="2.2" stroke-linejoin="round"/>');
const DEVICE_ART = svg(32, '<rect x="8" y="3" width="16" height="26" rx="4.5" fill="#E3F3FD" stroke="#0D79C9" stroke-width="2.2"/><path d="M14 24h4" stroke="#0D79C9" stroke-width="2.6" stroke-linecap="round"/>');

// A lesson is open (the overlay of js/app): nothing pops up by itself.
function lessonOpen() {
  const o = document.getElementById('overlay');
  return !!o && !o.hidden && o.dataset.kind === 'lesson';
}

/* ---------- views ---------- */
function signinForm(st) {
  const create = view === 'create';
  const expired = st.state === 'expired';
  return `
    <div class="acct-hero">${icon('account', 52)}<p class="acct-lead">${expired ? 'Du bist abgemeldet worden. Melde dich wieder an, dann geht es weiter, wo du warst.'
      : 'Mit einem Konto sind Lernstand, Münzen und Garten auf all deinen Geräten gleich.'}</p></div>
    ${expired ? '' : `<div class="seg acct-seg" role="tablist">
      <button type="button" role="tab" data-view="signin" aria-selected="${!create}">Anmelden</button>
      <button type="button" role="tab" data-view="create" aria-selected="${create}">Registrieren</button>
    </div>`}
    <form class="acct-form" novalidate>
      <label>Benutzername
        <input name="user" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="20"
          value="${esc(expired ? st.user : '')}" ${expired ? 'readonly' : ''} required>
      </label>
      <label>Passwort
        <input name="pass" type="password" autocomplete="${create ? 'new-password' : 'current-password'}" minlength="6" required>
      </label>
      ${create ? `<label>Passwort wiederholen
        <input name="pass2" type="password" autocomplete="new-password" minlength="6" required>
      </label>
      <p class="acct-note">Benutzername: 3–20 Zeichen, a–z, Ziffern, - und _. Passwort: mindestens 6 Zeichen.<br>
        Dein Spielstand auf diesem Gerät wird in das neue Konto übernommen.</p>
      <p class="acct-warn"><b>Merk dir dein Passwort gut</b> – es gibt keine E-Mail zum Zurücksetzen.</p>` : ''}
      <p class="acct-err" role="alert">${esc(formError)}</p>
      <div class="acct-actions">
        ${expired ? `<button type="button" class="btn ghost danger" data-act="unlink" ${busy ? 'disabled' : ''}>Gerät trennen</button>` : ''}
        <button type="submit" class="btn primary" ${busy ? 'disabled' : ''}>${busy ? 'Einen Moment …' : create ? 'Registrieren' : 'Anmelden'}</button>
      </div>
    </form>`;
}

function accountView(st) {
  return `
    <div class="acct-hero acct-hero-user">${icon('account', 72)}<p class="acct-lead">Angemeldet als <b>${esc(st.user)}</b></p></div>
    ${stateLine(DOT[st.state] || 'off', STATE_TEXT[st.state]?.(st) || '')}
    <p class="acct-err" role="alert">${esc(formError)}</p>
    <div class="acct-actions">
      <button type="button" class="btn ghost" data-act="signout" ${busy ? 'disabled' : ''}>Abmelden</button>
      <button type="button" class="btn" data-act="sync" ${busy || st.state === 'syncing' ? 'disabled' : ''}>Jetzt synchronisieren</button>
    </div>
    <details class="acct-more"><summary>Wie funktioniert das?${icon('chevron-down', 18)}</summary>
      <p class="acct-note">Dein Spielstand wird automatisch gespeichert. Auf einem anderen Gerät meldest du dich mit demselben Benutzernamen an.
        Beim Abmelden wird der Spielstand von diesem Gerät entfernt – in deinem Konto bleibt er erhalten.</p>
    </details>`;
}

function choiceView(st) {
  const c = st.choice || {};
  const line = s => s ? `${s.answered}\u00a0${s.answered === 1 ? 'Frage' : 'Fragen'} beantwortet · ${s.coins}\u00a0${s.coins === 1 ? 'Münze' : 'Münzen'} · ${s.birds}\u00a0${s.birds === 1 ? 'Vogel' : 'Vögel'}` : '';
  const waiting = st.state === 'syncing' || busy ? 'Wird synchronisiert …'
    : st.state === 'offline' ? STATE_TEXT.offline() : st.state === 'error' ? STATE_TEXT.error(st) : '';
  return `
    <p class="acct-lead">Auf diesem Gerät gibt es schon einen Spielstand – und dein Konto <b>${esc(st.user)}</b> hat einen anderen.</p>
    <div class="acct-choices">
      <button type="button" class="acct-choice" data-keep="cloud" ${busy ? 'disabled' : ''}>
        ${CLOUD_ART}<b>Spielstand aus dem Konto</b><span>${line(c.cloud)}</span>
      </button>
      <button type="button" class="acct-choice" data-keep="device" ${busy ? 'disabled' : ''}>
        ${DEVICE_ART}<b>Spielstand dieses Geräts</b><span>${line(c.device)}</span>
      </button>
    </div>
    <p class="acct-note">Es geht um Münzen und Garten. Der Lernfortschritt beider Spielstände wird in jedem Fall zusammengeführt – dabei geht nichts verloren.</p>
    ${waiting ? stateLine(DOT[st.state] || 'busy', waiting) : ''}
    <div class="acct-actions"><button type="button" class="btn ghost" data-act="later">Später</button></div>`;
}

// Which view: sign-in (off/expired), the open save question, else the account.
function viewOf(st) {
  if (st.state === 'off' || st.state === 'expired') return 'signin';
  if (st.choice) return 'choice';
  return 'account';
}
const TITLE = { signin: 'Konto', choice: 'Welcher Spielstand soll gelten?', account: 'Konto' };

function renderDialog() {
  if (!dlg?.open) return;
  const st = getStatus();
  const v = viewOf(st);
  const keepFocus = document.activeElement?.name;
  const values = {};
  dlg.querySelectorAll('input').forEach(i => { values[i.name] = i.value; });
  dlg.querySelector('.sheet-title').textContent = TITLE[v];
  dlg.querySelector('.acct-body').innerHTML =
    v === 'choice' ? choiceView(st) : v === 'signin' ? signinForm(st) : accountView(st);
  dlg.querySelectorAll('input').forEach(i => { if (values[i.name] && !i.readOnly) i.value = values[i.name]; });
  if (keepFocus) dlg.querySelector(`input[name="${keepFocus}"]`)?.focus();
}

function buildDialog() {
  dlg = document.createElement('dialog');
  dlg.className = 'sheet acct-dialog';
  dlg.setAttribute('aria-labelledby', 'acctTitle');
  dlg.setAttribute('autofocus', '');
  dlg.innerHTML = `
    <div class="sheet-head">
      <h2 class="sheet-title" id="acctTitle">Konto</h2>
      <button class="sheet-close icon-btn" type="button" data-act="close" aria-label="Schließen">${icon('close', 22)}</button>
    </div>
    <div class="sheet-body acct-body"></div>`;
  document.body.appendChild(dlg);
  dlg.addEventListener('click', onDialogClick);
  dlg.addEventListener('submit', onSubmit);
  dlg.addEventListener('close', () => { if (getStatus().choice) choiceDismissed = true; });
  dlg.addEventListener('click', e => {             // a tap on the dimmed backdrop
    if (e.target !== dlg) return;
    const r = dlg.getBoundingClientRect();
    if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) dlg.close();
  });
}

export function openAccountDialog() {
  if (!dlg) buildDialog();
  formError = '';
  if (!dlg.open) dlg.showModal();
  renderDialog();
  const first = dlg.querySelector('input:not([readonly]), input[name="pass"]');
  if (first && !('ontouchstart' in window)) first.focus();
}

async function onDialogClick(e) {
  const t = e.target.closest('button');
  if (!t) return;
  const act = t.dataset.act;
  if (act === 'close' || act === 'later') { dlg.close(); return; }
  if (busy) return;
  if (t.dataset.view) { view = t.dataset.view; formError = ''; renderDialog(); return; }
  if (t.dataset.keep) {
    busy = true; renderDialog();
    await resolveChoice(t.dataset.keep);
    busy = false; renderDialog();
    closeSoonIfDone();
    return;
  }
  if (act === 'sync') { formError = ''; await syncNow(); renderDialog(); }
  if (act === 'unlink') {
    const ok = await confirmDialog({
      title: 'Gerät trennen?',
      text: 'Dieses Gerät wird vom Konto getrennt. Dein Spielstand bleibt hier erhalten, wird aber nicht mehr mit dem Konto abgeglichen.',
      ok: 'Gerät trennen', cancel: 'Abbrechen',
    });
    if (!ok) return;
    busy = true; renderDialog();
    await unlinkDevice();
    busy = false; view = 'signin'; renderDialog();
  }
  if (act === 'signout') {
    busy = true; renderDialog();
    let r = await signOut();
    if (r.unsynced) {
      busy = false; renderDialog();
      const ok = await confirmDialog({
        title: 'Trotzdem abmelden?',
        text: 'Einige Änderungen sind noch nicht hochgeladen (keine Verbindung?). Sie werden auf diesem Gerät gesichert, sind aber nach dem Abmelden nicht mehr im Spiel.',
        ok: 'Abmelden', cancel: 'Angemeldet bleiben', danger: true,
      });
      if (!ok) return;
      busy = true; renderDialog();
      r = await signOut({ force: true });
    }
    busy = false;
    if (r.error) formError = r.error;
    renderDialog();
  }
}

async function onSubmit(e) {
  e.preventDefault();
  if (busy) return;
  const f = e.target;
  const expired = getStatus().state === 'expired';
  const user = normalizeUsername(f.user.value), pass = f.pass.value;
  const create = view === 'create' && !expired;
  if (create && f.pass2 && pass !== f.pass2.value) {
    formError = 'Die beiden Passwörter sind nicht gleich.'; renderDialog(); return;
  }
  busy = true; formError = ''; renderDialog();
  const r = await signIn(user, pass, { create });
  busy = false;
  formError = r.error || '';
  renderDialog();
  if (r.ok) closeSoonIfDone();
}

// After signing in (or choosing a save) the dialog shows "Alles gespeichert"
// for a moment and closes — unless the save question is waiting.
function closeSoonIfDone() {
  const done = () => { const st = getStatus(); return !st.choice && ['ok', 'pending', 'syncing'].includes(st.state); };
  if (done()) setTimeout(() => { if (dlg.open && done()) dlg.close(); }, 900);
}

function onChange(st) {
  if (!st.choice) choiceDismissed = false;
  if (st.state === 'choice' && !choiceDismissed && !dlg?.open && !lessonOpen() && !document.querySelector('dialog[open]')) {
    openAccountDialog();
  } else renderDialog();
}

/* ---------- API ---------- */
// Once, at boot: starts the sync of a linked device.
export function initAccount() {
  if (started) return;
  started = true;
  onStatus(onChange);
  startCloud();
}

// fn(status) now and on every change → unsubscribe.
// status: {state, user, at, error, choice}
export function onAccountStatus(fn) { return onStatus(fn); }
