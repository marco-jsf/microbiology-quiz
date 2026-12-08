// The onboarding: welcome → "Konto erstellen" or "Willkommen zurück!" → (after
// registering) "Konto erstellt" → the app. Every player has an account.
//
// The gate: the onboarding covers the app exactly while this device is not
// linked to an account (no uid in the sync meta, saves.readMeta()). A linked
// device never sees it, also offline or with an expired sign-in (the account
// dialog handles that). It is checked
//   • at boot (index.html already hid the app before the first paint: html.ob-gate),
//   • on every sync status change ("Gerät trennen", a link that could not be saved),
//   • when another tab links or unlinks this device (storage event on the meta key).
// While its own signIn() runs it waits for the result: registering ends on the
// "Konto erstellt" screen, signing in goes straight to the app.
//
// Not a <dialog>: the account dialog ("Welcher Spielstand soll gelten?") and the
// update prompt of pwa.js must be able to open on top. The app behind is hidden
// with visibility (css/onboarding.css), never by making .wrap inert (pwa.js
// reads that as "busy").
//
//   initOnboarding()   once, at boot, before the course loads
//   onboardingOpen()   → true while it covers the app

import { onStatus, startCloud, signIn, usernameProblem, passwordProblem, normalizeUsername } from './sync.js';
import { readMeta } from './saves.js';
import { KEYS } from '../core/keys.js';
import { esc } from '../ui/dom.js';
import { mascot } from '../ui/mascot.js';

const GATE = 'ob-gate';            // on <html>: the app is hidden (also set by index.html)

const TEXT = {
  userRule: '3–20 Zeichen: a–z, Ziffern, - und _',
  passRule: 'Mindestens 6 Zeichen',
  notSame: 'Die Passwörter sind nicht gleich.',
  taken: 'Diesen Namen gibt es schon. Wähle einen anderen oder melde dich an.',
};

/* ---------- artwork ---------- */
const STROKE = 'fill="none" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"';
const ico = (size, color, body) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" focusable="false" ${STROKE} stroke="${color}">${body}</svg>`;
const FAINT = 'var(--c-faint)';
const ICON = {
  back: ico(26, 'var(--c-primary-edge)', '<path d="M14.5 5l-7 7 7 7"/>'),
  user: ico(22, FAINT, '<circle cx="12" cy="8" r="4"/><path d="M4.5 20c1.4-3.8 4.2-5.5 7.5-5.5s6.1 1.7 7.5 5.5"/>'),
  lock: ico(22, FAINT, '<rect x="5" y="10.5" width="14" height="10" rx="3"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>'),
  eye: ico(22, FAINT, '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>'),
  eyeOff: ico(22, 'var(--c-primary)', '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/><path d="M4 20L20 4"/>'),
  check: ico(16, '#fff', '<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
};

const SKY = `<div class="ob-sky" aria-hidden="true"><div class="ob-sky-box">
  <i class="ob-bub ob-b1 ob-drift-a"></i><i class="ob-bub ob-b2 ob-drift-b"></i><i class="ob-bub ob-b3 ob-drift-b"></i>
  <i class="ob-bub ob-b4 ob-drift-a"></i><i class="ob-dia ob-d1 ob-twinkle-a"></i><i class="ob-dia ob-d2 ob-twinkle-b"></i>
</div></div>`;

/* ---------- screens ---------- */
function welcomeHtml() {
  return `<div class="ob-col ob-hero">
    <img class="ob-logo" src="assets/brand/unitori.svg" alt="Unitori" width="187" height="50">
    <div class="ob-stage">
      <button type="button" class="ob-tori" data-act="replay" aria-label="Tori noch einmal winken lassen">${mascot({ anim: 'wave', className: 'ob-mascot-hero' })}</button>
    </div>
    <h1 class="ob-claim ob-welcome-claim" tabindex="-1">Spielend leicht für <span>Klausuren</span> lernen.</h1>
    <button type="button" class="btn primary ob-btn" data-act="register">Los geht’s</button>
    <button type="button" class="ob-link ob-link-hero" data-act="login">Ich habe schon ein Konto</button>
  </div>`;
}

function createdHtml(user) {
  return `<div class="ob-col ob-hero">
    <p class="ob-brand ob-brand-sm">Konto erstellt</p>
    <div class="ob-stage">
      <button type="button" class="ob-tori" data-act="replay" aria-label="Tori noch einmal jubeln lassen">${mascot({ anim: 'cheer', className: 'ob-mascot-created' })}</button>
    </div>
    <h1 class="ob-claim" tabindex="-1">Willkommen im Schwarm, <span>${esc(user)}</span>!</h1>
    <p class="ob-sub">Dein Fortschritt ist jetzt auf all deinen Geräten dabei.</p>
    <button type="button" class="btn primary ob-btn" data-act="done">Weiter</button>
    <div class="ob-tail"></div>
  </div>`;
}

const field = ({ name, type, icon, label, auto, hint, check = false, eye = false }) => `
  <div class="ob-field" data-for="${name}">
    ${icon}
    <input class="ob-in" id="ob-${name}" name="${name}" type="${type}" placeholder="${label}" aria-label="${label}"
      autocomplete="${auto}" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="${hint}"
      aria-describedby="ob-${name}-err">
    ${eye ? `<button type="button" class="ob-eye" data-act="eye" aria-label="Passwort anzeigen">${ICON.eye}${ICON.eyeOff}</button>` : ''}
    ${check ? `<span class="ob-ok" hidden>${ICON.check}</span>` : ''}
  </div>
  <p class="ob-ferr" id="ob-${name}-err" role="alert" hidden></p>`;

function formHtml(kind) {
  const create = kind === 'register';
  return `<div class="ob-col ob-formscreen">
    <button type="button" class="ob-back" data-act="back" aria-label="Zurück">${ICON.back}</button>
    <div class="ob-tori-small">${mascot({ anim: 'idle', className: 'ob-mascot-form' })}</div>
    <h1 class="ob-title" tabindex="-1">${create ? 'Konto erstellen' : 'Willkommen zurück!'}</h1>
    <form class="ob-form" novalidate data-kind="${kind}">
      <div class="ob-fields">
        ${field({ name: 'username', type: 'text', icon: ICON.user, label: 'Benutzername', auto: 'username', hint: 'next', check: create })}
        ${field({ name: 'password', type: 'password', icon: ICON.lock, label: create ? 'Passwort (ab 6 Zeichen)' : 'Passwort',
          auto: create ? 'new-password' : 'current-password', hint: create ? 'next' : 'go', eye: true })}
        ${create ? field({ name: 'password2', type: 'password', icon: ICON.lock, label: 'Passwort wiederholen', auto: 'new-password', hint: 'go', check: true }) : ''}
      </div>
      <p class="ob-err" role="alert" hidden></p>
      <div class="ob-grow"></div>
      <button type="submit" class="btn primary ob-btn" disabled>${create ? 'Konto erstellen' : 'Anmelden'}</button>
      <button type="button" class="ob-link" data-act="${create ? 'login' : 'register'}">${create ? 'Ich habe schon ein Konto' : 'Neues Konto erstellen'}</button>
    </form>
  </div>`;
}

/* ---------- state ---------- */
let root = null;          // div.ob while it is shown
let screen = '';          // 'welcome' | 'register' | 'login' | 'created'
let signing = false;      // our own signIn() is running: the gate waits for its result
let lastUid = null;       // to see another tab link or unlink this device
let form = null;          // per form screen: {el, kind, focused, show, taken, server: {field, msg}}
let replayTimer = 0;

function uid() {
  try { return readMeta()?.uid || null; } catch (e) { return null; }
}

export function onboardingOpen() { return !!root; }

function setGate(on) { document.documentElement.classList.toggle(GATE, on); }

// Shows or hides the onboarding to match the link of this device.
function evaluate() {
  lastUid = uid();
  if (signing) return;
  if (!lastUid) { if (!root) open(); }
  else if (root && screen !== 'created') close();
}

function open() {
  root = document.createElement('div');
  root.className = 'ob';
  root.tabIndex = -1;
  root.innerHTML = `${SKY}<div class="ob-screen"></div>`;
  root.addEventListener('click', onClick);
  root.addEventListener('mousedown', onMouseDown);
  root.addEventListener('keydown', onKeyDown);
  document.body.appendChild(root);
  setGate(true);
  show('welcome', { focus: false });
  root.focus({ preventScroll: true });      // out of the hidden app (keys stay with the onboarding)
}

function close() {
  if (!root) return;
  const hadFocus = root.contains(document.activeElement);
  clearTimeout(replayTimer);
  root.remove();
  root = null; screen = ''; form = null;
  setGate(false);
  if (hadFocus && !document.querySelector('dialog[open]')) document.getElementById('screen')?.focus({ preventScroll: true });
}

// Weiter on "Konto erstellt" (or a sign-in): into the app, unless the device was unlinked meanwhile.
function finish() {
  close();
  evaluate();
}

function show(name, { focus = true, user = '' } = {}) {
  if (!root) return;
  screen = name;
  form = null;
  clearTimeout(replayTimer);
  const host = root.querySelector('.ob-screen');
  host.innerHTML = name === 'welcome' ? welcomeHtml() : name === 'created' ? createdHtml(user) : formHtml(name);
  root.scrollTop = 0;
  if (name === 'register' || name === 'login') setupForm(host.querySelector('form'), name);
  if (!focus) return;
  const first = host.querySelector('.ob-in');
  // touch devices: no keyboard popping up by itself
  if (first && !('ontouchstart' in window)) first.focus();
  else host.querySelector('h1')?.focus({ preventScroll: true });
}

/* ---------- events ---------- */
function onClick(e) {
  const b = e.target.closest('button[data-act]');
  if (!b || !root.contains(b) || b.disabled) return;
  const act = b.dataset.act;
  if (act === 'replay') replay(b.querySelector('.mascot'));
  else if (act === 'register' || act === 'login') { if (!signing) show(act); }
  else if (act === 'back') { if (!signing) show('welcome'); }
  else if (act === 'done') finish();
  else if (act === 'eye') toggleShow();
}

// the eye button must not take the focus from the password field (Tori would open his eyes)
function onMouseDown(e) {
  if (e.target.closest('.ob-eye') && form?.el.contains(document.activeElement)) e.preventDefault();
}

function onKeyDown(e) {
  if (e.key === 'Escape' && form && !signing && !document.querySelector('dialog[open]')) {
    e.preventDefault();
    show('welcome');
  }
}

// tap on Tori: the same animation once more
function replay(m) {
  if (!m) return;
  const anim = m.dataset.anim;
  if (anim === 'idle') return;
  clearTimeout(replayTimer);
  m.dataset.anim = 'idle';
  replayTimer = setTimeout(() => { m.dataset.anim = anim; }, 40);
}

/* ---------- forms ---------- */
function setupForm(el, kind) {
  form = { el, kind, focused: '', show: false, taken: '', server: null, formError: '' };
  // Replacing the screen blurs the focused field, after `form` has moved on: such late events are ignored.
  const live = () => form?.el === el;
  el.addEventListener('input', () => {
    if (!live()) return;
    form.server = null;
    form.formError = '';
    update();
  });
  el.addEventListener('focusin', e => { if (!live()) return; form.focused = e.target.name || ''; update(); });
  el.addEventListener('focusout', e => {
    if (!live()) return;
    const next = e.relatedTarget;
    form.focused = next && el.contains(next) ? next.name || '' : '';
    update();
  });
  el.addEventListener('keydown', e => {
    // Enter on a field while the form is not ready yet: on to the next field
    if (e.key !== 'Enter' || e.isComposing || !e.target.matches('.ob-in')) return;
    if (!el.querySelector('[type="submit"]').disabled) return;     // ready: the browser submits
    e.preventDefault();
    const inputs = [...el.querySelectorAll('.ob-in')];
    const next = inputs[inputs.indexOf(e.target) + 1];
    if (next) next.focus();
  });
  el.addEventListener('submit', onSubmit);
  update();
}

function values() {
  const f = form.el.elements;
  return { user: f.username.value, pass: f.password.value, pass2: f.password2 ? f.password2.value : '' };
}

// Everything the form shows follows from its values: nothing is rebuilt, so
// focus and typed text always stay.
function compute() {
  const { user, pass, pass2 } = values();
  const typing = name => form.focused === name;
  const server = name => (form.server?.field === name ? form.server.msg : '');
  const passOk = !passwordProblem(pass);
  if (form.kind === 'login') {
    return {
      errors: { username: server('username'), password: server('password') },
      checks: {},
      ready: !!user.trim() && passOk,
    };
  }
  const taken = !!form.taken && normalizeUsername(user) === form.taken;
  const userOk = !usernameProblem(user) && !taken;
  const same = passOk && pass2 === pass;
  return {
    errors: {
      username: taken ? TEXT.taken : user && !userOk && !typing('username') ? TEXT.userRule : server('username'),
      password: pass && !passOk && !typing('password') ? TEXT.passRule : server('password'),
      password2: pass2 && pass2 !== pass && !typing('password2') ? TEXT.notSame : '',
    },
    checks: { username: userOk, password2: same },
    ready: userOk && same,
  };
}

function update() {
  if (!form) return;
  const el = form.el;
  const { errors, checks, ready } = compute();
  for (const [name, msg] of Object.entries(errors)) {
    const input = el.elements[name];
    if (!input) continue;
    const box = input.closest('.ob-field');
    box.classList.toggle('is-error', !!msg);
    input.setAttribute('aria-invalid', msg ? 'true' : 'false');
    const p = el.querySelector(`#ob-${name}-err`);
    if (p.textContent !== msg) p.textContent = msg;
    p.hidden = !msg;
    const ok = box.querySelector('.ob-ok');
    if (ok) ok.hidden = !checks[name];
  }
  const err = el.querySelector('.ob-err');
  if (err.textContent !== form.formError) err.textContent = form.formError;
  err.hidden = !form.formError;

  for (const p of el.querySelectorAll('input[name^="password"]')) {
    const type = form.show ? 'text' : 'password';
    if (p.type !== type) p.type = type;
  }
  const eye = el.querySelector('.ob-eye');
  eye.setAttribute('aria-label', form.show ? 'Passwort verbergen' : 'Passwort anzeigen');
  eye.classList.toggle('is-on', form.show);

  const submit = el.querySelector('[type="submit"]');
  submit.disabled = !ready || signing;
  submit.textContent = signing ? 'Einen Moment …' : form.kind === 'register' ? 'Konto erstellen' : 'Anmelden';
  el.setAttribute('aria-busy', signing ? 'true' : 'false');
  for (const b of root.querySelectorAll('[data-act="back"], .ob-form .ob-link')) b.disabled = signing;

  // Tori closes his eyes while a hidden password is typed
  const shy = !form.show && /^password/.test(form.focused);
  const m = root.querySelector('.ob-tori-small .mascot');
  if (m) { if (shy) m.dataset.pose = 'shy'; else delete m.dataset.pose; }
}

function toggleShow() {
  if (!form) return;
  form.show = !form.show;
  update();
}

async function onSubmit(e) {
  e.preventDefault();
  if (!form || signing) return;
  const current = form;
  if (!compute().ready) return;
  const { user, pass } = values();
  const create = current.kind === 'register';
  current.server = null;
  current.formError = '';
  signing = true;
  update();
  let r;
  try { r = await signIn(user, pass, { create }); }
  catch (err) { console.error('[onboarding] sign-in failed', err); r = { error: 'Das hat nicht geklappt. Bitte versuch es noch einmal.', code: 'other' }; }
  signing = false;
  if (r.ok) {
    if (create && root) show('created', { user: normalizeUsername(user) });
    else finish();
    return;
  }
  if (form === current) {
    if (r.code === 'taken') current.taken = normalizeUsername(user);
    else if (r.code === 'credentials' || r.code === 'password') current.server = { field: 'password', msg: r.error };
    else if (r.code === 'username') current.server = { field: 'username', msg: r.error };
    else current.formError = r.error || 'Das hat nicht geklappt.';
    update();
    const bad = r.code === 'taken' || r.code === 'username' ? 'username' : r.code === 'credentials' || r.code === 'password' ? 'password' : '';
    if (bad) current.el.elements[bad].focus();
  }
  evaluate();          // another tab may have linked this device meanwhile
}

/* ---------- API ---------- */
let started = false;
export function initOnboarding() {
  if (started) return;
  started = true;
  try {
    evaluate();
    onStatus(() => evaluate());
    window.addEventListener('storage', e => {
      if (e.storageArea && e.storageArea !== window.localStorage) return;
      if (e.key !== null && e.key !== KEYS.cloud) return;
      const before = lastUid;
      if (uid() === before) return;        // a sync rewrote the link: nothing changed for us
      // another tab linked or unlinked this device: sync (or stop) here too
      try { startCloud(); } catch (err) { console.error('[onboarding] cloud start failed', err); }
      evaluate();
    });
  } catch (e) {
    // never leave the app hidden behind a broken onboarding
    console.error('[onboarding] failed', e);
    try { root?.remove(); } catch (err) { }
    root = null;
    setGate(false);
  }
}
