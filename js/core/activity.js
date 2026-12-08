// Daily goal and day streak, stored in the wallet (shared by all courses):
//   wallet.days      {"YYYY-MM-DD": answers}  local dates, newest 30 kept
//   wallet.dayStreak {count, last: "YYYY-MM-DD"}  run of days with at least one answer
import { getWallet, updateWallet } from './wallet.js';
import { INTERVALS } from './srs.js';

export const DAILY_GOAL = 20;
const KEEP_DAYS = 30;
const DAY = 86400000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const pad = n => String(n).padStart(2, '0');
export function dateKey(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
// Local noon of a date key (no DST trouble when stepping whole days).
function noon(key) { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d, 12); }
function addDays(key, n) { const t = noon(key); t.setDate(t.getDate() + n); return dateKey(t); }
function daysBetween(a, b) { return Math.round((noon(b) - noon(a)) / DAY); }   // b - a

const isDays = v => !!v && typeof v === 'object' && !Array.isArray(v);
function cleanDays(days) {
  const out = {};
  if (!isDays(days)) return out;
  for (const [k, v] of Object.entries(days)) if (DATE_RE.test(k) && Number.isFinite(+v) && +v > 0) out[k] = +v;
  return out;
}
function prune(days) {
  const keys = Object.keys(days).sort();
  if (keys.length <= KEEP_DAYS) return days;
  const out = {};
  for (const k of keys.slice(-KEEP_DAYS)) out[k] = days[k];
  return out;
}
function validStreak(s) {
  return s && typeof s === 'object' && DATE_RE.test(s.last) && Number.isInteger(s.count) && s.count > 0 ? s : null;
}

/* ---------- reading ---------- */
export function todayCount(now = new Date()) {
  return cleanDays(getWallet().days)[dateKey(now)] || 0;
}
// 0 once a whole day was skipped.
export function dayStreak(now = new Date()) {
  const s = validStreak(getWallet().dayStreak);
  if (!s) return 0;
  const gap = daysBetween(s.last, dateKey(now));
  return gap === 0 || gap === 1 ? s.count : 0;
}
// [{date, count}] oldest first, ending today.
export function lastDays(n, now = new Date()) {
  const days = cleanDays(getWallet().days), today = dateKey(now), out = [];
  for (let i = n - 1; i >= 0; i--) { const d = addDays(today, -i); out.push({ date: d, count: days[d] || 0 }); }
  return out;
}

/* ---------- writing ---------- */
export function recordAnswer(now = new Date()) {
  const today = dateKey(now);
  let res;
  updateWallet(w => {
    const days = cleanDays(w.days);
    days[today] = (days[today] || 0) + 1;
    w.days = prune(days);
    const s = validStreak(w.dayStreak);
    if (s && s.last === today) w.dayStreak = { count: s.count, last: today };
    else if (s && daysBetween(s.last, today) === 1) w.dayStreak = { count: s.count + 1, last: today };
    else if (s && daysBetween(s.last, today) < 0) w.dayStreak = s;        // clock went back: keep it
    else w.dayStreak = { count: 1, last: today };
    res = { today: days[today], dayStreak: w.dayStreak.count, goalJustReached: days[today] === DAILY_GOAL };
  });
  return res;
}

// Streaks are date ranges [last-count+1, last]. Touching or overlapping ranges
// unite; otherwise the later one wins.
function mergeStreaks(a, b) {
  a = validStreak(a); b = validStreak(b);
  if (!a || !b) return a || b || undefined;
  const [early, late] = a.last < b.last || (a.last === b.last && a.count <= b.count) ? [a, b] : [b, a];
  const startEarly = addDays(early.last, 1 - early.count), startLate = addDays(late.last, 1 - late.count);
  if (startLate > addDays(early.last, 1)) return { count: late.count, last: late.last };
  const start = startEarly < startLate ? startEarly : startLate;
  return { count: daysBetween(start, late.last) + 1, last: late.last };
}

// Pure → {days, dayStreak}: per-day max, newest 30 days. A field neither
// wallet has stays undefined (JSON.stringify leaves it out).
export function mergeActivity(walletA, walletB) {
  const A = walletA || {}, B = walletB || {};
  let days;
  if (isDays(A.days) || isDays(B.days)) {
    const a = cleanDays(A.days), b = cleanDays(B.days);
    days = { ...a };
    for (const [k, v] of Object.entries(b)) days[k] = Math.max(days[k] || 0, v);
    days = prune(Object.fromEntries(Object.entries(days).sort(([x], [y]) => (x < y ? -1 : 1))));
  }
  return { days, dayStreak: mergeStreaks(A.dayStreak, B.dayStreak) };
}

// Days answered on an old build (which keeps days/dayStreak but never updates
// them), from the last-answered dates of the SRS entries of every course:
// days[d] = max(existing, entries answered that day); the streak is extended
// across them. Writes only when something changes.
export function backfillActivity(srsMaps, now = new Date()) {
  const maps = Array.isArray(srsMaps) ? srsMaps : Object.values(srsMaps || {});
  const today = dateKey(now), oldest = addDays(today, 1 - KEEP_DAYS);
  const counts = {};
  for (const map of maps) {
    if (!map || typeof map !== 'object') continue;
    for (const [id, e] of Object.entries(map)) {
      if (id.startsWith('__') || !e || !(e.seen > 0)) continue;
      const t = (+e.due || 0) - (INTERVALS[e.level] || 0) * DAY;
      if (!(t > 0)) continue;
      const d = dateKey(new Date(t));
      if (d < oldest || d > today) continue;
      counts[d] = (counts[d] || 0) + 1;
    }
  }
  const w = getWallet();
  const before = JSON.stringify([w.days ?? null, w.dayStreak ?? null]);
  const days = cleanDays(w.days);
  let grew = false;
  for (const [d, n] of Object.entries(counts)) if (n > (days[d] || 0)) { days[d] = n; grew = true; }
  if (!grew) return false;

  // the latest run of active days (including the stored streak's range) up to today
  const active = new Set(Object.keys(days).filter(d => d <= today));
  const s = validStreak(w.dayStreak);
  if (s) for (let i = 0; i < Math.min(s.count, 3660); i++) active.add(addDays(s.last, -i));
  const latest = [...active].filter(d => d <= today).sort().pop();
  let streak = s;
  if (latest) {
    let count = 1;
    while (active.has(addDays(latest, -count))) count++;
    if (!s || latest > s.last || (latest === s.last && count > s.count)) streak = { count, last: latest };
  }
  const nextDays = prune(Object.fromEntries(Object.entries(days).sort(([x], [y]) => (x < y ? -1 : 1))));
  if (JSON.stringify([nextDays, streak ?? null]) === before) return false;
  updateWallet(cur => {
    const merged = mergeActivity(cur, { days: nextDays, dayStreak: streak });
    if (merged.days) cur.days = merged.days;
    if (merged.dayStreak) cur.dayStreak = merged.dayStreak;
  });
  return true;
}
