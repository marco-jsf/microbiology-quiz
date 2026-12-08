// Lernpfad: the chapters of the open course as units with sticky banners and
// one stop per topic. The current stop carries the Start card; tapping another
// stop opens its own card. Compact: header with course, streak, coins, daily
// goal and Konto. Wide ≥ 1100px: a right column with the same numbers,
// Fällig/Schwach and the garden card.
import { DAILY_GOAL, todayCount, dayStreak } from '../core/activity.js';
import { onWalletChange } from '../core/wallet.js';
import { filterQuestions, scopeCounts, chapterLabel, savedRoundSize } from '../core/rounds.js';
import { topicStops, currentStop } from '../core/stats.js';
import { readyEggCount, onGardenChange } from '../garden/store.js';
import { onAccountStatus } from '../cloud/account-ui.js';
import { esc, $, $$ } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { coinPill, goalRing, progressBar, openSheet } from '../ui/components.js';

const STOP_SIZE = 15;
const WAVE = [0, 0.5, 1, 0.5];                     // horizontal position of the stops, repeating

const ICO = {
  check: '<svg width="34" height="34" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  repeat: '<svg width="32" height="32" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4.5 11a7.5 7.5 0 0 1 13-4.6M19.5 13a7.5 7.5 0 0 1-13 4.6" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/><path d="M18.6 2.8v4.4h-4.4M5.4 21.2v-4.4h4.4" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  star: '<svg width="32" height="32" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" fill="currentColor"/></svg>',
  play: '<svg width="30" height="30" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/></svg>',
};
// a pie that fills with the share of questions seen
function pie(part) {
  const p = Math.max(0.08, Math.min(0.92, part));
  const a = 2 * Math.PI * p, x = 12 + 8.5 * Math.sin(a), y = 12 - 8.5 * Math.cos(a);
  return `<svg width="32" height="32" viewBox="0 0 24 24" aria-hidden="true" focusable="false">` +
    `<circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="2.4"/>` +
    `<path d="M12 12V3.5A8.5 8.5 0 ${p > 0.5 ? 1 : 0} 1 ${x.toFixed(2)} ${y.toFixed(2)}z" fill="currentColor"/></svg>`;
}

const ACCOUNT_TEXT = {
  off: 'nicht angemeldet', syncing: 'wird synchronisiert', ok: 'alles gespeichert', pending: 'Änderungen warten',
  offline: 'offline', error: 'Speichern hat nicht geklappt', expired: 'Anmeldung abgelaufen', choice: 'Spielstand wählen',
};
const ACCOUNT_DOT = { ok: 'ok', pending: 'busy', syncing: 'busy', offline: 'off', error: 'bad', expired: 'bad', choice: 'bad' };

// German plural of the course's unit word ('Vorlesung' → 'Vorlesungen', 'Kapitel' → 'Kapitel')
function plural(unit) {
  const u = String(unit || 'Kapitel');
  if (/(ung|heit|keit|schaft|ion|tät|in)$/.test(u)) return u + (u.endsWith('in') ? 'nen' : 'en');
  if (/e$/.test(u)) return u + 'n';
  if (/(el|er|en|chen|lein)$/.test(u)) return u;
  if (/a$/.test(u)) return u.slice(0, -1) + 'en';
  return u + 'e';
}
function wholeUnit(unit) {
  const u = String(unit || 'Kapitel');
  return /(ung|heit|keit|schaft|ion|tät|e)$/.test(u) ? `Ganze ${u} üben` : `${u} komplett üben`;
}
const n1 = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const safeColor = c => /^#[0-9a-f]{3,8}$/i.test(String(c || '')) ? c : 'var(--c-primary)';
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const goalMark = (today, size) => `<span class="goal-wrap${today >= DAILY_GOAL ? ' is-done' : ''}">${goalRing(today, DAILY_GOAL, size)}` +
  `${today >= DAILY_GOAL ? `<span class="goal-check">${icon('check', Math.round(size / 2))}</span>` : ''}</span>`;

function caption(s) {
  if (s.status === 'mastered') return 'Sitzt';
  if (s.status === 'done') return 'Wiederholen';
  if (s.status === 'started') return `${s.seen} von ${s.total}`;
  return 'Neu';
}
function spoken(s) {
  if (s.status === 'mastered') return 'sitzt';
  if (s.status === 'done') return 'alle gesehen, wiederholen';
  if (s.status === 'started') return `${s.seen} von ${s.total} Fragen gesehen`;
  return 'neu';
}
function discIcon(s) {
  if (s.status === 'mastered') return ICO.check;
  if (s.status === 'done') return ICO.repeat;
  if (s.status === 'started') return pie(s.seen / s.total);
  return ICO.star;
}

export function mount(root, app) {
  const course = app.course;
  const unit = course.unit || 'Kapitel';
  let model = null;                                 // {chapters:[{chapter, ci, label, stops}], cur}
  let openKey = null;                               // a non-current stop whose card is open
  let pendingScroll = false;
  let raf = 0;
  let sheet = null;
  const offs = [];

  root.innerHTML = `<div class="path-screen">
    <header class="path-head">
      <button class="ph-course" type="button" data-act="courses" aria-haspopup="dialog"
        aria-label="Thema wechseln: ${esc(course.title)}" style="--course:${safeColor(course.color)}">${icon(course.icon, 26) || icon('book', 26)}</button>
      <span class="ph-stat ph-streak" data-streak></span>
      ${coinPill({ className: 'ph-coins' })}
      <span class="ph-stat ph-goal" data-goal></span>
      <button class="ph-account" type="button" data-act="account">${icon('account', 30)}<span class="acct-dot" hidden></span><span class="sr-only" data-acct>Konto</span></button>
    </header>
    <div class="path-main">
      <h1 class="sr-only">${esc(course.title)}: Lernpfad</h1>
      <div class="path-units"></div>
    </div>
    <aside class="path-aside" aria-label="Überblick">
      <div class="pa-pills">
        <div class="pa-pill pa-streak" data-streak></div>
        <div class="pa-pill pa-coins">${coinPill({ size: 24 })}</div>
      </div>
      <section class="pa-card pa-goal" aria-labelledby="pa-goal-t">
        <h2 id="pa-goal-t">Tagesziel</h2>
        <div class="pa-goal-row" data-goal-big></div>
      </section>
      <section class="pa-card pa-review" aria-labelledby="pa-rev-t">
        <h2 id="pa-rev-t">Wiederholen</h2>
        <button class="pa-btn" type="button" data-scope="due"><span>Fällig</span><b class="pa-due" data-count="due"></b></button>
        <button class="pa-btn" type="button" data-scope="weak"><span>Schwach</span><b class="pa-weak" data-count="weak"></b></button>
      </section>
      <button class="pa-garden" type="button" data-act="garden">
        <img src="assets/garden-preview.jpg" alt="" loading="lazy" decoding="async">
        <span class="pa-garden-txt"><span>Garten</span><span class="pa-eggs" data-eggs></span></span>
      </button>
    </aside>
  </div>`;

  const screen = $('.path-screen', root);
  const head = $('.path-head', root);
  const units = $('.path-units', root);

  /* ---------- the path ---------- */
  function buildModel() {
    const chapters = course.chapters.map((chapter, ci) => ({
      chapter, ci, label: chapterLabel(chapter), stops: topicStops(chapter),
      total: chapter.questions.length,
    }));
    return { chapters, cur: currentStop(course.chapters) };
  }
  const keyOf = (ci, ti) => `${ci}-${ti}`;
  function isCurrent(s) { return !!model.cur && model.cur.chapterId === s.chapterId && model.cur.topic === s.topic; }
  function curKey() {
    for (const c of model.chapters) {
      const ti = c.stops.findIndex(isCurrent);
      if (ti >= 0) return keyOf(c.ci, ti);
    }
    return null;
  }

  function ringSvg(part) {
    const c = 2 * Math.PI * 44;
    const arc = part > 0 ? `<circle cx="50" cy="50" r="44" fill="none" stroke="var(--c-primary)" stroke-width="8" stroke-linecap="round" stroke-dasharray="${(c * Math.min(1, part)).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 50 50)"/>` : '';
    return `<svg class="stop-ring" viewBox="0 0 100 100" aria-hidden="true" focusable="false"><circle cx="50" cy="50" r="44" fill="none" stroke="var(--c-line)" stroke-width="8"/>${arc}</svg>`;
  }

  function stopHtml(c, s, ti) {
    const key = keyOf(c.ci, ti);
    const cur = isCurrent(s);
    const open = cur || key === openKey;
    const n = Math.min(STOP_SIZE, s.total);
    const go = s.status === 'new' ? 'Start' : s.status === 'mastered' ? 'Wiederholen' : 'Weiter';
    const meta = s.status === 'new' ? n1(s.total, 'Frage', 'Fragen') : `${s.seen} von ${s.total} gesehen · ${s.mastered} sitzen`;
    const cardId = `stop-card-${key}`;
    const btnLabel = cur ? `Runde starten: ${s.topic}, ${spoken(s)}` : `${s.topic}, ${spoken(s)}`;
    return `<li class="stop st-${s.status}${WAVE[ti % WAVE.length] === 1 ? ' k-far' : ''}${cur ? ' is-current' : ''}${open ? ' is-open' : ''}" data-key="${key}" style="--k:${WAVE[ti % WAVE.length]}">
      <button class="stop-btn" type="button" data-stop="${key}" aria-label="${esc(btnLabel)}"${cur ? '' : ` aria-expanded="${open}" aria-controls="${cardId}"`}>
        ${cur ? ringSvg(s.seen / s.total) : ''}<span class="stop-disc">${cur ? ICO.play : discIcon(s)}</span>
      </button>
      <div class="stop-label" aria-hidden="true"${open ? ' hidden' : ''}><span class="stop-name">${esc(s.topic)}</span><span class="stop-cap">${esc(caption(s))}</span></div>
      <div class="stop-card" id="${cardId}"${open ? '' : ' hidden'}>
        <h3 class="stop-card-ttl">${esc(s.topic)}</h3>
        <p class="stop-card-meta">${meta.split(' · ').map(m => `<span>${esc(m)}</span>`).join('<i class="meta-sep"> · </i>')}</p>
        <button class="stop-go" type="button" data-go="${key}" aria-label="${esc(`${go}: ${s.topic}, ${n1(n, 'Frage', 'Fragen')}`)}">${go} · ${n}</button>
      </div>
    </li>`;
  }

  function unitHtml(c) {
    const { no, name } = c.label;
    const kicker = `${no ? `${unit} ${no} · ` : ''}${n1(c.total, 'Frage', 'Fragen')}`;
    const all = `Alle ${plural(unit)}`;
    return `<section class="unit" data-ch="${c.ci}" aria-labelledby="unit-t-${c.ci}">
      <div class="unit-head"><div class="unit-banner">
        <div class="unit-txt">
          <div class="unit-kicker">${esc(kicker)}</div>
          <h2 class="unit-name" id="unit-t-${c.ci}" tabindex="-1">${esc(name || c.chapter.title)}</h2>
        </div>
        <button class="unit-list" type="button" data-chapters="${c.ci}" aria-haspopup="dialog" aria-label="${esc(all)}">${icon('list', 24)}<span class="unit-list-txt" aria-hidden="true">${esc(all)}</span></button>
      </div></div>
      <div class="unit-path">
        <svg class="unit-line" aria-hidden="true" focusable="false"><path d=""/></svg>
        <ol class="stops" aria-label="${esc(`Unterthemen: ${name || c.chapter.title}`)}">${c.stops.map((s, ti) => stopHtml(c, s, ti)).join('')}</ol>
      </div>
    </section>`;
  }

  function renderUnits() {
    const list = model.chapters.filter(c => c.stops.length);
    units.innerHTML = list.length ? list.map(unitHtml).join('')
      : '<p class="path-empty">Zu diesem Thema gibt es noch keine Fragen.</p>';
    scheduleLines();
  }

  // dotted line through the stops of each unit
  function drawLines() {
    raf = 0;
    for (const p of $$('.unit-path', units)) {
      const svg = $('.unit-line', p), base = p.getBoundingClientRect();
      const pts = $$('.stop-disc', p).map(d => {
        const r = d.getBoundingClientRect();
        return [r.left - base.left + r.width / 2, r.top - base.top + r.height / 2];
      });
      svg.setAttribute('width', Math.round(base.width));
      svg.setAttribute('height', Math.round(base.height));
      let d = '';
      pts.forEach(([x, y], i) => {
        if (!i) { d = `M${x.toFixed(1)} ${y.toFixed(1)}`; return; }
        const [px, py] = pts[i - 1], my = ((py + y) / 2).toFixed(1);
        d += ` C${px.toFixed(1)} ${my} ${x.toFixed(1)} ${my} ${x.toFixed(1)} ${y.toFixed(1)}`;
      });
      $('path', svg).setAttribute('d', d);
    }
  }
  function scheduleLines() { if (!raf) raf = requestAnimationFrame(drawLines); }

  /* ---------- numbers: streak, goal, due/weak, eggs ---------- */
  function renderStats() {
    const streak = dayStreak(), today = todayCount();
    const streakSr = `Serie: ${n1(streak, 'Tag', 'Tage')}`;
    for (const e of $$('[data-streak]', root)) {
      const big = e.classList.contains('pa-pill');
      e.classList.toggle('is-off', !streak);
      e.innerHTML = `${icon('flame', big ? 26 : 26)}<span aria-hidden="true">${big ? n1(streak, 'Tag', 'Tage') : streak}</span><span class="sr-only">${streakSr}</span>`;
    }
    $('[data-goal]', root).innerHTML = `${goalMark(today, 30)}<span aria-hidden="true">${today}/${DAILY_GOAL}</span>`;
    const left = Math.max(0, DAILY_GOAL - today);
    $('[data-goal-big]', root).innerHTML = `${goalMark(today, 64)}<div><div class="pa-goal-num" aria-hidden="true">${today} / ${DAILY_GOAL}</div>` +
      `<div class="pa-goal-sub">${left ? `Noch ${n1(left, 'Frage', 'Fragen')}` : 'Geschafft!'}</div></div>`;
  }
  function renderCounts() {
    const counts = scopeCounts(filterQuestions(course.chapters, {}));
    for (const b of $$('[data-scope]', root)) {
      const n = counts[b.dataset.scope] || 0;
      $('b', b).textContent = n;
      b.disabled = !n;
    }
  }
  function renderEggs() {
    let n = 0;
    try { n = readyEggCount(); } catch (e) { console.error(e); }
    $('[data-eggs]', root).textContent = n ? `${n === 1 ? 'Ein Ei' : `${n} Eier`} bereit` : '';
  }
  function renderAccount(st = {}) {
    const b = $('.ph-account', root);
    const state = st.state || 'off';
    const dot = state === 'off' ? '' : ACCOUNT_DOT[state] || 'off';
    b.dataset.dot = dot;
    $('.acct-dot', b).hidden = !dot;
    const who = state !== 'off' && st.user ? `${st.user}, ` : '';
    $('[data-acct]', b).textContent = `Konto: ${who}${ACCOUNT_TEXT[state] || ''}`;
  }

  /* ---------- scrolling ---------- */
  function topInset() {
    const h = head.getBoundingClientRect();
    return getComputedStyle(head).display === 'none' ? 0 : Math.max(0, h.bottom);
  }
  function bottomInset() {
    const bar = document.querySelector('body.is-compact nav.tabbar');
    return bar ? Math.max(0, window.innerHeight - bar.getBoundingClientRect().top) : 0;
  }
  function scrollBehavior(smooth) { return smooth && !reducedMotion() ? 'smooth' : 'auto'; }
  // the stop in the middle of what is visible under the sticky banner
  function scrollToStop(key, { smooth = false, onlyIfHidden = false } = {}) {
    const li = key && $(`.stop[data-key="${key}"]`, units);
    if (!li) return;
    const banner = $('.unit-head', li.closest('.unit'));
    const top = topInset() + (banner ? banner.offsetHeight : 0);
    const bottom = window.innerHeight - bottomInset();
    const r = li.getBoundingClientRect();
    if (onlyIfHidden && r.top >= top && r.bottom <= bottom) return;
    const y = window.scrollY + r.top + r.height / 2 - (top + bottom) / 2;
    // far jumps are instant; a long smooth scroll only looks like a slow page
    const near = Math.abs(y - window.scrollY) < 1.5 * window.innerHeight;
    window.scrollTo({ top: Math.max(0, y), behavior: scrollBehavior(smooth && near) });
  }
  function scrollToChapter(ci, { focus = false, smooth = false } = {}) {
    const sec = $(`.unit[data-ch="${ci}"]`, units);
    if (!sec) return;
    const y = window.scrollY + sec.getBoundingClientRect().top - topInset();
    window.scrollTo({ top: Math.max(0, y), behavior: scrollBehavior(smooth) });
    if (focus) $('.unit-name', sec)?.focus({ preventScroll: true });
  }

  /* ---------- updates ---------- */
  function render() {
    const prevCur = model ? curKey() : null;
    const y = window.scrollY;
    const focusKey = document.activeElement && units.contains(document.activeElement)
      ? focusId(document.activeElement) : null;
    model = buildModel();
    if (openKey && (!stopByKey(openKey) || isCurrent(stopByKey(openKey)))) openKey = null;
    renderUnits();
    renderCounts();
    if (prevCur === null) return;
    // same page as before; follow the current stop only when it moved off screen
    window.scrollTo(0, y);
    if (focusKey) restoreFocus(focusKey);
    const now = curKey();
    if (now && now !== prevCur) {
      if (root.inert || document.body.classList.contains('has-overlay')) pendingScroll = true;
      else scrollToStop(now, { smooth: true, onlyIfHidden: true });
    }
  }
  function focusId(elm) {
    const b = elm.closest('[data-stop],[data-go],[data-chapters],.unit-name');
    if (!b) return null;
    if (b.dataset.stop) return `[data-stop="${b.dataset.stop}"]`;
    if (b.dataset.go) return `[data-go="${b.dataset.go}"]`;
    if (b.dataset.chapters) return `[data-chapters="${b.dataset.chapters}"]`;
    return `#${b.id}`;
  }
  function restoreFocus(sel) {
    const e = $(sel, units);
    if (e) e.focus({ preventScroll: true });
  }

  function toggleCard(key) {
    const li = $(`.stop[data-key="${key}"]`, units);
    if (!li || li.classList.contains('is-current')) return;
    const close = openKey === key;
    if (openKey && !close) setOpen(openKey, false);
    setOpen(key, !close);
    openKey = close ? null : key;
    scheduleLines();
    if (!close) scrollToStop(key, { smooth: true, onlyIfHidden: true });
  }
  function setOpen(key, on) {
    const li = $(`.stop[data-key="${key}"]`, units);
    if (!li) return;
    li.classList.toggle('is-open', on);
    $('.stop-btn', li).setAttribute('aria-expanded', String(on));
    $('.stop-label', li).hidden = on;
    $('.stop-card', li).hidden = !on;
  }

  function stopByKey(key) {
    const [ci, ti] = key.split('-').map(Number);
    return model.chapters[ci]?.stops[ti] || null;
  }
  function startStop(key) {
    const s = stopByKey(key);
    if (!s) return;
    app.startRound({ title: s.topic, filter: { chapterSel: s.chapterId, topicSel: s.topic }, scope: 'all', size: STOP_SIZE });
  }

  /* ---------- chapter list ---------- */
  function openChapters(fromCi) {
    if (sheet) return;
    const curCh = model.cur?.chapterId;
    sheet = openSheet({ title: `Alle ${plural(unit)}`, className: 'chapters-sheet' });
    sheet.onClose(() => { sheet = null; });
    sheet.body.innerHTML = `<ol class="chap-list">${model.chapters.map(c => {
      const { no, name } = c.label;
      let mastered = 0, seen = 0;
      for (const s of c.stops) { mastered += s.mastered; seen += s.seen; }
      const here = c.chapter.id === curCh;
      const title = name || c.chapter.title;
      return `<li class="chap${here ? ' is-here' : ''}">
        <button class="chap-jump" type="button" data-jump="${c.ci}"${here ? ' aria-current="location"' : ''}>
          <span class="chap-no${no ? '' : ' is-blank'}" aria-hidden="true">${no ? esc(no) : icon('book', 22)}</span>
          <span class="chap-txt">
            <span class="chap-name">${no ? `<span class="sr-only">${esc(unit)} ${esc(no)}: </span>` : ''}${esc(title)}</span>
            <span class="chap-meta">${seen ? `${mastered} von ${c.total} sitzen` : n1(c.total, 'Frage', 'Fragen')}${here ? ' · <b>Hier bist du</b>' : ''}</span>
            ${progressBar(mastered, c.total, `${title}: ${mastered} von ${c.total} sitzen`)}
          </span>
          ${icon('chevron-right', 22)}
        </button>
        <button class="chap-all" type="button" data-all="${c.ci}" aria-label="${esc(`${wholeUnit(unit)}: ${title}, ${n1(c.total, 'Frage', 'Fragen')}`)}">${icon('play', 18)}<span>${esc(wholeUnit(unit))}</span></button>
      </li>`;
    }).join('')}</ol>`;
    sheet.body.addEventListener('click', e => {
      const jump = e.target.closest('[data-jump]'), all = e.target.closest('[data-all]');
      if (jump) {
        const ci = Number(jump.dataset.jump);
        sheet.close();
        scrollToChapter(ci, { focus: true });
      } else if (all) {
        const c = model.chapters[Number(all.dataset.all)];
        if (!c) return;
        sheet.close();
        app.startRound({ title: c.chapter.title, filter: { chapterSel: c.chapter.id }, scope: 'all', size: savedRoundSize(course.id) });
      }
    });
    const mine = $(`[data-jump="${fromCi}"]`, sheet.body);
    if (mine) requestAnimationFrame(() => mine.scrollIntoView({ block: 'center' }));
  }

  /* ---------- input ---------- */
  function onClick(e) {
    const t = e.target.closest('button');
    if (!t || !root.contains(t)) return;
    if (t.dataset.stop) {
      const li = t.closest('.stop');
      if (li.classList.contains('is-current')) startStop(t.dataset.stop);
      else toggleCard(t.dataset.stop);
    } else if (t.dataset.go) startStop(t.dataset.go);
    else if (t.dataset.chapters) openChapters(Number(t.dataset.chapters));
    else if (t.dataset.scope) {
      app.startRound({ title: t.dataset.scope === 'due' ? 'Fällig' : 'Schwach', filter: {}, scope: t.dataset.scope, size: savedRoundSize(course.id) });
    } else if (t.dataset.act === 'courses') app.openCourses();
    else if (t.dataset.act === 'account') app.openAccount();
    else if (t.dataset.act === 'garden') app.go('garden');
  }
  function onKey(e) {
    if (e.altKey || e.ctrlKey || e.metaKey || document.querySelector('dialog[open]')) return;
    const t = e.target;
    if (e.key === 'Escape' && openKey) {
      const key = openKey;
      toggleCard(key);
      $(`[data-stop="${key}"]`, units)?.focus();
      e.preventDefault();
      return;
    }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && t.matches?.('.stop-btn')) {
      const all = $$('.stop-btn', units);
      const next = all[all.indexOf(t) + (e.key === 'ArrowDown' ? 1 : -1)];
      if (next) { next.focus(); e.preventDefault(); }
    }
  }
  screen.addEventListener('click', onClick);
  screen.addEventListener('keydown', onKey);

  /* ---------- first paint ---------- */
  render();
  renderStats();
  renderEggs();

  const wanted = app.params?.chapterId != null ? model.chapters.find(c => c.chapter.id === app.params.chapterId) : null;
  const firstScroll = () => {
    if (wanted) scrollToChapter(wanted.ci, { focus: true });
    else scrollToStop(curKey());
  };
  firstScroll();
  const firstRaf = requestAnimationFrame(() => { drawLines(); firstScroll(); });

  // sticky banners sit under the header; the line follows every size change
  const ro = new ResizeObserver(() => {
    screen.style.setProperty('--path-stick', `${Math.round(head.getBoundingClientRect().height)}px`);
    scheduleLines();
  });
  ro.observe(head);
  ro.observe(units);
  // while a round covers the path: follow the current stop when it is back
  const mo = new MutationObserver(() => {
    if (!root.inert && pendingScroll) {
      pendingScroll = false;
      requestAnimationFrame(() => scrollToStop(curKey(), { smooth: true, onlyIfHidden: true }));
    }
  });
  mo.observe(root, { attributes: true, attributeFilter: ['inert'] });

  offs.push(
    app.on('progress', () => { render(); renderStats(); }),
    app.on('course', () => { if (app.course !== course) return; render(); }),
    app.on('layout', scheduleLines),
    onWalletChange(renderStats),
    onGardenChange(type => { if (type === 'eggs' || type === 'reset') renderEggs(); }),
    onAccountStatus(renderAccount),
  );

  return () => {
    for (const off of offs.splice(0)) { try { off?.(); } catch (e) { console.error(e); } }
    ro.disconnect();
    mo.disconnect();
    cancelAnimationFrame(firstRaf);
    if (raf) cancelAnimationFrame(raf);
    screen.removeEventListener('click', onClick);
    screen.removeEventListener('keydown', onKey);
    sheet?.close();
  };
}
