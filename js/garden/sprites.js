// Bird sprite sheets: loading the Aseprite clips (cached, deduped by URL /
// clip), palette-swapped variants, and still pictures of a bird's idle frame.
// Shared by the 2D scene (scene2d.js), the shop / bird book (shop.js) and
// anyone who needs a bird picture (birdCanvas).

import { birdById } from './data.js';
import { variantFor } from './variants.js';
import { recolor } from './art.js';

/* ---------- asset loading (cached, deduped by URL / clip) ---------- */
const jsonCache = new Map();
const imgCache = new Map();
const clipCache = new Map();          // `${json}#${tag}` → Promise<clip>
const variantClipCache = new Map();   // `${json}#${tag}|${variant}` → Promise<clip>

// Memoise a promise; forget it again if it rejects so a later mount can retry.
function cached(map, key, make) {
  if (!map.has(key)) {
    const p = make();
    map.set(key, p);
    p.catch(() => { if (map.get(key) === p) map.delete(key); });
  }
  return map.get(key);
}
export function fetchJson(url) {
  return cached(jsonCache, url, () => fetch(encodeURI(url)).then(r => {
    if (!r.ok) throw new Error('JSON ' + r.status + ' ' + url);
    return r.json();
  }));
}
export function loadImage(url) {
  return cached(imgCache, url, () => new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error('IMG ' + url));
    img.src = encodeURI(url);
  }));
}
const pngFor = jsonUrl => jsonUrl.replace(/\.json$/i, '.png');

// Resolve a bird def into { action: {json, tag} } specs for both layouts —
// from the variant's own sheet when it has one (see variants.js).
export function clipSpecs(def, variant = null) {
  const out = {};
  const sheet = ownVariantSheet(def, variant) || def.sheet;
  if (def.tags) for (const [act, tag] of Object.entries(def.tags)) out[act] = { json: sheet, tag };
  else for (const [act, name] of Object.entries(def.files)) out[act] = { json: `${def.dir}/${def.prefix}-${name}.json`, tag: null };
  return out;
}
const clipKey = spec => `${spec.json}#${spec.tag || ''}`;
const ownVariantSheet = (def, variant) => (def.tags && variantFor(def.id, variant)?.sheet) || null;
// The variant (object) still to palette-swap onto clipSpecs(def, variant): none
// for no / an unknown variant or one with its own sheet.
export const mappedVariant = (def, variant) => {
  const v = variantFor(def.id, variant);
  return v && v.map && !ownVariantSheet(def, variant) ? v : null;
};

// Load one clip → { img, frames:[{x,y,w,h,d}], u }. Shared and cached — never mutate.
export function loadClip(spec) {
  return cached(clipCache, clipKey(spec), async () => {
    const [data, img] = await Promise.all([fetchJson(spec.json), loadImage(pngFor(spec.json))]);
    const fr = data.frames;
    let seq;
    if (Array.isArray(fr)) {              // multi-file: whole array is the clip
      seq = fr;
    } else {                              // single-file: slice by frameTag
      const vals = Object.values(fr);
      let from = 0, to = vals.length - 1;
      if (spec.tag) {
        const t = (data.meta.frameTags || []).find(x => x.name === spec.tag);
        if (t) { from = t.from; to = t.to; }
      }
      seq = vals.slice(from, to + 1);
    }
    const frames = seq.map(f => ({ x: f.frame.x, y: f.frame.y, w: f.frame.w, h: f.frame.h, d: f.duration || 120 }));
    if (!frames.length) throw new Error('empty clip ' + clipKey(spec));
    const u = clipContentBox(img, frames);   // ONE content box for the whole clip
    return { img, frames, u };
  });
}

// The same clip with its sheet palette-swapped to a rare colour variant (the
// variant object, see variants.js). A NEW clip object (frames/u shared
// read-only); recolor() caches per (image, variant), so every clip cut from one
// sheet shares a single recoloured canvas. Sheet paths are per species, so the
// variant id is enough to key the cache.
export function loadClipVariant(spec, variant) {
  if (!variant) return loadClip(spec);
  return cached(variantClipCache, clipKey(spec) + '|' + variant.id, () => loadClip(spec).then(c => {
    let img = c.img;
    try { img = recolor(c.img, variant) || c.img; } catch (e) { /* keep normal colours */ }
    return { img, frames: c.frames, u: c.u };
  }));
}

// These packs pad sprites inside large frames (e.g. a small bird in a 64×64
// cell). We scan alpha to find the UNION content box across all of a clip's
// frames, in frame-local coords. Cropping every frame to this same box (a) trims
// the dead padding so we can scale by the real bird and stand it on the ground,
// and (b) keeps frames registered to each other exactly as authored — so a
// flapping bird's body stays put while only its wings move (no per-frame bounce).
const alphaCache = new WeakMap();      // img → Uint8Array alpha (read once per sheet)
function alphaOf(img) {
  if (alphaCache.has(img)) return alphaCache.get(img);
  let alpha = null;
  try {
    const c = document.createElement('canvas');
    c.width = img.width; c.height = img.height;
    const cx = c.getContext('2d', { willReadFrequently: true });
    cx.drawImage(img, 0, 0);
    const d = cx.getImageData(0, 0, img.width, img.height).data;
    alpha = new Uint8Array(img.width * img.height);
    for (let i = 0, j = 3; i < alpha.length; i++, j += 4) alpha[i] = d[j];
    c.width = c.height = 0;            // release the backing store right away
  } catch (e) { alpha = null; }        // tainted canvas — skip trimming
  alphaCache.set(img, alpha);
  return alpha;
}
function clipContentBox(img, frames) {
  const full = { lx: 0, ty: 0, w: frames[0].w, h: frames[0].h };
  const alpha = alphaOf(img);
  if (!alpha) return full;
  const IW = img.width, IH = img.height;
  let uL = Infinity, uT = Infinity, uR = -Infinity, uB = -Infinity;
  for (const f of frames) {
    for (let y = f.y; y < Math.min(f.y + f.h, IH); y++) {
      for (let x = f.x; x < Math.min(f.x + f.w, IW); x++) {
        if (alpha[y * IW + x] > 8) {
          const lx = x - f.x, ty = y - f.y;        // frame-local
          if (lx < uL) uL = lx; if (lx + 1 > uR) uR = lx + 1;
          if (ty < uT) uT = ty; if (ty + 1 > uB) uB = ty + 1;
        }
      }
    }
  }
  if (uR < uL) return full;                         // every frame empty
  return { lx: uL, ty: uT, w: uR - uL, h: uB - uT };
}

// Load (cached) the idle clip of a bird so the shop / bird card can draw a still
// preview — recoloured when a rare `variant` id is given. Resolves to
// { img, frames, u } (don't mutate it; it's shared with the scene).
export function getIdleClip(def, variant = null) {
  if (!def) return Promise.reject(new Error('unknown bird'));
  const specs = clipSpecs(def, variant);
  const spec = specs.idle || Object.values(specs)[0];
  if (!spec) return Promise.reject(new Error('no clips for ' + def.id));
  return loadClipVariant(spec, mappedVariant(def, variant));
}


/* ---------- still pictures ---------- */
// Idle frame 0, standing on the bottom edge. Prefers the largest WHOLE
// device-pixel scale (crisp, even pixels) unless that would shrink the bird by
// more than a quarter; smooths only when it has to scale down.
// `fill` turns it into a flat silhouette of that colour.
export function drawClip(c, clip, dpr, { pad = 4, fill = null } = {}) {
  const f = clip.frames[0];
  const u = clip.u || { lx: 0, ty: 0, w: f.w, h: f.h };
  const cw = c.canvas.width, ch = c.canvas.height, pd = Math.round(pad * dpr);
  const fit = Math.min((cw - 2 * pd) / u.w, (ch - 2 * pd) / u.h);
  const whole = Math.floor(fit);
  const s = fit >= 1 && whole / fit >= 0.75 ? whole : fit;
  c.imageSmoothingEnabled = fit < 1;
  if (fit < 1) c.imageSmoothingQuality = 'high';
  const dw = Math.round(u.w * s), dh = Math.round(u.h * s);
  const dx = Math.round((cw - dw) / 2), dy = ch - pd - dh;
  c.drawImage(clip.img, f.x + u.lx, f.y + u.ty, u.w, u.h, dx, dy, dw, dh);
  if (fill) {
    c.globalCompositeOperation = 'source-in';
    c.fillStyle = fill;
    c.fillRect(0, 0, cw, ch);
    c.globalCompositeOperation = 'source-over';
  }
}
// A <canvas> showing the idle frame of a stored bird ({species, variant}),
// `size` CSS px square (or {w, h}), drawn at the device pixel ratio.
export async function birdCanvas(bird, { size = 64, pad = 4, fill = null } = {}) {
  const def = bird && birdById(bird.species);
  const clip = await getIdleClip(def, bird?.variant || null);
  const w = typeof size === 'number' ? size : size.w, h = typeof size === 'number' ? size : size.h;
  const dpr = globalThis.devicePixelRatio || 1;
  const c = document.createElement('canvas');
  c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
  c.style.width = w + 'px'; c.style.height = h + 'px';
  drawClip(c.getContext('2d'), clip, dpr, { pad, fill });
  return c;
}
