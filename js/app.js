import { loadChapters } from './data.js';
import * as engine from './engine.js';
import * as qt from './qtypes.js';
import { quizCardHTML, feedbackHTML, dashboardHTML } from './render.js';
import { mountGarden as mount2D, unmountGarden as unmount2D } from './garden.js';
import { warmEggs, listEggs, isEggReady, readyEggCount, onGardenChange } from './garden-store.js';
import { mountAccount } from './cloud/account-ui.js';

const $ = s => document.querySelector(s);
const view = $('#view');
// Phone layout (css/mobile.css): Üben is a start screen, each round runs in focus mode.
const COMPACT_MQ = matchMedia('(max-width:700px), (max-height:500px) and (pointer:coarse)');
const compact = () => COMPACT_MQ.matches;

const PREF_KEY = 'neuroQuizPrefs';
const prefs = (() => { try { return JSON.parse(localStorage.getItem(PREF_KEY)) || {}; } catch (e) { return {}; } })();
function savePrefs() {
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify({
      chapterSel: state.chapterSel, topicSel: state.topicSel, format: state.format,
      scope: state.scope, examOnly: state.examOnly, size: state.size
    }));
  } catch (e) { }
}

const state = {
  chapters: [], mode: 'quiz',
  // phones: 'home' = start screen, 'round' = answering (focus mode). Wider screens are always 'round'.
  phase: 'round',
  chapterSel: prefs.chapterSel || 'mixed', topicSel: prefs.topicSel || '', format: prefs.format || 'all',
  scope: prefs.scope || 'all', examOnly: !!prefs.examOnly, size: prefs.size ?? 30,
  pool: [], queue: [], idx: 0, current: null, st: null, answered: false,
  session: { seen: 0, scoreSum: 0, coins: 0 }
};

/* ---------- pool / session ---------- */
function filteredQuestions() {
  const chaps = state.chapterSel === 'mixed' ? state.chapters : state.chapters.filter(c => c.id === state.chapterSel);
  const types = state.format === 'all' ? null : qt.FORMAT_GROUPS[state.format].types;
  const items = [];
  for (const c of chaps) {
    for (const q of c.questions) {
      if (state.topicSel && state.chapterSel !== 'mixed' && q.topic !== state.topicSel) continue;
      if (types && !types.includes(q.type)) continue;
      if (state.examOnly && q.source !== 'exam') continue;
      items.push({ ...q, chapter: c.id, chapterTitle: c.title, chapterShort: c.short, chapterColor: c.color });
    }
  }
  return items;
}
function buildSession() {
  state.pool = filteredQuestions();
  state.queue = engine.buildQueue(state.pool, { scope: state.scope, size: state.size }).map(qt.prepare);
  state.idx = 0; state.answered = false;
  state.session = { seen: 0, scoreSum: 0, coins: 0 };
}

/* ---------- statbar ---------- */
function renderStatbar() {
  const weak = state.pool.filter(it => engine.isWeak(it.id)).length;
  const due = state.pool.filter(it => engine.isDue(it.id)).length;
  const acc = state.session.seen ? Math.round(100 * state.session.scoreSum / state.session.seen) : 0;
  const html = `
    <div class="stat"><div class="n">${state.queue.length}<span class="of">/${state.pool.length}</span></div><div class="l">Diese Runde / Auswahl</div></div>
    <div class="stat"><div class="n">${state.session.seen}</div><div class="l">Beantwortet</div></div>
    <div class="stat"><div class="n" style="color:${acc >= 70 ? 'var(--good)' : acc >= 40 ? 'var(--warn)' : 'var(--bad)'}">${acc}%</div><div class="l">Ø Punkte</div></div>
    <div class="stat"><div class="n" style="color:var(--warn)">${weak}</div><div class="l">Schwach · ${due} fällig</div></div>`;
  $('#statbar').innerHTML = html;
  // phones: progress bar + "3/30" in the bar on top of a round
  const total = state.queue.length;
  const done = Math.min(total, state.idx + (state.answered ? 1 : 0));
  $('#roundFill').style.width = total ? `${(100 * done / total).toFixed(1)}%` : '0';
  $('#roundCount').textContent = total ? `${Math.min(state.idx + 1, total)}/${total}` : '';
  $('#roundBar').setAttribute('aria-valuemax', total);
  $('#roundBar').setAttribute('aria-valuenow', done);
}

/* ---------- render ---------- */
function render() {
  syncBody();
  if (state.mode === 'garden') return;
  if (state.mode === 'dash') { view.innerHTML = dashboardHTML(state.chapters, { collapsed: compact() }); $('#statbar').innerHTML = ''; return; }
  if (state.phase === 'home') {
    if (compact()) return renderHome();
    state.phase = 'round'; syncBody();   // wider screens have no start screen
  }
  if (!state.queue.length) return renderEmpty();
  if (state.idx >= state.queue.length) return renderDone();
  const item = state.queue[state.idx];
  state.current = item; state.answered = false;
  state.st = qt.createState(item);
  view.innerHTML = quizCardHTML(item, state.st, state.idx, state.queue.length);
  qt.sync(item, state.st, view);
  updateActionBtn();
  renderStatbar();
  // phones: jump straight to the new question (a smooth scroll from the bottom of a long card drags)
  window.scrollTo({ top: 0, behavior: COMPACT_MQ.matches ? 'auto' : 'smooth' });
}
function rerenderInteract() {
  const item = state.current;
  $('#qinteract').innerHTML = qt.bodyHTML(item, state.st);
  $('#qhint').textContent = qt.hintFor(item, state.st);
  qt.sync(item, state.st, view);
  updateActionBtn();
}
function updateActionBtn() {
  const b = $('#actionBtn'); if (!b || state.answered) return;
  b.textContent = qt.actionLabel(state.current, state.st);
  b.disabled = !qt.canAct(state.current, state.st);
}
function emptyReason() {
  return state.scope === 'due' ? 'Gerade ist nichts fällig – super!' : state.scope === 'weak' ? 'Keine schwachen Fragen in dieser Auswahl.' :
    state.scope === 'new' ? 'Alle Fragen dieser Auswahl hast du schon gesehen.' : 'Keine Fragen passen zu diesen Filtern.';
}
function renderEmpty() {
  view.innerHTML = `<div class="empty">${emptyReason()}<br><br><button class="btn" id="resetFiltersBtn">Filter zurücksetzen</button></div>`;
  renderStatbar();
}
// Phones: the start screen is the settings (index.html) and "Runde starten · N Fragen".
// How many questions each "Auswahl" holds is shown in its button.
function renderHome() {
  state.current = null;   // no question on screen: keys and taps must not answer one
  const pool = state.pool, n = state.queue.length;
  const count = { all: pool.length, new: 0, weak: 0, due: 0 };
  for (const it of pool) {
    if (engine.isNew(it.id)) count.new++;
    if (engine.isWeak(it.id)) count.weak++;
    if (engine.isDue(it.id)) count.due++;
  }
  document.querySelectorAll('#scopePill button').forEach(b => {
    let pc = b.querySelector('.pc');
    if (!pc) { pc = document.createElement('span'); pc.className = 'pc'; b.append(pc); }
    pc.textContent = count[b.dataset.s];
  });
  view.innerHTML = n ? '' : `<div class="home-empty">${emptyReason()} <button class="btn" id="resetFiltersBtn">Filter zurücksetzen</button></div>`;
  const btn = $('#startBtn');
  btn.disabled = !n;
  btn.textContent = n ? `Runde starten · ${n} ${n === 1 ? 'Frage' : 'Fragen'}` : 'Keine Fragen';
}
function renderDone() {
  const { seen, scoreSum, coins } = state.session;
  const phone = compact();
  // everything skipped: nothing to celebrate or sum up — phones go straight back to the start screen
  if (!seen && phone && state.phase === 'round') return leaveRound();
  const acc = seen ? Math.round(100 * scoreSum / seen) : 0;
  view.innerHTML = `<div class="card done-card"><div class="card-body">
      ${seen ? '<div class="done-emoji">🎉</div><h2>Runde geschafft!</h2>' : '<h2>Runde beendet</h2>'}
      ${seen ? `<div class="done-figs">
        <div><b>${seen}</b><span>beantwortet</span></div>
        <div><b style="color:${acc >= 70 ? 'var(--good)' : 'var(--warn)'}">${acc}%</b><span>Ø Punkte</span></div>
        ${coins ? `<div><b style="color:#ffd76b">+${coins}</b><span>Münzen</span></div>` : ''}
      </div>` : ''}
      <div class="actions">
        ${phone ? '<button class="btn primary" id="homeBtn">Weiter</button>' : '<button class="btn primary" id="againBtn">Neue Runde</button>'}
        <button class="btn" id="weakBtn">Schwache Fragen üben</button>
      </div></div></div>`;
  renderStatbar();
}

function submit() {
  const item = state.current, st = state.st;
  if (qt.preSubmit(item, st, view)) {
    qt.sync(item, st, view); updateActionBtn();
    $('#openSol')?.scrollIntoView({ behavior: 'smooth', block: compact() ? 'start' : 'nearest' });   // the checklist to tick off
    return;
  }
  const score = qt.score(item, st);
  const grade = engine.gradeScore(item.id, score);
  const reward = engine.awardCoins(score, { ...grade, weight: item.type === 'label' ? 2 : 1 });
  const hatchReady = warmEggs(score);   // every answer warms the eggs in the garden nest
  state.session.seen++; state.session.scoreSum += score; state.session.coins += reward.total; state.answered = true;
  qt.reveal(item, st, view);
  const fb = $('#fb'); const r = feedbackHTML(item, score, reward);
  fb.className = `fb show ${r.cls}${r.hasBody ? ' has-body' : ''}`; fb.innerHTML = r.html;
  const eggNote = eggLine(hatchReady);
  if (eggNote) fb.querySelector('.score')?.insertAdjacentHTML('beforeend', eggNote);
  // phones: the verdict shows in the bottom bar, right above "Weiter"
  const act = $('#act');
  act.classList.add('res-' + r.cls);
  act.insertAdjacentHTML('afterbegin', `<div class="act-res" role="status">${fb.querySelector('.score').innerHTML}</div>`);
  const b = $('#actionBtn');
  b.disabled = false; b.textContent = state.idx + 1 >= state.queue.length ? 'Fertig' : 'Weiter';
  const skip = $('#skipBtn'); if (skip) skip.remove();
  updateCoinDisplay(reward.total);
  if (hatchReady.length) eggReadyToast(hatchReady.length);
  renderStatbar();
  if (!compact()) { fb.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); return; }
  // Phones: the verdict is in the bottom bar already. Only nudge the page so the start of the
  // explanation peeks out above it — never so far that your own (now marked) answers scroll away.
  if (!r.hasBody) return;
  const barTop = innerHeight - act.offsetHeight;
  const want = fb.getBoundingClientRect().top - (barTop - 90);
  const room = $('#qinteract').getBoundingClientRect().top - ($('header').offsetHeight + 8);
  const dy = Math.min(want, room);
  if (dy > 0) window.scrollBy({ top: dy, behavior: 'smooth' });
}
function next() { state.idx++; render(); }

/* ---------- coin display ---------- */
function updateCoinDisplay(justEarned = 0) {
  const el = $('#coinCount'); if (!el) return;
  el.textContent = engine.getCoins();
  if (justEarned > 0) {
    const badge = $('#coinDisplay');
    badge.classList.remove('bump'); void badge.offsetWidth; badge.classList.add('bump');
    const toast = document.createElement('span');
    toast.className = 'coin-toast'; toast.textContent = '+' + justEarned;
    badge.appendChild(toast);
    setTimeout(() => toast.remove(), 1400);
  }
}

/* ---------- garden eggs (warmed by answering) ---------- */
// Small note in the feedback line: how close the nearest egg is to hatching.
function eggLine(justReady) {
  const eggs = listEggs();
  if (!eggs.length) return '';
  if (justReady.length) return ` <span class="egg-earn">🥚 ${justReady.length > 1 ? 'Eier sind' : 'Ein Ei ist'} bereit zum Schlüpfen!</span>`;
  const waiting = eggs.filter(e => !isEggReady(e));
  if (!waiting.length) return '';
  const left = Math.min(...waiting.map(e => Math.ceil(e.need - e.warmth)));
  return ` <span class="egg-earn" title="Eier im Garten werden warm, während du Fragen beantwortest">🥚 noch ${left} ${left === 1 ? 'Antwort' : 'Antworten'}</span>`;
}
function updateGardenBadge() {
  const tab = document.querySelector('.tab[data-mode="garden"]');
  if (!tab) return;
  const n = readyEggCount();
  tab.classList.toggle('has-news', n > 0);
  tab.title = n ? (n > 1 ? `${n} Eier sind bereit zum Schlüpfen` : 'Ein Ei ist bereit zum Schlüpfen') : '';
}
function eggReadyToast(n) {
  const tab = document.querySelector('.tab[data-mode="garden"]');
  if (!tab) return;
  const toast = document.createElement('span');
  toast.className = 'egg-toast';
  toast.textContent = n > 1 ? '🐣 Eier bereit!' : '🐣 Ein Ei ist bereit!';
  tab.appendChild(toast);
  setTimeout(() => toast.remove(), 2600);
}
onGardenChange((type, data) => {
  if (type === 'eggs') updateGardenBadge();
  if (type === 'bird-sold') updateCoinDisplay(data?.coins || 0);   // coins for a sold bird
});

/* ---------- cloud save (js/cloud/) ----------
 * The sync brought progress/coins/garden from another device. Right after the
 * app started (nothing answered yet) the round is rebuilt from the new
 * progress; later only the figures update, so a question never changes while
 * it is being read. */
const bootAt = Date.now();
window.addEventListener('cloudsave:applied', e => {
  updateCoinDisplay(); updateGardenBadge();
  if (state.mode === 'dash') { render(); return; }
  if (state.mode !== 'quiz' || !state.chapters.length) return;
  if (e.detail?.parts?.includes('srs') && !state.session.seen && !state.answered && Date.now() - bootAt < 20000) { buildSession(); render(); }
  else if (state.phase === 'home' && compact()) { buildSession(); render(); }   // phone start screen: no question on screen, safe to rebuild
  else renderStatbar();
});

/* ---------- events ---------- */
view.addEventListener('click', e => {
  const t = e.target;
  if (t.id === 'actionBtn') { state.answered ? next() : submit(); return; }
  if (t.id === 'skipBtn') { next(); return; }
  if (t.id === 'againBtn') { buildSession(); render(); return; }
  if (t.id === 'homeBtn') { leaveRound(); return; }
  if (t.id === 'weakBtn') {
    state.scope = 'weak'; syncControls();
    if (compact()) { savePrefs(); startRound(); } else restart();
    return;
  }
  if (t.id === 'resetFiltersBtn') {
    Object.assign(state, { chapterSel: 'mixed', topicSel: '', format: 'all', scope: 'all', examOnly: false });
    syncControls(); restart(); return;
  }
  if (t.closest('[data-reset]')) {
    if (confirm('Gesamten Lernfortschritt zurücksetzen? (Münzen und Vögel bleiben.) Das lässt sich nicht rückgängig machen.')) { engine.resetProgress(); render(); }
    return;
  }
  if (t.id === 'toggleAllBtn') {
    const cards = [...document.querySelectorAll('.chap-card')];
    const collapse = cards.some(c => c.classList.contains('open'));
    cards.forEach(c => c.classList.toggle('open', !collapse));
    t.textContent = collapse ? 'Alle aufklappen' : 'Alle zuklappen';
    return;
  }
  const pr = t.closest('[data-practice]');
  if (pr) { startPractice(pr.dataset); return; }
  const head = t.closest('.chap-head');
  if (head) { head.parentElement.classList.toggle('open'); return; }
  if (t.closest('.stem-img, .sol-img')) { t.closest('img').classList.toggle('zoom'); return; }

  if (state.mode === 'quiz' && state.current && !state.answered) {
    const r = qt.onClick(state.current, state.st, t);
    if (r === 'rerender') rerenderInteract();
    else if (r) { qt.sync(state.current, state.st, view); updateActionBtn(); }
  }
});
view.addEventListener('input', e => {
  if (state.mode !== 'quiz' || !state.current || state.answered) return;
  qt.onInput(state.current, state.st, e.target);
  updateActionBtn();
});

function startPractice(ds) {
  if (ds.practice === 'exam') Object.assign(state, { chapterSel: 'mixed', topicSel: '', examOnly: true, format: 'all', scope: 'all' });
  if (ds.practice === 'chapter') Object.assign(state, { chapterSel: ds.cid, topicSel: '', examOnly: false, format: 'all', scope: 'all' });
  if (ds.practice === 'topic') Object.assign(state, { chapterSel: ds.cid, topicSel: decodeURIComponent(ds.topic), examOnly: false, format: 'all', scope: 'all' });
  switchMode('quiz');
  syncControls();
  if (compact()) { savePrefs(); startRound(); } else restart();   // phones: straight into the round
}

document.addEventListener('keydown', e => {
  if ($('#exitDlg').open) return;   // the dialog handles its own keys
  if (state.mode !== 'quiz' || !state.current) return;
  const tag = (e.target.tagName || '').toLowerCase();
  const typing = tag === 'textarea' || tag === 'input' || tag === 'select';
  if (!typing && !state.answered && /^[1-9]$/.test(e.key)) {
    if (qt.onDigit(state.current, state.st, +e.key)) { qt.sync(state.current, state.st, view); updateActionBtn(); }
    return;
  }
  if (e.key !== 'Enter') return;
  if (tag === 'textarea' && !(e.metaKey || e.ctrlKey)) return;
  if (tag === 'input' && e.target.classList.contains('linput') && !state.answered) {
    e.preventDefault();
    const inputs = [...document.querySelectorAll('.linput')];
    const k = inputs.indexOf(e.target);
    if (k < inputs.length - 1) { inputs[k + 1].focus(); return; }
  } else if (tag === 'select' || (tag === 'input' && !e.target.classList.contains('linput'))) return;
  e.preventDefault();
  const b = $('#actionBtn');
  if (b && !b.disabled) b.click();
});

/* ---------- controls ---------- */
function topicOptions() {
  const ch = state.chapters.find(c => c.id === state.chapterSel);
  const sel = $('#topicSel');
  if (!ch) { sel.innerHTML = '<option value="">Alle Themen</option>'; sel.disabled = true; state.topicSel = ''; return; }
  sel.disabled = false;
  sel.innerHTML = '<option value="">Alle Themen</option>' + ch.topics.map(t => `<option>${t}</option>`).join('');
  if (!ch.topics.includes(state.topicSel)) state.topicSel = '';
  sel.value = state.topicSel;
}
function syncControls() {
  $('#chapSel').value = state.chapters.some(c => c.id === state.chapterSel) ? state.chapterSel : (state.chapterSel = 'mixed');
  topicOptions();
  $('#formatSel').value = state.format;
  $('#sizeSel').value = String(state.size);
  $('#examOnly').checked = state.examOnly;
  document.querySelectorAll('#scopePill button').forEach(b => b.classList.toggle('on', b.dataset.s === state.scope));
}
function restart() { savePrefs(); buildSession(); render(); }

/* ---------- phones: start screen ⇄ round (focus mode) ----------
 * A round gets its own history entry, so the back gesture leaves the round
 * instead of the site. Answers, coins and SRS are saved per answer, so leaving
 * early loses nothing; the dialog only guards against a slip of the thumb. */
function syncBody() {
  const quiz = state.mode === 'quiz';
  document.body.classList.toggle('is-home', quiz && state.phase === 'home');
  document.body.classList.toggle('is-round', quiz && state.phase === 'round');
}
let popGuard = false;   // our own history.back() in leaveRound()
function startRound() {
  if (!compact()) return restart();
  buildSession();
  if (!state.queue.length) {   // e.g. "Schwache Fragen üben" when nothing is weak: stay on / go to the start screen
    state.phase = 'home';
    if (history.state?.quiz === 'round') { popGuard = true; history.back(); }
    return render();
  }
  state.phase = 'round';
  if (history.state?.quiz !== 'round') history.pushState({ quiz: 'round' }, '');
  window.scrollTo(0, 0);
  render();
}
function leaveRound() {
  if (state.phase !== 'round') return;
  state.phase = 'home';
  if (history.state?.quiz === 'round') { popGuard = true; history.back(); }
  buildSession();   // fresh figures for the start screen (weak / due have changed)
  window.scrollTo(0, 0);
  render();
}
// answered something, and questions are left (the current one counts as done once checked)
const roundUnfinished = () => state.session.seen > 0 && state.idx + (state.answered ? 1 : 0) < state.queue.length;
const roundComplete = () => state.idx < state.queue.length && state.answered && state.idx + 1 >= state.queue.length;
function requestExit() {
  if (roundComplete()) return next();   // last question checked: ✕ shows the summary, like "Fertig"
  if (!roundUnfinished()) return leaveRound();
  const { seen } = state.session, total = state.queue.length;
  $('#exitTxt').textContent = `Du hast ${seen} von ${total} Fragen beantwortet. Antworten und Münzen sind schon gespeichert.`;
  const dlg = $('#exitDlg');
  dlg.returnValue = '';
  if (!dlg.open) dlg.showModal();
}
function wireRound() {
  $('#startBtn').onclick = startRound;
  $('#exitBtn').onclick = requestExit;
  const dlg = $('#exitDlg');
  dlg.addEventListener('close', () => { if (dlg.returnValue === 'quit') leaveRound(); });
  dlg.addEventListener('click', e => {   // a tap on the dimmed backdrop = keep going
    const r = dlg.getBoundingClientRect();
    if (e.target === dlg && (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right)) dlg.close('stay');
  });
  window.addEventListener('popstate', () => {
    if (popGuard) { popGuard = false; return; }
    if (state.mode !== 'quiz' || state.phase !== 'round' || !compact()) return;
    if (roundUnfinished() || roundComplete()) { history.pushState({ quiz: 'round' }, ''); requestExit(); }   // back gesture = ✕
    else leaveRound();
  });
  // a reload mid-round starts on the start screen; its stale entry must not count as a round
  if (history.state?.quiz === 'round') history.replaceState(null, '');
  // leaving a round lands on the top of the start screen, not where the browser last was
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  // phones ⇄ desktop (rotating a tablet, resizing a window). The desktop has no start screen
  // and no round history entry; a phone round needs one, so the back gesture works.
  COMPACT_MQ.addEventListener?.('change', () => {
    if (state.mode !== 'quiz') return;
    if (!compact()) {
      if (history.state?.quiz === 'round') { popGuard = true; history.back(); }
      if (state.phase === 'home') render();   // → the question (render() switches to 'round')
      return;
    }
    if (state.phase !== 'round') return;
    if (!state.session.seen && !state.answered) { state.phase = 'home'; render(); }   // nothing done yet: start screen
    else if (history.state?.quiz !== 'round') history.pushState({ quiz: 'round' }, '');
  });
}

function switchMode(mode) {
  const prev = state.mode;
  if (mode === prev && mode === 'quiz') return;   // re-rendering would re-open an answered question
  document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x.dataset.mode === mode));
  state.mode = mode;
  document.body.dataset.mode = mode;   // css: the settings only while practising
  syncBody();
  if (prev === 'garden' && mode !== 'garden') closeGarden();
  // the tabs sit at the bottom on phones, so the new view could open scrolled half-way down
  if (mode !== prev) window.scrollTo(0, 0);
  if (mode === 'garden') { $('#statbar').innerHTML = ''; openGarden(); return; }
  // Coming back after answering: move on, otherwise render() would show the same
  // question unanswered again and it could be graded (coins, eggs, SRS) twice.
  if (mode === 'quiz' && state.answered) { state.idx++; state.answered = false; }
  if (mode === 'quiz' && state.idx >= state.queue.length) buildSession();
  render();
}

/* ---------- garden tab ----------
 * The 2.5D garden (js/garden3d/, Three.js) is loaded only when the tab is
 * opened, so a missing WebGL2 or a failed download never affects the quiz;
 * then the old 2D garden (js/garden.js) takes over. */
let garden3d = null;          // Promise of the 2.5D garden module (resolves to null if it can't load)
let gardenNow = null;         // the garden that is mounted: { unmount }
let gardenTicket = 0;         // guards against switching tabs while the module loads
// Probed once: every probe would cost one of the few WebGL contexts a page may hold.
let hasWebgl2 = null;
function webgl2() {
  if (hasWebgl2 === null) {
    try {
      const gl = document.createElement('canvas').getContext('webgl2');
      hasWebgl2 = !!gl;
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch (e) { hasWebgl2 = false; }
  }
  return hasWebgl2;
}
const GARDEN_LOAD_TIMEOUT = 20000;   // ms — a stalled download falls back to the 2D garden (for this visit)
async function openGarden() {
  const ticket = ++gardenTicket;
  document.body.classList.add('is-garden');
  let mod = null;
  if (webgl2()) {
    if (!gardenNow) view.innerHTML = '<div class="garden-loading">🌱 Garten wird gepflanzt …</div>';
    garden3d = garden3d || import('./garden3d/scene.js').catch(e => { console.error('[garden] 3D garden failed to load', e); garden3d = null; return null; });
    mod = await Promise.race([garden3d, new Promise(r => setTimeout(() => r(null), GARDEN_LOAD_TIMEOUT))]);
  }
  if (ticket !== gardenTicket || state.mode !== 'garden') return;   // left the tab meanwhile
  if (mod) {
    try { mod.mountGarden(view); gardenNow = { unmount: mod.unmountGarden }; return; }
    catch (e) { console.error('[garden] 3D garden could not start', e); garden3d = Promise.resolve(null); }
  }
  mount2D(view);
  gardenNow = { unmount: unmount2D };
}
function closeGarden() {
  gardenTicket++;
  document.body.classList.remove('is-garden');
  if (gardenNow) { try { gardenNow.unmount(); } catch (e) { console.error(e); } }
  gardenNow = null;
}

function wireControls() {
  const sel = $('#chapSel');
  sel.innerHTML = `<option value="mixed">Alle Vorlesungen gemischt</option>` +
    state.chapters.map(c => `<option value="${c.id}">${c.title} (${c.questions.length})</option>`).join('');
  sel.onchange = () => { state.chapterSel = sel.value; state.topicSel = ''; topicOptions(); restart(); };
  $('#topicSel').onchange = e => { state.topicSel = e.target.value; restart(); };
  $('#formatSel').innerHTML = `<option value="all">Alle Formate</option>` +
    Object.entries(qt.FORMAT_GROUPS).map(([k, g]) => `<option value="${k}">${g.label}</option>`).join('');
  $('#formatSel').onchange = e => { state.format = e.target.value; restart(); };
  $('#sizeSel').onchange = e => { state.size = +e.target.value; restart(); };
  $('#examOnly').onchange = e => { state.examOnly = e.target.checked; restart(); };
  $('#scopePill').onclick = e => { const b = e.target.closest('[data-s]'); if (b) { state.scope = b.dataset.s; syncControls(); restart(); } };
  $('#restartBtn').onclick = restart;
  document.querySelectorAll('.tab').forEach(t => t.onclick = () => switchMode(t.dataset.mode));
  wireRound();
}

/* ---------- boot ---------- */
(async function init() {
  try {
    state.chapters = await loadChapters();
  } catch (err) {
    view.innerHTML = `<div class="empty">⚠ ${err.message}<br><br>Die App lädt JSON-Dateien und muss deshalb über HTTP laufen.<br>Im Projektordner <kbd>python3 -m http.server 8799</kbd> starten und <kbd>http://localhost:8799</kbd> öffnen.</div>`;
    return;
  }
  state.phase = compact() ? 'home' : 'round';
  wireControls(); syncControls(); updateCoinDisplay(); updateGardenBadge(); buildSession(); render();
  mountAccount();
})();
