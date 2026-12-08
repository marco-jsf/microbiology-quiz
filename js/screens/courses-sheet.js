// "Thema wählen": every course of the registry as a card (icon, title,
// subtitle, questions practised); the open course is marked. Choosing another
// course keeps the sheet open until it is loaded.
import { readProgress } from '../core/srs.js';
import { esc, $$ } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openSheet } from '../ui/components.js';

const safeColor = c => /^#[0-9a-f]{3,8}$/i.test(String(c || '')) ? c : 'var(--c-primary)';

function practised(id) {
  let n = 0;
  try {
    for (const [qid, e] of Object.entries(readProgress(id) || {})) if (!qid.startsWith('__') && e && e.seen > 0) n++;
  } catch (e) { console.error('[courses] progress could not be read', e); }
  return n;
}

export function openCoursesSheet(app) {
  const sheet = openSheet({ title: 'Thema wählen', className: 'courses-sheet' });
  const curId = app.course?.id;
  sheet.body.innerHTML = `<ul class="course-grid">${app.courses.map(c => {
    const cur = c.id === curId;
    const n = practised(c.id);
    const count = n ? `${n} ${n === 1 ? 'Frage' : 'Fragen'} geübt` : 'Noch nicht begonnen';
    return `<li><button class="course-card${cur ? ' is-current' : ''}" type="button" data-id="${esc(c.id)}"${cur ? ' aria-current="true"' : ''}>
      <span class="course-ico" style="--course:${safeColor(c.color)}" aria-hidden="true">${icon(c.icon, 34) || icon('book', 34)}</span>
      <span class="course-title">${esc(c.title)}</span>
      ${c.subtitle ? `<span class="course-sub">${esc(c.subtitle)}</span>` : ''}
      <span class="course-count">${esc(count)}</span>
      ${cur ? `<span class="course-mark">${icon('check', 16)}<span>Aktuell</span></span>` : ''}
      <span class="course-busy" role="status" hidden>Wird geladen …</span>
    </button></li>`;
  }).join('')}</ul>`;

  let busy = false;
  // closing the sheet while a course loads abandons that switch
  sheet.onClose(() => { if (busy) app.cancelSwitch(); });
  sheet.body.addEventListener('click', async e => {
    const b = e.target.closest('[data-id]');
    if (!b || busy) return;
    const id = b.dataset.id;
    if (id === curId) { sheet.close(); app.go('path'); return; }
    busy = true;
    const cards = $$('.course-card', sheet.body);
    for (const c of cards) c.setAttribute('aria-disabled', 'true');
    b.classList.add('is-busy');
    b.setAttribute('aria-busy', 'true');
    b.querySelector('.course-busy').hidden = false;
    let ok = false;
    try { ok = await app.switchCourse(id); } catch (err) { console.error(err); }
    busy = false;
    if (ok) {
      if (sheet.dialog.open) {
        sheet.close();
        document.getElementById('screen')?.focus({ preventScroll: true });
      }
      return;
    }
    // app.switchCourse already said why; the sheet stays for another try
    for (const c of cards) c.removeAttribute('aria-disabled');
    b.classList.remove('is-busy');
    b.removeAttribute('aria-busy');
    b.querySelector('.course-busy').hidden = true;
  });
  return sheet;
}
