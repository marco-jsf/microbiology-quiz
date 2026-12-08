// Picking the questions of a round: filters, scope counts and the queue order.
import { isNew, isDue, isWeak } from './srs.js';
import { prefsKey } from './keys.js';
import { readJSON } from './storage.js';

// Round sizes offered in Üben (0 = all) and the default.
export const ROUND_SIZES = [15, 30, 60, 0];
export const DEFAULT_ROUND_SIZE = 30;

// The round size the player saved in Üben for this course; read only, never writes.
// Missing or unknown → DEFAULT_ROUND_SIZE.
export function savedRoundSize(courseId) {
  const p = readJSON(prefsKey(courseId), null);
  const size = p && typeof p === 'object' ? p.size ?? DEFAULT_ROUND_SIZE : DEFAULT_ROUND_SIZE;
  return ROUND_SIZES.includes(+size) ? +size : DEFAULT_ROUND_SIZE;
}

// Format groups for the "Format" filter.
export const FORMAT_GROUPS = {
  mc: { label: 'Ankreuzen (Single/Multi)', types: ['single', 'multi', 'combo'] },
  open: { label: 'Offene Fragen', types: ['open'] },
  label: { label: 'Schaubilder beschriften', types: ['label'] },
  order: { label: 'Reihenfolgen', types: ['order'] }
};

export function shuffle(a) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// Question copies that pass the filters, with their chapter attached.
// topicSel only applies when one chapter is selected; an unknown format filters nothing.
export function filterQuestions(chapters, { chapterSel = 'mixed', topicSel = '', format = 'all', examOnly = false } = {}) {
  const chaps = chapterSel === 'mixed' ? chapters : chapters.filter(c => c.id === chapterSel);
  const types = format === 'all' || !FORMAT_GROUPS[format] ? null : FORMAT_GROUPS[format].types;
  const items = [];
  for (const c of chaps) {
    for (const q of c.questions) {
      if (topicSel && chapterSel !== 'mixed' && q.topic !== topicSel) continue;
      if (types && !types.includes(q.type)) continue;
      if (examOnly && q.source !== 'exam') continue;
      items.push({ ...q, chapter: c.id, chapterTitle: c.title, chapterShort: c.short, chapterColor: c.color });
    }
  }
  return items;
}

export function scopeCounts(items) {
  const count = { all: items.length, new: 0, weak: 0, due: 0 };
  for (const it of items) {
    if (isNew(it.id)) count.new++;
    if (isWeak(it.id)) count.weak++;
    if (isDue(it.id)) count.due++;
  }
  return count;
}

// Build a session queue.
//   scope: all | new | weak | due
//   size : max questions in the round (0 = all)
// For "all", cards that need work come first: weak+due → due → new → the rest.
export function buildQueue(items, { scope, size }) {
  let pool = items.slice();
  if (scope === 'new') pool = pool.filter(it => isNew(it.id));
  if (scope === 'weak') pool = pool.filter(it => isWeak(it.id));
  if (scope === 'due') pool = pool.filter(it => isDue(it.id));
  const rank = it => isNew(it.id) ? 2 : (isWeak(it.id) && isDue(it.id)) ? 0 : isDue(it.id) ? 1 : 3;
  const buckets = [[], [], [], []];
  for (const it of shuffle(pool)) buckets[rank(it)].push(it);
  let q = buckets.flat();
  if (size && q.length > size) q = q.slice(0, size);
  return shuffle(q);
}

// Chapter number and name: fields `no` / `name`, else the title split at ' · '
// ('VL13 · Visuelles System' → '13', 'Visuelles System'; 'VL03 + VL06 · X' → '3+6').
export function chapterLabel(chapter) {
  const title = String(chapter?.title ?? '');
  const i = title.indexOf(' · ');
  const head = i >= 0 ? title.slice(0, i) : '';
  const fromTitle = head ? (head.match(/\d+/g) || []).map(n => String(parseInt(n, 10))).join('+') : '';
  const no = chapter?.no != null && chapter.no !== '' ? String(chapter.no) : fromTitle;
  const name = chapter?.name ? String(chapter.name) : (i >= 0 ? title.slice(i + 3) : title);
  return { no, name };
}
