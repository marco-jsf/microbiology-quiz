// Boot. The order matters (ARCHITECTURE.md "Boot order"): the cloud-save and
// storage listeners exist before anything can sync, and packed progress from
// an old build is adopted before a course opens its progress.
import { adoptPackedProgress } from './core/srs.js';
import { initAccount, onAccountStatus } from './cloud/account-ui.js';
import { app, setupLayout, setupShell, setupListeners, loadStart } from './app/app.js';
import { showAccountStatus } from './app/shell.js';
import { greetOnce } from './ui/mascot.js';
import { initOnboarding, onboardingOpen } from './cloud/onboarding.js';

function startAccount() {
  try {
    initAccount();
    onAccountStatus(showAccountStatus);
  } catch (e) { console.error('[boot] account failed', e); }
}

async function boot() {
  setupLayout();
  setupShell();
  setupListeners();
  // iOS Safari shows :active (the pressed buttons) only if a touch listener exists.
  document.addEventListener('touchstart', () => {}, { passive: true });
  try { adoptPackedProgress(); } catch (e) { console.error('[boot] adopting packed progress failed', e); }
  // before the course loads: signing in never waits for (or depends on) the content
  initOnboarding();
  try { await loadStart(); }
  catch (e) { console.error('[boot] failed', e); }
  startAccount();                                   // also after a failed load
  // Tori waves hello (not on the error screen, not under the onboarding)
  if (app.tab === 'path' && !onboardingOpen()) greetOnce();
}

boot();
