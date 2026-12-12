// String lights in the 2.5D garden: the strands hung between light poles (the
// poles themselves are decor, see decor.js). A strand is a thin dark wire in a
// sagging curve (../lights.js) with little glass bulbs hanging from it. By day
// the bulbs are plain glass; at dusk (the sky's lantern factor) they light up
// one after another along the wire, then glow warmly, twinkle a little and
// throw soft light on the ground below. Small birds perch on the wire.
//
// The store owns the strands; scene.js calls sync() with them and a function
// that gives a pole's position, and refresh() while a pole is dragged: a
// strand that would get too long (or too short) turns red and comes down when
// the pole is let go (the store drops it).

import * as THREE from 'three';
import { DECOR_TEXEL, VSTRETCH, PITCH } from './config.js';
import { SPRITE_DATA } from '../art.js';
import { strandPoint, sagOf, bulbSpots, STRAND_MIN, STRAND_MAX, POLE_HOOK } from '../lights.js';
import { makeQuad, pixelTexture } from './sprites.js';
import { paintGlow } from './pixelart.js';
import { clamp, smoothstep } from './util.js';

const POLE = SPRITE_DATA.lightpole;
const POLE_ROWS = POLE.frames[0].length - (POLE.ground || 0);    // rows above the ground (the 3D sprite)
const POLE_W = POLE.frames[0][0].length;
// From the pole's foot to its hook (the sprite stands upright, stretched like every prop).
const HOOK_DX = (POLE_HOOK[0] - POLE_W / 2) * DECOR_TEXEL;
const HOOK_DY = (POLE_ROWS - POLE_HOOK[1]) * DECOR_TEXEL * VSTRETCH;

const WIRE_W = DECOR_TEXEL;          // about one sprite pixel wide on screen
const PERCH_MIN = 2.4;                     // strands at least this long carry two perches
const VIEW = new THREE.Vector3(0, -Math.sin(PITCH), -Math.cos(PITCH));    // the camera never turns
const FACING = new THREE.Quaternion().setFromEuler(new THREE.Euler(-PITCH, 0, 0));
const UP_N = new THREE.Vector3(0, 0.78, 0.62).normalize();             // lit like the sprites
// Wire colours (linear): a warm dark brown; gold while selected, red while it is about to come down.
const TINT = { idle: [0.25, 0.18, 0.13], hover: [0.5, 0.38, 0.26], sel: [1.6, 1.1, 0.24], bad: [1.5, 0.16, 0.1] };

// A bulb: dark socket on the wire, glass below (light from the top-left).
function bulbCanvas(lit) {
  const rows = ['.s.', 'Hgd', 'ggd', '.d.'];
  const pal = lit ? { H: '#ffffff', g: '#f4f4f4', d: '#c8c8c8' } : { s: '#4a4440', H: '#fbf3dc', g: '#e2d4b0', d: '#b9a782' };
  const c = document.createElement('canvas');
  c.width = 3; c.height = 4;
  const g = c.getContext('2d');
  rows.forEach((r, y) => [...r].forEach((ch, x) => { if (pal[ch]) { g.fillStyle = pal[ch]; g.fillRect(x, y, 1, 1); } }));
  return c;
}

// Small stable hash of a string → 0..1 (each strand twinkles in its own way).
function hash01(s, k = 0) {
  let h = 2166136261 ^ k;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 100000) / 100000;
}

export function createLights(scene) {
  const strands = new Map();                 // uid → strand view
  let selected = null, hovered = null, dragging = null;
  let bulbs = [];                            // every bulb of every strand, in strand order

  /* ---------- wire: one ribbon mesh for all strands ---------- */
  const wireMat = new THREE.MeshLambertMaterial({ color: '#ffffff', vertexColors: true, side: THREE.DoubleSide });
  const wire = new THREE.Mesh(new THREE.BufferGeometry(), wireMat);
  wire.frustumCulled = false;
  wire.renderOrder = 1;
  scene.add(wire);

  /* ---------- bulbs, their light, halos and pools of light (instanced) ---------- */
  const BW = 3 * DECOR_TEXEL, BH = 4 * DECOR_TEXEL * VSTRETCH;
  const bulbGeo = makeQuad(BW, BH).translate(0, -BH + DECOR_TEXEL * 0.4, 0);
  const glassMat = new THREE.MeshLambertMaterial({ map: pixelTexture(bulbCanvas(false)), alphaTest: 0.5 });
  const litMat = new THREE.MeshBasicMaterial({ map: pixelTexture(bulbCanvas(true)), transparent: true, depthWrite: false,
    blending: THREE.AdditiveBlending });
  const glowTex = new THREE.CanvasTexture(paintGlow());
  const haloMat = new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const poolMat = haloMat.clone();
  const haloGeo = new THREE.PlaneGeometry(0.8, 0.8);
  const poolGeo = new THREE.PlaneGeometry(2.3, 2.3).rotateX(-Math.PI / 2);
  let cap = 0, glass = null, lit = null, halo = null, pool = null;

  function makeInst(geo, mat, n, order) {
    const m = new THREE.InstancedMesh(geo, mat, n);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    m.renderOrder = order;
    m.count = 0;
    scene.add(m);
    return m;
  }
  function ensureCap(n) {
    if (n <= cap) return;
    for (const m of [glass, lit, halo, pool]) if (m) { scene.remove(m); m.dispose(); }
    cap = Math.max(64, 2 ** Math.ceil(Math.log2(n)));
    glass = makeInst(bulbGeo, glassMat, cap, 2);
    lit = makeInst(bulbGeo, litMat, cap, 5);
    halo = makeInst(haloGeo, haloMat, cap, 5);
    pool = makeInst(poolGeo, poolMat, cap, 3);
    for (const m of [lit, halo, pool]) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage);
  }

  /* ---------- layout ---------- */
  // A pole's hook, from its foot (decor position {x, y, z}).
  const hookOf = p => (p ? { x: p.x + HOOK_DX, y: p.y + HOOK_DY, z: p.z + 0.03 } : null);

  function layout(s, p0, p1) {
    const len = Math.hypot(p1.x - p0.x, p1.z - p0.z);
    const same = s.p0 && s.p0.x === p0.x && s.p0.y === p0.y && s.p0.z === p0.z && s.p1.x === p1.x && s.p1.y === p1.y && s.p1.z === p1.z;
    s.bad = !(len >= STRAND_MIN && len <= STRAND_MAX);
    if (same) return false;
    s.p0 = p0; s.p1 = p1; s.len = len;
    const sag = sagOf(Math.min(len, STRAND_MAX));
    const n = clamp(Math.ceil(len * 5), 10, 60);
    s.pts = Array.from({ length: n + 1 }, (_, i) => strandPoint(p0, p1, i / n, sag));
    const spots = bulbSpots(len);
    const off = hash01(s.uid, 3) * 0.08;
    s.bulbs = spots.map((t, i) => {
      const p = strandPoint(p0, p1, t, sag);
      const j = hash01(s.uid, 10 + i);
      return {
        x: p.x, y: p.y, z: p.z + 0.01,
        // switches on as the lantern factor passes t0: one after another from pole a to pole b
        t0: 0.1 + off + 0.72 * (spots.length > 1 ? i / (spots.length - 1) : 0.5),
        phase: j * Math.PI * 2, speed: 0.8 + hash01(s.uid, 40 + i) * 0.9,
        // amber, a little different per bulb (the night grade cools and desaturates, so it is strong)
        warm: [1, 0.56 + (j - 0.5) * 0.1, 0.17 + (hash01(s.uid, 70 + i) - 0.5) * 0.1],
      };
    });
    // perches: kept as the same objects while the strand doesn't move (birds hold on to them)
    s.perches = len >= PERCH_MIN ? [0.3, 0.7].map(t => {
      const p = strandPoint(p0, p1, t, sag);
      return { x: p.x, y: p.y, z: p.z, kind: 'strand', owner: s.uid, taken: null };
    }) : [];
    return true;
  }

  function rebuild() {
    // wire ribbon
    const pos = [], nor = [], col = [], idx = [];
    const t = new THREE.Vector3(), o = new THREE.Vector3();
    for (const s of strands.values()) {
      const tint = s.bad ? TINT.bad : s.uid === selected ? TINT.sel : s.uid === hovered ? TINT.hover : TINT.idle;
      const base = pos.length / 3, n = s.pts.length;
      for (let i = 0; i < n; i++) {
        const a = s.pts[Math.max(0, i - 1)], b = s.pts[Math.min(n - 1, i + 1)];
        t.set(b.x - a.x, b.y - a.y, b.z - a.z).normalize();
        o.crossVectors(t, VIEW);
        if (o.lengthSq() < 1e-6) o.set(1, 0, 0);
        o.normalize().multiplyScalar(WIRE_W / 2);
        const p = s.pts[i];
        pos.push(p.x - o.x, p.y - o.y, p.z - o.z, p.x + o.x, p.y + o.y, p.z + o.z);
        for (let k = 0; k < 2; k++) { nor.push(UP_N.x, UP_N.y, UP_N.z); col.push(...tint); }
        if (i < n - 1) { const v = base + i * 2; idx.push(v, v + 1, v + 3, v, v + 3, v + 2); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    wire.geometry.dispose();
    wire.geometry = g;
    // bulbs (a red strand shows none: it is about to come down)
    bulbs = [];
    for (const s of strands.values()) if (!s.bad) bulbs.push(...s.bulbs);
    ensureCap(Math.max(1, bulbs.length));             // (the meshes exist from the first sync on)
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
    bulbs.forEach((b, i) => {
      m.compose(v.set(b.x, b.y, b.z), q.identity(), one);
      glass.setMatrixAt(i, m); lit.setMatrixAt(i, m);
      m.compose(v.set(b.x, b.y - BH * 0.45, b.z + 0.02), FACING, one);
      halo.setMatrixAt(i, m);
    });
    // pools of light on the ground: under every second bulb (set in update, they need the ground height)
    for (const mesh of [glass, lit, halo, pool]) { mesh.count = bulbs.length; mesh.instanceMatrix.needsUpdate = true; }
    poolDirty = true;
  }
  let poolDirty = false, heightAt = null;
  function placePools() {
    if (!heightAt) return;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
    let n = 0;
    for (let i = 0; i < bulbs.length; i += 2) {
      const b = bulbs[i];
      m.compose(v.set(b.x, heightAt(b.x, b.z) + 0.04, b.z), q, one);
      pool.setMatrixAt(n++, m);
    }
    pool.count = n;
    pool.instanceMatrix.needsUpdate = true;
    poolDirty = false;
  }

  function sync(list, posOf) {
    const seen = new Set();
    let changed = false;
    for (const it of list) {
      const p0 = hookOf(posOf(it.a)), p1 = hookOf(posOf(it.b));
      if (!p0 || !p1) continue;
      seen.add(it.uid);
      let s = strands.get(it.uid);
      if (!s) { s = { uid: it.uid, a: it.a, b: it.b }; strands.set(it.uid, s); changed = true; }
      if (layout(s, p0, p1)) changed = true;
    }
    for (const uid of [...strands.keys()]) if (!seen.has(uid)) { strands.delete(uid); changed = true; }
    if (selected && !strands.has(selected)) selected = null;
    rebuild();
    return changed;
  }

  return {
    // list: the store's strands [{uid, a, b}]; posOf(poleUid) → the pole's foot {x, y, z} or null.
    // Returns true if a strand came, went or moved (the birds' perches change).
    sync,
    // A pole is being dragged: re-lay its strands (they may turn red).
    refresh(poleUid, posOf) {
      let any = false;
      for (const s of strands.values()) {
        if (s.a !== poleUid && s.b !== poleUid) continue;
        const p0 = hookOf(posOf(s.a)), p1 = hookOf(posOf(s.b));
        if (p0 && p1) { layout(s, p0, p1); any = true; }
      }
      if (any) rebuild();
    },
    // While a pole is dragged its strands offer no perches (their birds fly off).
    setDragging(poleUid) { dragging = poleUid; },
    perches() {
      const out = [];
      for (const s of strands.values()) {
        if (s.bad || (dragging && (s.a === dragging || s.b === dragging))) continue;
        out.push(...s.perches);
      }
      return out;
    },
    select(uid) { if (selected === uid) return; selected = strands.has(uid) ? uid : null; rebuild(); },
    hover(uid) { if (hovered === uid) return; hovered = uid; rebuild(); },
    has: uid => strands.has(uid),
    // n points evenly along strand `uid` (sparkles when a strand is hung).
    sample(uid, n) {
      const s = strands.get(uid);
      if (!s) return [];
      return Array.from({ length: n }, (_, i) => strandPoint(s.p0, s.p1, (i + 0.5) / n, sagOf(Math.min(s.len, STRAND_MAX))));
    },
    // The strand nearest to screen point (sx, sy) within `pad` px, or null.
    pick(sx, sy, camera, W, H, pad = 11) {
      let best = null, bestD = pad;
      const v = new THREE.Vector3();
      const scr = p => { v.set(p.x, p.y, p.z).project(camera); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H]; };
      for (const s of strands.values()) {
        let prev = scr(s.pts[0]);
        for (let i = 1; i < s.pts.length; i++) {
          const cur = scr(s.pts[i]);
          const dx = cur[0] - prev[0], dy = cur[1] - prev[1], l2 = dx * dx + dy * dy || 1;
          const k = clamp(((sx - prev[0]) * dx + (sy - prev[1]) * dy) / l2, 0, 1);
          const d = Math.hypot(sx - prev[0] - k * dx, sy - prev[1] - k * dy);
          if (d < bestD) { bestD = d; best = s.uid; }
          prev = cur;
        }
      }
      return best;
    },
    update(dt, time, st, world) {
      if (!bulbs.length) return;
      if (world && heightAt !== world.heightAt) { heightAt = world.heightAt; poolDirty = true; }
      if (poolDirty) placePools();
      const L = st.lantern;
      const on = L > 0.001;
      lit.visible = halo.visible = pool.visible = on;
      if (!on) return;
      const lc = lit.instanceColor.array, hc = halo.instanceColor.array, pc = pool.instanceColor.array;
      for (let i = 0; i < bulbs.length; i++) {
        const b = bulbs[i];
        const k = smoothstep(b.t0 - 0.07, b.t0 + 0.07, L)
          * (0.9 + 0.07 * Math.sin(time * b.speed + b.phase) + 0.03 * Math.sin(time * 2.7 * b.speed + b.phase * 1.7));
        const [r, g, bl] = b.warm, j = i * 3;
        lc[j] = 0.9 * r * k; lc[j + 1] = 0.9 * g * k; lc[j + 2] = 0.9 * bl * k;
        hc[j] = 0.55 * r * k; hc[j + 1] = 0.55 * g * k; hc[j + 2] = 0.55 * bl * k;
        if (i % 2 === 0) { const pj = (i / 2) * 3; pc[pj] = 0.12 * r * k; pc[pj + 1] = 0.12 * g * k; pc[pj + 2] = 0.12 * bl * k; }
      }
      lit.instanceColor.needsUpdate = halo.instanceColor.needsUpdate = pool.instanceColor.needsUpdate = true;
    },
    clear() { strands.clear(); selected = hovered = dragging = null; rebuild(); },
  };
}
