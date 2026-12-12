// String lights (Lichterketten) hung between light poles (Lichtermasten): the
// rules for which poles a strand may join and the curve it hangs in. Pure
// functions, no DOM and no three.js, shared by the store (store.js), the 3D
// garden (scene3d/lights.js) and the tests.
//
// A pole is placeable decor like the lantern (bought in the shop, put down in
// the garden or kept in storage). A strand belongs to no shop item: it joins
// two placed poles, comes up by itself when a pole is put down next to a pole
// with a free hook, and the player can hang or take down strands in the
// garden's edit mode. Positions are world units on the ground plane ({x, z}).

export const POLE_ID = 'lightpole';
export const isPole = id => id === POLE_ID;

export const HOOKS = 3;          // strands one pole can hold
// A pole that is put down links up by itself with the nearest pole that holds
// fewer strands than this — the end of a chain, so poles placed one after the
// other make one long chain (as long as no strand is taken down by hand).
export const AUTO_HOOKS = 2;
export const STRAND_MIN = 1.2;   // shortest strand (poles closer than this stay apart)
export const STRAND_MAX = 8.5;   // longest strand
export const BULB_GAP = 0.42;    // distance between two bulbs along a strand
// Where strands are tied to the pole: the iron band on its sprite (art.js
// SPRITE_DATA.lightpole), as [x, y] in sprite pixels from the top-left.
export const POLE_HOOK = [5, 6.5];

export function distance(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }
const joins = (s, a, b) => (s.a === a && s.b === b) || (s.a === b && s.b === a);
export const strandsOf = (strands, uid) => strands.filter(s => s.a === uid || s.b === uid);

// Why poles `a` and `b` (uids) cannot be joined by a new strand; null if they
// can. poles: [{uid, pos: {x, z} | null}], strands: [{a, b}].
//   'same'    — both ends are the same pole
//   'missing' — one of them is not a pole of the garden
//   'stored'  — one of them is in storage
//   'linked'  — a strand joins them already
//   'near'    — closer than STRAND_MIN
//   'far'     — farther than STRAND_MAX
//   'full'    — one of them holds HOOKS strands
export function linkProblem(poles, strands, a, b) {
  if (a === b) return 'same';
  const pa = poles.find(p => p.uid === a), pb = poles.find(p => p.uid === b);
  if (!pa || !pb) return 'missing';
  if (!pa.pos || !pb.pos) return 'stored';
  if (strands.some(s => joins(s, a, b))) return 'linked';
  const d = distance(pa.pos, pb.pos);
  if (d < STRAND_MIN) return 'near';
  if (d > STRAND_MAX) return 'far';
  if (strandsOf(strands, a).length >= HOOKS || strandsOf(strands, b).length >= HOOKS) return 'full';
  return null;
}

// The pole a freshly placed pole `uid` should link up with by itself: the
// nearest one it may join that holds fewer than AUTO_HOOKS strands, or null.
export function autoPartner(poles, strands, uid) {
  const me = poles.find(p => p.uid === uid);
  if (!me || !me.pos) return null;
  let best = null, bestD = Infinity;
  for (const p of poles) {
    if (p.uid === uid || !p.pos) continue;
    if (strandsOf(strands, p.uid).length >= AUTO_HOOKS) continue;
    if (linkProblem(poles, strands, uid, p.uid)) continue;
    const d = distance(me.pos, p.pos);
    if (d < bestD) { bestD = d; best = p.uid; }
  }
  return best;
}

// The strands that cannot stay as they are: an end that is gone or in storage,
// both ends on one pole, a second strand between the same two poles, or poles
// that now stand too close together or too far apart. Hooks are not checked
// (a pole never gets more strands than HOOKS through linkProblem).
export function brokenStrands(poles, strands) {
  const out = [], seen = [];
  for (const s of strands) {
    const pa = poles.find(p => p.uid === s.a), pb = poles.find(p => p.uid === s.b);
    const d = pa?.pos && pb?.pos ? distance(pa.pos, pb.pos) : NaN;
    if (s.a === s.b || !(d >= STRAND_MIN && d <= STRAND_MAX) || seen.some(o => joins(o, s.a, s.b))) out.push(s);
    else seen.push(s);
  }
  return out;
}

/* ---------- the curve ----------
 * A strand hangs between the hooks of its two poles (3D points {x, y, z}, y
 * up) in a parabola, close enough to a real chain's curve at this sag. Longer
 * strands sag more. */
export function sagOf(len) { return 0.14 + 0.085 * len; }
export function strandPoint(p0, p1, t, sag = sagOf(Math.hypot(p1.x - p0.x, p1.z - p0.z))) {
  return {
    x: p0.x + (p1.x - p0.x) * t,
    y: p0.y + (p1.y - p0.y) * t - 4 * sag * t * (1 - t),
    z: p0.z + (p1.z - p0.z) * t,
  };
}
// Where the bulbs hang along a strand of ground length `len`: positions t
// (0..1), evenly spaced about BULB_GAP apart, none right at the hooks.
export function bulbSpots(len) {
  const n = Math.max(1, Math.round(len / BULB_GAP) - 1);
  return Array.from({ length: n }, (_, i) => (i + 1) / (n + 1));
}
