// Installable app + updates: registers the service worker (sw.js) and, once a
// new version has been downloaded, asks whether to switch to it now.
// Loaded on its own (not through app.js), so even a broken deploy can still
// be replaced by the next one.
// Not on localhost: dev servers should always show the files as they are.
// To test it there, set localStorage 'neuroQuizSwDev' = '1' and reload.

const DEV_FLAG = 'neuroQuizSwDev';
const CHECK_EVERY = 30 * 60e3;      // while open — installed apps stay open for days
const CHECK_ON_RETURN = 5 * 60e3;   // back in the app after this long → look for updates
const ASK_AGAIN_AFTER = 30 * 60e3;  // "Später", then away for this long → ask again

let dlg = null, waiting = null, laterUntilReturn = false, queued = false;

const isLocal = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
let devOn = false;
try { devOn = localStorage.getItem(DEV_FLAG) === '1'; } catch (e) { }

if ('serviceWorker' in navigator && (!isLocal || devOn)) start();

async function start() {
  const sw = navigator.serviceWorker;

  // A new worker took over (after "Aktualisieren", here or in another tab):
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
  reg.addEventListener('updatefound', () => {
    const w = reg.installing;
    if (w) w.addEventListener('statechange', () => { if (w.state === 'installed') offer(w); });
  });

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

/* ---------- "Neue Version verfügbar" ---------- */
function ask(worker) {
  waiting = worker;
  if (laterUntilReturn || (dlg && dlg.open) || queued) return;
  queued = true;
  whenFree(() => { queued = false; if (!laterUntilReturn && waiting) open(); });
}

// not on top of the hatching show or another dialog — wait until they're closed
function busy() {
  const app = document.querySelector('.wrap');
  return (app && app.inert) || !!document.querySelector('dialog[open]');
}
function whenFree(fn) { if (busy()) setTimeout(() => whenFree(fn), 1500); else fn(); }

function open() {
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.className = 'exit-dlg upd-dlg';
    dlg.setAttribute('aria-labelledby', 'updTtl');
    dlg.innerHTML = `
      <div class="exit-ttl" id="updTtl">Neue Version verfügbar</div>
      <p class="exit-txt">Jetzt aktualisieren? Die App startet dafür kurz neu, dein Lernstand bleibt erhalten.</p>
      <div class="exit-btns">
        <button class="btn" type="button" data-act="later">Später</button>
        <button class="btn primary" type="button" data-act="update" autofocus>Aktualisieren</button>
      </div>`;
    dlg.addEventListener('click', e => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'later') later();
      if (act === 'update') update(e.target.closest('button'));
    });
    dlg.addEventListener('cancel', e => { e.preventDefault(); later(); });   // Esc
    document.body.appendChild(dlg);
  }
  const btn = dlg.querySelector('[data-act="update"]');
  btn.disabled = false;
  btn.textContent = 'Aktualisieren';
  dlg.showModal();
}

function later() {
  laterUntilReturn = true;
  dlg.close();
}

function update(btn) {
  btn.disabled = true;
  btn.textContent = 'Wird aktualisiert …';
  if (waiting) waiting.postMessage({ type: 'SKIP_WAITING' });
  // the worker's takeover reloads the page (controllerchange); if it doesn't
  // come, reload anyway — the waiting worker is then offered again
  setTimeout(() => location.reload(), 5000);
}
