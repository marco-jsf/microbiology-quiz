// End of a round: Tori cheering, result, coins, best run, the egg that is
// warming (or ready), daily goal and day streak; Weiter and
// "N Fehler wiederholen".
import { DAILY_GOAL, todayCount, dayStreak } from '../core/activity.js';
import { listEggs, isEggReady } from '../garden/store.js';
import { eggTierById } from '../garden/data.js';
import { esc } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { eggSvg } from '../ui/components.js';
import { mascot } from '../ui/mascot.js';

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// the ready egg, else the one with the fewest answers left (same pick as the
// lesson's egg line); null with an empty nest
function eggInfo() {
  const eggs = listEggs();
  if (!eggs.length) return null;
  const ready = eggs.find(isEggReady);
  if (ready) return { egg: ready, ready: true, readyCount: eggs.filter(isEggReady).length };
  const egg = eggs.reduce((a, e) => (e.need - e.warmth < a.need - a.warmth ? e : a));
  return { egg, ready: false };
}

function eggHTML(info) {
  if (!info) return '';
  const { egg } = info;
  const name = eggTierById(egg.tier)?.name || 'Ei';
  if (info.ready) {
    return `<div class="dn-egg is-ready">
      ${eggSvg(egg.tier, 46, { cracked: true })}
      <div class="dn-egg-main">
        <div class="dn-egg-t">${info.readyCount > 1 ? `${info.readyCount} Eier sind bereit` : 'Ein Ei ist bereit'}</div>
      </div>
      <button type="button" class="btn dn-egg-go" data-garden>Zum Nest</button>
    </div>`;
  }
  const left = Math.max(1, Math.ceil(egg.need - egg.warmth - 1e-9));
  const w = Math.max(0, Math.min(100, Math.round(100 * egg.warmth / egg.need)));
  return `<div class="dn-egg">
    ${eggSvg(egg.tier, 46)}
    <div class="dn-egg-main">
      <div class="dn-egg-t">${esc(name)} wird warm</div>
      <div class="dn-egg-bar" role="progressbar" aria-label="Wärme" aria-valuemin="0" aria-valuemax="${egg.need}" aria-valuenow="${Math.floor(egg.warmth)}"><span style="width:${w}%"></span></div>
      <div class="dn-egg-sub">Noch ${plural(left, 'Antwort', 'Antworten')}</div>
    </div>
  </div>`;
}

function goalLine() {
  const today = todayCount(), streak = dayStreak();
  const serie = streak >= 2 ? ` ${streak} Tage in Serie!` : '';
  if (today >= DAILY_GOAL) return `Tagesziel erreicht.${serie || ' Weiter so!'}`;
  const left = DAILY_GOAL - today;
  return `Noch ${plural(left, 'Antwort', 'Antworten')} bis zum Tagesziel.${serie}`;
}

export function mountDone(root, app, summary, { onContinue, onRetry }) {
  const seen = summary.seen || 0;
  // acc is a share (0..1); a percent value is taken as it is
  const raw = Number(summary.acc) || 0;
  const acc = Math.round(raw > 1 ? raw : raw * 100);
  const coins = Math.max(0, Math.round(summary.coins || 0));
  const wrong = summary.wrong?.length || 0;

  root.innerHTML = `<section class="done" aria-labelledby="dn-title">
    <div class="dn-main">
      <div class="dn-hero">
        <svg class="dn-confetti" viewBox="0 0 340 168" aria-hidden="true" focusable="false">
          <g fill="#0D79C9"><rect x="22" y="40" width="10" height="18" rx="3" transform="rotate(28 27 49)"/><rect x="306" y="72" width="10" height="18" rx="3" transform="rotate(-34 311 81)"/><circle cx="236" cy="14" r="6"/><rect x="38" y="134" width="9" height="16" rx="3" transform="rotate(-18 42 142)"/></g>
          <g fill="#FFC629"><rect x="92" y="6" width="10" height="18" rx="3" transform="rotate(-40 97 15)"/><circle cx="326" cy="126" r="7"/><circle cx="12" cy="98" r="5"/><rect x="280" y="20" width="10" height="18" rx="3" transform="rotate(44 285 29)"/></g>
          <g fill="#FF7A1A"><circle cx="70" cy="28" r="5"/><rect x="298" y="144" width="9" height="16" rx="3" transform="rotate(32 302 152)"/><rect x="8" y="148" width="9" height="16" rx="3" transform="rotate(52 12 156)"/></g>
          <g fill="#2BB35B"><circle cx="58" cy="76" r="6"/><rect x="282" y="104" width="9" height="16" rx="3" transform="rotate(-52 286 112)"/><circle cx="272" cy="54" r="4"/></g>
        </svg>
        ${mascot({ anim: 'cheer', className: 'dn-mascot' })}
      </div>
      <div class="dn-head">
        <h1 id="dn-title">Runde geschafft!</h1>
        ${summary.title ? `<div class="dn-sub">${esc(summary.title)}</div>` : ''}
      </div>
      <div class="dn-stats">
        <div class="dn-stat dn-stat-acc"><div class="dn-stat-l">Ø Punkte</div><div class="dn-stat-v">${acc} %</div></div>
        <div class="dn-stat dn-stat-coins"><div class="dn-stat-l">Münzen</div><div class="dn-stat-v">+${coins}</div></div>
        <div class="dn-stat dn-stat-run"><div class="dn-stat-l">In Folge</div><div class="dn-stat-v">${Math.max(0, summary.bestRun || 0)}</div></div>
      </div>
      <p class="sr-only">${plural(seen, 'Frage', 'Fragen')} beantwortet.</p>
      ${eggHTML(eggInfo())}
      <div class="dn-goal">${icon('flame', 34)}<div>${esc(goalLine())}</div></div>
    </div>
    <div class="dn-actions">
      <button type="button" class="btn primary block" data-next>Weiter</button>
      ${wrong ? `<button type="button" class="btn block" data-retry>${wrong === 1 ? '1 Fehler wiederholen' : `${wrong} Fehler wiederholen`}</button>` : ''}
    </div>
  </section>`;

  const onClick = e => {
    const b = e.target.closest('button');
    if (!b || !root.contains(b)) return;
    if (b.hasAttribute('data-next')) onContinue();
    else if (b.hasAttribute('data-retry')) onRetry();
    else if (b.hasAttribute('data-garden')) app.go('garden');
  };
  root.addEventListener('click', onClick);
  root.querySelector('[data-next]').focus({ preventScroll: true });
  return () => root.removeEventListener('click', onClick);
}
