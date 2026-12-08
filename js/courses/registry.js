// The course registry (data/courses.json) and which course is open on this device.
import { DEFAULT_COURSE, COURSE_ID_RE, KEYS } from '../core/keys.js';
import { readRaw, writeRaw } from '../core/storage.js';

// → [{id, title, subtitle, icon, color, unit, examLabel?, chapters: [file]}]; entries
// with an invalid id or no chapter list are skipped (with a warning).
export async function loadRegistry() {
  const res = await fetch('data/courses.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error('Themenliste fehlt: data/courses.json (' + res.status + ')');
  const list = await res.json();
  if (!Array.isArray(list)) throw new Error('data/courses.json ist keine Liste.');
  const seen = new Set();
  const out = list.filter(c => {
    const ok = c && COURSE_ID_RE.test(c.id) && !seen.has(c.id) && Array.isArray(c.chapters) && c.chapters.length > 0;
    if (!ok) console.warn('Thema übersprungen:', c && c.id);
    else seen.add(c.id);
    return ok;
  });
  if (!out.length) throw new Error('Keine Themen in data/courses.json.');
  return out;
}

// nq:course if it is listed, else the default course, else the first one.
export function savedCourseId(list) {
  const ids = (list || []).map(c => c.id);
  const saved = readRaw(KEYS.course);
  if (saved && ids.includes(saved)) return saved;
  if (ids.includes(DEFAULT_COURSE)) return DEFAULT_COURSE;
  return ids[0] ?? DEFAULT_COURSE;
}
export function saveCourseId(id) { return writeRaw(KEYS.course, id); }
