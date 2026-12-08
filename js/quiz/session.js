// One round of questions: the queue, where we are, and grading. Grading is the
// only place that writes progress, coins, the day's activity and egg warmth,
// and it happens at most once per question.
import { gradeScore, progressCourseId } from '../core/srs.js';
import { awardCoins } from '../core/wallet.js';
import { recordAnswer } from '../core/activity.js';
import { warmEggs } from '../garden/store.js';
import { prepare } from './types/index.js';

export function createSession({ title, items, courseId }) {
  const source = Array.isArray(items) ? items.slice() : [];
  return {
    title, courseId,
    queue: source.map(prepare),
    source,                        // the items as given (retry prepares them afresh)
    idx: 0, answered: false,
    results: [], coins: 0, bestRun: 0, run: 0, goalReached: false,
  };
}

export function currentItem(s) { return s.queue[s.idx] || null; }

// → {score, reward, activity, hatchReady}, or null when nothing was graded: the
// question was graded already, there is none, or another course is open now.
export function gradeCurrent(s, score) {
  const item = currentItem(s);
  if (!item || s.answered) return null;
  s.answered = true;
  if (s.courseId !== progressCourseId()) return null;
  score = Math.max(0, Math.min(1, Number(score) || 0));
  const grade = gradeScore(item.id, score);
  const reward = awardCoins(score, { ...grade, weight: item.type === 'label' ? 2 : 1 });
  let activity = null;
  try { activity = recordAnswer(); } catch (e) { console.error('[quiz] activity', e); }
  let hatchReady = [];
  try { hatchReady = warmEggs(score) || []; } catch (e) { console.error('[quiz] eggs', e); }
  s.results.push({ id: item.id, score, item: s.source[s.idx] ?? item });
  s.coins += reward.total;
  s.run = score >= 0.999 ? s.run + 1 : 0;
  s.bestRun = Math.max(s.bestRun, s.run);
  if (activity?.goalJustReached) s.goalReached = true;
  return { score, reward, activity, hatchReady };
}

// Next question; false when the round is over. Skipping = advance without grading.
export function advance(s) {
  if (s.idx < s.queue.length) s.idx++;
  s.answered = false;
  return s.idx < s.queue.length;
}

export function summarize(s) {
  const seen = s.results.length;
  const acc = seen ? s.results.reduce((a, r) => a + r.score, 0) / seen : 0;
  return {
    title: s.title, seen, total: s.queue.length, acc, coins: s.coins, bestRun: s.bestRun, goalReached: s.goalReached,
    wrong: s.results.filter(r => r.score < 0.999).map(r => r.item),
  };
}
