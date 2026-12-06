// The account button in the header and its dialog: sign in, create an
// account, see whether everything is saved, sign out, and — on the first
// sign-in on a device that has its own save — choose which garden to keep.
// The syncing itself is in sync.js.

import { startCloud, onStatus, getStatus, signIn, signOut, syncNow, resolveChoice, normalizeUsername } from './sync.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CLOUD_SVG = `<svg class="acct-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M7.5 18.5h9.25a4.25 4.25 0 0 0 .6-8.46A5.75 5.75 0 0 0 6.3 11.2 3.65 3.65 0 0 0 7.5 18.5Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>`;

let btn = null, dlg = null, view = 'signin', busy = false, formError = '';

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

/* ---------- header button ---------- */
function renderButton(st) {
  if (!btn) return;
  const signedIn = st.state !== 'off';
  btn.classList.toggle('is-in', signedIn);
  btn.dataset.dot = signedIn ? DOT[st.state] || 'off' : '';
  btn.innerHTML = CLOUD_SVG + `<span class="acct-txt">${signedIn ? esc(st.user) : 'Anmelden'}</span>` +
    (signedIn ? '<i class="acct-dot" aria-hidden="true"></i>' : '');
  btn.title = signedIn ? `Konto: ${st.user} – ${STATE_TEXT[st.state]?.(st) || ''}` : 'Anmelden: Spielstand auf allen Geräten';
  btn.setAttribute('aria-label', signedIn ? `Konto ${st.user}` : 'Anmelden');
}

/* ---------- dialog ---------- */
function signinForm(st) {
  const create = view === 'create';
  const expired = st.state === 'expired';
  return `
    <h2>☁️ Spielstand in der Cloud</h2>
    <p class="acct-lead">${expired ? 'Du bist abgemeldet worden. Melde dich wieder an, dann geht es weiter, wo du warst.'
      : 'Mit einem Konto sind Lernstand, Münzen und Garten auf all deinen Geräten gleich.'}</p>
    ${expired ? '' : `<div class="acct-seg" role="tablist">
      <button type="button" role="tab" data-view="signin" aria-selected="${!create}">Anmelden</button>
      <button type="button" role="tab" data-view="create" aria-selected="${create}">Konto erstellen</button>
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
        <b>Merk dir dein Passwort gut</b> – es gibt keine E-Mail zum Zurücksetzen.<br>
        Dein Spielstand auf diesem Gerät wird in das neue Konto übernommen.</p>` : ''}
      <p class="acct-err" role="alert">${esc(formError)}</p>
      <div class="acct-actions">
        <button type="button" class="btn ghost" data-act="close">Abbrechen</button>
        <button type="submit" class="btn primary" ${busy ? 'disabled' : ''}>${busy ? 'Einen Moment …' : create ? 'Konto erstellen' : 'Anmelden'}</button>
      </div>
    </form>`;
}

function accountView(st) {
  return `
    <h2>☁️ Dein Konto</h2>
    <p class="acct-lead">Angemeldet als <b>${esc(st.user)}</b></p>
    <p class="acct-state" data-dot="${DOT[st.state] || 'off'}"><i class="acct-dot"></i> ${esc(STATE_TEXT[st.state]?.(st) || '')}</p>
    <p class="acct-note">Dein Spielstand wird automatisch gespeichert. Auf einem anderen Gerät meldest du dich einfach mit demselben Benutzernamen an.</p>
    <p class="acct-err" role="alert">${esc(formError)}</p>
    <div class="acct-actions">
      <button type="button" class="btn ghost" data-act="signout" ${busy ? 'disabled' : ''}>Abmelden</button>
      <button type="button" class="btn" data-act="sync" ${busy || st.state === 'syncing' ? 'disabled' : ''}>Jetzt synchronisieren</button>
      <button type="button" class="btn primary" data-act="close">Fertig</button>
    </div>
    <p class="acct-note acct-small">Beim Abmelden wird der Spielstand von diesem Gerät entfernt – in deinem Konto bleibt er erhalten.</p>`;
}

function choiceView(st) {
  const c = st.choice || {};
  const line = s => s ? `${s.answered} ${s.answered === 1 ? 'Frage' : 'Fragen'} beantwortet · ${s.coins} ${s.coins === 1 ? 'Münze' : 'Münzen'} · ${s.birds} ${s.birds === 1 ? 'Vogel' : 'Vögel'}` : '';
  return `
    <h2>Welcher Spielstand soll gelten?</h2>
    <p class="acct-lead">Auf diesem Gerät gibt es schon einen Spielstand – und dein Konto <b>${esc(st.user)}</b> hat einen anderen.</p>
    <div class="acct-choices">
      <button type="button" class="acct-choice" data-keep="cloud" ${busy ? 'disabled' : ''}>
        <b>Spielstand aus dem Konto</b><span>${line(c.cloud)}</span>
      </button>
      <button type="button" class="acct-choice" data-keep="device" ${busy ? 'disabled' : ''}>
        <b>Spielstand dieses Geräts</b><span>${line(c.device)}</span>
      </button>
    </div>
    <p class="acct-note">Es geht um Münzen und Garten. Der Lernfortschritt beider Spielstände wird in jedem Fall zusammengeführt – dabei geht nichts verloren.</p>
    <div class="acct-actions"><button type="button" class="btn ghost" data-act="close">Später</button></div>`;
}

function renderDialog() {
  if (!dlg?.open) return;
  const st = getStatus();
  const keepFocus = document.activeElement?.name;
  const values = {};
  dlg.querySelectorAll('input').forEach(i => { values[i.name] = i.value; });
  dlg.querySelector('.acct-body').innerHTML =
    st.state === 'choice' ? choiceView(st)
      : st.state === 'off' || st.state === 'expired' ? signinForm(st)
        : accountView(st);
  dlg.querySelectorAll('input').forEach(i => { if (values[i.name] && !i.readOnly) i.value = values[i.name]; });
  if (keepFocus) dlg.querySelector(`input[name="${keepFocus}"]`)?.focus();
}

function openDialog() {
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.className = 'acct-dialog';
    dlg.innerHTML = '<div class="acct-body"></div>';
    document.body.appendChild(dlg);
    dlg.addEventListener('click', onDialogClick);
    dlg.addEventListener('submit', onSubmit);
    dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });   // click on the backdrop
  }
  formError = '';
  if (!dlg.open) dlg.showModal();
  renderDialog();
  const first = dlg.querySelector('input:not([readonly]), input[name="pass"]');
  if (first && !('ontouchstart' in window)) first.focus();
}

async function onDialogClick(e) {
  const t = e.target.closest('button');
  if (!t || busy) return;
  if (t.dataset.view) { view = t.dataset.view; formError = ''; renderDialog(); return; }
  if (t.dataset.keep) {
    busy = true; renderDialog();
    await resolveChoice(t.dataset.keep);
    busy = false; renderDialog();
    closeSoonIfDone();
    return;
  }
  const act = t.dataset.act;
  if (act === 'close') dlg.close();
  if (act === 'sync') { formError = ''; await syncNow(); renderDialog(); }
  if (act === 'signout') {
    busy = true; renderDialog();
    let r = await signOut();
    if (r.unsynced) {
      busy = false; renderDialog();
      if (!confirm('Einige Änderungen sind noch nicht hochgeladen (keine Verbindung?). Wenn du dich jetzt abmeldest, gehen sie verloren. Trotzdem abmelden?')) return;
      busy = true; renderDialog();
      r = await signOut({ force: true });
    }
    busy = false;
  }
}

async function onSubmit(e) {
  e.preventDefault();
  if (busy) return;
  const f = e.target;
  const user = normalizeUsername(f.user.value), pass = f.pass.value;
  if (view === 'create' && getStatus().state !== 'expired' && f.pass2 && pass !== f.pass2.value) {
    formError = 'Die beiden Passwörter sind nicht gleich.'; renderDialog(); return;
  }
  busy = true; formError = ''; renderDialog();
  const r = await signIn(user, pass, { create: view === 'create' && getStatus().state !== 'expired' });
  busy = false;
  formError = r.error || '';
  renderDialog();
  if (r.ok) closeSoonIfDone();
}

// After signing in (or choosing a save) the dialog shows "Alles gespeichert"
// for a moment and closes — unless the next question is already waiting.
function closeSoonIfDone() {
  const done = () => ['ok', 'pending', 'syncing'].includes(getStatus().state);
  if (done()) setTimeout(() => { if (dlg.open && done()) dlg.close(); }, 900);
}

/* ---------- mount ---------- */
export function mountAccount() {
  if (!document.querySelector('link[data-acct-css]')) {
    const css = document.createElement('link');
    css.rel = 'stylesheet'; css.href = new URL('../../css/account.css', import.meta.url).href; css.dataset.acctCss = '';
    document.head.appendChild(css);
  }
  const header = document.querySelector('header');
  btn = document.createElement('button');
  btn.type = 'button'; btn.className = 'acct-btn'; btn.id = 'acctBtn';
  btn.addEventListener('click', openDialog);
  const coins = document.getElementById('coinDisplay');
  if (coins) coins.after(btn); else header?.appendChild(btn);
  onStatus(st => {
    renderButton(st);
    if (st.state === 'choice' && !dlg?.open) openDialog();
    else renderDialog();
  });
  startCloud();
}
