// The `app` object: tabs, the overlay (lesson → done), course switching and
// the cross-screen actions. Screens never import each other; they reach
// everything through `app`. Only this module swaps lesson and done screen.
import { DEFAULT_COURSE, courseIdOfSrsKey, listSrsCourseIds } from '../core/keys.js';
import { openProgress, reloadProgress, adoptPackedProgress, readProgress } from '../core/srs.js';
import { notifyWalletChanged } from '../core/wallet.js';
import { backfillActivity } from '../core/activity.js';
import { filterQuestions, buildQueue } from '../core/rounds.js';
import { loadRegistry, savedCourseId, saveCourseId } from '../courses/registry.js';
import { loadCourse } from '../courses/loader.js';
import { reloadGarden } from '../garden/store.js';
import { openAccountDialog } from '../cloud/account-ui.js';
import { createSession } from '../quiz/session.js';
import * as pathScreen from '../screens/path.js';
import * as practiceScreen from '../screens/practice.js';
import * as gardenScreen from '../screens/garden.js';
import * as progressScreen from '../screens/progress.js';
import { openLesson } from '../screens/lesson.js';
import { mountDone } from '../screens/done.js';
import { openCoursesSheet } from '../screens/courses-sheet.js';
import { esc } from '../ui/dom.js';
import { toast } from '../ui/components.js';
import { initLayout } from './layout.js';
import { initRouter, pushOverlay, popOverlay } from './router.js';
import * as shell from './shell.js';

const SCREENS = { path: pathScreen, practice: practiceScreen, garden: gardenScreen, progress: progressScreen };

let screenEl = null, overlayEl = null;
let screenCleanup = null;
const listeners = new Map();

// What the overlay holds: null | {kind:'lesson', token, handle} | {kind:'done', token, cleanup}
let overlay = null;
let lastFocus = null;
let switchTicket = 0, switching = false;
let shopTicket = 0;

export const app = {
  courses: [],
  course: null,
  layout: 'compact',
  tab: null,
  params: {},                                       // params of the current tab (go(tab, params))

  on(event, fn) {
    if (!listeners.has(event)) listeners.set(event, new Set());
    listeners.get(event).add(fn);
    return () => listeners.get(event)?.delete(fn);
  },
  emit(event, detail) {
    for (const fn of [...(listeners.get(event) || [])]) {
      try { fn(detail); } catch (e) { console.error(`[app] '${event}' listener failed`, e); }
    }
  },

  go(tab, params) {
    if (!SCREENS[tab] || !app.course) return false;
    if (overlay?.kind === 'lesson') return false;
    if (overlay) closeOverlay();                     // the done screen: leaving it = Weiter
    if (tab === app.tab && !params) return true;
    mountTab(tab, params || {});
    return true;
  },

  refresh() {
    if (app.tab && app.course) mountTab(app.tab, app.params);
  },

  startRound(spec = {}) {
    if (overlay?.kind === 'lesson') { toast('Es läuft schon eine Runde.'); return false; }
    if (switching) { toast('Das Thema wird gerade gewechselt …'); return false; }
    if (!app.course) return false;
    let items;
    if (Array.isArray(spec.items)) items = spec.items;
    else {
      const pool = filterQuestions(app.course.chapters, spec.filter || {});
      items = pool.length ? buildQueue(pool, { scope: spec.scope || 'all', size: spec.size || 0 }) : [];
      if (!items.length) { toast(emptyReason(pool.length ? spec.scope : 'all')); return false; }
    }
    if (!items.length) { toast(emptyReason('all')); return false; }
    let session;
    try { session = createSession({ title: spec.title || app.course.title, items, courseId: app.course.id }); }
    catch (e) { console.error('[app] round could not start', e); toast('Die Runde konnte nicht starten.'); return false; }
    showLesson(session);
    return true;
  },

  async switchCourse(id) {
    if (overlay?.kind === 'lesson') { toast('Beende zuerst die Runde.'); return false; }
    const meta = app.courses.find(c => c.id === id);
    if (!meta) return false;
    if (app.course && id === app.course.id && !switching) { app.go('path'); return true; }
    const ticket = ++switchTicket;
    switching = true;
    let course;
    try { course = await loadCourse(meta); }
    catch (e) {
      console.error('[app] course could not be loaded', e);
      if (ticket === switchTicket) {
        switching = false;
        toast(`„${meta.title}“ konnte nicht geladen werden. Bist du online?`, { ms: 5000 });
      }
      return false;
    }
    if (ticket !== switchTicket) return false;      // a later switch wins
    if (overlay?.kind === 'lesson') { switching = false; return false; }
    // one synchronous step: progress map and course always belong together
    openProgress(course.id);
    app.course = course;
    switching = false;
    saveCourseId(course.id);
    shell.showCourse(course);
    app.emit('course', course);
    if (overlay) closeOverlay();
    mountTab('path', {});
    return true;
  },

  // drop a pending switchCourse (its late result is ignored); the current course stays
  cancelSwitch() {
    if (!switching) return;
    switchTicket++;
    switching = false;
  },

  openCourses() {
    if (overlay?.kind === 'lesson' || !app.courses.length) return false;
    openCoursesSheet(app);
    return true;
  },

  openAccount() {
    openAccountDialog();
  },

  async openShop(section) {
    if (section === 'birds') {
      const shop = await loadShop();
      shop?.openShop('birds');
      return !!shop;
    }
    if (overlay?.kind === 'lesson') return false;
    const ticket = ++shopTicket;
    if (!app.go('garden')) return false;
    // decor placement needs a mounted scene, so the shop waits for it
    const ready = await waitFor(() => sceneMounted(),
      () => ticket !== shopTicket || app.tab !== 'garden' || !!overlay, 25000);
    if (!ready) return false;
    const shop = await loadShop();
    if (!shop || ticket !== shopTicket || app.tab !== 'garden') return false;
    shop.openShop(section);
    return true;
  },
};

/* ---------- tabs ---------- */
function mountTab(tab, params) {
  unmountTab();
  app.tab = tab;
  app.params = params;
  shell.markTab(tab);
  screenEl.replaceChildren();
  screenEl.scrollTop = 0;
  window.scrollTo(0, 0);
  try {
    const cleanup = SCREENS[tab].mount(screenEl, app);
    screenCleanup = typeof cleanup === 'function' ? cleanup : null;
  } catch (e) {
    console.error(`[app] screen '${tab}' failed`, e);
    screenEl.innerHTML = `<div class="screen-error"><p>Diese Ansicht konnte nicht geöffnet werden.</p>
      <button class="btn primary" type="button" data-retry>Nochmal versuchen</button>
      ${app.courses.length ? '<button class="btn" type="button" data-courses>Thema wechseln</button>' : ''}</div>`;
    screenEl.querySelector('[data-retry]').onclick = () => app.refresh();
    const pick = screenEl.querySelector('[data-courses]');
    if (pick) pick.onclick = () => app.openCourses();
  }
}

function unmountTab() {
  const fn = screenCleanup;
  screenCleanup = null;
  if (fn) { try { fn(); } catch (e) { console.error('[app] screen cleanup failed', e); } }
}

/* ---------- overlay: lesson → done ---------- */
function openOverlay() {
  if (overlay) return;
  lastFocus = document.activeElement;
  pushOverlay();
  shell.setCovered(true);
  overlayEl.hidden = false;
}

function clearOverlay() {
  const o = overlay;
  if (!o) return;
  o.token.dead = true;
  try {
    if (o.kind === 'lesson') o.handle?.destroy();
    if (o.kind === 'done') o.cleanup?.();
  } catch (e) { console.error('[app] overlay cleanup failed', e); }
  overlayEl.replaceChildren();
}

function focusOverlay() {
  if (!overlayEl.contains(document.activeElement)) overlayEl.focus({ preventScroll: true });
}

function showLesson(session) {
  if (overlay) clearOverlay(); else openOverlay();
  const token = {};
  overlay = { kind: 'lesson', token, handle: null };
  overlayEl.dataset.kind = 'lesson';
  try {
    overlay.handle = openLesson(overlayEl, app, session, {
      onFinish: summary => { if (!token.dead) finishRound(summary); },
      onQuit: () => { if (!token.dead) closeOverlay(); },
    });
  } catch (e) {
    console.error('[app] lesson failed', e);
    closeOverlay();
    toast('Die Runde konnte nicht starten.');
    return;
  }
  focusOverlay();
}

function finishRound(summary) {
  if (!summary || !summary.seen) { closeOverlay(); return; }   // nothing answered: no done screen
  clearOverlay();
  const token = {};
  overlay = { kind: 'done', token, cleanup: null };
  overlayEl.dataset.kind = 'done';
  try {
    const cleanup = mountDone(overlayEl, app, summary, {
      onContinue: () => { if (!token.dead) closeOverlay(); },
      onRetry: () => { if (!token.dead) retryRound(summary); },
    });
    overlay.cleanup = typeof cleanup === 'function' ? cleanup : null;
  } catch (e) {
    console.error('[app] done screen failed', e);
    closeOverlay();
    return;
  }
  focusOverlay();
}

function retryRound(summary) {
  const items = summary.wrong || [];
  if (!items.length || !app.course) { closeOverlay(); return; }
  let session;
  try { session = createSession({ title: summary.title, items, courseId: app.course.id }); }
  catch (e) { console.error('[app] retry failed', e); closeOverlay(); return; }
  showLesson(session);                              // same history entry
}

function closeOverlay() {
  if (!overlay) return;
  clearOverlay();
  overlay = null;
  delete overlayEl.dataset.kind;
  overlayEl.hidden = true;
  shell.setCovered(false);
  popOverlay();
  const back = lastFocus;
  lastFocus = null;
  if (back && back.isConnected && back !== document.body) back.focus({ preventScroll: true });
  else screenEl.focus({ preventScroll: true });
}

// back gesture while the overlay is open (router re-pushed the entry already)
function overlayBack() {
  if (overlay?.kind === 'lesson') overlay.handle?.requestExit();
  else if (overlay?.kind === 'done') closeOverlay();   // back on done = Weiter
}

function emptyReason(scope) {
  if (scope === 'due') return 'Gerade ist nichts fällig – super!';
  if (scope === 'weak') return 'Keine schwachen Fragen in dieser Auswahl.';
  if (scope === 'new') return 'Alle Fragen dieser Auswahl hast du schon gesehen.';
  return 'Keine Fragen passen zu dieser Auswahl.';
}

/* ---------- garden / shop ---------- */
let shopModule = null;
function loadShop() {
  shopModule = shopModule || import('../garden/shop.js').catch(e => {
    console.error('[app] shop could not be loaded', e);
    shopModule = null;
    return null;
  });
  return shopModule;
}
// the garden screen has its scene mounted
function sceneMounted() {
  return !!screenEl.querySelector('.garden, [data-scene-ready]');
}
function waitFor(ok, cancelled, ms) {
  return new Promise(resolve => {
    const until = Date.now() + ms;
    const tick = () => {
      if (cancelled()) return resolve(false);
      if (ok()) return resolve(true);
      if (Date.now() > until) return resolve(false);
      setTimeout(tick, 100);
    };
    tick();
  });
}

/* ---------- boot steps (called in order by main.js) ---------- */
// 1. layout classes
export function setupLayout() {
  app.layout = initLayout(layout => { app.layout = layout; app.emit('layout', layout); });
}

// 2. shell
export function setupShell() {
  const parts = shell.buildShell(app);
  screenEl = parts.screen;
  overlayEl = parts.overlay;
  initRouter({ onBack: overlayBack });
}

// 3. app listeners: cloud save, other tabs, wallet, garden
let progressTimer = 0;
function progressSoon() {
  clearTimeout(progressTimer);
  progressTimer = setTimeout(() => app.emit('progress'), 60);
}

export function setupListeners() {
  window.addEventListener('cloudsave:applied', e => {
    try { adoptPackedProgress(); } catch (err) { console.error('[app] adopt failed', err); }
    try { reloadProgress(); } catch (err) { console.error(err); }
    try { reloadGarden(); } catch (err) { console.error(err); }
    runBackfill();
    try { notifyWalletChanged(); } catch (err) { console.error(err); }
    shell.updateEggDot();
    app.emit('progress');
    app.emit('cloud', e.detail);
  });
  // another tab answered: the open course re-reads its key itself (core/srs);
  // packed entries an old build wrote into neuroQuizV1 are moved first
  window.addEventListener('storage', e => {
    if (e.storageArea && e.storageArea !== window.localStorage) return;
    const id = e.key === null ? DEFAULT_COURSE : courseIdOfSrsKey(e.key);
    if (!id) return;
    if (id === DEFAULT_COURSE) { try { adoptPackedProgress(); } catch (err) { console.error(err); } }
    try { reloadProgress(); } catch (err) { console.error(err); }
    progressSoon();
  });
  shell.startShellListeners();
}

// days answered on an old build count for the day streak
export function runBackfill() {
  try {
    const ids = new Set([...app.courses.map(c => c.id), ...listSrsCourseIds()]);
    if (!ids.size) ids.add(DEFAULT_COURSE);
    backfillActivity([...ids].map(id => readProgress(id)), new Date());
  } catch (e) { console.error('[app] activity backfill failed', e); }
}

// 4.–7. registry → course (with fallback) → progress → backfill → path.
// → true when the app is up; otherwise the error screen (with retry) is shown.
let loading = false;
export async function loadStart() {
  if (loading) return false;
  loading = true;
  try { return await loadStartOnce(); }
  catch (e) { console.error('[app] boot failed', e); showBootError(e); return false; }
  finally { loading = false; }
}

async function loadStartOnce() {
  screenEl.innerHTML = '<div class="screen-loading" role="status">Wird geladen …</div>';
  let list;
  try { list = await loadRegistry(); }
  catch (e) { console.error('[app] registry failed', e); showBootError(e); return false; }
  app.courses = Array.isArray(list) ? list : [];
  if (!app.courses.length) { showBootError(new Error('Keine Themen gefunden.')); return false; }

  const wanted = app.courses.find(c => c.id === savedCourseId(app.courses)) || app.courses[0];
  let course = null, firstError = null;
  try { course = await loadCourse(wanted); }
  catch (e) { firstError = e; console.error(`[app] course '${wanted.id}' failed`, e); }
  if (!course) {
    // the default course, without forgetting which one was chosen (nq:course stays)
    const fallback = app.courses.find(c => c.id === DEFAULT_COURSE);
    if (fallback && fallback !== wanted) {
      try {
        course = await loadCourse(fallback);
        toast(`„${wanted.title}“ konnte nicht geladen werden. ${fallback.title} ist geöffnet.`, { ms: 6000 });
      } catch (e) { console.error('[app] default course failed', e); }
    }
  }
  if (!course) { showBootError(firstError); return false; }

  try { openProgress(course.id); }
  catch (e) { console.error('[app] progress could not be opened', e); showBootError(e); return false; }
  app.course = course;
  shell.showCourse(course);
  runBackfill();
  // the garden reloads the page to retry a failed download: then it opens again
  mountTab(gardenScreen.takeReload() ? 'garden' : 'path', {});
  return true;
}

function showBootError(err) {
  unmountTab();
  app.tab = null;
  const fileHint = location.protocol === 'file:'
    ? '<p class="boot-hint">Die App lädt Dateien und muss deshalb über HTTP laufen, z.&nbsp;B. mit <kbd>python3 -m http.server 8799</kbd> im Projektordner.</p>'
    : '<p class="boot-hint">Bist du online? Dein Lernstand ist sicher gespeichert.</p>';
  screenEl.innerHTML = `<div class="screen-error" role="alert">
    <h1>Die Lerninhalte konnten nicht geladen werden.</h1>
    ${err?.message ? `<p class="boot-err">${esc(err.message)}</p>` : ''}
    ${fileHint}
    <button class="btn primary" type="button" data-retry>Nochmal versuchen</button>
  </div>`;
  screenEl.querySelector('[data-retry]').onclick = () => loadStart();
}
