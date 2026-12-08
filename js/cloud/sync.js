// Cloud saves: accounts (username + password, Firebase Auth) and syncing the
// local save with one Firestore document per account (saves/{uid}).
//
// The device's localStorage stays the working copy: the app reads and writes
// it as before and works offline. This module
//   • pulls (and merges) when the app starts, when it comes back to the
//     foreground, when the device goes online, and once a minute;
//   • pushes a few seconds after the local save changed, and when the app goes
//     to the background;
//   • writes inside a transaction, and firestore.rules only accept a write that
//     raises `rev` by one — so it never overwrites a save from another device
//     it hasn't merged.
// How two saves are merged: js/cloud/saves.js. After writing localStorage it
// dispatches window 'cloudsave:applied' {parts}; the app reloads what it holds
// in memory (js/app/app.js).
//
// Firebase is only loaded on a device linked to an account, or when someone
// signs in (onboarding.js, or the account dialog after an expired sign-in).
// Default (unnamed) Firebase app, as always: another
// name would change where the sign-in is kept and sign every device out.

import { firebaseConfig, SDK, USER_DOMAIN, USERNAME_RE } from './config.js';
import * as S from './saves.js';

const PUSH_DELAY = 4000;       // ms of quiet after a local change before it is pushed
const MIN_GAP = 8000;          // ms between two syncs started by local changes
const PULL_EVERY = 60000;      // ms between pulls while the app is open and visible
const WATCH_EVERY = 2000;      // ms between checks of the local save for changes

/* ---------- status (for the account button and dialog) ----------
 * state: 'off'      no account on this device
 *        'syncing'  talking to the cloud
 *        'ok'       everything is in the cloud (at = time of the last sync)
 *        'pending'  local changes wait to be pushed
 *        'offline'  no connection; changes are pushed later
 *        'error'    the last sync failed (message in `error`)
 *        'expired'  the device is linked but signed out — sign in again
 *        'choice'   first sign-in on a device with its own save: keep which?
 * choice: {device, cloud} summaries while that question is open (it stays set
 *         through 'syncing', 'offline' and 'error' until it is answered). */
let status = { state: 'off', user: null, at: 0, error: '', choice: null };
const listeners = new Set();
export function getStatus() { return { ...status }; }
export function onStatus(fn) { listeners.add(fn); fn(getStatus()); return () => listeners.delete(fn); }
function setStatus(patch) {
  status = { ...status, ...patch };
  for (const fn of [...listeners]) { try { fn(getStatus()); } catch (e) { console.error(e); } }
}

/* ---------- Firebase (loaded on demand) ---------- */
let fbPromise = null;
function firebase() {
  fbPromise = fbPromise || (async () => {
    const [{ initializeApp }, A, F] = await Promise.all([
      import(`${SDK}/firebase-app.js`),
      import(`${SDK}/firebase-auth.js`),
      import(`${SDK}/firebase-firestore-lite.js`),
    ]);
    const app = initializeApp(firebaseConfig);
    const auth = A.initializeAuth(app, { persistence: [A.indexedDBLocalPersistence, A.browserLocalPersistence] });
    await auth.authStateReady();
    return { A, F, auth, db: F.getFirestore(app) };
  })().catch(e => { fbPromise = null; throw e; });
  return fbPromise;
}

/* ---------- accounts ----------
 * The account is the name in lower case, so signing in works however it is
 * typed. Shown is the spelling from registering, kept as the account's
 * displayName. */
export function normalizeUsername(name) { return String(name || '').trim().toLowerCase(); }
// `saved` if it is a spelling of the same name, else `name`.
function spelling(saved, name) {
  return saved && normalizeUsername(saved) === normalizeUsername(name) ? saved : name;
}
export function usernameProblem(name) {
  const n = normalizeUsername(name);
  if (n.length < 3) return 'Der Benutzername braucht mindestens 3 Zeichen.';
  if (n.length > 20) return 'Der Benutzername darf höchstens 20 Zeichen haben.';
  if (!USERNAME_RE.test(n)) return 'Erlaubt sind Buchstaben a–z, Ziffern, - und _ (keine Umlaute oder Leerzeichen).';
  return '';
}
export function passwordProblem(password) {
  return !password || password.length < 6 ? 'Das Passwort braucht mindestens 6 Zeichen.' : '';
}
const emailOf = name => `${normalizeUsername(name)}@${USER_DOMAIN}`;

const AUTH_ERRORS = {
  'auth/invalid-credential': 'Benutzername oder Passwort stimmt nicht.',
  'auth/invalid-login-credentials': 'Benutzername oder Passwort stimmt nicht.',
  'auth/wrong-password': 'Benutzername oder Passwort stimmt nicht.',
  'auth/user-not-found': 'Benutzername oder Passwort stimmt nicht.',
  'auth/email-already-in-use': 'Diesen Benutzernamen gibt es schon. Bitte wähle einen anderen – oder melde dich an.',
  'auth/weak-password': 'Das Passwort braucht mindestens 6 Zeichen.',
  'auth/too-many-requests': 'Zu viele Versuche. Bitte warte ein paar Minuten.',
  'auth/network-request-failed': 'Keine Verbindung zum Server. Bist du online?',
  'auth/user-disabled': 'Dieses Konto ist gesperrt.',
};
function authMessage(e) {
  return AUTH_ERRORS[e?.code] || `Das hat nicht geklappt (${e?.code || e?.message || 'unbekannter Fehler'}).`;
}
// What kind of problem, so a form can show it next to the right field.
const AUTH_CODES = {
  'auth/invalid-credential': 'credentials', 'auth/invalid-login-credentials': 'credentials',
  'auth/wrong-password': 'credentials', 'auth/user-not-found': 'credentials',
  'auth/email-already-in-use': 'taken', 'auth/weak-password': 'password',
  'auth/too-many-requests': 'rate', 'auth/network-request-failed': 'offline',
};

// Sign in (create = false) or register, then link this device to the account.
// Resolves to { ok: true } or { error: 'message for the player', code }, code one of
// 'username' 'password' 'taken' 'credentials' 'offline' 'rate' 'storage' 'other'.
export async function signIn(username, password, { create = false } = {}) {
  const problem = usernameProblem(username);
  if (problem) return { error: problem, code: 'username' };
  const weak = passwordProblem(password);
  if (weak) return { error: weak, code: 'password' };
  let fb;
  try { fb = await firebase(); } catch (e) { return { error: 'Der Server ist gerade nicht erreichbar. Bist du online?', code: 'offline' }; }
  const { A, auth } = fb;
  const typed = String(username).trim();
  try {
    if (create) await A.createUserWithEmailAndPassword(auth, emailOf(typed), password);
    else await A.signInWithEmailAndPassword(auth, emailOf(typed), password);
  } catch (e) { return { error: authMessage(e), code: AUTH_CODES[e?.code] || 'other' }; }
  const account = auth.currentUser;
  const user = spelling(account.displayName, typed);
  // Accounts from before have no spelling yet: a sign-in with capitals adds it.
  if (create || (!account.displayName && typed !== normalizeUsername(typed))) {
    try { await A.updateProfile(account, { displayName: typed }); }
    catch (e) { console.warn('[cloud] the spelling of the name was not saved', e); }
  }
  const meta = S.readMeta();
  // Same account as before (it had expired): keep the link. Another one: start a
  // new link; the first sync decides what happens to this device's save.
  if (!meta || meta.uid !== auth.currentUser.uid) {
    if (!S.writeMeta({ uid: auth.currentUser.uid, user })) {
      try { await A.signOut(auth); } catch (e) { }
      return { error: 'Auf diesem Gerät ist kein Speicherplatz mehr frei.', code: 'storage' };
    }
    choice = null;
    setStatus({ choice: null });
  }
  metaBroken = false;
  setStatus({ state: 'syncing', user, error: '' });
  startLoops();
  await syncNow();
  return { ok: true };
}

// Sign out and wipe this device's save (it is in the cloud), so the next
// person starts fresh. Changes the cloud does not have yet are pushed first;
// if that fails, returns { unsynced: true } and does nothing unless force is
// set. A forced sign-out keeps a backup of the device's save first (and keeps
// the save if even that cannot be written: { error }).
export async function signOut({ force = false } = {}) {
  if (S.hasUnsynced() && S.readMeta()?.uid) await syncNow();
  if (S.hasUnsynced()) {
    if (!force) return { unsynced: true };
    if (!S.backup({ device: S.readLocal(), reason: 'signout' })) {
      return { error: 'Die Sicherung auf diesem Gerät hat nicht geklappt. Du bleibst angemeldet.' };
    }
  }
  try { const { A, auth } = await firebase(); await A.signOut(auth); } catch (e) { /* offline: the local link is dropped anyway */ }
  stopLoops();
  S.clearLocal();
  location.reload();
  return { ok: true };
}

// 'Gerät trennen' (expired sign-in, e.g. a forgotten password): only the link
// is removed; the save stays on this device and keeps working offline.
export async function unlinkDevice() {
  stopLoops();
  try { if (fbPromise) { const { A, auth } = await firebase(); await A.signOut(auth); } } catch (e) { }
  S.clearMeta();
  choice = null;
  setStatus({ state: 'off', user: null, error: '', choice: null });
  return { ok: true };
}

/* ---------- syncing ---------- */
// For the push timers only: changes since the last finished sync.
function isDirty() {
  const meta = S.readMeta();
  return !!(meta?.base && !S.sameSave(S.readLocal(), meta.base));
}

let running = null, again = false, choice = null, lastSyncAt = 0, metaBroken = false;

// Runs a sync now; while one is running, one more is queued.
export function syncNow() {
  if (running) { again = true; return running; }
  running = (async () => {
    try { do { again = false; await syncOnce(); } while (again); }
    catch (e) { console.error('[cloud] sync failed', e); setStatus({ state: 'error', error: e?.message || String(e) }); }
    finally { running = null; lastSyncAt = Date.now(); }
  })();
  return running;
}

// First sign-in on a device that has a save of its own, and the account
// already has a different one: keep 'cloud' or 'device' garden and coins
// (learning progress and daily activity are merged either way).
export function resolveChoice(keep) {
  choice = keep === 'device' ? 'device' : 'cloud';
  return syncNow();
}

async function syncOnce() {
  if (metaBroken) return;
  const meta = S.readMeta();
  if (!meta?.uid) { setStatus({ state: 'off', user: null, choice: null }); return; }
  let fb;
  try { fb = await firebase(); } catch (e) { setStatus({ state: 'offline', user: meta.user }); return; }
  const { F, auth, db } = fb;
  const user = auth.currentUser;
  if (!user || user.uid !== meta.uid) { setStatus({ state: 'expired', user: meta.user }); return; }
  meta.user = spelling(user.displayName, meta.user);   // may come from another device
  if (navigator.onLine === false) { setStatus({ state: 'offline', user: meta.user }); return; }
  setStatus({ state: 'syncing', user: meta.user, error: '' });

  const ref = F.doc(db, 'saves', user.uid);
  const keep = choice;
  let local = null, out;
  try {
    out = await F.runTransaction(db, async tx => {
      const snap = await tx.get(ref);
      const remote = snap.exists() ? snap.data() : null;
      local = S.readLocal();
      const m = S.readMeta();                     // another tab may have synced meanwhile
      const p = S.decide(local, remote, m?.uid === user.uid ? m : null, keep);
      if (p.needsChoice) return { needsChoice: true, remote: S.pick(remote) };
      // A "which save?" answer: keep both saves as they were, in case the
      // choice was wrong, before anything is written (no backup, no write).
      if (p.firstLink && !S.backup({ device: local, cloud: S.pick(remote), reason: 'choice' })) {
        throw new Error('Speicher voll');
      }
      let rev = remote ? remote.rev : 0;
      if (p.push) {
        rev += 1;
        tx.set(ref, { ...S.pick(p.result), rev, user: meta.user, updatedAt: F.serverTimestamp() });
      }
      return { result: S.pick(p.result), rev, remote: remote && S.pick(remote) };
    });
  } catch (e) {
    const offline = e?.code === 'unavailable' || navigator.onLine === false;
    if (!offline) console.error('[cloud] sync failed', e);
    setStatus(offline ? { state: 'offline' } : { state: 'error', error: e?.code || e?.message || String(e) });
    return;
  }

  if (out.needsChoice) {
    setStatus({ state: 'choice', choice: { device: S.summarize(local), cloud: S.summarize(out.remote) } });
    return;
  }
  if (keep) choice = null;
  apply(local, out.result, out.rev, meta);
}

// The cloud now holds `result` at revision `rev`. Bring this device there too —
// on top of anything the player did while the sync was running.
function apply(localAtSync, result, rev, meta) {
  const r = S.applyResult(localAtSync, result, rev, meta);
  if (r.wrote.length) window.dispatchEvent(new CustomEvent('cloudsave:applied', { detail: { parts: r.wrote } }));
  if (!r.metaOk) {
    // Without a saved link the next merge would start from an old base and
    // count the same coins twice: stop until the app is opened again.
    metaBroken = true;
    stopLoops();
    setStatus({ state: 'error', error: 'Speicher voll', choice: null });
    return;
  }
  if (r.failed.length) {
    setStatus({ state: 'error', error: 'Speichern auf diesem Gerät hat nicht geklappt', choice: null });
    return;
  }
  if (isDirty()) { setStatus({ state: 'pending', at: Date.now(), choice: null }); schedulePush(); }
  else setStatus({ state: 'ok', at: Date.now(), choice: null });
}

/* ---------- when to sync ---------- */
let watchTimer = 0, pullTimer = 0, pushTimer = 0, lastSeen = null, loopsOn = false;

function schedulePush(delay = PUSH_DELAY) {
  clearTimeout(pushTimer);
  const wait = Math.max(delay, MIN_GAP - (Date.now() - lastSyncAt));
  pushTimer = setTimeout(() => { if (isDirty()) syncNow(); }, wait);
}

// Watch the local save; push once it has been quiet for PUSH_DELAY.
function watch() {
  const cur = JSON.stringify(S.readLocal());
  if (cur !== lastSeen) {
    lastSeen = cur;
    if (isDirty()) {
      if (status.state === 'ok') setStatus({ state: 'pending' });
      schedulePush();
    }
  }
}

function onVisibility() {
  if (document.visibilityState === 'hidden') { if (isDirty()) syncNow(); }
  else if (Date.now() - lastSyncAt > 30000) syncNow();
}
function onOnline() { syncNow(); }

function startLoops() {
  if (loopsOn) return;
  loopsOn = true;
  lastSeen = JSON.stringify(S.readLocal());
  watchTimer = setInterval(watch, WATCH_EVERY);
  pullTimer = setInterval(() => { if (document.visibilityState === 'visible') syncNow(); }, PULL_EVERY);
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('online', onOnline);
}
function stopLoops() {
  loopsOn = false;
  clearInterval(watchTimer); clearInterval(pullTimer); clearTimeout(pushTimer);
  document.removeEventListener('visibilitychange', onVisibility);
  window.removeEventListener('online', onOnline);
}

// On app start: a linked device syncs right away (the app has already started
// from the local save, so nothing waits for the network).
export function startCloud() {
  const meta = S.readMeta();
  if (!meta?.uid) { setStatus({ state: 'off', user: null }); return; }
  setStatus({ state: 'syncing', user: meta.user });
  startLoops();
  syncNow();
}
