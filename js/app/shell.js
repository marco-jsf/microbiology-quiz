// The app frame: tab bar (bottom when compact, side rail when wide), the
// screen and the overlay. Keeps every [data-coins] in the document current,
// shows the egg news dot on Garten, the account status in the rail and one
// toast per session when saving on this device fails.
import { getCoins, onWalletChange } from '../core/wallet.js';
import { onGardenChange, readyEggCount } from '../garden/store.js';
import { esc, $, $$ } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { fillCoins, toast } from '../ui/components.js';

const TABS = [
  { id: 'path', icon: 'tab-path', label: 'Pfad', short: 'Pfad' },
  { id: 'practice', icon: 'tab-practice', label: 'Üben', short: 'Üben' },
  { id: 'garden', icon: 'tab-garden', label: 'Garten', short: 'Garten' },
  { id: 'progress', icon: 'tab-progress', label: 'Lernstand', short: 'Stand' },
];

const ACCOUNT_TEXT = {
  off: 'nicht angemeldet', syncing: 'wird synchronisiert', ok: 'alles gespeichert', pending: 'Änderungen warten',
  offline: 'offline', error: 'Speichern hat nicht geklappt', expired: 'Anmeldung abgelaufen', choice: 'Spielstand wählen',
};
const ACCOUNT_DOT = { ok: 'ok', pending: 'busy', syncing: 'busy', offline: 'off', error: 'bad', expired: 'bad', choice: 'bad' };

let nav = null, screen = null, overlay = null;

// Fills .wrap#app (index.html) and returns its parts.
export function buildShell(app) {
  const root = document.getElementById('app');
  nav = root.querySelector('nav.tabbar');
  screen = root.querySelector('#screen');
  overlay = root.querySelector('#overlay');
  nav.innerHTML = `
    <button type="button" class="rail-course" data-act="courses" hidden></button>
    <div class="tabbar-tabs">${TABS.map(t => `
      <button type="button" class="tab" data-tab="${t.id}">
        <span class="tab-ico">${icon(t.icon, 32)}${t.id === 'garden' ? '<span class="tab-dot" hidden></span>' : ''}</span>
        <span class="tab-label"><span class="tl-full">${t.label}</span><span class="tl-short" aria-hidden="true">${t.short}</span></span>
        ${t.id === 'garden' ? '<span class="sr-only tab-news"></span>' : ''}
      </button>`).join('')}
    </div>
    <button type="button" class="rail-account" data-act="account">
      <span class="tab-ico">${icon('account', 32)}<span class="acct-dot" hidden></span></span>
      <span class="tab-label"><span class="tl-full">Konto</span></span>
      <span class="sr-only acct-status"></span>
    </button>`;
  nav.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || !nav.contains(b)) return;
    if (b.dataset.tab) app.go(b.dataset.tab);
    else if (b.dataset.act === 'courses') app.openCourses();
    else if (b.dataset.act === 'account') app.openAccount();
  });
  return { nav, screen, overlay };
}

export function markTab(tab) {
  document.body.dataset.tab = tab;
  for (const b of $$('.tab', nav)) {
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
}

// The course button on top of the side rail (compact: in the path header).
export function showCourse(course) {
  const b = $('.rail-course', nav);
  if (!course) { b.hidden = true; return; }
  b.hidden = false;
  b.style.setProperty('--course', course.color || 'var(--c-primary)');
  b.setAttribute('aria-label', `Thema wechseln: ${course.title}`);
  b.innerHTML = `<span class="rail-course-ico">${icon(course.icon, 26) || icon('book', 26)}</span>` +
    `<span class="rail-course-txt">${esc(course.title)}</span>`;
}

// While the overlay (lesson / done) is open, everything under it is inert.
export function setCovered(on) {
  nav.inert = on;
  screen.inert = on;
  document.body.classList.toggle('has-overlay', on);
}

/* ---------- live bits ---------- */
let lastCoins = null;
function updateCoins() {
  const n = getCoins();
  const grew = lastCoins !== null && n > lastCoins;
  lastCoins = n;
  fillCoins(document);
  if (!grew) return;
  for (const b of $$('[data-coins]')) {
    const host = b.closest('.coin-pill') || b;
    host.classList.remove('bump');
    void host.offsetWidth;                            // restart the animation
    host.classList.add('bump');
  }
}

export function updateEggDot() {
  const tab = $('.tab[data-tab="garden"]', nav);
  if (!tab) return;
  let n = 0;
  try { n = readyEggCount(); } catch (e) { console.error(e); }
  const text = n ? (n > 1 ? `${n} Eier sind bereit zum Schlüpfen` : 'Ein Ei ist bereit zum Schlüpfen') : '';
  $('.tab-dot', tab).hidden = !n;
  $('.tab-news', tab).textContent = text ? ` – ${text}` : '';
  tab.classList.toggle('has-news', n > 0);
  if (text) tab.title = text; else tab.removeAttribute('title');
}

export function showAccountStatus(st = {}) {
  const b = $('.rail-account', nav);
  if (!b) return;
  const state = st.state || 'off';
  const dot = state === 'off' ? '' : ACCOUNT_DOT[state] || 'off';
  b.dataset.dot = dot;
  $('.acct-dot', b).hidden = !dot;
  const who = state !== 'off' && st.user ? `${st.user}, ` : '';
  $('.acct-status', b).textContent = `: ${who}${ACCOUNT_TEXT[state] || ''}`;
}

// The shell's own listeners (wallet, garden, failed saves).
export function startShellListeners() {
  lastCoins = getCoins();
  fillCoins(document);
  onWalletChange(updateCoins);
  onGardenChange(type => { if (type === 'eggs' || type === 'reset') updateEggDot(); });
  updateEggDot();
  let warned = false;
  window.addEventListener('save:failed', () => {
    if (warned) return;
    warned = true;
    toast('Speichern auf diesem Gerät hat nicht geklappt. Ist der Speicher voll?', { ms: 7000 });
  });
}
