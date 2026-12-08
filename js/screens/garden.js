// Garten tab: the garden scene fills the screen; coin pill and nest sit over
// it, never inside the scene container (mountGarden wipes it).
//
// The 2.5D garden (garden/scene3d, Three.js) is imported only when the tab is
// opened, so a missing WebGL2 or a failed download never affects the quiz; the
// 2D garden (garden/scene2d) takes over then. Leaving the tab cancels a pending
// load, and a scene is always unmounted before another one is mounted. Layout,
// progress and cloud events only update the nest: the scene is never remounted
// (that would end a hatch show or a placement in progress).
import * as scene2d from '../garden/scene2d.js';
import { listEggs, nestCapacity, isEggReady, onGardenChange } from '../garden/store.js';
import { eggTierById } from '../garden/data.js';
import { esc } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { coinPill, eggSvg } from '../ui/components.js';

const LOAD_TIMEOUT = 20000;     // ms: a stalled download falls back to the 2D garden (for this visit)

let scene3d = null;             // Promise of the 3D module (resolves to null if it cannot load)
let broken3d = false;           // the 3D scene threw while mounting: 2D for the rest of the page
let hasWebgl2 = null;           // probed once: every probe costs one of the few WebGL contexts
let current = null;             // the mounted scene: { mod, stage }

function webgl2() {
  if (hasWebgl2 === null) {
    try {
      const gl = document.createElement('canvas').getContext('webgl2');
      hasWebgl2 = !!gl;
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch (e) { hasWebgl2 = false; }
  }
  return hasWebgl2;
}

function load3d() {
  scene3d = scene3d || import('../garden/scene3d/scene.js').catch(e => {
    console.error('[garden] 3D garden failed to load', e);
    scene3d = null;
    return null;
  });
  return scene3d;
}

function unmountScene() {
  const c = current;
  current = null;
  if (!c) return;
  try { c.mod.unmountGarden(); } catch (e) { console.error('[garden] unmount failed', e); }
  c.stage.replaceChildren();
}

function mountScene(mod, stage) {
  unmountScene();
  const r = mod.mountGarden(stage);
  current = { mod, stage };
  if (r && typeof r.catch === 'function') r.catch(e => console.error('[garden] scene failed', e));
}

/* ---------- nest ---------- */
function slotHtml(egg) {
  if (!egg) {
    return `<button class="nest-slot is-empty" type="button" data-buy aria-label="Neues Ei kaufen">${icon('plus', 30)}</button>`;
  }
  const name = eggTierById(egg.tier)?.name || 'Ei';
  const uid = esc(egg.uid);
  if (isEggReady(egg)) {
    return `<button class="nest-slot is-ready" type="button" data-egg="${uid}">` +
      `${eggSvg(egg.tier, 46, { cracked: true })}<span class="nest-go">Schlüpfen!</span>` +
      `<span class="sr-only"> ${esc(name)}</span></button>`;
  }
  const n = Math.min(egg.need - 1, Math.floor(egg.warmth));
  const pct = egg.need > 0 ? Math.max(0, Math.min(100, (100 * egg.warmth) / egg.need)) : 0;
  return `<button class="nest-slot is-warm" type="button" data-egg="${uid}" aria-label="${esc(name)}: ${n} von ${egg.need} Antworten">` +
    `${eggSvg(egg.tier, 40)}<span class="nest-bar" aria-hidden="true"><i style="width:${pct.toFixed(1)}%"></i></span>` +
    `<span class="nest-count" aria-hidden="true">${n} von ${egg.need}</span></button>`;
}

function renderNest(slots, ready) {
  const eggs = listEggs();
  const cap = Math.max(nestCapacity(), eggs.length);
  // keep keyboard focus on the same slot when the nest changes under it
  const focused = slots.contains(document.activeElement)
    ? [...slots.children].indexOf(document.activeElement) : -1;
  slots.innerHTML = Array.from({ length: cap }, (_, i) => slotHtml(eggs[i])).join('');
  for (const b of slots.querySelectorAll('[data-egg]')) b.disabled = !ready;
  if (focused >= 0) slots.children[Math.min(focused, slots.children.length - 1)]?.focus({ preventScroll: true });
}

/* ---------- screen ---------- */
export function mount(root, app) {
  root.innerHTML = `<section class="gscreen" aria-label="Garten">
    <div class="gscreen-stage"></div>
    <div class="gscreen-coins">${coinPill({ size: 22 })}</div>
    <section class="gscreen-nest" aria-labelledby="gNestTitle">
      <h1 class="gscreen-nest-title" id="gNestTitle">Nest</h1>
      <div class="nest-slots"></div>
    </section>
  </section>`;
  const screen = root.querySelector('.gscreen');
  const stage = root.querySelector('.gscreen-stage');
  const slots = root.querySelector('.nest-slots');
  let alive = true;
  let ready = false;

  const nest = () => { if (alive) renderNest(slots, ready); };
  const setReady = on => {
    ready = on;
    if (on) screen.setAttribute('data-scene-ready', '');
    else screen.removeAttribute('data-scene-ready');
    nest();
  };

  slots.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || !slots.contains(b)) return;
    if (b.hasAttribute('data-buy')) { app.openShop('eggs'); return; }
    if (b.dataset.egg && current) current.mod.openEgg(b.dataset.egg);
  });

  const offStore = onGardenChange(type => { if (type === 'eggs' || type === 'reset') nest(); });
  const offCloud = app.on('cloud', nest);
  const offProgress = app.on('progress', nest);

  const use2d = () => {
    if (!alive) return;
    mountScene(scene2d, stage);
    setReady(true);
  };

  (async () => {
    let mod = null;
    if (!broken3d && webgl2()) {
      stage.innerHTML = '<div class="garden-loading" role="status">Garten wird gepflanzt …</div>';
      let timer = 0;
      mod = await Promise.race([load3d(), new Promise(r => { timer = setTimeout(() => r(null), LOAD_TIMEOUT); })]);
      clearTimeout(timer);
    }
    if (!alive) return;                               // left the tab meanwhile
    if (mod) {
      try { mountScene(mod, stage); setReady(true); return; }
      catch (e) {
        console.error('[garden] 3D garden could not start', e);
        broken3d = true;
        current = null;
        stage.replaceChildren();
      }
    }
    use2d();
  })();

  nest();
  return () => {
    alive = false;
    offStore(); offCloud(); offProgress();
    if (current && current.stage === stage) unmountScene();
  };
}
