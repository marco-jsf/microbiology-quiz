// Trees and bushes as decor: the pixel art of one piece, from its catalog id
// (data.js, `plant`) and its look ({seed, w?, h?} as store.js keeps it per
// piece). Used by the 3D garden (scene3d/decor.js) and for the shop and storage
// icons (art.js). Each look is painted once per page.

import { decorById, START_PLANTS } from './data.js';
import { paintTree, paintPine, paintBush } from './scene3d/pixelart.js';

// id → how to paint it, and how much it sways in the wind (3D garden).
const ART = {
  oak: { sway: 0.09, paint: l => paintTree({ kind: 'oak', ...l }) },
  cherry: { sway: 0.09, paint: l => paintTree({ kind: 'blossom', ...l }) },
  pine: { sway: 0.05, paint: l => paintPine(l) },
  bush: { sway: 0.03, paint: l => paintBush({ kind: 'leaf', ...l }) },
  flowerbush: { sway: 0.03, paint: l => paintBush({ kind: 'flower', ...l }) },
  rosebush: { sway: 0.03, paint: l => paintBush({ kind: 'blossom', ...l }) },
};

// Only the look's own fields, and only valid ones (the painters' defaults fill in the rest).
function lookOf(look) {
  const out = { seed: Number.isFinite(look?.seed) ? Math.round(look.seed) : 1 };
  for (const k of ['w', 'h']) {
    const v = look?.[k];
    if (Number.isFinite(v) && v >= 16 && v <= 160) out[k] = Math.round(v);
  }
  return out;
}

const cache = new Map();
// { canvas, w, h, perches: [{x, y}] (sprite px, feet row), sway, tree } or null.
export function plantArt(id, look) {
  const a = ART[id];
  if (!a) return null;
  const l = lookOf(look);
  const key = `${id}|${l.seed}|${l.w ?? ''}|${l.h ?? ''}`;
  let art = cache.get(key);
  if (!art) {
    const p = a.paint(l);
    art = { canvas: p.canvas, w: p.canvas.width, h: p.canvas.height, perches: p.perches || [],
      sway: a.sway, tree: decorById(id)?.plant === 'tree' };
    cache.set(key, art);
  }
  return art;
}

// The look the shop and storage show for `id`: its first piece in START_PLANTS,
// else a fixed one.
export function iconLook(id) {
  const p = START_PLANTS.find(s => s.id === id);
  return p ? { seed: p.seed, w: p.w, h: p.h } : { seed: 7, w: 44 };
}
