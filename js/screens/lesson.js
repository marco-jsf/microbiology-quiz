// The lesson (focus mode): top bar (close, progress, coins), one scrolling
// question body, and a pinned footer with Überspringen + Prüfen that turns
// into the verdict sheet after grading. The question types (js/quiz/types)
// draw and score the interaction; this module grades once and moves on.
import { esc, el } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { coinPill, fillCoins, confirmDialog, eggSvg, toast } from '../ui/components.js';
import { currentItem, gradeCurrent, advance, summarize } from '../quiz/session.js';
import { typeFor } from '../quiz/types/index.js';
import { listEggs, isEggReady } from '../garden/store.js';

const PART_ICON = '<svg width="30" height="30" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="7.5" fill="none" stroke="currentColor" stroke-width="3"/><path d="M12 4.5a7.5 7.5 0 0 1 0 15z" fill="currentColor"/></svg>';

const fmtPoints = s => (Math.round(s * 100) / 100).toLocaleString('de-DE');
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function kicker(item) {
  const title = String(item.chapterTitle || '');
  const i = title.indexOf(' · ');
  const head = i > 0 ? title.slice(0, i) : (item.chapterShort || title);
  return [head, item.topic].filter(Boolean).map(esc).join(' · ');
}

// Focus reached by keyboard (browsers without :focus-visible count as keyboard).
// Ask when focus arrives: Chromium also matches it after any key press on a clicked control.
function focusVisible(node) {
  try { return node.matches(':focus-visible'); } catch (e) { return true; }
}

// "noch N Antworten" until the nearest egg is warm, or that one is ready now.
function eggLine(hatchReady) {
  const eggs = listEggs();
  if (!eggs.length) return '';
  if (hatchReady.length) {
    const e = hatchReady[0];
    return `${eggSvg(e.tier, 20)}<span>${hatchReady.length > 1 ? 'Eier sind bereit zum Schlüpfen!' : 'Ein Ei ist bereit zum Schlüpfen!'}</span>`;
  }
  const waiting = eggs.filter(e => !isEggReady(e));
  if (!waiting.length) return '';
  const near = waiting.reduce((a, e) => (e.need - e.warmth < a.need - a.warmth ? e : a));
  const left = Math.max(1, Math.ceil(near.need - near.warmth - 1e-9));   // same count as the done screen
  return `${eggSvg(near.tier, 20)}<span>Ei: noch ${left} ${left === 1 ? 'Antwort' : 'Antworten'}</span>`;
}

export function openLesson(host, app, session, { onFinish, onQuit }) {
  let item = null, type = null, state = null;
  let graded = false, asking = false, dead = false, zoom = null, zoomFrom = null;

  host.innerHTML = `<section class="lesson" aria-label="Runde">
    <header class="ls-top"><div class="ls-top-in">
      <button class="icon-btn ls-close" type="button" data-exit aria-label="Runde beenden">${icon('close', 26)}</button>
      <div class="ls-progress" role="progressbar" aria-label="Fortschritt der Runde" aria-valuemin="0"><span class="ls-progress-fill"></span></div>
      ${coinPill({ className: 'ls-coins' })}
    </div></header>
    <div class="ls-body"><div class="ls-q"></div></div>
    <footer class="ls-foot"><div class="sr-only" role="status" aria-live="polite" data-live></div><div class="ls-foot-in"></div></footer>
  </section>`;
  fillCoins(host);
  const body = host.querySelector('.ls-body');
  const qEl = host.querySelector('.ls-q');
  const foot = host.querySelector('.ls-foot');
  const footIn = host.querySelector('.ls-foot-in');
  const live = host.querySelector('[data-live]');
  const progress = host.querySelector('.ls-progress');
  let interact = null, hintEl = null, actBtn = null;

  function updateProgress() {
    const total = session.queue.length;
    const done = Math.min(total, session.idx + (graded ? 1 : 0));
    progress.setAttribute('aria-valuemax', total);
    progress.setAttribute('aria-valuenow', done);
    progress.setAttribute('aria-valuetext', `Frage ${Math.min(session.idx + 1, total)} von ${total}`);
    progress.firstElementChild.style.width = total ? `${(100 * done / total).toFixed(1)}%` : '0';
  }

  function updateHint() {
    const h = type.hint(item, state) || '';
    hintEl.textContent = h;
    hintEl.hidden = !h;
  }
  function updateAction() {
    if (graded || !actBtn) return;
    actBtn.textContent = type.actionLabel(item, state);
    actBtn.disabled = !type.canAct(item, state);
  }

  function render() {
    item = currentItem(session);
    type = typeFor(item);
    state = type.createState(item);
    graded = false;
    const exam = item.source === 'exam'
      ? `<span class="chip ls-exam">${icon('book', 16)}${esc(app.course?.examLabel || 'Altklausur')}${item.exam ? ' ' + esc(item.exam) : ''}</span>` : '';
    const img = item.stemImage
      ? `<button class="zoom-img stem-img" type="button" data-zoom aria-label="Abbildung vergrößern"><img src="${esc(item.stemImage)}" alt="Abbildung zur Frage"><span class="zoom-badge" aria-hidden="true">${icon('zoom', 20)}</span></button>` : '';
    qEl.innerHTML = `<div class="ls-head">
        <div class="ls-kicker">${kicker(item)}</div>${exam}
      </div>
      <h1 class="ls-stem${String(item.stem).replace(/<[^>]*>/g, '').length > 170 ? ' is-long' : ''}" tabindex="-1">${item.stem}</h1>
      ${img}
      <p class="ls-hint" hidden></p>
      <div class="ls-interact type-${esc(item.type)}"></div>`;
    interact = qEl.querySelector('.ls-interact');
    hintEl = qEl.querySelector('.ls-hint');
    interact.innerHTML = type.html(item, state);
    type.sync(item, state, interact);
    updateHint();
    foot.className = 'ls-foot';
    live.textContent = '';
    footIn.innerHTML = `<button class="btn ghost ls-skip" type="button" data-skip>Überspringen</button>
      <button class="btn primary ls-act" type="button" data-act></button>`;
    actBtn = footIn.querySelector('[data-act]');
    updateAction();
    updateProgress();
    body.scrollTop = 0;
    qEl.querySelector('.ls-stem').focus({ preventScroll: true });
  }

  function rerenderInteract() {
    interact.innerHTML = type.html(item, state);
    type.sync(item, state, interact);
    updateHint();
  }

  // focusable controls of a [data-list] container (keyboard focus survives re-renders)
  const focusables = box => [...box.querySelectorAll('button:not([disabled]), input:not([disabled]), textarea, select, [tabindex="0"]')];
  function afterChange(r, keep) {
    if (r === 'rerender') rerenderInteract();
    else if (r) type.sync(item, state, interact);
    updateAction();
    if (!keep || interact.contains(document.activeElement)) return;
    const box = keep.name ? interact.querySelector(`[data-list="${keep.name}"]`) : null;
    const list = box && !box.hidden ? focusables(box) : [];
    const next = list[Math.min(keep.index, list.length - 1)] || focusables(interact)[0];
    next?.focus({ preventScroll: true });
  }
  function keepFocus() {
    const a = document.activeElement;
    if (!a || !interact.contains(a) || !a.matches(':focus-visible')) return null;
    const box = a.closest('[data-list]');
    return { name: box?.dataset.list || '', index: box ? focusables(box).indexOf(a) : 0 };
  }

  function act() {
    if (dead || asking) return;
    if (graded) { next(); return; }
    if (!type.canAct(item, state)) return;
    if (type.preSubmit(item, state, interact)) {
      rerenderInteract();
      updateAction();
      const sol = interact.querySelector('.open-sol') || interact.lastElementChild;
      sol?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
      return;
    }
    const score = type.score(item, state);
    const res = gradeCurrent(session, score);
    graded = true;
    type.reveal(item, state, interact);
    updateHint();
    showVerdict(score, res);
    updateProgress();
    if (res) app.emit('progress');
    else toast('Diese Antwort wurde nicht gespeichert.');
  }

  function showVerdict(score, res) {
    const tone = score >= 0.999 ? 'good' : score > 0 ? 'part' : 'bad';
    const title = tone === 'good' ? 'Richtig!' : tone === 'part' ? 'Teilweise richtig' : 'Leider falsch';
    const reward = res?.reward;
    const sub = tone === 'part' ? `${fmtPoints(score)} von 1 Punkt`
      : tone === 'good' && reward?.streak >= 2 ? `${icon('flame', 18)}${reward.streak} in Folge` : '';
    const v = type.verdict(item, state, score);
    const egg = res ? eggLine(res.hatchReady || []) : '';
    const last = session.idx + 1 >= session.queue.length;
    foot.className = `ls-foot is-verdict tone-${tone}`;
    footIn.innerHTML = `<div class="ls-sheet">
        <div class="ls-sheet-scroll">
          <div class="ls-vhead">
            <span class="ls-vico">${tone === 'good' ? icon('check', 30) : tone === 'bad' ? icon('cross', 30) : PART_ICON}</span>
            <div class="ls-vtitles"><div class="ls-vtitle">${title}</div>${sub ? `<div class="ls-vsub">${sub}</div>` : ''}</div>
            ${reward?.total > 0 ? `<span class="ls-vcoins">${icon('coin', 20)}+${reward.total}<span class="sr-only"> Münzen</span></span>` : ''}
          </div>
          ${v?.detail ? `<p class="ls-vdetail${v.detail.replace(/<[^>]*>/g, '').length > 90 ? ' is-long' : ''}">${v.detail}</p>` : ''}
          ${egg ? `<p class="ls-vegg">${egg}</p>` : ''}
          ${item.explanation ? `<div class="ls-vexpl">${item.explanation}</div>` : ''}
          ${item.note ? `<details class="ls-vnote"><summary>${icon('info', 18)}Hinweis zur Frage</summary><div>${item.note}</div></details>` : ''}
          ${item.ref ? `<div class="ls-vref">${icon('book', 16)}<span>${item.ref}</span></div>` : ''}
        </div>
        <button class="btn block ls-next ${tone === 'part' ? 'part' : tone}" type="button" data-next>${last ? 'Fertig' : 'Weiter'}</button>
      </div>`;
    live.textContent = `${title}${tone === 'part' ? ', ' + fmtPoints(score) + ' von 1 Punkt' : ''}${reward?.total > 0 ? `, plus ${reward.total} Münzen` : ''}`;
    footIn.querySelector('[data-next]').focus({ preventScroll: true });
  }

  function next() {
    if (dead) return;
    closeZoom();
    if (advance(session)) render();
    else onFinish(summarize(session));
  }
  function skip() {
    if (dead || graded || asking) return;
    next();
  }

  /* ---------- image zoom ---------- */
  function openZoom(img) {
    if (!img || zoom) return;
    zoomFrom = img.closest('[data-zoom]');
    zoom = el(`<dialog class="img-zoom" aria-label="Abbildung" autofocus>
      <button class="icon-btn img-zoom-close" type="button" aria-label="Schließen">${icon('close', 26)}</button>
      <div class="img-zoom-scroll"><img alt=""></div>
    </dialog>`);
    const big = zoom.querySelector('img');
    big.src = img.currentSrc || img.src;
    big.alt = img.alt;
    zoom.addEventListener('click', e => {
      if (e.target === big) { zoom.classList.toggle('is-full'); return; }
      zoom.close();
    });
    zoom.addEventListener('close', () => {
      const d = zoom; zoom = null; d?.remove();
      if (!dead && zoomFrom?.isConnected) zoomFrom.focus({ preventScroll: true });
    }, { once: true });
    document.body.appendChild(zoom);
    zoom.showModal();
  }
  function closeZoom() { if (zoom?.open) zoom.close(); }
  // the router re-pushes its entry and ignores back while a dialog is open; back closes the zoom
  const onPop = () => closeZoom();

  /* ---------- events ---------- */
  const onClick = e => {
    if (dead) return;
    const t = e.target;
    if (t.closest('[data-exit]')) { handle.requestExit(); return; }
    if (t.closest('[data-skip]')) { skip(); return; }
    if (t.closest('[data-act]') || t.closest('[data-next]')) { act(); return; }
    const z = t.closest('[data-zoom]');
    if (z) { openZoom(z.querySelector('img')); return; }
    if (!interact || !interact.contains(t)) return;
    const keep = keepFocus();
    const r = type.onClick(item, state, t);
    if (r) afterChange(r, keep);
  };
  const onInput = e => {
    if (dead || graded || !interact?.contains(e.target)) return;
    type.onInput(item, state, e.target);
    updateAction();
  };
  const onKey = e => {
    if (dead || e.defaultPrevented || e.isComposing) return;
    if (document.querySelector('dialog[open]')) return;
    const t = e.target instanceof Element ? e.target : document.body;
    if (t !== document.body && !host.contains(t)) return;
    const tag = t.tagName;
    const typing = tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT' || t.isContentEditable;
    const mod = e.metaKey || e.ctrlKey;
    if (e.key === 'Escape' && !mod && !e.altKey && !e.shiftKey) {
      e.preventDefault();                                  // else the same key closes the confirm at once
      setTimeout(() => handle.requestExit(), 0);
      return;
    }
    if (e.key === 'Enter') {
      if (e.altKey || e.shiftKey) return;
      if (tag === 'TEXTAREA' ? !mod : mod) return;          // Cmd/Ctrl+Enter only in the textarea
      // native Enter on focused controls, except an answer control clicked with the mouse (it would toggle the answer)
      if (!typing && t.closest('button, a[href], summary, [role="button"], [role="checkbox"], [role="radio"]') &&
        !(interact?.contains(t) && t !== keyFocused)) return;
      if (tag === 'SELECT') return;
      e.preventDefault();
      if (e.repeat) return;
      if (tag === 'INPUT' && !graded && type.onEnter?.(item, state, t)) return;
      act();
      return;
    }
    if (/^[1-9]$/.test(e.key)) {
      if (mod || e.altKey || typing || graded) return;
      const keep = keepFocus();
      if (type.onDigit(item, state, +e.key)) { e.preventDefault(); afterChange(true, keep); }
    }
  };
  let keyFocused = null;                                   // the element that last got focus by keyboard
  const onFocusIn = e => { keyFocused = focusVisible(e.target) ? e.target : null; };
  host.addEventListener('click', onClick);
  host.addEventListener('input', onInput);
  host.addEventListener('focusin', onFocusIn);
  document.addEventListener('keydown', onKey);
  window.addEventListener('popstate', onPop);

  const handle = {
    async requestExit() {
      if (dead || asking) return;
      if (zoom) { closeZoom(); return; }
      const s = summarize(session);
      if (!s.seen) { onQuit(s); return; }
      if (graded && session.idx + 1 >= session.queue.length) { onFinish(s); return; }
      asking = true;
      const quit = await confirmDialog({
        title: 'Runde beenden?',
        text: `Du hast ${s.seen} von ${s.total} ${s.total === 1 ? 'Frage' : 'Fragen'} beantwortet. Antworten und Münzen sind schon gespeichert.`,
        ok: 'Beenden', cancel: 'Weiter üben', danger: true,
      });
      asking = false;
      if (dead) return;
      if (quit) onQuit(summarize(session));
      else (graded ? footIn.querySelector('[data-next]') : qEl.querySelector('.ls-stem'))?.focus({ preventScroll: true });
    },
    destroy() {
      if (dead) return;
      dead = true;
      host.removeEventListener('click', onClick);
      host.removeEventListener('input', onInput);
      host.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('popstate', onPop);
      closeZoom();
    },
  };

  if (currentItem(session)) render();
  else queueMicrotask(() => { if (!dead) onFinish(summarize(session)); });
  return handle;
}
