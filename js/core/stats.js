// Numbers about the open course's progress: mastery distribution, average
// points, and the stops (chapter × topic) of the learning path.
import { getSRS, masteryLevel, lastAnsweredAt } from './srs.js';

export function distribution(questions) {
  const d = { new: 0, weak: 0, learning: 0, mastered: 0 };
  for (const q of questions) d[masteryLevel(q.id)]++;
  return d;
}

// acc: average points in percent over all answers given (0 when none).
export function accuracy(questions) {
  const srs = getSRS(); let s = 0, n = 0;
  for (const q of questions) { const c = srs[q.id]; if (c && c.seen) { s += c.scoreSum; n += c.seen; } }
  return { acc: n ? Math.round(100 * s / n) : 0, answered: n, scoreSum: s };
}

// One stop per topic of the chapter (topics order; topics without questions are skipped).
export function topicStops(chapter) {
  const out = [];
  for (const topic of chapter.topics || []) {
    const questions = chapter.questions.filter(q => q.topic === topic);
    if (!questions.length) continue;
    const dist = distribution(questions);
    const total = questions.length, seen = total - dist.new, mastered = dist.mastered;
    const status = mastered / total >= 0.8 ? 'mastered' : seen === total ? 'done' : seen > 0 ? 'started' : 'new';
    out.push({ chapterId: chapter.id, topic, questions, total, seen, mastered, dist, status });
  }
  return out;
}

// The stop of the latest answered question; if that one is mastered, the next
// unmastered stop after it (wrapping). All mastered → that latest stop.
// No progress → the first stop. No stops → null.
export function currentStop(chapters) {
  const stops = chapters.flatMap(topicStops);
  if (!stops.length) return null;
  let at = -1, best = 0;
  stops.forEach((s, i) => {
    for (const q of s.questions) { const t = lastAnsweredAt(q.id); if (t > best) { best = t; at = i; } }
  });
  if (at < 0) return stops[0];
  if (stops[at].status !== 'mastered') return stops[at];
  for (let k = 1; k < stops.length; k++) {
    const s = stops[(at + k) % stops.length];
    if (s.status !== 'mastered') return s;
  }
  return stops[at];
}
