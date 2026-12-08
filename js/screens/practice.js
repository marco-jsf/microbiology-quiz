// Üben: pick what to practise (scope, chapter and sub-topic, format, size,
// exam questions only) and start a round. The filters are saved per course
// (neurobiologie keeps 'neuroQuizPrefs' with the fields of the old build).
import { prefsKey } from '../core/keys.js';
import { readJSON, writeJSON } from '../core/storage.js';
import { filterQuestions, scopeCounts, chapterLabel, FORMAT_GROUPS, ROUND_SIZES, DEFAULT_ROUND_SIZE, savedRoundSize } from '../core/rounds.js';
import { esc } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet } from '../ui/components.js';

const SCOPES = [
  { id: 'all', label: 'Alle' },
  { id: 'due', label: 'Fällig' },
  { id: 'weak', label: 'Schwach' },
  { id: 'new', label: 'Neu' },
];
const FORMATS = [
  { id: 'all', label: 'Alle Formate' },
  { id: 'mc', label: 'Ankreuzen' },
  { id: 'open', label: 'Offen' },
  { id: 'label', label: 'Schaubild' },
  { id: 'order', label: 'Reihenfolge' },
];
const SIZES = ROUND_SIZES;
const DEFAULTS = { chapterSel: 'mixed', topicSel: '', format: 'all', scope: 'all', examOnly: false, size: DEFAULT_ROUND_SIZE };

// 'Vorlesung' → 'Vorlesungen'; units without a known plural stay as they are
function unitPlural(unit) {
  const u = String(unit || 'Kapitel');
  if (/ung$|heit$|keit$|schaft$/.test(u)) return u + 'en';
  if (/e$/.test(u)) return u + 'n';
  if (/a$/.test(u)) return u.slice(0, -1) + 'en';
  return u;
}

// A chapter colour dark enough for white text (contrast >= 4.5).
function badgeColor(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!m) return '#0D79C9';
  let rgb = [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16));
  const lum = c => { const v = c.map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  for (let i = 0; i < 20 && 1.05 / (lum(rgb) + 0.05) < 4.5; i++) rgb = rgb.map(x => Math.round(x * 0.9));
  return '#' + rgb.map(x => x.toString(16).padStart(2, '0')).join('');
}

// Saved filters with unknown values replaced. Never writes.
function loadPrefs(course) {
  const p = readJSON(prefsKey(course.id), null);
  const s = { ...DEFAULTS };
  if (!p || typeof p !== 'object') return s;
  const chapter = course.chapters.find(c => c.id === p.chapterSel);
  if (chapter) {
    s.chapterSel = chapter.id;
    if (typeof p.topicSel === 'string' && chapter.questions.some(q => q.topic === p.topicSel)) s.topicSel = p.topicSel;
  }
  if (p.format === 'all' || FORMAT_GROUPS[p.format]) s.format = p.format;
  if (SCOPES.some(x => x.id === p.scope)) s.scope = p.scope;
  s.examOnly = !!p.examOnly;
  s.size = savedRoundSize(course.id);
  return s;
}
// same fields and order as the old build
function savePrefs(course, s) {
  writeJSON(prefsKey(course.id), {
    chapterSel: s.chapterSel, topicSel: s.topicSel, format: s.format,
    scope: s.scope, examOnly: s.examOnly, size: s.size
  });
}

function emptyReason(scope) {
  if (scope === 'due') return 'Gerade ist nichts fällig – super!';
  if (scope === 'weak') return 'Keine schwachen Fragen in dieser Auswahl.';
  if (scope === 'new') return 'Alle Fragen dieser Auswahl hast du schon gesehen.';
  return 'Keine Fragen passen zu diesen Filtern.';
}

export function mount(root, app) {
  const course = app.course;
  const chapters = course.chapters;
  const all = chapters.flatMap(c => c.questions);
  const hasExam = all.some(q => q.source === 'exam');
  const examLabel = course.examLabel || 'Altklausur';
  const typesInCourse = new Set(all.map(q => q.type));
  const formats = FORMATS.filter(f => f.id === 'all' || FORMAT_GROUPS[f.id].types.some(t => typesInCourse.has(t)));
  const s = loadPrefs(course);
  let sheet = null;

  // what the filters select, with the saved values that don't apply here ignored
  const filter = () => ({
    chapterSel: s.chapterSel, topicSel: s.topicSel,
    format: formats.some(f => f.id === s.format) ? s.format : 'all',
    examOnly: hasExam && s.examOnly,
  });
  const chapterOf = id => chapters.find(c => c.id === id);

  function change(patch) {
    Object.assign(s, patch);
    savePrefs(course, s);
    refresh();
  }

  function pickerLabel() {
    const ch = chapterOf(s.chapterSel);
    if (!ch) return { main: `Alle ${unitPlural(course.unit)} gemischt`, sub: '' };
    return { main: ch.title, sub: s.topicSel || `Ganze ${course.unit || 'Kapitel'}` };
  }

  function render() {
    const pool = filterQuestions(chapters, filter());
    const counts = scopeCounts(pool);
    const avail = counts[s.scope] ?? 0;
    const n = s.size ? Math.min(s.size, avail) : avail;
    const pick = pickerLabel();
    const fmt = filter().format;
    root.innerHTML = `<section class="practice">
      <h1 class="practice-title">Üben</h1>
      <div class="practice-body">
        <div class="pr-modes" role="group" aria-label="Auswahl">
          ${SCOPES.map(m => `<button type="button" class="pr-mode pr-mode-${m.id}${counts[m.id] ? '' : ' is-zero'}" data-scope="${m.id}" aria-pressed="${s.scope === m.id}">
            <span class="pr-mode-top"><span class="pr-mode-dot" aria-hidden="true"></span><span class="pr-mode-n">${counts[m.id]}</span></span>
            <span class="pr-mode-t">${m.label}</span></button>`).join('')}
        </div>
        <button type="button" class="pr-pick" data-pick aria-haspopup="dialog">
          ${icon('book', 24)}
          <span class="pr-pick-txt"><span class="pr-pick-main">${esc(pick.main)}</span>${pick.sub ? `<span class="pr-pick-sub">${esc(pick.sub)}</span>` : ''}</span>
          ${icon('chevron-right', 18)}
        </button>
        ${formats.length > 2 ? `<div class="pr-formats" role="group" aria-label="Format">
          ${formats.map(f => `<button type="button" class="chip" data-format="${f.id}" aria-pressed="${fmt === f.id}">${f.label}</button>`).join('')}
        </div>` : ''}
        <div class="seg pr-sizes" role="group" aria-label="Fragen pro Runde">
          ${SIZES.map(z => `<button type="button" data-size="${z}" aria-pressed="${s.size === z}">${z || 'Alle'}</button>`).join('')}
        </div>
        ${hasExam ? `<button type="button" class="switch pr-exam" role="switch" data-exam aria-checked="${s.examOnly}">
          <span>Nur ${esc(examLabel)}-Fragen</span><i class="switch-track" aria-hidden="true"></i></button>` : ''}
      </div>
      <div class="pr-start">
        ${n ? '' : `<div class="pr-empty" role="status"><p>${emptyReason(s.scope)}</p>
          <button type="button" class="btn" data-reset-filters>Filter zurücksetzen</button></div>`}
        <button type="button" class="btn primary block" data-start${n ? '' : ' disabled'}>${n ? `Los geht’s · ${n} ${n === 1 ? 'Frage' : 'Fragen'}` : 'Keine Fragen'}</button>
      </div>
    </section>`;
  }

  function roundTitle() {
    const ch = chapterOf(s.chapterSel);
    if (ch && s.topicSel) return s.topicSel;
    if (ch) return chapterLabel(ch).name || ch.title;
    if (hasExam && s.examOnly) return `${examLabel}-Fragen`;
    return course.title;
  }

  function start() {
    savePrefs(course, s);
    app.startRound({ title: roundTitle(), filter: filter(), scope: s.scope, size: s.size });
  }

  /* ---------- chapter / sub-topic sheet ---------- */
  function openPicker() {
    if (sheet) return;
    sheet = openSheet({ title: `${course.unit || 'Kapitel'} wählen`, className: 'pr-sheet' });
    sheet.onClose(() => { sheet = null; if (root.isConnected) root.querySelector('[data-pick]')?.focus({ preventScroll: true }); });
    const count = qs => filterQuestions([{ ...qs }], { ...filter(), chapterSel: 'mixed', topicSel: '' }).length;
    let view = chapterOf(s.chapterSel) ? s.chapterSel : null;
    const showChapters = () => {
      view = null;
      const row = (id, main, sub, n, on, color) => `<button type="button" class="pr-opt" data-chapter="${esc(id)}" aria-pressed="${on}">
        ${color ? `<span class="pr-opt-no" style="--chap:${esc(color)}">${esc(sub)}</span>` : `<span class="pr-opt-no pr-opt-mix">${icon('list', 22)}</span>`}
        <span class="pr-opt-main">${esc(main)}</span><span class="pr-opt-n">${n}</span>
        ${id === 'mixed' ? '' : icon('chevron-right', 18)}</button>`;
      sheet.body.innerHTML = `<div class="pr-opts">
        ${row('mixed', `Alle ${unitPlural(course.unit)} gemischt`, '', count({ questions: all }), s.chapterSel === 'mixed')}
        ${chapters.map(c => { const l = chapterLabel(c); return row(c.id, l.name || c.title, l.no || '·', count(c), s.chapterSel === c.id, badgeColor(c.color)); }).join('')}
      </div>`;
      sheet.body.scrollTop = 0;
      sheet.body.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' });
    };
    const showTopics = id => {
      const ch = chapterOf(id);
      if (!ch) return showChapters();
      view = id;
      const topics = (ch.topics || []).filter(t => ch.questions.some(q => q.topic === t));
      const nOf = t => count({ ...ch, questions: ch.questions.filter(q => q.topic === t) });
      const here = s.chapterSel === id;
      sheet.body.innerHTML = `<button type="button" class="pr-back" data-back>${icon('chevron-left', 20)}<span>Alle ${esc(unitPlural(course.unit))}</span></button>
        <h3 class="pr-sheet-ch">${esc(ch.title)}</h3>
        <div class="pr-opts">
          <button type="button" class="pr-opt" data-topic="" aria-pressed="${here && !s.topicSel}"><span class="pr-opt-main">Ganze ${esc(course.unit || 'Kapitel')}</span><span class="pr-opt-n">${count(ch)}</span></button>
          ${topics.map(t => `<button type="button" class="pr-opt" data-topic="${esc(t)}" aria-pressed="${here && s.topicSel === t}"><span class="pr-opt-main">${esc(t)}</span><span class="pr-opt-n">${nOf(t)}</span></button>`).join('')}
        </div>`;
      sheet.body.scrollTop = 0;
      sheet.body.querySelector('[data-back]').focus({ preventScroll: true });
    };
    sheet.body.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.hasAttribute('data-back')) { showChapters(); sheet.body.querySelector(`[data-chapter="${CSS.escape(view || 'mixed')}"]`)?.focus(); return; }
      if (b.dataset.chapter === 'mixed') { change({ chapterSel: 'mixed', topicSel: '' }); sheet.close(); return; }
      if (b.dataset.chapter) { showTopics(b.dataset.chapter); return; }
      if (b.dataset.topic != null && view) { change({ chapterSel: view, topicSel: b.dataset.topic }); sheet.close(); }
    });
    if (view) showTopics(view); else showChapters();
  }

  function onClick(e) {
    const b = e.target.closest('button');
    if (!b || !root.contains(b) || b.disabled) return;
    if (b.dataset.scope) return change({ scope: b.dataset.scope });
    if (b.dataset.format) return change({ format: b.dataset.format });
    if (b.dataset.size != null) return change({ size: +b.dataset.size });
    if (b.hasAttribute('data-exam')) return change({ examOnly: !s.examOnly });
    if (b.hasAttribute('data-pick')) return openPicker();
    if (b.hasAttribute('data-reset-filters')) {
      change({ chapterSel: 'mixed', topicSel: '', format: 'all', scope: 'all', examOnly: false });
      return root.querySelector('[data-start]:not(:disabled)')?.focus({ preventScroll: true });
    }
    if (b.hasAttribute('data-start')) return start();
  }

  // re-render keeping focus on the same control
  function refresh() {
    const f = document.activeElement;
    const sel = f && root.contains(f) ? ['data-scope', 'data-format', 'data-size', 'data-exam', 'data-pick', 'data-start']
      .map(a => f.hasAttribute(a) ? `[${a}${f.getAttribute(a) ? `="${CSS.escape(f.getAttribute(a))}"` : ''}]` : '').find(Boolean) : '';
    render();
    if (sel) root.querySelector(sel)?.focus({ preventScroll: true });
  }

  root.addEventListener('click', onClick);
  const offs = [app.on('progress', refresh), app.on('cloud', refresh)];
  render();
  return () => {
    root.removeEventListener('click', onClick);
    offs.forEach(off => off());
    sheet?.close();
  };
}
