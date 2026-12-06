// Spaced-repetition / mastery tracking, coin wallet, and session building.
const LS_KEY = 'neuroQuizV1';
const DAY = 86400000;
const INTERVALS = [0, 1, 3, 7, 14, 30]; // days per Leitner level 0..5

// Questions that moved to another chapter got a new ID (IDs carry the chapter
// prefix). Map old → new so the learning progress moves with them.
const ID_ALIASES = {
  // Altklausur-Fragen aus „Weitere Themen“, seit es Folien zu VL12/VL13 gibt
  'weitere-dominant-negativ': 'vl12-dominant-negativ',
  'weitere-brugada': 'vl12-brugada',
  'weitere-kanalopathie': 'vl12-kanalopathie',
  'weitere-scn1a-mauslinien': 'vl12-scn1a-mauslinien',
  'weitere-kompensation': 'vl12-kompensation',
  'weitere-cng-kanaele': 'vl13-cng-kanaele',
  'weitere-farbensehen': 'vl13-farbensehen',
  'weitere-sehbahn': 'vl13-sehbahn',
  'weitere-sehbahn-reihenfolge': 'vl13-sehbahn-reihenfolge',
  // … und weiter nach VL14, deren Folien sie direkt abdecken (vorher Lehrbuchwissen)
  'weitere-laterale-inhibition': 'vl14-laterale-inhibition',
  'weitere-rezeptive-felder': 'vl14-rezeptive-felder',
  'weitere-visuelle-verarbeitung': 'vl14-visuelle-verarbeitung',
  'weitere-cgl-zelltypen': 'vl14-cgl-zelltypen',
  'weitere-parvozellulaer': 'vl14-parvozellulaer',
  'weitere-complex-cells': 'vl14-complex-cells',
  'weitere-hyperkolumne': 'vl14-hyperkolumne',
  'weitere-visuelle-mechanismen': 'vl14-visuelle-mechanismen',
  'vl13-laterale-inhibition': 'vl14-laterale-inhibition',
  'vl13-rezeptive-felder': 'vl14-rezeptive-felder',
  'vl13-visuelle-verarbeitung': 'vl14-visuelle-verarbeitung',
  'vl13-cgl-zelltypen': 'vl14-cgl-zelltypen',
  'vl13-parvozellulaer': 'vl14-parvozellulaer',
  'vl13-complex-cells': 'vl14-complex-cells',
  'vl13-hyperkolumne': 'vl14-hyperkolumne',
  'vl13-visuelle-mechanismen': 'vl14-visuelle-mechanismen',
  // Altklausur-Fragen aus „Weitere Themen“, seit es Folien zu VL15/VL16 gibt
  'weitere-tms-therapie': 'vl15-tms-therapie',
  'weitere-tms-falsch': 'vl15-tms-falsch',
  'weitere-hirnstimulation': 'vl15-hirnstimulation',
  'weitere-schlaganfall-aetiologie': 'vl15-schlaganfall-aetiologie',
  'weitere-schlaganfall-ursache': 'vl15-schlaganfall-ursache',
  'weitere-aphasie': 'vl15-aphasie',
  'weitere-modellorganismen-entwicklung': 'vl16-modellorganismen-entwicklung',
  'weitere-modellorganismen-transmitter': 'vl16-modellorganismen-transmitter',
  'weitere-modellorganismen-fakten': 'vl16-modellorganismen-fakten',
  'weitere-modellorganismen-eignung': 'vl16-modellorganismen-eignung',
};

let srs = migrate(load());
function load() { try { return JSON.parse(localStorage.getItem(LS_KEY)) || {}; } catch (e) { return {}; } }
function save() { try { localStorage.setItem(LS_KEY, JSON.stringify(srs)); } catch (e) { } }
function migrate(map) {
  let changed = false;
  for (const [oldId, newId] of Object.entries(ID_ALIASES)) {
    if (!map[oldId]) continue;
    if (!map[newId]) map[newId] = map[oldId];
    delete map[oldId];
    changed = true;
  }
  if (changed) { try { localStorage.setItem(LS_KEY, JSON.stringify(map)); } catch (e) { } }
  return map;
}

export function getSRS() { return srs; }
export function resetProgress() { srs = {}; save(); }

// The saves were replaced from outside — by the cloud sync (js/cloud/sync.js),
// or by another tab. Re-read them, so the next answer builds on the new
// progress instead of writing this tab's older copy back.
export function reloadSaves() { srs = migrate(load()); wallet = loadWallet(); }
if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('storage', e => { if (e.key === LS_KEY || e.key === null) srs = migrate(load()); });
}

/* ---------- Gold-coin wallet (gamification currency) ----------
 * Stored separately from the SRS map (key kept from the first version of the
 * app, so coins and birds bought in the garden carry over). */
const COIN_KEY = 'microbioCoinsV1';
let wallet = loadWallet();
function loadWallet() {
  try {
    return Object.assign({ coins: 0, streak: 0, bestStreak: 0, earnedTotal: 0, spentTotal: 0 },
      JSON.parse(localStorage.getItem(COIN_KEY)) || {});
  } catch (e) { return { coins: 0, streak: 0, bestStreak: 0, earnedTotal: 0, spentTotal: 0 }; }
}
function saveWallet() { try { localStorage.setItem(COIN_KEY, JSON.stringify(wallet)); } catch (e) { } }

// Re-read before reading/mutating: another open tab may have earned or spent coins.
export function getWallet() { wallet = loadWallet(); return { ...wallet }; }
export function getCoins() { wallet = loadWallet(); return wallet.coins; }

// Coins from selling a bird in the garden. Kept apart from earnedTotal, which
// counts coins earned by answering.
export function addSaleCoins(n) {
  wallet = loadWallet();
  n = Math.max(0, Math.round(n));
  wallet.coins += n; wallet.soldTotal = (wallet.soldTotal || 0) + n; saveWallet();
  return n;
}

// Spend coins (returns false if the player can't afford it) — for the garden.
export function spendCoins(n) {
  wallet = loadWallet();
  n = Math.max(0, Math.round(n));
  if (n > wallet.coins) return false;
  wallet.coins -= n; wallet.spentTotal += n; saveWallet(); return true;
}

// Reward for one graded answer.
//   base        = round(score × 5)
//   streakBonus = +1 per consecutive ace, capped at +3 (resets on any non-ace)
//   milestone   = +3 the first time a card is ever fully aced
//   weight      = label/open questions are bigger tasks → ×2 base
export function awardCoins(score, { firstFullCorrect = false, weight = 1 } = {}) {
  wallet = loadWallet();
  const base = Math.round(score * 5 * weight);
  let streakBonus = 0;
  if (score >= 0.999) { wallet.streak++; streakBonus = Math.min(wallet.streak - 1, 3); }
  else { wallet.streak = 0; }
  wallet.bestStreak = Math.max(wallet.bestStreak, wallet.streak);
  const milestone = firstFullCorrect ? 3 : 0;
  const total = base + streakBonus + milestone;
  wallet.coins += total; wallet.earnedTotal += total;
  saveWallet();
  return { base, streakBonus, milestone, total, streak: wallet.streak };
}

export function cardState(id) {
  return srs[id] || { level: 0, due: 0, seen: 0, correct: 0, wrong: 0, scoreSum: 0 };
}
export function isNew(id) { return !srs[id] || srs[id].seen === 0; }
export function isDue(id) { return !isNew(id) && srs[id].due <= Date.now(); }
export function isWeak(id) {
  const s = srs[id];
  if (!s || !s.seen) return false;
  return s.level <= 1 || (s.scoreSum / s.seen) < 0.6;
}
export const MASTER_LEVEL = 4;
export function masteryLevel(id) {
  const s = srs[id];
  if (!s || !s.seen) return 'new';
  if (s.level >= MASTER_LEVEL) return 'mastered';
  if (s.level >= 2) return 'learning';
  return 'weak';
}

export function gradeScore(id, score) {
  const s = srs[id] || (srs[id] = { level: 0, due: 0, seen: 0, correct: 0, wrong: 0, scoreSum: 0 });
  const wasAced = !!s.aced;
  s.seen++;
  s.scoreSum += score;
  s.last = score;
  if (score >= 0.999) { s.correct++; s.level = Math.min(s.level + 1, 5); s.aced = true; }
  else if (score >= 0.5) { s.correct++; /* partial — hold level */ }
  else { s.wrong++; s.level = Math.max(s.level - 1, 0); }
  s.due = Date.now() + INTERVALS[s.level] * DAY;
  save();
  return { firstFullCorrect: score >= 0.999 && !wasAced };
}

export function shuffle(a) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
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
