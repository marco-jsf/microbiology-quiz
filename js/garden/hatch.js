// Hatching show: when a ready egg is tapped in the garden it opens big in a
// full-screen overlay. The player taps it a few times (2 for a simple egg, 3
// for rare and epic ones); with every tap it wobbles, cracks and glows more,
// until it bursts and the bird appears — and can be named right there.
//
// The effects grow with the bird's rarity, like opening a card pack:
//   normal — a warm glow and a puff of shell
//   rare   — blue light rays, a shock ring, more sparkle
//   epic   — purple rays, rising orbs, double rings, a strong flash and the
//            screen shaking
//   + a rare colour variant shows gold — already as a hint in the cracks
//     before the last tap — and the bird gets a golden sheen;
//   + a species that is new in the Vogelbuch gets confetti and a badge.
//
// The store has already hatched the egg (hatchEgg) before this opens, so
// closing the tab mid-show loses nothing; this module only shows it.

import { birdById, speciesInfo, RARITY_LABEL, eggTierById } from './data.js';
import { variantFor } from './variants.js';
import { BIRD_NAME_MAX } from './store.js';
import { mulberry32, bayer } from './scene3d/util.js';

// Loaded with the module (the garden imports it), so it is ready before the first show.
(function ensureCss() {
  if (document.querySelector('link[data-hatch-css]')) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = new URL('../../css/garden/hatch.css', import.meta.url).href;
  l.dataset.hatchCss = '';
  document.head.appendChild(l);
})();

// Effect strength per rarity. taps: taps until it hatches.
const LOOK = {
  normal: { col: '#f0932b', taps: 2, rays: 0, rayA: 0, sparks: 10, shards: 14, rings: 1, flash: 0.45, shake: 0, orbs: 0, glow: 0.55 },
  rare: { col: '#2f8fe8', taps: 3, rays: 12, rayA: 0.2, sparks: 22, shards: 20, rings: 1, flash: 0.65, shake: 4, orbs: 0, glow: 0.75 },
  epic: { col: '#9254e8', taps: 3, rays: 18, rayA: 0.3, sparks: 38, shards: 28, rings: 2, flash: 0.9, shake: 10, orbs: 14, glow: 0.95 },
};
const GOLD = '#efb000';
const SHELL = {
  normal: ['#f6efdc', '#ece1c5', '#cdbd98'],
  rare: ['#e6f2f6', '#cde2ea', '#a5c3d2'],
  epic: ['#e6d8f4', '#cfb9e6', '#a88dcc'],
};
// outline of shell pieces (flying and lying), per egg tier: they must read on the light backdrop
const SHELL_EDGE = { normal: '#a98042', rare: '#2f6fb5', epic: '#6b35b8' };
const SHELL_FILL = { normal: '#fff4de', rare: '#cfe6ff', epic: '#dcc8ff' };
const CONFETTI = ['#ff4b4b', '#ffc629', '#17803d', '#0d79c9', '#8b5cf6', '#f0589e', '#ff7a1a'];
// the two halves of the broken egg under the new bird (static markup)
const shellsSvg = tier => '<svg viewBox="0 0 220 78" aria-hidden="true" focusable="false">'
  + `<ellipse cx="110" cy="60" rx="104" ry="16" fill="${SHELL_EDGE[tier]}" opacity=".14"/>`
  + `<g fill="${SHELL_FILL[tier]}" stroke="${SHELL_EDGE[tier]}" stroke-width="3" stroke-linejoin="round">`
  + '<path d="M44 14l16 16 14-14 14 18 15-16-2 22c-4 12-18 18-28 17-16-2-28-17-29-43z"/>'
  + '<path d="M128 30l13 12 12-18 13 16 14-13c-3 24-14 38-29 40-11 1-24-8-23-37z"/></g></svg>';
// The big egg of the show is painted here at a finer resolution than the
// garden's 7×9 egg: shaded, speckled per tier, cracks that glow from inside.
const EW = 26, EH = 34;
const EGG_LOOK = {
  normal: { tone: ['#b49c74', '#d6c39c', '#ecdfc1', '#f8f1e0', '#fffbf2'], spot: ['#9c7650', '#b38a5e'], line: '#5e4a36' },
  rare: { tone: ['#7f9db4', '#a9c6da', '#cfe3ef', '#ecf6fb', '#ffffff'], spot: ['#3f78ab', '#5a92c4'], line: '#34506a' },
  epic: { tone: ['#7d62a8', '#a587cc', '#c9b2e6', '#e6dbf6', '#fbf7ff'], spot: ['#6a43a3', '#e2b955'], line: '#40295f' },
};
// Crack path across the egg (a zig-zag a little above the middle) and two
// branches; how much of it shows grows with the crack level (0–3).
const CRACK = (() => {
  const r = mulberry32(7), y0 = Math.round(EH * 0.4), pts = [];
  for (let x = 2; x <= EW - 3; x += 3) pts.push([x, y0 + (pts.length % 2 ? -2 : 1) + Math.round(r() * 1.5)]);
  return { pts, branches: [[[11, y0], [10, y0 + 4], [12, y0 + 7]], [[17, y0 - 1], [18, y0 - 5], [16, y0 - 8]]] };
})();
function line(x0, y0, x1, y1, put) {
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    put(x0, y0);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}
function paintEgg(tier, level, light) {
  const P = EGG_LOOK[tier] || EGG_LOOK.normal;
  const c = document.createElement('canvas');
  c.width = EW; c.height = EH;
  const g = c.getContext('2d');
  const img = g.createImageData(EW, EH), d = img.data;
  const rx = EW / 2 - 1, mid = 0.6;
  const half = yy => {                                  // half width at pixel row yy (egg: narrower top)
    const t = (yy + 0.5) / EH;
    const u = t < mid ? (mid - t) / mid : (t - mid) / (1 - mid);
    return rx * Math.sqrt(Math.max(0, 1 - Math.pow(u, t < mid ? 2.3 : 2)));
  };
  const inside = (x, y) => y >= 0 && y < EH && x >= 0 && x < EW && Math.abs(x + 0.5 - EW / 2) <= half(y);
  const put = (x, y, hex, a = 255) => {
    const i = (y * EW + x) * 4, n = parseInt(hex.slice(1), 16);
    d[i] = (n >> 16) & 255; d[i + 1] = (n >> 8) & 255; d[i + 2] = n & 255; d[i + 3] = a;
  };
  for (let y = 0; y < EH; y++) for (let x = 0; x < EW; x++) {
    if (!inside(x, y)) continue;
    const hw = Math.max(1, half(y));
    const nx = (x + 0.5 - EW / 2) / hw, ny = ((y + 0.5) / EH - 0.55) / 0.55;
    let l = 0.62 - 0.42 * nx - 0.46 * ny + (bayer(x, y) - 0.5) * 0.28;
    if (nx < -0.25 && nx > -0.62 && ny < -0.3 && ny > -0.62) l += 0.35;   // highlight
    put(x, y, P.tone[Math.max(0, Math.min(4, Math.floor(l * 4.2)))]);
  }
  const rs = mulberry32(tier === 'epic' ? 31 : tier === 'rare' ? 17 : 5);   // speckles
  for (let k = 0; k < 16; k++) {
    const x = 3 + Math.floor(rs() * (EW - 6)), y = 3 + Math.floor(rs() * (EH - 6));
    if (!inside(x - 1, y) || !inside(x + 1, y) || !inside(x, y - 1) || !inside(x, y + 1)) continue;
    const col = P.spot[k % 5 === 0 ? 1 : 0];
    put(x, y, col);
    if (rs() < 0.45 && inside(x + 1, y + 1)) put(x + 1, y, col);
  }
  for (let y = 0; y < EH; y++) for (let x = 0; x < EW; x++) {        // outline
    if (!inside(x, y)) continue;
    if (!inside(x + 1, y) || !inside(x, y + 1)) put(x, y, P.line);
    else if (!inside(x - 1, y) || !inside(x, y - 1)) put(x, y, P.tone[0]);
  }
  if (level > 0) {                                                   // glowing cracks
    const share = [0, 0.35, 0.7, 1][Math.min(3, level)];
    const n = CRACK.pts.length, from = Math.floor((n - 1) * (0.5 - share / 2)), to = Math.ceil((n - 1) * (0.5 + share / 2));
    const hot = '#' + light.map(v => Math.round(v + (255 - v) * 0.2).toString(16).padStart(2, '0')).join('');
    const putCrack = (x, y) => {
      if (!inside(x, y)) return;
      put(x, y, hot);
      if (inside(x, y + 1)) put(x, y + 1, P.line);
    };
    for (let i = from; i < to; i++) line(...CRACK.pts[i], ...CRACK.pts[i + 1], putCrack);
    const nb = level >= 3 ? 2 : level >= 2 ? 1 : 0;
    for (let b = 0; b < nb; b++) {
      const br = CRACK.branches[b];
      for (let i = 0; i < br.length - 1; i++) line(...br[i], ...br[i + 1], putCrack);
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}
const TAU = Math.PI * 2;

const mq = q => { try { return window.matchMedia(q).matches; } catch (e) { return false; } };
const rnd = (a, b) => a + Math.random() * (b - a);
const pickOf = a => a[(Math.random() * a.length) | 0];
const rgbOf = hex => { const n = parseInt(hex.slice(1, 7), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const lerpRgb = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const css = (rgb, a) => `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a})`;
function h(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

let open = null;      // the show on screen (one at a time)

/**
 * result: what garden/store.js hatchEgg() returned ({ bird, egg, isVariant, isNewSpecies, … }).
 * sprite: Promise (or value) of { img, idle: [{x,y,w,h,d}], jump?: [...] } — frames on img.
 * onName(name): called with a non-empty name when the player is done.
 * onClose(): called after the overlay is gone (not after destroy()).
 * Returns { destroy() } to remove it at once (no onClose).
 */
export function showHatch({ result, sprite, onName = null, onClose = null }) {
  if (open) open.destroy();
  // The show lives on <body>: a fullscreen garden would hide it, so leave fullscreen first.
  const fs = document.fullscreenElement || document.webkitFullscreenElement;
  if (fs) {
    try { (document.exitFullscreen || document.webkitExitFullscreen).call(document)?.catch?.(() => {}); }
    catch (e) { /* the show still opens */ }
  }
  const species = result.bird.species;
  const def = birdById(species);
  const info = speciesInfo(species);
  const tier = SHELL[result.egg?.tier] ? result.egg.tier : 'normal';
  const rarity = LOOK[def?.rarity] ? def.rarity : tier;
  const L = LOOK[rarity];
  const variant = result.isVariant ? variantFor(species, result.bird.variant) || { name: '' } : null;
  const isNew = !!result.isNewSpecies;
  const calm = mq('(prefers-reduced-motion: reduce)');
  const many = n => Math.max(1, Math.round(n * (calm ? 0.35 : 1)));
  const base = rgbOf(L.col), gold = rgbOf(GOLD);

  /* ---------- DOM ---------- */
  // (is-variant / is-new are only added when it hatches — no spoilers in the egg phase)
  const root = h('div', `hx hx--${rarity}`);
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', 'hxTitle');
  root.style.setProperty('--hx-rgb', base.join(','));
  const fx = h('canvas', 'hx-fx');
  fx.setAttribute('aria-hidden', 'true');
  const flash = h('div', 'hx-flash');
  const scroll = h('div', 'hx-scroll');
  const col = h('div', 'hx-col');
  const head = h('header', 'hx-head');
  const kicker = h('div', 'hx-kicker', eggTierById(tier)?.name || 'Ei');
  const title = h('h2', 'hx-title', 'Tippe aufs Ei!');
  title.id = 'hxTitle';
  title.setAttribute('aria-live', 'polite');
  head.append(kicker);
  const stage = h('div', 'hx-stage');
  const eggBtn = h('button', 'hx-egg');
  eggBtn.type = 'button';
  eggBtn.setAttribute('aria-label', 'Aufs Ei tippen');
  const eggCv = h('canvas');
  eggBtn.append(eggCv);
  const birdWrap = h('div', 'hx-birdwrap');
  const birdCv = h('canvas', 'hx-bird');
  birdWrap.append(birdCv);
  birdWrap.hidden = true;
  const hint = h('div', 'hx-hint', '👆');
  hint.setAttribute('aria-hidden', 'true');
  const shells = h('div', 'hx-shells');
  shells.setAttribute('aria-hidden', 'true');
  shells.innerHTML = shellsSvg(tier);
  stage.append(eggBtn, birdWrap, shells, hint);
  const pips = h('div', 'hx-pips');
  pips.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < L.taps; i++) pips.append(h('i'));

  const panel = h('section', 'hx-panel');
  panel.hidden = true;
  const latin = h('div', 'hx-latin', info.latin || '');
  latin.hidden = !info.latin;
  const chips = h('div', 'hx-chips');
  chips.append(h('span', 'hx-chip', RARITY_LABEL[rarity] || rarity));
  if (variant) {
    const v = h('span', 'hx-chip is-var', `✨ ${variant.name || 'Seltene Variante'}`);
    if (variant.accent) v.style.setProperty('--vc', variant.accent);
    chips.append(v);
  }
  const factText = (variant && variant.fact) || info.fact || '';
  const fact = h('p', 'hx-fact', factText);
  fact.hidden = !factText;
  const label = h('label', 'hx-name');
  const ask = h('span', 'hx-name-q', 'Name');
  const input = h('input');
  input.type = 'text';
  input.maxLength = BIRD_NAME_MAX;
  input.placeholder = 'Wie soll er heißen?';
  input.autocomplete = 'off';
  input.spellcheck = false;
  input.setAttribute('autocapitalize', 'words');
  input.setAttribute('enterkeyhint', 'done');
  input.setAttribute('data-1p-ignore', '');
  input.setAttribute('data-lpignore', 'true');
  label.append(ask, input);
  const go = h('button', 'hx-go', 'In den Garten');
  go.type = 'button';
  const meta = h('div', 'hx-meta');
  meta.append(latin, chips);
  panel.append(meta, fact, label, go);
  const card = h('div', 'hx-card');
  card.append(title, panel);
  col.append(head, stage, pips, card);
  scroll.append(col);
  const skip = h('button', 'hx-skip', 'Überspringen');
  skip.type = 'button';
  root.append(fx, flash, scroll, skip);

  const app = document.querySelector('.wrap');
  const wasInert = app ? app.inert : false;
  const prevOverflow = document.documentElement.style.overflow;
  const prevFocus = document.activeElement;
  document.body.appendChild(root);
  if (app) app.inert = true;                       // the page behind can't be reached meanwhile
  document.documentElement.style.overflow = 'hidden';

  /* ---------- state ---------- */
  let phase = 'egg';             // egg → burst (waiting for the bird art) → bird → closing
  let taps = 0, crack = 0;
  let glow = 0.25, glowGoal = 0.25, goldMix = 0, goldGoal = 0;
  let ang = 0, angV = 0, squash = 0, shakeT = 0, shakeAmp = 0, wobT = 1.6;
  let raysA = 0, raysGoal = L.rayA * 0.35, raysRot = 0;
  let idleT = 0, burstAt = 0, waitT = 0;
  let sheet = null, sheetFailed = false;
  let birdClip = null, birdFi = 0, birdFt = 0, birdScale = 1, birdW = 0, birdH = 0, shineT = 0;
  let parts = [];
  const timers = new Set();
  const later_ = (fn, ms) => { const id = setTimeout(() => { timers.delete(id); fn(); }, ms); timers.add(id); };
  let dpr = 1, W = 0, H = 0, eggPx = 12, artPx = 4, eggCssW = 0, eggCssH = 0;
  let eggArt = null, eggArtKey = '';
  let raf = 0, last = performance.now(), clock = 0;
  const fxc = fx.getContext('2d');
  Promise.resolve(sprite).then(s => {
    if (s && s.img && s.idle && s.idle.length) { sheet = s; sizeBird(); } else sheetFailed = true;
  }, () => { sheetFailed = true; });

  /* ---------- layout ---------- */
  function sizeBird() {
    if (!sheet) return;
    const clips = [sheet.idle, sheet.jump].filter(Boolean);
    birdW = Math.max(...clips.map(c => c[0].w));
    birdH = Math.max(...clips.map(c => c[0].h));
    // sideways phones put the bird beside the panel: then it may be taller
    const sideways = window.innerHeight < 520 && window.innerWidth > window.innerHeight;
    const boxW = sideways ? window.innerWidth * 0.36 : Math.min(window.innerWidth * 0.72, 340);
    const boxH = sideways ? window.innerHeight * 0.52 : Math.min(window.innerHeight * 0.3, 230);
    birdScale = Math.max(2, Math.floor(Math.min(boxW / birdW, boxH / birdH)));
    birdCv.style.width = birdW * birdScale + 'px';
    birdCv.style.height = birdH * birdScale + 'px';
    birdCv.width = Math.round(birdW * birdScale * dpr);
    birdCv.height = Math.round(birdH * birdScale * dpr);
  }
  function layout() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    fx.width = Math.round(W * dpr); fx.height = Math.round(H * dpr);
    artPx = Math.max(2, Math.min(8, Math.floor(Math.min(H * 0.3, W * 0.42 * EH / EW, 250) / EH)));
    eggPx = artPx * EH / 9;                        // effect sizes are in "garden egg pixels"
    eggCssW = (EW + 14) * artPx; eggCssH = (EH + 8) * artPx;
    eggCv.style.width = eggCssW + 'px'; eggCv.style.height = eggCssH + 'px';
    eggCv.width = Math.round(eggCssW * dpr); eggCv.height = Math.round(eggCssH * dpr);
    sizeBird();
  }
  layout();

  /* ---------- particles ---------- */
  const centre = () => {
    const el = phase === 'bird' || phase === 'closing' ? birdCv : eggCv;
    const r = el.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height * (el === eggCv ? 0.55 : 0.5)];
  };
  const fxRgb = () => lerpRgb(base, gold, goldMix);
  function sparks(n, rgb, spread, speed, life = 0.9, at = centre()) {
    const [cx, cy] = at;
    for (let i = 0; i < many(n); i++) {
      const a = rnd(0, TAU), d = rnd(0.2, 1) * spread, sp = rnd(0.3, 1) * speed;
      parts.push({ k: 'spark', x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d * 0.8, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 20,
        t: -rnd(0, 0.25), life: life * rnd(0.7, 1.3), s: rnd(0.6, 1.2) * Math.max(2, eggPx * 0.35), rgb });
    }
  }
  function shards(n, colours, power, size = 1, at = centre()) {
    const [cx, cy] = at;
    for (let i = 0; i < many(n); i++) {
      const a = rnd(-Math.PI * 0.95, -Math.PI * 0.05), sp = rnd(0.35, 1) * power;
      parts.push({ k: 'shard', x: cx + rnd(-0.3, 0.3) * eggPx * 4, y: cy + rnd(-0.4, 0.2) * eggPx * 5,
        vx: Math.cos(a) * sp * rnd(0.6, 1.4), vy: Math.sin(a) * sp, rot: rnd(0, TAU), vr: rnd(-9, 9),
        t: 0, life: rnd(0.9, 1.5), s: Math.round(eggPx * size * rnd(0.7, 1.3)), c: pickOf(colours) });
    }
  }
  function feathers(n, at = centre()) {
    const [cx, cy] = at;
    for (let i = 0; i < many(n); i++) {
      parts.push({ k: 'feather', x: cx + rnd(-1, 1) * eggPx * 3, y: cy - rnd(0, 1) * eggPx * 4, vx: rnd(-60, 60), vy: rnd(-260, -120),
        t: 0, life: rnd(1.6, 2.4), s: Math.max(2, eggPx * 0.5), ph: rnd(0, TAU), c: pickOf(['#ffffff', '#f3efe4', '#e6e0d2']) });
    }
  }
  function ring(rgb, speed, width, delay = 0, at = centre()) {
    const [cx, cy] = at;
    parts.push({ k: 'ring', x: cx, y: cy, t: -delay, life: 0.75, r0: eggPx * 3, sp: speed, w: width, rgb });
  }
  function orbs(n, rgb, at = centre()) {
    const [cx, cy] = at;
    for (let i = 0; i < many(n); i++) {
      parts.push({ k: 'orb', x: cx + rnd(-1, 1) * Math.min(W * 0.4, 220), y: cy + rnd(0.3, 1.2) * 140, vx: rnd(-8, 8), vy: rnd(-70, -35),
        t: -rnd(0, 0.8), life: rnd(1.8, 3), s: rnd(4, 10), rgb });
    }
  }
  function confetti(n) {
    for (let i = 0; i < many(n); i++) {
      parts.push({ k: 'conf', x: rnd(0, W), y: rnd(-H * 0.4, -10), vx: rnd(-40, 40), vy: rnd(90, 190), rot: rnd(0, TAU), vr: rnd(-6, 6),
        t: -rnd(0, 1.2), life: rnd(2.6, 3.6), w: rnd(6, 10), h: rnd(3, 5), c: pickOf(CONFETTI), ph: rnd(0, TAU) });
    }
  }
  function doFlash(rgb, a) {
    flash.style.background = `radial-gradient(circle at 50% 45%, rgba(255,255,255,0.7), ${css(rgb, 0.7)} 32%, ${css(rgb, 0.35)} 60%, ${css(rgb, 0)} 88%)`;
    flash.style.setProperty('--fa', String(calm ? a * 0.5 : a));
    flash.classList.remove('go'); void flash.offsetWidth; flash.classList.add('go');
  }
  function shake(amp, dur) { if (calm || !amp) return; shakeAmp = Math.max(shakeAmp, amp); shakeT = Math.max(shakeT, dur); }

  /* ---------- tapping ---------- */
  function tap() {
    if (phase !== 'egg') return;
    taps++;
    idleT = 0;
    hint.classList.remove('on');
    [...pips.children].forEach((p, i) => p.classList.toggle('on', i < taps));
    angV += (taps % 2 ? 1 : -1) * (2.4 + taps * 0.7);   // rad/s kick
    squash = 0.12;
    const rgbNow = fxRgb();
    if (taps < L.taps) {
      crack = L.taps === 2 ? 2 : taps;
      glowGoal = 0.35 + 0.45 * (taps / L.taps);
      raysGoal = L.rayA * (0.5 + 0.5 * taps / L.taps);
      shards(4 + taps * 2, SHELL[tier], 260, 0.7);
      sparks(L.sparks * 0.3, rgbNow, eggPx * 3, 160);
      if (L.rings > 1) ring(rgbNow, eggPx * 14, 2);
      shake(L.shake * 0.4, 0.25);
      const left = L.taps - taps;
      if (left === 1 && variant) {
        goldGoal = 1;                                    // a hint: gold light in the cracks
        sparks(10, gold, eggPx * 3, 120);
        title.textContent = '✨ Da schimmert etwas …';      // no-break: "…" never alone on a line
      } else if (left === 1) {
        title.textContent = rarity === 'epic' ? 'Da regt sich etwas Großes …' : 'Gleich! Noch einmal!';
      } else {
        title.textContent = 'Es wackelt! Weiter!';
      }
      return;
    }
    // last tap: crack wide open, tremble, then burst (as soon as the bird art is there)
    crack = 3;
    phase = 'burst';
    glowGoal = 1;
    raysGoal = Math.max(L.rayA, 0.12);
    shake(L.shake * 0.7 + 2, 0.45);
    sparks(L.sparks * 0.5, fxRgb(), eggPx * 4, 90, 0.6);
    title.textContent = '…';
    burstAt = clock + (calm ? 0.1 : 0.42);
    waitT = 0;
  }

  function burst() {
    const at = centre();                             // the egg, before it gives way to the bird
    phase = 'bird';
    const rgb = variant ? gold : base;
    doFlash(rgb, L.flash);
    for (let i = 0; i < L.rings; i++) ring(base, eggPx * (26 + i * 10), 4 - i, i * 0.12, at);
    if (variant) ring(gold, eggPx * 34, 3, 0.2, at);
    shards(L.shards, SHELL[tier], 620, 1, at);
    feathers(rarity === 'normal' ? 4 : 7, at);
    sparks(L.sparks, rgb, eggPx * 4, 380, 1.1, at);
    if (variant) sparks(20, gold, eggPx * 6, 300, 1.4, at);
    if (L.orbs) orbs(L.orbs, base, at);
    if (isNew) confetti(70);
    shake(L.shake, 0.55);
    raysGoal = L.rayA ? L.rayA * 1.15 : (variant ? 0.14 : 0);
    glowGoal = 0.7;
    eggBtn.hidden = true;
    skip.hidden = true;
    pips.hidden = true;
    birdWrap.hidden = false;
    if (sheet) {
      birdClip = sheet.jump && sheet.jump.length ? 'jump' : 'idle';
      birdFi = 0; birdFt = sheet[birdClip][0].d;
    } else {
      birdWrap.replaceChildren(h('div', 'hx-bird-fallback', '🐦'));
    }
    birdWrap.classList.add('hx-pop');
    root.classList.add('is-revealed');
    if (variant) root.classList.add('is-variant');
    if (isNew) root.classList.add('is-new');
    kicker.textContent = isNew ? 'Neue Art' : variant ? 'Seltene Variante' : 'Geschlüpft';
    title.textContent = info.de || def?.name || 'Ein neuer Vogel';
    later_(() => {
      panel.hidden = false;
      if (mq('(hover: hover) and (pointer: fine)')) input.focus({ preventScroll: true });
      else go.focus({ preventScroll: true });
    }, calm ? 50 : 420);
  }

  function finishNow() {               // skip / Escape before it hatched: straight to the bird
    if (phase === 'egg') { taps = L.taps - 1; tap(); }
    burstAt = clock;
  }

  /* ---------- drawing ---------- */
  function drawEgg() {
    const c = eggCv.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, eggCv.width, eggCv.height);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.imageSmoothingEnabled = false;
    const bob = calm ? 0 : Math.sin(clock * 2.2) * eggPx * 0.25;
    const light = fxRgb(), key = crack + '|' + light.join(',');
    if (key !== eggArtKey) { eggArtKey = key; eggArt = paintEgg(tier, crack, light); }
    c.translate(eggCssW / 2, eggCssH - artPx * 3 + bob);
    c.rotate(ang);
    c.scale(1 + squash, 1 - squash);
    c.drawImage(eggArt, -EW * artPx / 2, -EH * artPx, EW * artPx, EH * artPx);
  }
  function drawBird(dt) {
    if (!sheet || !birdClip) return;
    const frames = sheet[birdClip];
    birdFt -= dt * 1000 * (birdClip === 'idle' ? 0.45 : 1);
    while (birdFt <= 0) {
      if (birdClip === 'jump' && birdFi === frames.length - 1) { birdClip = 'idle'; birdFi = 0; birdFt = sheet.idle[0].d; break; }
      birdFi = (birdFi + 1) % frames.length;
      birdFt += frames[birdFi].d || 100;
    }
    const f = sheet[birdClip][birdFi];
    const c = birdCv.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, birdCv.width, birdCv.height);
    c.imageSmoothingEnabled = false;
    const s = birdScale * dpr;
    const dw = f.w * s, dh = f.h * s;
    const dx = Math.round((birdCv.width - dw) / 2), dy = birdCv.height - dh;
    c.drawImage(sheet.img, f.x, f.y, f.w, f.h, dx, dy, dw, dh);
    if (variant) {                                  // a golden glint runs over the bird now and then
      shineT += dt;
      const p = (shineT % 2.8) / 1.1;
      if (p < 1) drawGlint(c, f, p, dx, dy, dw, dh);
    }
  }
  // The glint is made at sprite resolution (so it steps in whole sprite pixels,
  // like the art) and added on top: it brightens the feathers towards gold
  // instead of washing them out.
  let glintCv = null;
  function drawGlint(c, f, p, dx, dy, dw, dh) {
    if (!glintCv) glintCv = document.createElement('canvas');
    if (glintCv.width !== f.w || glintCv.height !== f.h) { glintCv.width = f.w; glintCv.height = f.h; }
    const g = glintCv.getContext('2d');
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, f.w, f.h);
    g.drawImage(sheet.img, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h);
    g.globalCompositeOperation = 'source-in';         // only where the bird is
    const x = -f.w * 0.4 + p * f.w * 1.8, half = Math.max(f.w, f.h) * 0.22;
    const band = g.createLinearGradient(x - half, 0, x + half, f.h * 0.6);
    band.addColorStop(0, 'rgba(255,200,90,0)');
    band.addColorStop(0.42, 'rgba(255,200,90,0)');
    band.addColorStop(0.5, 'rgba(255,226,150,0.9)');
    band.addColorStop(0.58, 'rgba(255,200,90,0)');
    band.addColorStop(1, 'rgba(255,200,90,0)');
    g.fillStyle = band;
    g.fillRect(0, 0, f.w, f.h);
    c.globalCompositeOperation = 'lighter';
    c.imageSmoothingEnabled = false;
    c.drawImage(glintCv, 0, 0, f.w, f.h, dx, dy, dw, dh);
    c.globalCompositeOperation = 'source-over';
  }
  function star(x, y, s, rgb, a) {
    // a crisp 4-point pixel twinkle
    const u = Math.max(2, Math.round(s / 2.4));
    fxc.fillStyle = css(rgb, a);
    fxc.fillRect(x - u / 2, y - s, u, s * 2);
    fxc.fillRect(x - s, y - u / 2, s * 2, u);
    fxc.fillStyle = `rgba(255,255,255,${a})`;
    fxc.fillRect(x - u / 2, y - u / 2, u, u);
  }
  function drawFx(dt) {
    fxc.setTransform(1, 0, 0, 1, 0, 0);
    fxc.clearRect(0, 0, fx.width, fx.height);
    fxc.setTransform(dpr, 0, 0, dpr, 0, 0);
    const [cx, cy] = centre();
    const rgb = fxRgb();
    // glow
    const pulse = 0.85 + 0.15 * Math.sin(clock * 3.1);
    const gr = eggPx * (6 + glow * 7) * pulse;
    const g = fxc.createRadialGradient(cx, cy, 0, cx, cy, gr);
    g.addColorStop(0, css(rgb, 0.65 * glow * L.glow));
    g.addColorStop(0.45, css(rgb, 0.28 * glow * L.glow));
    g.addColorStop(1, css(rgb, 0));
    fxc.fillStyle = g;
    fxc.fillRect(cx - gr, cy - gr, gr * 2, gr * 2);
    // light rays
    if (raysA > 0.005) {
      const n = L.rays || 10, rOut = Math.min(Math.max(W, H) * 0.75, eggPx * 40);
      const rg = fxc.createRadialGradient(cx, cy, eggPx * 2, cx, cy, rOut);
      rg.addColorStop(0, css(rgb, raysA));
      rg.addColorStop(1, css(rgb, 0));
      fxc.fillStyle = rg;
      for (let layer = 0; layer < (rarity === 'epic' ? 2 : 1); layer++) {
        const rot = layer ? -raysRot * 0.7 + 0.3 : raysRot;
        for (let i = 0; i < n; i++) {
          const a = rot + i * TAU / n, wdt = Math.PI / n * (layer ? 0.25 : 0.42);
          fxc.beginPath();
          fxc.moveTo(cx, cy);
          fxc.arc(cx, cy, rOut, a - wdt, a + wdt);
          fxc.closePath();
          fxc.fill();
        }
      }
    }
    // particles
    for (const p of parts) {
      if (p.t < 0) continue;
      const k = p.t / p.life, fade = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
      if (p.k === 'spark') {
        const s = p.s * Math.sin(Math.min(1, k) * Math.PI);
        if (s > 0.6) star(Math.round(p.x), Math.round(p.y), s, p.rgb, Math.min(1, fade * 1.2));
      } else if (p.k === 'ring') {
        const r = p.r0 + p.sp * k;
        fxc.strokeStyle = css(p.rgb, 0.7 * (1 - k));
        fxc.lineWidth = Math.max(0.5, p.w * (1 - k) * (eggPx / 8));
        fxc.beginPath(); fxc.ellipse(p.x, p.y, r, r * 0.82, 0, 0, TAU); fxc.stroke();
      } else if (p.k === 'orb') {
        const og = fxc.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.s * 2.2);
        og.addColorStop(0, css(p.rgb, 0.9 * fade));
        og.addColorStop(0.35, css(p.rgb, 0.55 * fade));
        og.addColorStop(1, css(p.rgb, 0));
        fxc.fillStyle = og;
        fxc.fillRect(p.x - p.s * 2.2, p.y - p.s * 2.2, p.s * 4.4, p.s * 4.4);
      }
    }
    for (const p of parts) {
      if (p.t < 0) continue;
      const k = p.t / p.life, fade = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
      if (p.k === 'shard') {
        fxc.save(); fxc.globalAlpha = fade; fxc.translate(p.x, p.y); fxc.rotate(p.rot);
        fxc.fillStyle = p.c; fxc.fillRect(-p.s / 2, -p.s / 2, p.s, p.s * 0.75);
        fxc.strokeStyle = SHELL_EDGE[tier]; fxc.lineWidth = 1.5; fxc.strokeRect(-p.s / 2, -p.s / 2, p.s, p.s * 0.75);
        fxc.restore();
      } else if (p.k === 'feather') {
        fxc.save(); fxc.globalAlpha = fade; fxc.translate(p.x, p.y); fxc.rotate(Math.sin(p.ph) * 0.8);
        fxc.fillStyle = p.c; fxc.fillRect(-p.s * 1.5, -p.s / 2, p.s * 3, p.s);
        fxc.strokeStyle = 'rgba(110,100,86,.6)'; fxc.lineWidth = 1; fxc.strokeRect(-p.s * 1.5, -p.s / 2, p.s * 3, p.s);
        fxc.restore();
      } else if (p.k === 'conf') {
        fxc.save(); fxc.globalAlpha = fade; fxc.translate(p.x, p.y); fxc.rotate(p.rot);
        fxc.scale(Math.cos(p.ph), 1);
        fxc.fillStyle = p.c; fxc.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        fxc.restore();
      }
    }
  }
  function step(dt) {
    for (const p of parts) {
      p.t += dt;
      if (p.t < 0) continue;
      switch (p.k) {
        case 'spark': p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.94; p.vy *= 0.94; break;
        case 'shard': p.vy += 1100 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt; break;
        case 'feather': p.vy = Math.min(p.vy + 420 * dt, 50); p.vx *= 0.97; p.ph += dt * 4; p.x += (p.vx + Math.sin(p.ph) * 30) * dt; p.y += p.vy * dt; break;
        case 'orb': p.x += p.vx * dt; p.y += p.vy * dt; break;
        case 'conf': p.vy = Math.min(p.vy + 60 * dt, 210); p.ph += dt * 7; p.rot += p.vr * dt; p.x += (p.vx + Math.sin(p.ph) * 25) * dt; p.y += p.vy * dt; break;
        default: break;
      }
    }
    parts = parts.filter(p => p.t < p.life);
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    tick(now);
  }
  function tick(now) {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now; clock += dt;
    // egg physics: a lightly damped spring (~3.5 Hz) for the wobble, squash relaxing
    angV += (-ang * 480 - angV * 8) * dt;
    ang += angV * dt;
    squash *= Math.exp(-dt * 10);
    glow += (glowGoal - glow) * Math.min(1, dt * 5);
    goldMix += (goldGoal - goldMix) * Math.min(1, dt * 3);
    raysA += (raysGoal - raysA) * Math.min(1, dt * (phase === 'bird' ? 2 : 4));
    raysRot += dt * (rarity === 'epic' ? 0.35 : 0.22) * (calm ? 0.2 : 1);
    if (phase === 'egg') {
      idleT += dt;
      if (idleT > 2.2 && !hint.classList.contains('on')) hint.classList.add('on');
      if ((wobT -= dt) <= 0) { wobT = rnd(1.4, 2.6) * (1 - 0.25 * taps); angV += rnd(-1, 1) * (0.9 + taps * 0.5); }
      if (Math.random() < dt * (1.5 + taps * 2)) sparks(1, fxRgb(), eggPx * 4, 40, 1.1);
    } else if (phase === 'burst') {
      waitT += dt;
      angV += rnd(-1, 1) * 90 * dt;                      // trembling before it bursts
      if (clock >= burstAt && (sheet || sheetFailed || waitT > 6)) burst();
    } else if (phase === 'bird') {
      // a little life around the new bird, stronger for rarer birds
      const rate = { normal: 0.8, rare: 2, epic: 4 }[rarity] + (variant ? 2 : 0);
      if (Math.random() < dt * rate) {
        const [cx, cy] = centre();
        const a = rnd(0, TAU), d = rnd(0.5, 1) * Math.max(birdW, birdH) * birdScale * 0.6;
        parts.push({ k: 'spark', x: cx + Math.cos(a) * d, y: cy + Math.sin(a) * d * 0.7, vx: 0, vy: -18, t: 0, life: 0.9,
          s: Math.max(2, eggPx * 0.4), rgb: variant && Math.random() < 0.6 ? gold : base });
      }
      if (L.orbs && Math.random() < dt * 1.5) orbs(1, base);
    }
    if (shakeT > 0) {
      shakeT -= dt;
      const a = shakeAmp * Math.max(0, shakeT) / 0.5;
      col.style.transform = `translate(${rnd(-a, a).toFixed(1)}px, ${rnd(-a, a).toFixed(1)}px)`;
      if (shakeT <= 0) { col.style.transform = ''; shakeAmp = 0; }
    }
    step(dt);
    if (!eggBtn.hidden) drawEgg();
    drawBird(dt);
    drawFx(dt);
  }

  /* ---------- closing ---------- */
  function teardown() {
    cancelAnimationFrame(raf);
    for (const id of timers) clearTimeout(id);
    timers.clear();
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('resize', layout);
    root.remove();
    if (app) app.inert = wasInert;
    document.documentElement.style.overflow = prevOverflow;
    if (open === handle) open = null;
    try { prevFocus?.focus?.({ preventScroll: true }); } catch (e) { /* gone */ }
  }
  function close() {
    if (phase === 'closing') return;
    if (phase !== 'bird') { finishNow(); return; }
    phase = 'closing';
    const name = input.value.replace(/\s+/g, ' ').trim();
    if (name && onName) { try { onName(name); } catch (e) { console.error(e); } }
    root.classList.add('hx-out');
    later_(() => { teardown(); try { onClose?.(); } catch (e) { console.error(e); } }, calm ? 10 : 220);
  }
  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.key === 'Enter' && e.target === input) { e.preventDefault(); close(); }
  }

  eggBtn.addEventListener('click', tap);
  go.addEventListener('click', close);
  skip.addEventListener('click', finishNow);
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('resize', layout);
  eggBtn.focus({ preventScroll: true });
  raysA = 0;
  raf = requestAnimationFrame(frame);

  const handle = {
    destroy: teardown,
    get phase() { return phase; },
    // debugging / tests: run the animation forward without waiting for frames
    step(sec = 0.016, n = 1) { for (let i = 0; i < n; i++) { last = performance.now() - sec * 1000; tick(performance.now()); } },
    tap,
  };
  open = handle;
  return handle;
}
