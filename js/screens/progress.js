// Lernstand: day streak, coverage, mastery, average points, exam questions,
// the last 7 days against the daily goal, and every chapter with its topics
// (practise a topic, a whole chapter or the exam questions). Reset at the foot.
import { resetProgress, progressCourseId } from '../core/srs.js';
import { onWalletChange } from '../core/wallet.js';
import { DAILY_GOAL, dayStreak, lastDays } from '../core/activity.js';
import { chapterLabel, savedRoundSize } from '../core/rounds.js';
import { distribution, accuracy } from '../core/stats.js';
import { esc } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { confirmDialog, toast } from '../ui/components.js';

const WEEKDAY = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

// A chapter colour dark enough for white text (contrast >= 4.5).
function badgeColor(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!m) return '#0D79C9';
  let rgb = [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16));
  const lum = c => { const v = c.map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  for (let i = 0; i < 20 && 1.05 / (lum(rgb) + 0.05) < 4.5; i++) rgb = rgb.map(x => Math.round(x * 0.9));
  return '#' + rgb.map(x => x.toString(16).padStart(2, '0')).join('');
}

// 'Vorlesung' → 'Vorlesungen'; units without a known plural stay as they are
function unitPlural(unit) {
  const u = String(unit || 'Kapitel');
  if (/ung$|heit$|keit$|schaft$/.test(u)) return u + 'en';
  if (/e$/.test(u)) return u + 'n';
  if (/a$/.test(u)) return u.slice(0, -1) + 'en';
  return u;
}

const pct = (n, total) => total ? Math.round(100 * n / total) : 0;
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

function masteryBar(d, { big = false, label } = {}) {
  const t = d.new + d.weak + d.learning + d.mastered;
  const seg = (n, cls) => n ? `<span class="pg-seg ${cls}" style="flex:${n}"></span>` : '';
  const aria = label || `${d.mastered} sitzen, ${d.learning} im Lernen, ${d.weak} schwach, ${d.new} neu`;
  return `<div class="pg-mbar${big ? ' pg-mbar-big' : ''}" role="img" aria-label="${esc(aria)}">${t ? seg(d.mastered, 'is-mastered') + seg(d.learning, 'is-learning') + seg(d.weak, 'is-weak') + seg(d.new, 'is-new') : '<span class="pg-seg is-new" style="flex:1"></span>'}</div>`;
}

export function mount(root, app) {
  const course = app.course;
  const chapters = course.chapters;
  const unit = course.unit || 'Kapitel';
  const examLabel = course.examLabel || 'Altklausur';
  const open = new Set();
  let resetting = false;

  function statsHTML(all) {
    const d = distribution(all), total = all.length, seen = total - d.new;
    const { acc, answered } = accuracy(all);
    const exams = all.filter(q => q.source === 'exam');
    const examSeen = exams.length - distribution(exams).new;
    const streak = dayStreak();
    const days = lastDays(7);
    // one big day must not flatten the others: bars above the scale are capped (the number stays)
    const top = Math.max(DAILY_GOAL * 1.4, Math.min(Math.max(...days.map(x => x.count)), DAILY_GOAL * 2.5));
    const H = 72;
    return `<div class="pg-tiles">
        <div class="pg-tile pg-tile-streak${streak ? '' : ' is-off'}">${icon('flame', 26)}<div><div class="pg-num">${plural(streak, 'Tag', 'Tage')}</div><div class="pg-cap">Serie</div></div></div>
        <div class="pg-tile"><div class="pg-num pg-num-blue">${pct(seen, total)} %</div><div class="pg-cap">${seen} von ${total} geübt</div></div>
        <div class="pg-tile"><div class="pg-num">${answered ? `${acc} %` : '–'}</div><div class="pg-cap">Ø Punkte</div></div>
        ${exams.length ? `<div class="pg-tile"><div class="pg-num">${examSeen} / ${exams.length}</div><div class="pg-cap">${esc(examLabel)}-Fragen geübt</div></div>` : ''}
      </div>
      <section class="pg-card pg-mastery" aria-label="Wie gut die Fragen sitzen">
        ${masteryBar(d, { big: true })}
        <div class="pg-legend">
          <div><b class="ink-good">${d.mastered}</b>Sitzt</div>
          <div><b class="ink-part">${d.learning}</b>Im Lernen</div>
          <div><b class="ink-bad">${d.weak}</b>Schwach</div>
          <div><b>${d.new}</b>Neu</div>
        </div>
      </section>
      <section class="pg-card pg-week">
        <div class="pg-week-head"><h2>Letzte 7 Tage</h2><span class="pg-cap">Ziel: ${DAILY_GOAL} pro Tag</span></div>
        <ol class="pg-days" style="--goal:${Math.round(H * DAILY_GOAL / top)}px">
          ${days.map((x, i) => {
            const wd = WEEKDAY[new Date(`${x.date}T12:00:00`).getDay()];
            const reached = x.count >= DAILY_GOAL;
            return `<li class="pg-day${i === days.length - 1 ? ' is-today' : ''}${reached ? ' is-reached' : ''}${x.count ? '' : ' is-zero'}" aria-label="${i === days.length - 1 ? 'Heute' : wd}: ${plural(x.count, 'Antwort', 'Antworten')}${reached ? ', Ziel erreicht' : ''}">
              <span class="pg-day-n" aria-hidden="true">${x.count}</span>
              <span class="pg-day-bar" style="height:${x.count ? Math.min(H, Math.max(4, Math.round(H * x.count / top))) : 0}px" aria-hidden="true"></span>
              <span class="pg-day-d" aria-hidden="true">${wd}</span></li>`;
          }).join('')}
          <span class="pg-goal-line" aria-hidden="true"></span>
        </ol>
      </section>
      ${exams.length ? `<button type="button" class="btn primary block pg-exam" data-exam>
        <span>${esc(examLabel)} üben</span><span class="pg-exam-n">${plural(exams.length, 'Frage', 'Fragen')}</span></button>` : ''}`;
  }

  function chapterHTML(ch) {
    const qs = ch.questions;
    const d = distribution(qs);
    const { no, name } = chapterLabel(ch);
    const isOpen = open.has(ch.id);
    const color = badgeColor(ch.color);
    const p = pct(d.mastered, qs.length);
    const topics = (ch.topics || []).map(t => [t, qs.filter(q => q.topic === t)]).filter(([, list]) => list.length);
    return `<li class="pg-ch${isOpen ? ' is-open' : ''}" style="--chap:${color}">
      <button type="button" class="pg-ch-head" data-toggle="${esc(ch.id)}" aria-expanded="${isOpen}" aria-controls="pg-ch-${esc(ch.id)}">
        <span class="pg-ch-no" aria-hidden="true">${esc(no || '·')}</span>
        <span class="pg-ch-main">
          <span class="pg-ch-row"><span class="pg-ch-name">${esc(name || ch.title)}</span><span class="pg-ch-pct">${p} %<span class="sr-only"> sitzen (${d.mastered} von ${qs.length})</span></span></span>
          <span class="pg-ch-bar" aria-hidden="true"><span style="width:${p}%"></span></span>
        </span>
        <span class="pg-ch-chev" aria-hidden="true">${icon('chevron-down', 18)}</span>
      </button>
      <div class="pg-ch-body" id="pg-ch-${esc(ch.id)}"${isOpen ? '' : ' hidden'}>
        ${isOpen ? `${masteryBar(d)}
        <p class="pg-ch-figs"><b class="ink-good">${d.mastered}</b> von ${qs.length} sitzen${accuracy(qs).answered ? ` · Ø ${accuracy(qs).acc} %` : ''}</p>
        <button type="button" class="btn block pg-ch-all" data-chapter="${esc(ch.id)}">${icon('play', 18)}<span>Ganze ${esc(unit)} üben</span></button>
        <ul class="pg-topics">
          ${topics.map(([t, list]) => {
            const td = distribution(list);
            return `<li><button type="button" class="pg-topic" data-chapter="${esc(ch.id)}" data-topic="${esc(t)}">
              <span class="pg-topic-main"><span class="pg-topic-name">${esc(t)}</span>
                ${masteryBar(td, { label: `${td.mastered} von ${list.length} sitzen` })}</span>
              <span class="pg-topic-n">${td.mastered}/${list.length}</span>
              <span class="pg-topic-go">${icon('play', 16)}<span class="sr-only">Üben</span></span>
            </button></li>`;
          }).join('')}
        </ul>` : ''}
      </div>
    </li>`;
  }

  function render() {
    const all = chapters.flatMap(c => c.questions);
    root.innerHTML = `<section class="progress-screen">
      <h1 class="pg-title">Lernstand</h1>
      <div class="pg-grid">
        <div class="pg-col pg-stats">${statsHTML(all)}</div>
        <div class="pg-col pg-chapters">
          <h2 class="pg-h2">${esc(unitPlural(unit))}</h2>
          <ul class="pg-chs">${chapters.map(chapterHTML).join('')}</ul>
        </div>
      </div>
      <div class="pg-foot">
        <button type="button" class="btn ghost danger" data-reset>Fortschritt zurücksetzen</button>
      </div>
    </section>`;
  }

  function refresh() {
    const f = document.activeElement;
    let sel = '';
    if (f && root.contains(f)) {
      if (f.dataset.toggle) sel = `[data-toggle="${CSS.escape(f.dataset.toggle)}"]`;
      else if (f.dataset.topic != null) sel = `[data-chapter="${CSS.escape(f.dataset.chapter)}"][data-topic="${CSS.escape(f.dataset.topic)}"]`;
      else if (f.dataset.chapter) sel = `.pg-ch-all[data-chapter="${CSS.escape(f.dataset.chapter)}"]`;
      else if (f.hasAttribute('data-exam')) sel = '[data-exam]';
      else if (f.hasAttribute('data-reset')) sel = '[data-reset]';
    }
    render();
    if (sel) root.querySelector(sel)?.focus({ preventScroll: true });
  }

  async function reset() {
    if (resetting) return;
    resetting = true;
    const id = course.id;
    try {
      const ok = await confirmDialog({
        title: 'Fortschritt zurücksetzen?',
        text: `Dein Lernstand in „${course.title}“ wird gelöscht. Münzen, Vögel, Tagesserie und andere Themen bleiben. Das lässt sich nicht rückgängig machen.`,
        ok: 'Zurücksetzen', cancel: 'Abbrechen', danger: true,
      });
      // the course may have changed while the dialog was open
      if (!ok || app.course?.id !== id || progressCourseId() !== id) return;
      resetProgress();
      app.emit('progress');
      toast('Lernstand zurückgesetzt.');
    } finally { resetting = false; }
  }

  function onClick(e) {
    const b = e.target.closest('button');
    if (!b || !root.contains(b)) return;
    if (b.dataset.toggle) {
      const id = b.dataset.toggle;
      if (open.has(id)) open.delete(id); else open.add(id);
      return refresh();
    }
    if (b.hasAttribute('data-exam')) {
      return app.startRound({ title: `${examLabel}-Fragen`, filter: { chapterSel: 'mixed', examOnly: true }, size: savedRoundSize(course.id) });
    }
    if (b.dataset.chapter) {
      const ch = chapters.find(c => c.id === b.dataset.chapter);
      if (!ch) return;
      const topic = b.dataset.topic;
      const size = savedRoundSize(course.id);
      if (topic != null) return app.startRound({ title: topic, filter: { chapterSel: ch.id, topicSel: topic }, size });
      return app.startRound({ title: chapterLabel(ch).name || ch.title, filter: { chapterSel: ch.id }, size });
    }
    if (b.hasAttribute('data-reset')) return reset();
  }

  root.addEventListener('click', onClick);
  const offs = [
    app.on('progress', refresh),
    app.on('cloud', refresh),
    onWalletChange(refresh),
  ];
  render();
  return () => {
    root.removeEventListener('click', onClick);
    offs.forEach(off => off());
  };
}
