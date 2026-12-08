// Gold-coin wallet (gamification currency), shared by all courses. Key kept from
// the first version of the app, so coins and birds bought in the garden carry
// over. Unknown fields (days, dayStreak, soldTotal) are kept on every write.
import { KEYS } from './keys.js';
import { readRaw, writeJSON, backupUnreadable } from './storage.js';

const ZERO = () => ({ coins: 0, streak: 0, bestStreak: 0, earnedTotal: 0, spentTotal: 0 });
let wallet = loadWallet();
const listeners = new Set();

function loadWallet() {
  try {
    const v = JSON.parse(readRaw(KEYS.wallet));
    return Object.assign(ZERO(), v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  } catch (e) { return ZERO(); }
}
// An unreadable stored wallet is copied to microbioCoinsV1-backup before it is
// replaced (and kept if even that copy fails).
function saveWallet() {
  if (backupUnreadable(KEYS.wallet)) writeJSON(KEYS.wallet, wallet);
  notifyWalletChanged();
}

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
//   base        = round(score × 5 × weight)
//   streakBonus = +1 per consecutive ace, capped at +3 (resets on any non-ace)
//   milestone   = +3 the first time a card is ever fully aced
//   weight      = label questions are bigger tasks → ×2 base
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

// Re-read, let fn change the wallet (in place or by returning a new one), save, notify.
export function updateWallet(fn) {
  wallet = loadWallet();
  const res = fn(wallet);
  if (res && typeof res === 'object') wallet = res;
  saveWallet();
  return { ...wallet };
}

// fn(wallet copy) on own writes, writes of other tabs and notifyWalletChanged().
export function onWalletChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export function notifyWalletChanged() {
  wallet = loadWallet();
  for (const fn of [...listeners]) { try { fn({ ...wallet }); } catch (e) { console.error(e); } }
}

if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('storage', e => { if (e.key === KEYS.wallet || e.key === null) notifyWalletChanged(); });
}
