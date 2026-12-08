// The only module that touches history. Tabs are not history entries; the
// overlay (lesson / done screen) is exactly one entry on top, so the back
// gesture asks the overlay instead of leaving the app.
//   pushOverlay()  adds the entry unless it exists (lesson → done → retry reuse it;
//                  a stale one reached with Forward is reused too)
//   popOverlay()   removes it with one guarded back(); a push that comes before
//                  that back() has landed waits for its popstate
//   back gesture   with the overlay open: re-push, then call onBack() (not while
//                  a dialog such as the "Runde beenden?" confirm is open)

let entry = false;     // our overlay entry is (or will be) the current one
let popping = false;   // our own back() is under way
let queued = false;    // a push waiting for that back() to land
let popTimer = 0;
let onBack = () => {};
let started = false;

const STATE = { nqOverlay: 1 };
const isOurs = s => !!(s && s.nqOverlay);

function landed() {
  popping = false;
  clearTimeout(popTimer);
  if (queued) { queued = false; history.pushState(STATE, ''); }
}

export function initRouter(opts = {}) {
  if (opts.onBack) onBack = opts.onBack;
  if (started) return;
  started = true;
  // a reload mid-round starts on the path; the stale entry must not count
  if (isOurs(history.state)) history.replaceState(null, '');
  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  window.addEventListener('popstate', () => {
    if (popping) { landed(); return; }
    if (!entry) return;
    history.pushState(STATE, '');                    // stay in the overlay …
    if (document.querySelector('dialog[open]')) return;
    try { onBack(); } catch (e) { console.error(e); }  // … and let it decide
  });
}

export function hasOverlayEntry() { return entry; }

export function pushOverlay() {
  if (entry) return;
  entry = true;
  if (popping) { queued = true; return; }
  // a stale overlay entry (reached with Forward after a close) is reused, never stacked
  if (!isOurs(history.state)) history.pushState(STATE, '');
}

export function popOverlay() {
  if (!entry) return;
  entry = false;
  if (queued) { queued = false; return; }            // its push never happened
  if (!isOurs(history.state)) return;                // never step out of the app
  popping = true;
  history.back();
  clearTimeout(popTimer);
  popTimer = setTimeout(() => { if (popping) landed(); }, 1500);   // popstate never came
}
