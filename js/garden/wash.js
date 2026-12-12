// Washing show: a dirty bird sits in a bath bowl, full screen, and the player
// sprays it clean with a spray bottle — press and move (finger or mouse), or
// hold Space/Enter, which sprays the dirtiest spot. Once the mud is gone the
// bird shakes the water off and hops for joy.
//
// The bird's mud is the pattern the garden shows (dirt.js). Saving is the
// caller's: onClean() runs once, the moment the bird is clean, and returns
// what the store's washBird() gave ({bird}) or null. Closing before that
// changes nothing.

import { speciesInfo } from './data.js';
import { dirtField, dirtSeed, mudInto } from './dirt.js';
import { icon } from '../ui/icons.js';

// Loaded with the module (the garden imports it), so it is ready before the first show.
(function ensureCss() {
  if (document.querySelector('link[data-wash-css]')) return;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = new URL('../../css/garden/wash.css', import.meta.url).href;
  l.dataset.washCss = '';
  document.head.appendChild(l);
})();

const TAU = Math.PI * 2;
const DONE_AT = 0.96;        // share of the mud that must be gone
const RATE = 2.4;            // mud (0..1) a pixel loses per second right under the spray
const SINK = 0.2;            // share of the bird's height under water
const OUT = '#1B2C3D';       // outlines

const mq = q => { try { return window.matchMedia(q).matches; } catch (e) { return false; } };
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const hexRgb = hex => { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const mixHex = (a, b, t) => {
  const A = hexRgb(a), B = hexRgb(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
};
function h(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
function canvasOf(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

/* ---------- pixel art: the spray bottle ----------
 * 20×30, facing left (nozzle at the left). Shapes are filled, then every empty
 * pixel next to one gets the outline. `squeeze` pulls the trigger in. */
const BOTTLE_W = 20, BOTTLE_H = 30;
const NOZZLE = { x: 0, y: 4.5 };     // tip of the nozzle in art pixels
function paintBottle(squeeze) {
  const grid = new Array(BOTTLE_W * BOTTLE_H).fill(null);
  const put = (x, y, c) => { if (x >= 0 && y >= 0 && x < BOTTLE_W && y < BOTTLE_H) grid[y * BOTTLE_W + x] = c; };
  const rect = (x0, y0, x1, y1, c) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) put(x, y, c); };
  // bottle: air on top, liquid below, a label, light on the left, shade on the right
  for (let y = 14; y <= 28; y++) {
    for (let x = 6; x <= 17; x++) {
      if ((y === 14 || y === 28) && (x === 6 || x === 17)) continue;
      const liquid = y >= 17;
      let c = liquid ? '#5CC3EE' : '#CDEEFC';
      if (y === 17) c = '#8AD6F6';
      if (x === 7 && y > 14 && y < 27) c = liquid ? '#9BDDF7' : '#EEFAFF';
      if (x >= 16) c = liquid ? '#3C9FD3' : '#A9DDF3';
      if (y === 28) c = '#2F8BC0';
      put(x, y, c);
    }
  }
  rect(9, 20, 14, 24, '#F5F9FC');                      // label with two bubbles
  put(11, 21, '#5CC3EE'); put(12, 23, '#5CC3EE'); put(13, 21, '#8AD6F6');
  rect(8, 12, 15, 13, '#CDEEFC'); put(8, 12, null); put(15, 12, null); put(15, 13, '#A9DDF3');
  rect(9, 10, 14, 10, '#FF7B54'); rect(9, 11, 14, 11, '#D9573A');     // cap
  rect(10, 8, 13, 9, '#E3E9EF'); put(13, 8, '#C3CCD5'); put(13, 9, '#C3CCD5');   // neck
  rect(5, 2, 16, 7, '#FF7B54');                         // sprayer head
  rect(6, 2, 15, 2, '#FFA27F'); rect(5, 7, 16, 7, '#D9573A');
  put(5, 2, null); put(16, 2, null); put(16, 7, null);
  rect(1, 3, 4, 5, '#9AA9B8'); put(1, 3, '#7B8A99'); put(1, 5, '#7B8A99');   // nozzle
  put(0, 4, '#2A3B4C');
  const s = squeeze ? 1 : 0;                            // trigger
  for (const [x, y] of [[6, 8], [7, 8], [5, 9], [6, 9], [5, 10], [6, 10], [4, 11], [5, 11], [4, 12], [5, 12], [5, 13], [6, 13]]) {
    put(x + (y >= 9 ? s : 0), y, y === 8 || x === 4 ? '#FF9A72' : '#F2683F');
  }
  const c = canvasOf(BOTTLE_W, BOTTLE_H), g = c.getContext('2d');
  const img = g.createImageData(BOTTLE_W, BOTTLE_H);
  const filled = (x, y) => x >= 0 && y >= 0 && x < BOTTLE_W && y < BOTTLE_H && !!grid[y * BOTTLE_W + x];
  for (let y = 0; y < BOTTLE_H; y++) for (let x = 0; x < BOTTLE_W; x++) {
    let col = grid[y * BOTTLE_W + x];
    if (!col && (filled(x - 1, y) || filled(x + 1, y) || filled(x, y - 1) || filled(x, y + 1))) col = OUT;
    if (!col) continue;
    const [r, gg, b] = hexRgb(col), i = (y * BOTTLE_W + x) * 4;
    img.data[i] = r; img.data[i + 1] = gg; img.data[i + 2] = b; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}

/* ---------- pixel art: the bath bowl ----------
 * A wide ceramic bowl seen a little from above, w art pixels wide. Three
 * layers: `back` (back half of the rim, the inner wall and the water — under
 * the bird), `water` (the front half of the water, see-through — over the
 * part of the bird that sits in it) and `front` (front half of the rim, the
 * body and the foot — over everything). `murk` (0..1) browns the water. */
function paintBowl(w, murk = 0) {
  const ry = Math.max(3, Math.round(w * 0.13)), depth = Math.max(5, Math.round(w * 0.24));
  const foot = Math.max(2, Math.round(w * 0.06));
  const H = ry * 2 + depth + foot + 3;
  const cx = w / 2, cy = ry + 1, rx = w / 2 - 0.5;
  const irx = Math.max(1, rx - 1.8), iry = Math.max(1, ry - 1.2), icy = cy + 0.3;
  const water = mixHex('#5BB8E8', '#8A7553', murk), deep = mixHex('#3E98CF', '#6E5A3E', murk);
  const glint = mixHex('#A8E1FA', '#B9A585', murk);
  const layers = { back: [], water: [], front: [] };
  const grid = new Array(w * H).fill(null);              // [layer, colour, alpha]
  const inE = (x, y, ex, ey, ax, ay) => ((x - ex) / ax) ** 2 + ((y - ey) / ay) ** 2 <= 1;
  const bodyHalf = y => {
    if (y < cy) return -1;
    if (y <= cy + depth) { const t = (y - cy) / depth; return rx * (1 - 0.34 * t * t); }
    const by = (y - cy - depth) / (ry * 0.6);
    return by <= 1 ? rx * 0.66 * Math.sqrt(1 - by * by) : -1;
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < w; x++) {
    const px = x + 0.5, py = y + 0.5;
    const front = py >= cy;
    let cell = null;
    if (inE(px, py, cx, icy, irx, iry)) {                // the opening: inner wall at the back, else water
      if (py < icy - iry * 0.35) cell = ['back', py < icy - iry * 0.7 ? '#6F97B1' : '#8FB4CB', 1];
      else if (!front) cell = ['back', (x + y) % 7 === 0 ? glint : water, 1];
      else {
        const u = (px - cx) / irx;
        cell = ['water', Math.abs(u) > 0.75 ? deep : (x * 3 + y) % 9 === 0 ? glint : water, 0.68];
      }
    } else if (inE(px, py, cx, cy, rx, ry)) {            // the rim's top
      const u = (px - cx) / rx;
      cell = [front ? 'front' : 'back', u < -0.55 ? '#FFFFFF' : front && py > cy + ry * 0.55 ? '#C9DFEC' : '#EAF4FA', 1];
    } else {
      const hw = bodyHalf(py);
      if (hw > 0 && Math.abs(px - cx) <= hw) {           // the body
        const u = (px - cx) / hw, low = (py - cy) / (depth + ry * 0.6);
        let c = '#D3E6F1';
        if (u < -0.62) c = '#F2F9FD';
        else if (u > 0.78 || low > 0.85) c = '#86A9C0';
        else if (u > 0.42 || low > 0.6) c = '#A9C7DA';
        cell = ['front', c, 1];
      } else if (py > cy + depth && py <= cy + depth + ry * 0.6 + foot && Math.abs(px - cx) <= rx * 0.4) {
        cell = ['front', Math.abs(px - cx) > rx * 0.3 ? '#86A9C0' : '#9DBBD0', 1];    // the foot
      }
    }
    grid[y * w + x] = cell;
  }
  // outline around everything (back half under the bird, front half over it)
  const shape = grid.map(c => !!c);
  const solid = (x, y) => x >= 0 && y >= 0 && x < w && y < H && shape[y * w + x];
  for (let y = 0; y < H; y++) for (let x = 0; x < w; x++) {
    if (grid[y * w + x]) continue;
    if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) grid[y * w + x] = [y + 0.5 >= cy ? 'front' : 'back', OUT, 1, true];
  }
  for (const k of Object.keys(layers)) {
    const c = canvasOf(w, H), g = c.getContext('2d'), img = g.createImageData(w, H);
    for (let i = 0; i < grid.length; i++) {
      const cell = grid[i];
      if (!cell || cell[0] !== k) continue;
      const [r, gg, b] = hexRgb(cell[1]);
      img.data[i * 4] = r; img.data[i * 4 + 1] = gg; img.data[i * 4 + 2] = b; img.data[i * 4 + 3] = Math.round(cell[2] * 255);
    }
    g.putImageData(img, 0, 0);
    layers[k] = c;
  }
  return { ...layers, w, h: H, cx, cy, icy, irx, iry, ry };
}

// heart (7×6) for the happy bird
const HEART = ['.XX.XX.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'];

let open = null;      // the show on screen (one at a time)

/**
 * bird: the store record ({uid, species, name, …}); level: its dirt, 0..1.
 * sprite: Promise (or value) of { img, idle: [{x,y,w,h,d}], jump?, special? } —
 *   every frame of a clip as big as the clip's content box.
 * onClean(): called once when the bird is clean → what washBird() returned.
 * onClose(result): after the overlay is gone (not after destroy()); result is
 *   what onClean returned, or null if the player left before.
 * Returns { destroy() } to remove it at once (no onClose).
 */
export function showWash({ bird, level = 1, sprite, onClean = null, onClose = null }) {
  if (open) open.destroy();
  const fs = document.fullscreenElement || document.webkitFullscreenElement;
  if (fs) {
    try { (document.exitFullscreen || document.webkitExitFullscreen).call(document)?.catch?.(() => {}); }
    catch (e) { /* the show still opens */ }
  }
  const calm = mq('(prefers-reduced-motion: reduce)');
  const many = n => Math.max(1, Math.round(n * (calm ? 0.4 : 1)));
  const seed = dirtSeed(bird);
  const who = bird.name || speciesInfo(bird.species).de || 'Vogel';

  /* ---------- DOM ---------- */
  const root = h('div', 'wx');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', 'wxTitle');
  const back = h('canvas', 'wx-cv');
  const front = h('canvas', 'wx-cv wx-cv--front');
  back.setAttribute('aria-hidden', 'true');
  front.setAttribute('aria-hidden', 'true');
  const top = h('div', 'wx-top');
  const closeBtn = h('button', 'wx-x');
  closeBtn.type = 'button';
  closeBtn.innerHTML = icon('close', 22);
  closeBtn.setAttribute('aria-label', 'Schließen');
  top.append(closeBtn);
  const scroll = h('div', 'wx-scroll');
  const col = h('div', 'wx-col');
  const head = h('div', 'wx-head');
  const kicker = h('div', 'wx-kicker', who);
  const title = h('h2', 'wx-title', 'Sprüh den Schmutz weg!');
  title.id = 'wxTitle';
  title.setAttribute('aria-live', 'polite');
  const meter = h('div', 'wx-meter');
  meter.setAttribute('role', 'progressbar');
  meter.setAttribute('aria-label', 'Sauber');
  meter.setAttribute('aria-valuemin', '0');
  meter.setAttribute('aria-valuemax', '100');
  meter.setAttribute('aria-valuenow', '0');
  const fill = h('i');
  meter.append(fill);
  head.append(kicker, title, meter);
  const stage = h('div', 'wx-stage');
  stage.tabIndex = 0;
  stage.setAttribute('role', 'button');
  stage.setAttribute('aria-label', `${who} einsprühen – Leertaste gedrückt halten`);
  const hint = h('div', 'wx-hint', '👆');
  hint.setAttribute('aria-hidden', 'true');
  stage.append(hint);
  const card = h('section', 'wx-card');           // keeps its room; shown when the bird is clean
  card.setAttribute('aria-hidden', 'true');
  const go = h('button', 'wx-go', 'In den Garten');
  go.type = 'button';
  card.append(go);
  col.append(head, stage, card);
  scroll.append(col);
  root.append(back, scroll, front, top);

  const app = document.querySelector('.wrap');
  const wasInert = app ? app.inert : false;
  const prevOverflow = document.documentElement.style.overflow;
  const prevFocus = document.activeElement;
  document.body.appendChild(root);
  if (app) app.inert = true;                       // the page behind can't be reached meanwhile
  document.documentElement.style.overflow = 'hidden';
  const bctx = back.getContext('2d'), fctx = front.getContext('2d');

  /* ---------- state ---------- */
  let phase = 'wash';                // wash → shine → shake → happy → closing
  let phaseT = 0, clock = 0, last = performance.now(), raf = 0;
  let sheet = null, waitT = 0, fellBack = false;
  let bw = 0, bh = 0, frames = [], mask = null, D = null, D0sum = 1, Dsum = 0, progress = 0;
  let overlayDirty = true, workCv = null, workCtx = null, workImg = null, workFi = -1;
  let clip = 'idle', fi = 0, ft = 0, hopY = 0, hopV = 0, hops = 0, shakeX = 0;
  let specialDone = false;
  let bowl = null, murk = 0, murkKey = -1;
  let dpr = 1, W = 0, H = 0, S = 4, P = 4, birdX = 0, birdY = 0, bowlX = 0, bowlY = 0, sink = 0, Rspray = 4;
  const bottleArt = [paintBottle(false), paintBottle(true)];
  const bottle = { x: 0, y: 0, side: 1, ready: false };   // nozzle tip on screen; side 1 = bottle right of the aim
  const aim = { x: 0, y: 0, has: false };
  let spraying = false, keySpray = false, pointerId = null, touched = false, idleT = 0, hintT = 0;
  let parts = [], ripples = [], foam = [], bubbles = [];
  let fly = null;
  let result = null, committed = false;
  const timers = new Set();
  const later = (fn, ms) => { const id = setTimeout(() => { timers.delete(id); fn(); }, ms); timers.add(id); };

  Promise.resolve(sprite).then(s => {
    if (s && s.img && s.idle && s.idle.length) useSheet(s); else useSheet(null);
  }, () => useSheet(null));

  // The bird's frames (or, without them, a drawn stand-in) and its mud.
  function useSheet(s) {
    if (sheet || phase === 'closing' || (!s && fellBack)) return;
    if (!s) {                                        // stand-in: an emoji bird
      fellBack = true;
      const c = canvasOf(28, 28), g = c.getContext('2d');
      g.font = '24px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('🐦', 14, 15);
      s = { img: c, idle: [{ x: 0, y: 0, w: 28, h: 28, d: 400 }], jump: null, special: null };
    }
    sheet = s;
    bw = s.idle[0].w; bh = s.idle[0].h;
    frames = s.idle.map(f => {
      try {
        const c = canvasOf(bw, bh), g = c.getContext('2d', { willReadFrequently: true });
        g.drawImage(s.img, f.x, f.y, f.w, f.h, 0, 0, bw, bh);
        return { px: g.getImageData(0, 0, bw, bh).data, d: f.d || 120 };
      } catch (e) { return null; }
    }).filter(Boolean);
    if (!frames.length) { sheet = null; useSheet(null); return; }
    sink = Math.max(2, Math.round(bh * SINK));
    mask = new Uint8Array(bw * bh);
    for (const f of frames) for (let i = 0; i < mask.length; i++) if (f.px[i * 4 + 3] > 8) mask[i] = 1;
    const field = dirtField(bw, bh, Math.max(0.3, level), seed);
    D = new Float32Array(bw * bh);
    D0sum = 0;
    for (let y = 0; y < bh - sink; y++) for (let x = 0; x < bw; x++) {
      const i = y * bw + x;
      if (mask[i]) { D[i] = field[i]; D0sum += field[i]; }
    }
    Dsum = D0sum;
    if (D0sum <= 0) D0sum = 1;
    workCv = canvasOf(bw, bh);
    workCtx = workCv.getContext('2d');
    workImg = workCtx.createImageData(bw, bh);
    ft = frames[0].d;
    if (level >= 0.55) fly = { a: rnd(0, TAU), t: 0, gone: false, x: 0, y: 0, vx: 0, vy: 0, alpha: 1 };
    layout();
  }

  /* ---------- layout ---------- */
  function layout() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    for (const c of [back, front]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
    if (!sheet) return;
    const r = stage.getBoundingClientRect();
    const Bw = Math.round(Math.max(bw * 1.3, bh * 1.05, 24) + 6);
    if (!bowl || bowl.w !== Bw) bowl = paintBowl(Bw, murk);
    const bowlTop = (bh - sink) - Math.round(bowl.icy);       // bowl row 0 in bird rows
    const topRow = Math.min(0, bowlTop), botRow = Math.max(bh, bowlTop + bowl.h);
    const fitW = r.width * 0.94 / Bw, fitH = r.height * 0.96 / (botRow - topRow);
    S = Math.max(1, Math.min(12, Math.floor(Math.min(fitW, fitH))));
    if (S < 2 && Math.min(fitW, fitH) >= 1.5) S = 2;
    const compX = Math.round(r.left + (r.width - Bw * S) / 2);
    const compY = Math.round(r.top + (r.height - (botRow - topRow) * S) / 2);
    bowlX = compX; bowlY = compY + (bowlTop - topRow) * S;
    birdX = compX + Math.round((Bw - bw) / 2) * S; birdY = compY - topRow * S;
    P = clamp(Math.round(bh * S * 0.5 / BOTTLE_H), 3, 6);
    Rspray = Math.max(2.5, Math.min(bw, bh - sink) * 0.17);
    if (!bottle.ready) restBottle();
    placeHint();
  }
  // Before the first spray the bottle waits beside the bowl, aimed at the bird.
  function restBottle() {
    aim.x = birdX + bw * S * 0.55; aim.y = birdY + bh * S * 0.45; aim.has = false;
    const t = bottleTarget(aim.x, aim.y, 1);
    bottle.x = t.x; bottle.y = t.y; bottle.side = 1; bottle.ready = true;
  }
  function placeHint() {
    const r = stage.getBoundingClientRect();
    hint.style.left = `${Math.round(birdX - r.left + bw * S * 0.55)}px`;
    hint.style.top = `${Math.round(birdY - r.top + bh * S * 0.35)}px`;
  }
  // Where the nozzle tip goes for an aim at (ax, ay): beside it, a little lower.
  function reach() { return clamp(BOTTLE_W * P * 0.9, 46, 120); }
  function bottleTarget(ax, ay, side) {
    const d = reach();
    return { x: ax + side * d, y: ay + d * 0.38 };
  }

  /* ---------- particles ---------- */
  function mist(n) {
    const tip = { x: bottle.x, y: bottle.y };
    for (let i = 0; i < n; i++) {
      const dx = aim.x - tip.x, dy = aim.y - tip.y, len = Math.hypot(dx, dy) || 1;
      const a = Math.atan2(dy, dx) + rnd(-0.2, 0.2), sp = rnd(520, 760);
      parts.push({ k: 'mist', x: tip.x, y: tip.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, t: 0, life: len / sp * rnd(0.85, 1.2), s: rnd(0.6, 1.1) });
    }
  }
  function drop(x0, y0, vx, vy) { parts.push({ k: 'drop', x: x0, y: y0, vx, vy, t: 0, life: 2.5, s: rnd(0.7, 1) }); }
  function sparkle(x0, y0, delay = 0, size = 1) { parts.push({ k: 'spark', x: x0, y: y0, t: -delay, life: 0.7, s: size }); }
  function heart(x0, y0, delay = 0) { parts.push({ k: 'heart', x: x0, y: y0, vx: rnd(-18, 18), vy: rnd(-70, -45), t: -delay, life: rnd(1.3, 1.8), ph: rnd(0, TAU) }); }
  function foamAt(fx, fy) {                          // a soap bubble stuck to the bird for a moment
    if (foam.length > 70) foam.shift();
    foam.push({ x: fx, y: fy, r: rnd(0.5, 1.4), t: 0, life: rnd(0.8, 1.6) });
  }
  function ripple(rx, ry) { if (ripples.length < 24) ripples.push({ x: rx, y: ry, t: 0, life: 0.9 }); }
  function bubble() {
    bubbles.push({ x: rnd(0, W), y: H + 30, r: rnd(7, 18), vy: rnd(22, 42), ph: rnd(0, TAU), t: 0 });
  }

  /* ---------- washing ---------- */
  const waterY = () => birdY + (bh - sink) * S;       // screen row of the water line
  function clean(dt) {
    const tx = (aim.x - birdX - shakeX) / S, ty = (aim.y - birdY + hopY) / S;
    const R = keySpray ? Rspray * 1.6 : Rspray;     // the keyboard can't steer: a wider jet
    const x0 = Math.max(0, Math.floor(tx - R)), x1 = Math.min(bw - 1, Math.ceil(tx + R));
    const y0 = Math.max(0, Math.floor(ty - R)), y1 = Math.min(bh - 1, Math.ceil(ty + R));
    let hit = false;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const d2 = (x + 0.5 - tx) ** 2 + (y + 0.5 - ty) ** 2;
      if (d2 > R * R) continue;
      const i = y * bw + x;
      if (!mask[i]) continue;
      hit = true;
      if (D[i] <= 0) continue;
      const v = Math.max(0, D[i] - dt * RATE * (1 - 0.6 * d2 / (R * R)));
      Dsum -= D[i] - v;
      D[i] = v;
      overlayDirty = true;
    }
    if (hit && Math.random() < dt * 14) foamAt(tx + rnd(-R, R) * 0.6, ty + rnd(-R, R) * 0.6);
    if (hit && Math.random() < dt * 5) drop(aim.x + rnd(-R, R) * S * 0.5, aim.y, rnd(-30, 30), rnd(-40, 10));
    progress = clamp(1 - Dsum / D0sum, 0, 1);
  }
  // Keyboard: the aim goes to the middle of the mud in the dirtiest patch of the bird.
  function autoAim(dt) {
    let best = -1, bx = bw / 2, by = bh / 2;
    const step = Math.max(3, Math.round(Rspray * 2));
    for (let y = 0; y < bh - sink; y += step) for (let x = 0; x < bw; x += step) {
      let s = 0, sx = 0, sy = 0;
      for (let yy = y; yy < Math.min(bh - sink, y + step); yy++) for (let xx = x; xx < Math.min(bw, x + step); xx++) {
        const v = D[yy * bw + xx];
        s += v; sx += v * (xx + 0.5); sy += v * (yy + 0.5);
      }
      if (s > best && s > 0) { best = s; bx = sx / s; by = sy / s; }
    }
    const gx = birdX + bx * S, gy = birdY + by * S;
    const k = 1 - Math.exp(-dt * 9);
    aim.x += (gx - aim.x) * k; aim.y += (gy - aim.y) * k; aim.has = true;
  }
  function setTitle(text) { if (title.textContent !== text) title.textContent = text; }
  let meterShown = -1;
  function showProgress() {
    const pct = Math.floor(progress * 100);
    if (pct === meterShown) return;
    meterShown = pct;
    fill.style.width = pct + '%';
    meter.setAttribute('aria-valuenow', String(pct));
    if (phase === 'wash') setTitle(progress >= 0.75 ? 'Fast geschafft!' : progress >= 0.35 ? 'Weiter so!' : 'Sprüh den Schmutz weg!');
  }

  // Clean: the last specks go, the wash is saved and paid.
  function shine() {
    phase = 'shine'; phaseT = 0;
    spraying = keySpray = false;
    progress = 1; showProgress();
    setTitle('Blitzsauber!');
    root.classList.add('is-clean');
    hint.classList.remove('on');
    if (!committed) {
      committed = true;
      try { result = onClean ? onClean() : null; } catch (e) { console.error(e); result = null; }
    }
    for (let i = 0; i < many(12); i++) sparkle(birdX + rnd(0.1, 0.9) * bw * S, birdY + rnd(0.05, 0.8) * (bh - sink) * S, i * 0.04, rnd(0.8, 1.4));
    if (fly && !fly.gone) leaveFly();
  }
  function startShake() {
    phase = 'shake'; phaseT = 0;
    if (calm) return;
    const cx = birdX + bw * S / 2, cy = birdY + bh * S * 0.45;
    for (let i = 0; i < 26; i++) {
      const a = rnd(-Math.PI * 0.95, -Math.PI * 0.05), sp = rnd(160, 340);
      drop(cx + rnd(-0.4, 0.4) * bw * S, cy + rnd(-0.3, 0.2) * bh * S, Math.cos(a) * sp, Math.sin(a) * sp);
    }
  }
  function hop(v) {
    if (sheet.jump) { clip = 'jump'; fi = 0; ft = sheet.jump[0].d || 100; }
    hopV = v; hopY = Math.max(hopY, 0.01);
  }
  function playSpecial() {
    if (specialDone || !sheet.special || phase !== 'happy') return;
    specialDone = true;
    later(() => { if (phase === 'happy' && clip === 'idle') { clip = 'special'; fi = 0; ft = sheet.special[0].d || 100; } }, 450);
  }
  function startHappy() {
    phase = 'happy'; phaseT = 0;
    if (!calm) { hop(260); hops = 1; } else playSpecial();
    const cx = birdX + bw * S / 2, cy = birdY + bh * S * 0.25;
    for (let i = 0; i < many(6); i++) heart(cx + rnd(-0.45, 0.45) * bw * S, cy, i * 0.18);
    later(showCard, calm ? 50 : 520);
  }
  function showCard() {
    if (phase === 'closing') return;
    card.removeAttribute('aria-hidden');
    root.classList.add('is-done');
    go.focus({ preventScroll: true });
  }
  function leaveFly() {
    if (!fly) return;
    fly.gone = true;
    fly.vx = rnd(140, 220) * (fly.x > W / 2 ? 1 : -1); fly.vy = rnd(-200, -140);
  }

  /* ---------- drawing ---------- */
  function drawBird(ctx) {
    if (!sheet) return;
    if (clip === 'idle') {
      const i = fi % frames.length;
      if (i !== workFi || overlayDirty) {
        workImg.data.set(frames[i].px);
        if (Dsum > 0.001) mudInto(workImg.data, bw, bh, D, seed);
        workCtx.putImageData(workImg, 0, 0);
        workFi = i;
        overlayDirty = false;
      }
      ctx.drawImage(workCv, 0, 0, bw, bh, birdX + shakeX, birdY - hopY, bw * S, bh * S);
      return;
    }
    // jump / special: their own box, standing where the idle box stands
    const list = sheet[clip], f = list[fi % list.length];
    const ox = Math.round((bw - f.w) / 2) * S, oy = (bh - f.h) * S;
    ctx.drawImage(sheet.img, f.x, f.y, f.w, f.h, birdX + ox + shakeX, birdY + oy - hopY, f.w * S, f.h * S);
  }
  // Ripples and foam on the water: drawn on the bowl's grid, so they are pixels too.
  let surf = null, surfCtx = null, surfImg = null;
  function drawSurface(ctx) {
    if (!bowl) return;
    if (!surf || surf.width !== bowl.w || surf.height !== bowl.h) {
      surf = canvasOf(bowl.w, bowl.h); surfCtx = surf.getContext('2d'); surfImg = surfCtx.createImageData(bowl.w, bowl.h);
    }
    const d = surfImg.data;
    d.fill(0);
    const plot = (px, py, rgb, a) => {
      const xi = Math.round(px), yi = Math.round(py);
      if (xi < 0 || yi < 0 || xi >= bowl.w || yi >= bowl.h) return;
      if (((xi + 0.5 - bowl.cx) / bowl.irx) ** 2 + ((yi + 0.5 - bowl.icy) / bowl.iry) ** 2 > 1) return;
      const i = (yi * bowl.w + xi) * 4;
      d[i] = rgb[0]; d[i + 1] = rgb[1]; d[i + 2] = rgb[2]; d[i + 3] = Math.max(d[i + 3], Math.round(a * 255));
    };
    for (const r of ripples) {
      const k = r.t / r.life, rad = 0.8 + k * bowl.irx * 0.5;
      for (let a = 0; a < TAU; a += 0.35 / Math.max(1, rad)) plot(r.x + Math.cos(a) * rad, r.y + Math.sin(a) * rad * 0.42, [226, 246, 255], 0.75 * (1 - k));
    }
    // soap foam floats on the water around the bird while it is being washed
    const foamN = Math.round(clamp((1 - Dsum / D0sum) * 1.4, 0, 1) * Math.min(26, bowl.w * 0.4));
    for (let i = 0; i < foamN; i++) {
      const a = (i * 2.399) % TAU, rr = 0.55 + 0.4 * ((i * 0.618) % 1);
      const fx = bowl.cx + Math.cos(a) * bowl.irx * rr, fy = bowl.icy + Math.abs(Math.sin(a)) * bowl.iry * rr * 0.8 + Math.sin(clock * 1.5 + i) * 0.4;
      plot(fx, fy, [255, 255, 255], 0.95);
      if (i % 3 === 0) plot(fx + 1, fy, [214, 236, 248], 0.9);
    }
    surfCtx.putImageData(surfImg, 0, 0);
    ctx.drawImage(surf, 0, 0, bowl.w, bowl.h, bowlX, bowlY, bowl.w * S, bowl.h * S);
  }
  function drawFoam(ctx) {
    const u = Math.max(2, Math.round(S * 0.5));
    for (const f of foam) {
      const k = f.t / f.life;
      const r = Math.max(1, Math.round(f.r * S * (k < 0.8 ? 1 : 1 - (k - 0.8) * 3)));
      const cx = birdX + shakeX + f.x * S, cy = birdY - hopY + f.y * S;
      ctx.globalAlpha = k > 0.8 ? (1 - k) * 5 : 1;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill();
      ctx.fillStyle = '#CFEAF8';
      ctx.fillRect(Math.round(cx + r * 0.15), Math.round(cy + r * 0.2), u, u);
    }
    ctx.globalAlpha = 1;
  }
  function star(ctx, x0, y0, s, a) {
    const u = Math.max(2, Math.round(s / 2.4));
    ctx.globalAlpha = a;
    ctx.fillStyle = '#FFF6C9';
    ctx.fillRect(x0 - u / 2, y0 - s, u, s * 2);
    ctx.fillRect(x0 - s, y0 - u / 2, s * 2, u);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(x0 - u / 2, y0 - u / 2, u, u);
    ctx.globalAlpha = 1;
  }
  function drawHeart(ctx, x0, y0, a) {
    const u = Math.max(2, Math.round(S * 0.55));
    ctx.globalAlpha = a;
    for (let yy = 0; yy < HEART.length; yy++) for (let xx = 0; xx < 7; xx++) {
      if (HEART[yy][xx] !== 'X') continue;
      ctx.fillStyle = (xx === 1 && yy === 1) || (xx === 2 && yy === 1) ? '#FFC2D4' : yy >= 3 ? '#E8436E' : '#FF5C8A';
      ctx.fillRect(Math.round(x0 + (xx - 3.5) * u), Math.round(y0 + (yy - 3) * u), u, u);
    }
    ctx.globalAlpha = 1;
  }
  function drawBottle(ctx) {
    if (!bottle.ready) return;
    const art = bottleArt[spraying || keySpray ? 1 : 0];
    const w = BOTTLE_W * P, hh = BOTTLE_H * P;
    const ty = Math.round(bottle.y - NOZZLE.y * P);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    if (bottle.side > 0) ctx.drawImage(art, Math.round(bottle.x - NOZZLE.x * P), ty, w, hh);
    else { ctx.translate(Math.round(bottle.x + NOZZLE.x * P), ty); ctx.scale(-1, 1); ctx.drawImage(art, 0, 0, w, hh); }
    ctx.restore();
  }
  function drawFly(ctx) {
    if (!fly || fly.alpha <= 0) return;
    const u = Math.max(2, Math.round(S * 0.4));
    const x0 = Math.round(fly.x), y0 = Math.round(fly.y);
    ctx.globalAlpha = fly.alpha;
    ctx.fillStyle = Math.floor(clock * 30) % 2 ? 'rgba(230,240,250,.85)' : 'rgba(200,220,240,.55)';
    ctx.fillRect(x0 - u, y0 - u * 2, u, u); ctx.fillRect(x0 + u, y0 - u * 2, u, u);
    ctx.fillStyle = '#1A2430';
    ctx.fillRect(x0 - u, y0 - u, u * 3, u * 2);
    ctx.globalAlpha = 1;
  }
  function drawParts(ctx) {
    const u = Math.max(2, Math.round(S * 0.45));
    for (const p of parts) {
      if (p.t < 0) continue;
      const k = p.t / p.life, fade = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
      if (p.k === 'mist') {
        ctx.globalAlpha = 0.85 * fade;
        ctx.fillStyle = k > 0.5 ? '#E9F7FF' : '#BDE6FB';
        const s = Math.max(2, Math.round(u * p.s * (0.6 + k)));
        ctx.fillRect(Math.round(p.x), Math.round(p.y), s, s);
      } else if (p.k === 'drop') {
        ctx.globalAlpha = 0.95;
        ctx.fillStyle = '#7FD0F5';
        const s = Math.max(2, Math.round(u * p.s));
        ctx.fillRect(Math.round(p.x), Math.round(p.y), s, Math.round(s * 1.4));
        ctx.fillStyle = '#E3F6FF';
        ctx.fillRect(Math.round(p.x), Math.round(p.y), Math.max(1, s >> 1), Math.max(1, s >> 1));
      } else if (p.k === 'spark') {
        const s = Math.max(3, S * 1.4) * p.s * Math.sin(Math.min(1, k) * Math.PI);
        if (s > 1) star(ctx, Math.round(p.x), Math.round(p.y), s, Math.min(1, fade * 1.2));
      } else if (p.k === 'heart') {
        drawHeart(ctx, p.x + Math.sin(p.ph) * 6, p.y, fade);
      }
    }
    ctx.globalAlpha = 1;
  }
  function drawBubbles(ctx) {
    for (const b of bubbles) {
      const x0 = b.x + Math.sin(b.ph + b.t * 1.3) * 10;
      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = 'rgba(190,230,255,.7)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(x0, b.y, b.r, 0, TAU); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.8)';
      ctx.fillRect(Math.round(x0 - b.r * 0.5), Math.round(b.y - b.r * 0.55), 3, 3);
    }
    ctx.globalAlpha = 1;
  }

  function draw() {
    for (const [c, cv] of [[bctx, back], [fctx, front]]) {
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, cv.width, cv.height);
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.imageSmoothingEnabled = false;
    }
    drawBubbles(bctx);
    if (bowl) {
      const mk = Math.round(murk * 10);
      if (mk !== murkKey) { murkKey = mk; bowl = paintBowl(bowl.w, mk / 10); }
      bctx.drawImage(bowl.back, bowlX, bowlY, bowl.w * S, bowl.h * S);
    }
    drawBird(bctx);
    drawFoam(bctx);
    if (bowl) {
      bctx.drawImage(bowl.water, bowlX, bowlY, bowl.w * S, bowl.h * S);
      drawSurface(bctx);
      bctx.drawImage(bowl.front, bowlX, bowlY, bowl.w * S, bowl.h * S);
    }
    drawFly(fctx);
    drawParts(fctx);
    if (phase === 'wash') drawBottle(fctx);
  }

  /* ---------- the loop ---------- */
  function step(dt) {
    clock += dt; phaseT += dt;
    if (!sheet) {
      waitT += dt;
      if (waitT > 6 && !fellBack) useSheet(null);
      return;
    }
    // bird animation
    const list = clip === 'idle' ? frames : sheet[clip];
    ft -= dt * 1000 * (clip === 'idle' ? 0.5 : 1);
    let guard = 0;
    while (ft <= 0 && guard++ < 8) {
      if (clip !== 'idle' && fi >= list.length - 1) {
        clip = 'idle'; fi = 0; ft = frames[0].d;
        break;
      }
      fi = (fi + 1) % list.length;
      ft += (list[fi]?.d) || 120;
    }
    // hops
    if (hopV || hopY > 0) {
      hopV -= 900 * dt; hopY = Math.max(0, hopY + hopV * dt);
      if (hopY <= 0 && hopV < 0) {
        hopV = 0; hopY = 0;
        for (let i = 0; i < 6; i++) drop(birdX + bw * S * rnd(0.2, 0.8), waterY(), rnd(-90, 90), rnd(-180, -90));
        ripple(bowl.cx + rnd(-2, 2), bowl.icy);
        if (phase === 'happy' && hops < 2) { hops++; later(() => { if (phase === 'happy') hop(230); }, 260); }
        else playSpecial();
      }
    }
    // the bottle follows the aim
    if (phase === 'wash') {
      if (keySpray) autoAim(dt);
      const want = bottle.side;
      const fits = s => { const t = bottleTarget(aim.x, aim.y, s); return s > 0 ? t.x + (BOTTLE_W - NOZZLE.x) * P < W - 4 : t.x - (BOTTLE_W - NOZZLE.x) * P > 4; };
      if (!fits(want) && fits(-want)) bottle.side = -want;
      const t = bottleTarget(aim.x, aim.y, bottle.side), k = 1 - Math.exp(-dt * 22);
      bottle.x += (t.x - bottle.x) * k; bottle.y += (t.y - bottle.y) * k;
      if (spraying || keySpray) {
        if (Math.random() < dt * 60) mist(many(2));
        clean(dt);
        idleT = 0;
        murk = clamp(level * 0.45 * (1 - Dsum / D0sum), 0, 0.45);
        if (progress >= DONE_AT) shine();
      } else {
        idleT += dt;
        // after a pause near the end: a twinkle shows where some mud is left
        if (progress > 0.7 && idleT > 1.2 && (hintT -= dt) <= 0) {
          hintT = 0.9;
          for (let tries = 0; tries < 40; tries++) {
            const i = Math.floor(Math.random() * D.length);
            if (D[i] > 0.5) { sparkle(birdX + ((i % bw) + 0.5) * S, birdY + (Math.floor(i / bw) + 0.5) * S, 0, 0.7); break; }
          }
        }
      }
      if (!touched && clock > 1.2) hint.classList.add('on');
      showProgress();
    } else if (phase === 'shine') {
      for (let i = 0; i < D.length; i++) if (D[i] > 0) D[i] = Math.max(0, D[i] - dt * 3);
      Dsum = Math.max(0, Dsum - dt * 3 * D0sum);
      overlayDirty = true;
      if (phaseT > (calm ? 0.2 : 0.55)) { Dsum = 0; D.fill(0); startShake(); }
    } else if (phase === 'shake') {
      shakeX = calm ? 0 : Math.round(Math.sin(phaseT * 46) * S * 1.4 * Math.max(0, 1 - phaseT / 0.6));
      if (phaseT > (calm ? 0.05 : 0.6)) { shakeX = 0; startHappy(); }
    } else if (phase === 'happy') {
      if (!calm && Math.random() < dt * 0.9) heart(birdX + bw * S * rnd(0.2, 0.8), birdY + bh * S * 0.2);
      if (Math.random() < dt * 1.6) sparkle(birdX + bw * S * rnd(0, 1), birdY + bh * S * rnd(0, 0.7), 0, rnd(0.5, 1));
    }
    // fly
    if (fly) {
      fly.t += dt;
      if (!fly.gone) {
        if (progress > 0.55) leaveFly();
        const cx = birdX + bw * S * 0.5, cy = birdY + bh * S * 0.12;
        fly.x = cx + Math.cos(fly.t * 2.3 + fly.a) * bw * S * 0.55 + Math.sin(fly.t * 7.1) * 6;
        fly.y = cy + Math.sin(fly.t * 3.1 + fly.a) * bh * S * 0.22 + Math.cos(fly.t * 9.3) * 4;
      } else {
        fly.x += fly.vx * dt; fly.y += fly.vy * dt; fly.alpha = Math.max(0, fly.alpha - dt * 0.8);
      }
    }
    // particles
    for (const p of parts) {
      p.t += dt;
      if (p.t < 0) continue;
      if (p.k === 'mist') { p.x += p.vx * dt; p.y += p.vy * dt; }
      else if (p.k === 'drop') {
        p.vy += 900 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
        if (bowl && p.vy > 0 && p.y >= waterY() && p.x > bowlX + S && p.x < bowlX + (bowl.w - 1) * S) {
          ripple((p.x - bowlX) / S, bowl.icy + rnd(-0.3, 0.6) * bowl.iry);
          p.t = p.life;
        } else if (p.y > H + 20) p.t = p.life;
      } else if (p.k === 'heart') { p.x += p.vx * dt; p.y += p.vy * dt; p.ph += dt * 3; }
    }
    parts = parts.filter(p => p.t < p.life);
    for (const r of ripples) r.t += dt;
    ripples = ripples.filter(r => r.t < r.life);
    for (const f of foam) f.t += dt;
    foam = foam.filter(f => f.t < f.life);
    if (!calm && Math.random() < dt * (phase === 'happy' ? 1.6 : 0.7)) bubble();
    for (const b of bubbles) { b.t += dt; b.y -= b.vy * dt; }
    bubbles = bubbles.filter(b => b.y > -40);
    if (Math.random() < dt * 0.6 && bowl) ripple(bowl.cx + rnd(-0.4, 0.4) * bowl.irx, bowl.icy + rnd(0, 0.5) * bowl.iry);
  }
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    try { step(dt); draw(); } catch (e) { console.error('[wash]', e); }
  }

  /* ---------- input ---------- */
  const onUi = t => !!(t && t.closest && t.closest('button, .wx-card'));
  function pointAt(e) { aim.x = e.clientX; aim.y = e.clientY; aim.has = true; }
  function onDown(e) {
    if (phase !== 'wash' || onUi(e.target) || (pointerId != null && e.pointerId !== pointerId)) return;
    e.preventDefault();
    pointerId = e.pointerId;
    try { root.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointer */ }
    pointAt(e);
    spraying = true; touched = true;
    hint.classList.remove('on');
    root.classList.toggle('is-mouse', e.pointerType === 'mouse');
  }
  function onMove(e) {
    if (phase !== 'wash') return;
    if (pointerId != null && e.pointerId !== pointerId) return;
    if (pointerId == null && e.pointerType !== 'mouse') return;
    if (e.pointerType === 'mouse') root.classList.add('is-mouse');
    if (pointerId == null && onUi(e.target)) return;
    pointAt(e);
  }
  function onUp(e) {
    if (e.pointerId !== pointerId) return;
    pointerId = null; spraying = false;
  }
  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
    const sprayKey = e.key === ' ' || e.key === 'Enter';
    if (!sprayKey || phase !== 'wash' || document.activeElement !== stage) return;
    e.preventDefault(); e.stopPropagation();
    if (e.type === 'keydown') { keySpray = true; touched = true; hint.classList.remove('on'); }
    else keySpray = false;
  }

  /* ---------- closing ---------- */
  function teardown() {
    cancelAnimationFrame(raf);
    for (const id of timers) clearTimeout(id);
    timers.clear();
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('keyup', onKey, true);
    window.removeEventListener('resize', layout);
    ro?.disconnect();
    root.remove();
    if (app) app.inert = wasInert;
    document.documentElement.style.overflow = prevOverflow;
    if (open === handle) open = null;
    try { prevFocus?.focus?.({ preventScroll: true }); } catch (e) { /* gone */ }
  }
  function close() {
    if (phase === 'closing') return;
    phase = 'closing';
    root.classList.add('wx-out');
    later(() => { teardown(); try { onClose?.(committed ? result : null); } catch (e) { console.error(e); } }, calm ? 10 : 200);
  }

  root.addEventListener('pointerdown', onDown);
  root.addEventListener('pointermove', onMove);
  root.addEventListener('pointerup', onUp);
  root.addEventListener('pointercancel', onUp);
  closeBtn.addEventListener('click', close);
  go.addEventListener('click', close);
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('keyup', onKey, true);
  window.addEventListener('resize', layout);
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => layout()) : null;
  ro?.observe(stage);
  layout();
  stage.focus({ preventScroll: true });
  raf = requestAnimationFrame(frame);

  const handle = {
    destroy: teardown,
    get phase() { return phase; },
    get progress() { return progress; },
    // debugging / tests: run the show forward without waiting for frames, and spray
    step(sec = 0.016, n = 1) { for (let i = 0; i < n; i++) { step(sec); draw(); } },
    spray(on, x0, y0) {
      if (x0 != null) { aim.x = x0; aim.y = y0; aim.has = true; }
      spraying = !!on; if (on) { touched = true; hint.classList.remove('on'); }
    },
    get bird() { return { x: birdX, y: birdY, w: bw * S, h: bh * S, waterY: waterY() }; },
  };
  open = handle;
  return handle;
}
