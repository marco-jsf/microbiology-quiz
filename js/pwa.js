// Installable app + updates: registers the service worker (sw.js) and, once a
// new version has been downloaded, shows a full screen that offers to switch to
// it now.
// Loaded on its own (not through app.js), so even a broken deploy can still
// be replaced by the next one.
// Not on localhost: dev servers should always show the files as they are.
// To test it there, set localStorage 'neuroQuizSwDev' = '1' and reload.

const DEV_FLAG = 'neuroQuizSwDev';
const CHECK_EVERY = 30 * 60e3;      // while open — installed apps stay open for days
const CHECK_ON_RETURN = 5 * 60e3;   // back in the app after this long → look for updates
const ASK_AGAIN_AFTER = 30 * 60e3;  // "Später", then away for this long → ask again

let dlg = null, waiting = null, laterUntilReturn = false, queued = false, updating = false;

const isLocal = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
let devOn = false;
try { devOn = localStorage.getItem(DEV_FLAG) === '1'; } catch (e) { }

if ('serviceWorker' in navigator && (!isLocal || devOn)) start();

async function start() {
  const sw = navigator.serviceWorker;

  // A new worker took over (after "Jetzt aktualisieren", here or in another tab):
  // load the page again so it runs the new version. The first takeover after
  // the very first install has nothing to switch from.
  let controlled = !!sw.controller, reloading = false;
  sw.addEventListener('controllerchange', () => {
    if (!controlled) { controlled = true; return; }
    if (reloading) return;
    reloading = true;
    location.reload();
  });

  let reg;
  try { reg = await sw.register('sw.js', { updateViaCache: 'none' }); }
  catch (e) { console.warn('[pwa] no service worker:', e); return; }

  const offer = w => { if (w && sw.controller) ask(w); };
  offer(reg.waiting);                                  // downloaded during an earlier visit
  const watch = w => w?.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); });
  watch(reg.installing);                               // its download began before we could listen
  reg.addEventListener('updatefound', () => watch(reg.installing));

  let lastCheck = Date.now(), hiddenAt = 0;
  const check = () => { lastCheck = Date.now(); reg.update().catch(() => { }); };
  setInterval(() => { if (document.visibilityState === 'visible') check(); }, CHECK_EVERY);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
    if (hiddenAt && Date.now() - hiddenAt > ASK_AGAIN_AFTER) laterUntilReturn = false;
    if (reg.waiting) offer(reg.waiting);
    if (Date.now() - lastCheck > CHECK_ON_RETURN) check();
  });
}

/* ---------- "Neue Version verfügbar", full screen ---------- */
function ask(worker) {
  waiting = worker;
  if (laterUntilReturn || (dlg && dlg.open) || queued) return;
  queued = true;
  whenFree(() => { queued = false; if (!laterUntilReturn && waiting) open(); });
}

// not over a running round, the hatching show or another dialog — wait until they're closed
function busy() {
  const app = document.querySelector('.wrap');
  return (app && app.inert) || document.body.classList.contains('has-overlay')
    || !!document.querySelector('dialog[open]');
}
function whenFree(fn) { if (busy()) setTimeout(() => whenFree(fn), 1500); else fn(); }

// a <dialog>, so it also lies over the onboarding and keys don't reach the app.
// Focus starts on the column: no ring on a button, no update by a stray Enter.
function open() {
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.className = 'upd-dlg';
    dlg.setAttribute('aria-labelledby', 'updTtl');
    dlg.setAttribute('aria-describedby', 'updTxt');
    dlg.innerHTML = `
      <div class="upd-col" tabindex="-1" autofocus>
        <div class="upd-stage"></div>
        <h2 class="upd-ttl" id="updTtl">Neue Version verfügbar</h2>
        <p class="upd-txt" id="updTxt">Die App startet kurz neu, dein Lernstand bleibt erhalten.</p>
        <button class="btn primary block upd-go" type="button" data-act="update">Jetzt aktualisieren</button>
        <button class="btn ghost block upd-later" type="button" data-act="later">Später</button>
      </div>`;
    dlg.addEventListener('click', e => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'later') later();
      if (act === 'update') update();
    });
    dlg.addEventListener('cancel', e => { e.preventDefault(); later(); });   // Esc
    document.body.appendChild(dlg);
    // Tori is only decoration: imported late and on its own, so this screen
    // still works when the app's code doesn't
    import('./ui/mascot.js')
      .then(m => { dlg.querySelector('.upd-stage').innerHTML = m.mascot({ anim: 'wave', className: 'upd-mascot' }); })
      .catch(() => { });
  }
  dlg.showModal();
}

function later() {
  if (updating) return;
  laterUntilReturn = true;
  dlg.close();
}

function update() {
  updating = true;
  const go = dlg.querySelector('[data-act="update"]');
  go.textContent = 'Wird aktualisiert …';
  for (const b of dlg.querySelectorAll('button')) b.disabled = true;
  if (waiting) waiting.postMessage({ type: 'SKIP_WAITING' });
  // the worker's takeover reloads the page (controllerchange); if it doesn't
  // come, reload anyway — the waiting worker is then offered again
  setTimeout(() => location.reload(), 5000);
}
