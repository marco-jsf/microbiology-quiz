// Contact shadows: a small, static dark patch on the ground around the foot of
// an object — trees, bushes, the bird bath, the feeder, the nest — so it reads
// as standing on the ground, whatever the sun does (the real shadow moves with
// the time of day and is gone at night). Pixel art in the decor's own grid,
// sized to where the sprite touches the ground (a trunk gets a small patch, a
// bush a wide one), and like the birds' blobs (birds.js makeBlobs) a bit
// stronger at night.

import * as THREE from 'three';
import { Pix, bayer, smoothstep, clamp } from './util.js';
import { pixelTexture } from './sprites.js';

const strength = { value: 0.64 };          // shared by every contact shadow (setContactStrength)
const ROWS = 3;                             // bottom rows of a sprite that count as its foot
// Dithered steps from the rim to the core. The scene blends in linear light
// (HDR target, post.js), so these must be strong to show on screen: by day
// the core darkens the ground by about half, the rim by a fifth.
const ALPHA = [0, 110, 190, 245];

// Where a sprite touches the ground: the painted columns of its bottom rows
// (sprite px: width, and the centre from its left edge).
const feet = new WeakMap();
function footOf(canvas) {
  if (feet.has(canvas)) return feet.get(canvas);
  const w = canvas.width, h = canvas.height, rows = Math.min(ROWS, h);
  let x0 = w, x1 = -1;
  try {
    const d = canvas.getContext('2d').getImageData(0, h - rows, w, rows).data;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 0) { if (x < x0) x0 = x; if (x > x1) x1 = x; }
    }
  } catch (e) { /* unreadable: the whole width */ }
  if (x1 < x0) { x0 = 0; x1 = w - 1; }
  const f = { w: x1 - x0 + 1, cx: (x0 + x1 + 1) / 2 };
  feet.set(canvas, f);
  return f;
}

// A flat ellipse w×h px, darkest in the middle, its edge dithered.
function paintContact(w, h) {
  const pix = new Pix(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (x + 0.5 - w / 2) / (w / 2), dy = (y + 0.5 - h / 2) / (h / 2);
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d >= 1) continue;
    const lv = clamp(Math.round((1 - smoothstep(0.25, 1, d)) * 3 + (bayer(x, y) - 0.5)), 0, 3);
    if (lv) pix.set(x, y, [0, 0, 0], ALPHA[lv]);
  }
  return pix.canvas();
}

// One texture, geometry and material per size (they are shared, never disposed).
const kinds = new Map();
function kindFor(w, h, texel) {
  const key = `${w}x${h}x${texel}`;
  let k = kinds.get(key);
  if (k) return k;
  const geo = new THREE.PlaneGeometry(w * texel, h * texel).rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    uniforms: { tMap: { value: pixelTexture(paintContact(w, h)) }, uStrength: strength },
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    vertexShader: `varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    // pure black: any colour would come out lighter than the lawn at night
    fragmentShader: `uniform sampler2D tMap; uniform float uStrength; varying vec2 vUv;
      void main() { float a = texture2D(tMap, vUv).a * uStrength; if (a < 0.01) discard; gl_FragColor = vec4(0.0, 0.0, 0.0, a); }`,
  });
  k = { geo, mat };
  kinds.set(key, k);
  return k;
}

// The contact shadow for a sprite drawn `texel` world units per pixel and
// anchored at its bottom centre (makeProp). Add .mesh to the scene and move it
// with place(x, y, z) (the sprite's anchor): the patch is centred on the foot.
export function makeContactShadow(canvas, texel) {
  const f = footOf(canvas);
  const w = clamp(Math.round((f.w * 1.1 + 8) / 2) * 2, 14, 60), h = Math.max(6, Math.round(w * 0.4));
  const { geo, mat } = kindFor(w, h, texel);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 1;                      // over the ground, under the edit rings
  mesh.frustumCulled = false;
  const ox = (f.cx - canvas.width / 2) * texel;
  return {
    mesh,
    place(x, y, z) { mesh.position.set(x + ox, y + 0.005, z); },
  };
}

// day: 0 (night) … 1 (bright day), as the sky reports it. A little weaker at
// night: on the dark lawn the full strength looks like a hole.
export function setContactStrength(day) { strength.value = 0.5 + 0.14 * clamp(day, 0, 1); }
