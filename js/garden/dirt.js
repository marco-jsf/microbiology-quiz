// Dirt on the garden birds: which birds get dirty when, and how the dirt looks.
//
// When: now and then, at random (data.js: DIRT_MEAN_HOURS, DIRT_GRACE_HOURS,
// DIRT_MAX_SHARE, DIRT_MAX). Time is cut into hours; whether a bird gets dirty
// in an hour, when, which one and how dirty comes from a random generator
// seeded with that hour, so working through the same hours again (the garden
// re-checks on every visit) gives the same result and nothing has to be
// written until a bird really gets dirty. The store (store.js rollDirt) keeps
// `dirtRollAt`, the time it last changed anything about dirt; hours before
// that are never looked at again.
//
// A dirty bird has `dirtyAt` (ms) after its `washedAt` (if any) and `dirt`
// (0..1, how much mud). How it looks: mud spots in the sprite's own pixel
// grid (the clip's content box, rows counted from the bottom), more the
// dirtier, thickest towards the feet, with a dithered dingy rim. The 3D garden
// draws the same pattern in its sprite shader (scene3d/sprites.js — keep both
// in step); the bird card's portrait and the washing show use this file.

import { DIRT_MEAN_HOURS, DIRT_GRACE_HOURS, DIRT_MAX_SHARE, DIRT_MAX, speciesInfo } from './data.js';

const HOUR = 3600000;
const LOOK_BACK = 14 * 24 * HOUR;          // never work through more than two weeks
const FIRST_LOOK = 12 * HOUR;              // a garden that never rolled starts 12 hours back
// mud tones (sRGB), dark and light; the shader has them in linear light
export const MUD_DARK = [78, 56, 35];       // #4E3823
export const MUD_LIGHT = [116, 87, 58];     // #74573A
const MUD_MIX = 0.85;                       // how much of the feathers' own colour the mud hides
// pattern: a pixel is mud where the noise beats T0 − T1·level, dingy in a RIM_BAND below that
const T0 = 0.96, T1 = 0.28, RIM_BAND = 0.07;
export const RIM = 0.4;

function strHash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function rng(seed) {                         // mulberry32
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- which birds are dirty ---------- */
export function isDirty(rec) {
  const d = rec?.dirtyAt;
  return Number.isFinite(d) && d > 0 && !(Number.isFinite(rec.washedAt) && rec.washedAt >= d) && rec.dirt > 0;
}
// 0 (clean) … 1 (as dirty as it gets).
export function dirtLevel(rec) { return isDirty(rec) ? Math.min(1, rec.dirt) : 0; }
// 0..1, where the spots sit: fixed per bird and per time it got dirty.
export function dirtSeed(rec) { return (strHash(`${rec?.uid ?? ''}:${rec?.dirtyAt ?? ''}`) % 10007) / 10007; }
// How many birds of a flock of n may be dirty at the same time.
export function dirtCap(n) { return n > 0 ? Math.min(DIRT_MAX, Math.max(1, Math.round(n * DIRT_MAX_SHARE))) : 0; }

// Work through the hours since `since` (null: never rolled) up to `now` and say
// which birds get dirty: [{uid, at, dirt}] in time order. Pure: `birds` (store
// records) is not changed.
export function dirtEvents(birds, since, now) {
  const from = Math.max(Number.isFinite(since) && since > 0 ? since : now - FIRST_LOOK, now - LOOK_BACK);
  if (!(now > from) || !birds.length) return [];
  const p = 1 - Math.exp(-1 / DIRT_MEAN_HOURS);
  const grace = DIRT_GRACE_HOURS * HOUR;
  const live = birds.map(b => ({ b, dirtyAt: isDirty(b) ? b.dirtyAt : 0 }));
  const out = [];
  for (let h = Math.floor(from / HOUR); h <= Math.floor(now / HOUR); h++) {
    const r = rng(strHash('dirt:' + h));
    if (r() >= p) continue;
    const t = Math.floor((h + r()) * HOUR);
    if (t <= from || t > now) continue;
    if (live.filter(x => x.dirtyAt && x.dirtyAt <= t).length >= dirtCap(live.length)) continue;
    const pool = live.filter(({ b, dirtyAt }) => !dirtyAt
      && !(Number.isFinite(b.at) && b.at + grace > t)
      && !(Number.isFinite(b.washedAt) && b.washedAt + grace > t));
    if (!pool.length) continue;
    const w = x => ((speciesInfo(x.b.species).likes || []).includes('pond') ? 1.6 : 1);
    let k = r() * pool.reduce((sum, x) => sum + w(x), 0), pick = pool[pool.length - 1];
    for (const x of pool) { k -= w(x); if (k < 0) { pick = x; break; } }
    const dirt = Math.round((0.3 + 0.7 * r()) * 100) / 100;
    pick.dirtyAt = t;
    out.push({ uid: pick.b.uid, at: t, dirt });
  }
  return out;
}

/* ---------- how it looks ---------- */
const fract = v => v - Math.floor(v);
const hash = (x, y) => fract(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453);
function vnoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy), b = hash(ix + 1, iy), c = hash(ix, iy + 1), d = hash(ix + 1, iy + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
// 4×4 ordered dither threshold in (0, 1).
const b2 = (x, y) => 2 * (x ^ y) + y;
export function bayer4(x, y) { return (4 * b2(x & 1, y & 1) + b2((x >> 1) & 1, (y >> 1) & 1) + 0.5) / 16; }

// Mud at sprite pixel (x, yb) of an h-rows box — yb counted from the BOTTOM
// row: 1 mud, RIM dingy, 0 clean.
export function mudAt(x, yb, h, level, seed) {
  if (!(level > 0)) return 0;
  const qx = x + seed * 61, qy = yb + seed * 37;
  const n = vnoise(qx / 3.2, qy / 3.2) * 0.65 + vnoise(qx / 1.6 + 17, qy / 1.6 + 17) * 0.35
    + (1 - (yb + 0.5) / h) * 0.22;
  const thr = T0 - T1 * level;
  return n > thr ? 1 : n > thr - RIM_BAND ? RIM : 0;
}
function mudTone(x, yb, seed) { return hash(x + seed * 61 + 3.1, yb + seed * 37 + 3.1) < 0.5 ? MUD_DARK : MUD_LIGHT; }

// Mud of a whole w×h box, rows from the TOP (canvas order): Float32Array.
export function dirtField(w, h, level, seed) {
  const f = new Float32Array(w * h);
  if (!(level > 0)) return f;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) f[y * w + x] = mudAt(x, h - 1 - y, h, level, seed);
  return f;
}

// Paint mud into RGBA pixels of a w×h sprite frame (in place): where the
// bird is (alpha) and field[i] beats the dither threshold.
export function mudInto(px, w, h, field, seed) {
  for (let y = 0; y < h; y++) {
    const yb = h - 1 - y;
    for (let x = 0; x < w; x++) {
      const i = y * w + x, v = field[i];
      if (!(v > 0) || px[i * 4 + 3] < 8 || v <= bayer4(x, yb)) continue;
      const m = mudTone(x, yb, seed), j = i * 4;
      px[j] = px[j] * (1 - MUD_MIX) + m[0] * MUD_MIX;
      px[j + 1] = px[j + 1] * (1 - MUD_MIX) + m[1] * MUD_MIX;
      px[j + 2] = px[j + 2] * (1 - MUD_MIX) + m[2] * MUD_MIX;
    }
  }
  return px;
}

// A canvas with the w×h frame at (sx, sy) of `img`, dirty at `level`; null if
// it can't be read (the caller then draws the clean frame).
export function dirtyCanvas(img, sx, sy, w, h, level, seed) {
  try {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, sx, sy, w, h, 0, 0, w, h);
    if (level > 0) {
      const d = g.getImageData(0, 0, w, h);
      mudInto(d.data, w, h, dirtField(w, h, level, seed), seed);
      g.putImageData(d, 0, 0);
    }
    return c;
  } catch (e) { return null; }
}
