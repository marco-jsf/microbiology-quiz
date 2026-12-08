// Loads the chapters of one course: data/<courseId>/<file> (format: data/schema.md).
import { COURSE_ID_RE } from '../core/keys.js';

// A chapter the screens can show: string id, topics and questions arrays.
const usable = ch => !!ch && typeof ch === 'object' && typeof ch.id === 'string' && ch.id !== '' &&
  Array.isArray(ch.topics) && Array.isArray(ch.questions);

// → {...meta, chapters: [json]} in registry order. A missing, unreadable or
// malformed file (see usable) is skipped with a warning; throws when none loads.
export async function loadCourse(meta) {
  if (!meta || !COURSE_ID_RE.test(meta.id)) throw new Error('Unbekanntes Thema.');
  const results = await Promise.all((meta.chapters || []).map(async file => {
    const url = `data/${meta.id}/${file}`;
    try {
      const res = await fetch(url, { cache: 'no-cache' });
      if (!res.ok) { console.warn('Kapitel fehlt: ' + url + ' (' + res.status + ')'); return null; }
      const ch = await res.json();
      if (usable(ch)) return ch;
      console.warn('Kapitel unvollständig (id, topics, questions): ' + url);
      return null;
    } catch (e) { console.warn('Kapitel nicht lesbar: ' + url, e); return null; }
  }));
  const chapters = results.filter(Boolean);
  if (!chapters.length) throw new Error(`Keine Kapitel gefunden (data/${meta.id}/*.json).`);
  return { ...meta, chapters };
}
