// Bird catalog for the garden minigame.
//
// Two asset layouts ship in /assets/birds:
//   • single-file  — one PNG+JSON holds every animation; clips are sliced out
//                    of `meta.frameTags` by tag name. Declared via `sheet`+`tags`.
//   • multi-file   — one PNG+JSON *per* animation; the clip is the whole frame
//                    array. Declared via `dir`+`prefix`+`files`.
//
// `tags`/`files` map a LOGICAL action (idle/walk/jump/eat/fly) to the asset's
// own name for it. Birds simply omit actions they don't have — a kiwi has no
// `fly`, so it never takes off. The PNG path is always derived from the JSON
// path (.json → .png); `meta.image` in these packs is unreliable.

// `size`   — relative on-screen scale multiplier (frame dimensions don't encode
//            real-world size, so we set it by hand). 1.0 ≈ a crow.
// `rarity` — 'normal' | 'rare' | 'epic'; drives the shop tile colour.
// `cost`   — the bird's value in gold coins: its shop price (birds are not
//            sold in the shop for now, they only hatch) and the basis of the
//            coins the player gets for selling one (SELL_SHARE).
export const BIRDS = [
  // ---- single-file (frames object + frameTags) ----
  { id: 'pigeon', name: 'Pigeon', size: 0.8, rarity: 'normal', cost: 20, sheet: 'assets/birds/pigeon/Pigeon.json',
    tags: { idle: 'Idle', walk: 'Walk', jump: 'Jump', eat: 'Eat', fly: 'Fly' } },
  { id: 'sparrow', name: 'Sparrow', size: 0.7, rarity: 'normal', cost: 20, sheet: 'assets/birds/sparrow/Sparrow.json',
    tags: { idle: 'Idle', walk: 'Walk1', jump: 'Jump', eat: 'Peck/Eat', fly: 'Fly' } },
  { id: 'crow', name: 'Crow', size: 0.7, rarity: 'normal', cost: 35, sheet: 'assets/birds/crow/Crow.json',
    tags: { idle: 'idle', walk: 'walk', jump: 'Jump', eat: 'eat', fly: 'Fly' } },
  { id: 'dove', name: 'Collared Dove', size: 0.7, rarity: 'normal', cost: 35, sheet: 'assets/birds/collared_dove/Collared Dove.json',
    tags: { idle: 'Idle', walk: 'walk', jump: 'Jump', eat: 'Eat', fly: 'Fly' } },
  { id: 'peacock', name: 'Peacock', size: 1.5, rarity: 'epic', cost: 600, sheet: 'assets/birds/peacock/Peacock.json',
    tags: { idle: 'Idle', walk: 'Walk', jump: 'Jump', eat: 'Eat', fly: 'Fly' } },
  // Not from a pack: drawn on top of the Collared Dove's animation by tools/make_cockatiel.py
  // (which also draws its Lutino variant sheet, see variants.js).
  { id: 'cockatiel', name: 'Cockatiel', size: 0.79, rarity: 'rare', cost: 120, sheet: 'assets/birds/cockatiel/Cockatiel.json',
    tags: { idle: 'Idle', walk: 'Walk', jump: 'Jump', eat: 'Eat', fly: 'Fly' } },
  // Drawn the same way with tools/dove_rig.py: tools/make_budgie.py, make_caique.py,
  // make_cockatoo.py (they also draw any variant sheet a palette swap can't do).
  { id: 'budgie', name: 'Budgerigar', size: 0.64, rarity: 'normal', cost: 25, sheet: 'assets/birds/budgie/Budgie.json',
    tags: { idle: 'Idle', walk: 'Walk', jump: 'Jump', eat: 'Eat', fly: 'Fly' } },
  { id: 'caique', name: 'Caique', size: 0.68, rarity: 'rare', cost: 160, sheet: 'assets/birds/caique/Caique.json',
    tags: { idle: 'Idle', walk: 'Walk', jump: 'Jump', eat: 'Eat', fly: 'Fly' } },
  { id: 'cockatoo', name: 'Cockatoo', size: 0.94, rarity: 'epic', cost: 450, sheet: 'assets/birds/cockatoo/Cockatoo.json',
    tags: { idle: 'Idle', walk: 'Walk', jump: 'Jump', eat: 'Eat', fly: 'Fly' } },

  // ---- multi-file (one frame-array JSON per animation) ----
  { id: 'flamingo', name: 'Flamingo', size: 1.5, rarity: 'rare', cost: 120, dir: 'assets/birds/flamingo', prefix: 'Flamingo',
    files: { idle: 'Idle', walk: 'Walk', jump: 'Jump', eat: 'Eat', fly: 'Fly' } },
  { id: 'kiwi', name: 'Kiwi', size: 0.85, rarity: 'rare', cost: 100, dir: 'assets/birds/kiwi', prefix: 'Kiwi',
    files: { idle: 'Idle', walk: 'Walk', jump: 'Jump', eat: 'Peck' } }, // flightless
  { id: 'shoebill', name: 'Shoebill', size: 1.5, rarity: 'rare', cost: 300, dir: 'assets/birds/shoebill', prefix: 'Shoebill',
    files: { idle: 'Idle', walk: 'Walk', eat: 'Eat' } },                // stays grounded
  { id: 'toucan', name: 'Toucan', size: 0.8, rarity: 'rare', cost: 140, dir: 'assets/birds/toucan', prefix: 'Toucan',
    files: { idle: 'Idle', walk: 'Walk/Bounce', jump: 'Jump', eat: 'Peck', fly: 'Fly' } },
  { id: 'macaw', name: 'Blue Macaw', size: 0.8, rarity: 'epic', cost: 500, dir: 'assets/birds/blue_macaw', prefix: 'Blue Macaw',
    files: { idle: 'Idle', walk: 'Walk1', jump: 'Jump', eat: 'Peck', fly: 'Fly' } },
];

// The free starter bird every player begins with (so the garden isn't empty).
export const STARTER = 'pigeon';

export function birdById(id) { return BIRDS.find(b => b.id === id); }

export const RARITY_LABEL = { normal: 'Normal', rare: 'Selten', epic: 'Episch' };

// Short profile for the bird inspector card. `de` is the German species name
// (the shop keeps the asset-pack names in `BIRDS[].name`). `likes` names decor
// objects this species is especially drawn to in the scene.
export const SPECIES_INFO = {
  pigeon: { de: 'Stadttaube', latin: 'Columba livia f. domestica',
    fact: 'Stammt von der Felsentaube ab. Brieftauben finden über Hunderte Kilometer nach Hause – mit Sonnenstand und Magnetsinn.' },
  sparrow: { de: 'Haussperling', latin: 'Passer domesticus',
    fact: 'Lebt seit Jahrtausenden in der Nähe des Menschen und nimmt gern ein Staubbad, um das Gefieder zu pflegen.' },
  crow: { de: 'Krähe', latin: 'Corvus',
    fact: 'Krähen erkennen einzelne Menschengesichter wieder und merken sich jahrelang, wer freundlich zu ihnen war.' },
  dove: { de: 'Türkentaube', latin: 'Streptopelia decaocto',
    fact: 'Kam erst im 20. Jahrhundert aus Südosteuropa zu uns – ihr dreisilbiges „gu-guuu-gu“ hört man heute in fast jedem Ort.' },
  peacock: { de: 'Pfau', latin: 'Pavo cristatus',
    fact: 'Die prächtige Schleppe ist gar nicht der Schwanz, sondern bis zu 200 verlängerte Oberschwanzdeckfedern.' },
  flamingo: { de: 'Flamingo', latin: 'Phoenicopterus', likes: ['pond'],
    fact: 'Rosa wird er erst durch Carotinoide aus seiner Nahrung – Algen und kleine Krebse, die er kopfüber aus dem Wasser filtert.' },
  kiwi: { de: 'Kiwi', latin: 'Apteryx',
    fact: 'Der einzige Vogel mit Nasenlöchern an der Schnabelspitze – er erschnüffelt Würmer im Boden.' },
  shoebill: { de: 'Schuhschnabel', latin: 'Balaeniceps rex', likes: ['pond'],
    fact: 'Steht oft minutenlang regungslos im Sumpf und begrüßt Artgenossen mit lautem Schnabelklappern.' },
  toucan: { de: 'Tukan', latin: 'Ramphastos',
    fact: 'Der riesige Schnabel ist innen wabenartig hohl und federleicht – und hilft beim Abgeben von Körperwärme.' },
  macaw: { de: 'Blauer Ara', latin: 'Anodorhynchus',
    fact: 'Knackt mit seinem kräftigen Schnabel sogar steinharte Palmnüsse. Große Aras können über 50 Jahre alt werden.' },
  cockatiel: { de: 'Nymphensittich', latin: 'Nymphicus hollandicus',
    fact: 'Der kleinste Kakadu stammt aus Australien. Seine Federhaube zeigt die Stimmung: aufgestellt heißt neugierig, angelegt eher ängstlich.' },
  budgie: { de: 'Wellensittich', latin: 'Melopsittacus undulatus', likes: ['feeder'],
    fact: 'Benannt ist er nach der Wellenzeichnung auf Kopf und Flügeln. In Australien zieht er in Schwärmen dem Regen nach – manchmal zu Zehntausenden.' },
  // Genus card (Weißbauchpapageien): the normal colours are the white-bellied
  // caique; its rare variants include the black-headed caique (variants.js).
  caique: { de: 'Weißbauchpapagei', latin: 'Pionites', likes: ['birdbath'],
    fact: 'Weißbauchpapageien gelten als Clowns: Als Heimvögel hüpfen sie lieber, als zu fliegen, spielen auf dem Rücken liegend und baden für ihr Leben gern.' },
  // Genus card: drawn as a Gelbhaubenkakadu; the rare variants are relatives.
  cockatoo: { de: 'Kakadu', latin: 'Cacatua', likes: ['feeder'],
    fact: 'Gelbhaubenkakadus in Sydney öffnen Mülltonnen mit Schnabel und Fuß. Den Trick schauen sie sich voneinander ab – so wandert er von Vorort zu Vorort.' },
};
export function speciesInfo(id) { return SPECIES_INFO[id] || { de: birdById(id)?.name || id, latin: '', fact: '' }; }

/* ---------- Eggs ----------
 * Bought in the shop, then sit in the garden nest. Every graded quiz answer
 * adds its score (0..1) as "warmth" to every egg in the nest; at `need` the
 * egg is ready and hatches when tapped in the garden. The species is drawn
 * from BIRDS of the same rarity, a species the player hasn't discovered yet
 * NEW_SPECIES_WEIGHT times as likely as one they have; eggs are the ONLY way
 * to discover a species (the shop sells only discovered ones). `variantChance`
 * is the chance of a rare colour variant (one of the species' three in
 * variants.js; variants can ONLY come from eggs). */
export const NEW_SPECIES_WEIGHT = 3;
// Selling a bird pays this share of its species' `cost` (× SELL_VARIANT_FACTOR
// for a bird in a rare colour variant), rounded.
export const SELL_SHARE = 0.25;
export const SELL_VARIANT_FACTOR = 2;
export const EGG_TIERS = [
  { id: 'normal', name: 'Einfaches Ei', cost: 45, need: 10, variantChance: 0.12 },
  { id: 'rare', name: 'Seltenes Ei', cost: 240, need: 20, variantChance: 0.15 },
  { id: 'epic', name: 'Episches Ei', cost: 720, need: 35, variantChance: 0.20 },
];
export const NEST_CAPACITY = 3;
// Bad-luck protection: at most this many hatches in a row without a variant —
// after VARIANT_PITY − 1 misses, the next hatch is guaranteed to be one.
export const VARIANT_PITY = 8;
export function eggTierById(id) { return EGG_TIERS.find(t => t.id === id); }
export function speciesForTier(tier) { return BIRDS.filter(b => b.rarity === tier); }

/* ---------- Decor ----------
 * kind 'object' — drawn in the scene, standing on the ground. `interact` makes
 *                 birds visit it: 'drink' / 'feed' → walk there and eat/peck
 *                 for a while, 'wade' → like drink, strongly preferred by
 *                 species whose SPECIES_INFO.likes includes this decor id.
 *                 `x` was its spot as a fraction of the width of the old 2D
 *                 garden strip (no longer drawn).
 *   Placeable objects (every object without `terrain`) are bought one piece at
 *   a time, as many as the player likes, and she puts each piece where she
 *   likes in the 3D garden, or keeps it in storage ("Lager"); see the `items`,
 *   `plants` and `poles` in store.js.
 *     spot  [x, z] its default position in 3D world units (x east, z south)
 *     r     its footprint radius in world units (keeps pieces from overlapping)
 *     base  (optional) radius of flat ground it needs under it (default r)
 *   `plant: 'tree' | 'bush'` — trees and bushes: placeable like the objects,
 *                 but painted per piece (each has its own `seed`, and maybe
 *                 `w`/`h` in sprite px; see newPlantLook and js/garden/plants.js)
 *                 and birds roost in them. Every garden starts with START_PLANTS.
 *                 `look` gives the size range of a newly bought piece.
 *   `terrain: true` — a landscape feature (the pond): bought once and switched
 *                 on/off like an effect, never moved; the 3D world shapes the
 *                 ground around it.
 * kind 'effect' — ambient animation layer (no position), bought once and
 *                 switched on/off. Nothing decays. */
export const DECOR = [
  { id: 'flowers', kind: 'object', name: 'Blumenbeet', cost: 60, x: 0.08, spot: [-10.8, 5.6], r: 0.7,
    desc: 'Ein kleines Beet mit Wildblumen. Schmetterlinge landen gern darauf.' },
  { id: 'mushrooms', kind: 'object', name: 'Pilzgrüppchen', cost: 40, x: 0.17, spot: [-10.3, -0.9], r: 0.35,
    desc: 'Ein paar rote Pilze im Gras.' },
  { id: 'birdbath', kind: 'object', name: 'Vogeltränke', cost: 120, x: 0.28, interact: 'drink',
    spot: [-0.4, 2.2], r: 0.55,
    desc: 'Eine steinerne Schale mit Wasser – deine Vögel kommen zum Trinken.' },
  { id: 'pond', kind: 'object', name: 'Teich', cost: 300, x: 0.60, interact: 'wade', terrain: true,
    desc: 'Ein kleiner Teich. Flamingo und Schuhschnabel lieben ihn.' },
  { id: 'lantern', kind: 'object', name: 'Gartenlaterne', cost: 90, x: 0.74, spot: [0.7, 6.3], r: 0.25,
    desc: 'Eine Laterne mit sanft flackerndem Licht.' },
  // Light pole: kept in store.js's `poles`; the string lights between poles follow lights.js.
  { id: 'lightpole', kind: 'object', name: 'Lichtermast', cost: 70, spot: [3.0, 2.6], r: 0.22,
    desc: 'Ein Holzmast für Lichterketten. Ab zwei Masten hängt dazwischen eine Kette warmer Lämpchen.' },
  { id: 'feeder', kind: 'object', name: 'Futterhaus', cost: 150, x: 0.84, interact: 'feed',
    spot: [-7.4, -1.4], r: 0.35,
    desc: 'Ein Futterhaus auf einem Pfahl – darunter wird fleißig gepickt.' },
  { id: 'stones', kind: 'object', name: 'Findlinge', cost: 50, x: 0.95, spot: [14.0, 4.1], r: 0.6,
    desc: 'Zwei moosige Steine am Rand.' },

  { id: 'oak', kind: 'object', plant: 'tree', name: 'Eiche', cost: 140, spot: [-11.4, -2.3], r: 0.6, base: 0.45,
    look: { w: [80, 92], hk: 1.2 },
    desc: 'Ein großer Laubbaum. In seiner Krone schlafen deine Vögel nachts.' },
  { id: 'cherry', kind: 'object', plant: 'tree', name: 'Kirschbaum', cost: 180, spot: [12.9, -1.6], r: 0.55, base: 0.45,
    look: { w: [66, 80], hk: 1.18 },
    desc: 'Blüht das ganze Jahr in Rosa – mit Blütenblättern noch schöner.' },
  { id: 'pine', kind: 'object', plant: 'tree', name: 'Tanne', cost: 120, spot: [10.7, -11.8], r: 0.5, base: 0.4,
    look: { w: [46, 54], h: [92, 104] },
    desc: 'Ein schlanker Nadelbaum, immergrün.' },
  { id: 'bush', kind: 'object', plant: 'bush', name: 'Busch', cost: 45, spot: [-1.4, -3.95], r: 0.8, base: 0.4,
    look: { w: [40, 48] },
    desc: 'Ein runder Busch. Kleine Vögel verstecken sich gern darin.' },
  { id: 'flowerbush', kind: 'object', plant: 'bush', name: 'Blütenbusch', cost: 60, spot: [-8.2, 7.19], r: 0.8, base: 0.4,
    look: { w: [40, 48] },
    desc: 'Ein Busch mit weißen Blüten.' },
  { id: 'rosebush', kind: 'object', plant: 'bush', name: 'Rosenbusch', cost: 75, spot: [-3.0, 7.6], r: 0.8, base: 0.4,
    look: { w: [40, 48] },
    desc: 'Ein Busch voller rosa Blüten.' },

  { id: 'butterflies', kind: 'effect', name: 'Schmetterlinge', cost: 150,
    desc: 'Ein paar Schmetterlinge flattern durch den Garten.' },
  { id: 'petals', kind: 'effect', name: 'Blütenblätter', cost: 100,
    desc: 'Rosa Blütenblätter segeln langsam zu Boden.' },
  { id: 'fireflies', kind: 'effect', name: 'Glühwürmchen', cost: 120,
    desc: 'Sanft leuchtende Glühwürmchen schweben über dem Gras.' },
  { id: 'sunbeams', kind: 'effect', name: 'Sonnenstrahlen', cost: 80,
    desc: 'Weiche Lichtstrahlen fallen schräg in den Garten.' },
];
// Where the nest (eggs) sits — between the bird bath and the pond. NEST_X is
// the spot in the old 2D strip; NEST_SPOT the default [x, z] in the 3D garden
// (the player may move it, see nestPosition() in store.js).
export const NEST_X = 0.42;
export const NEST_SPOT = [-5.0, 4.6];
export function decorById(id) { return DECOR.find(d => d.id === id); }
// True for decor the player buys piece by piece and places herself.
export function isPlaceable(id) {
  const d = decorById(id);
  return !!d && d.kind === 'object' && !d.terrain;
}
// True for the trees and bushes (placeable, kept in store.js's `plants`).
export function isPlant(id) { return !!decorById(id)?.plant; }

// The trees and bushes every garden starts with (and gets back on a reset):
// where the garden's fixed trees and bushes stood before they became decor,
// with the same look. `seed`, `w`, `h` are the piece's look (plants.js).
export const START_PLANTS = [
  { id: 'oak', x: -11.4, z: -2.3, seed: 11, w: 92, h: 110 },
  { id: 'oak', x: -14.0, z: 7.0, seed: 23, w: 80, h: 96 },
  { id: 'cherry', x: 12.9, z: -1.6, seed: 5, w: 80, h: 94 },
  { id: 'oak', x: -13.2, z: -8.4, seed: 31, w: 88, h: 106 },
  { id: 'oak', x: -8.0, z: -10.9, seed: 37, w: 84, h: 100 },
  { id: 'cherry', x: -4.4, z: -8.2, seed: 7, w: 74, h: 88 },
  { id: 'oak', x: 7.8, z: -10.2, seed: 41, w: 90, h: 108 },
  { id: 'oak', x: 13.4, z: -7.9, seed: 43, w: 84, h: 100 },
  { id: 'pine', x: 10.7, z: -12.3, seed: 2 },
  { id: 'pine', x: -0.9, z: -12.4, seed: 3 },
  { id: 'pine', x: 4.4, z: -12.5, seed: 4 },
  { id: 'pine', x: -11.2, z: -12.5, seed: 6 },
  { id: 'cherry', x: 13.3, z: 7.3, seed: 19, w: 66, h: 78 },
  // in front of the terrace wall
  { id: 'bush', x: -12.6, z: -4.37, seed: -26, w: 32 },
  { id: 'bush', x: -9.2, z: -4.5, seed: 8, w: 48 },
  { id: 'bush', x: -6.3, z: -4.86, seed: 37, w: 44 },
  { id: 'bush', x: -1.4, z: -3.95, seed: 86, w: 48 },
  { id: 'bush', x: 6.6, z: -3.56, seed: 166, w: 44 },
  { id: 'bush', x: 9.7, z: -4.69, seed: 197, w: 48 },
  { id: 'bush', x: 12.6, z: -4.91, seed: 226, w: 44 },
  // along the front edge, on the terrace and at the side
  { id: 'bush', x: 8.6, z: 7.82, seed: 151, w: 44 },
  { id: 'flowerbush', x: -8.2, z: 7.19, seed: 152, w: 48 },
  { id: 'bush', x: 1.9, z: 9.02, seed: 153, w: 40 },
  { id: 'flowerbush', x: -11.0, z: -6.5, seed: 154, w: 44 },
  { id: 'bush', x: 0.6, z: -7.4, seed: 155, w: 48 },
  { id: 'bush', x: 6.9, z: -7.3, seed: 156, w: 40 },
  { id: 'flowerbush', x: 11.0, z: -6.4, seed: 157, w: 44 },
  { id: 'bush', x: 14.0, z: 1.2, seed: 158, w: 48 },
];

// The look of a newly bought tree or bush: a random seed and a size from the
// catalog's `look` ({ w: [min, max], h: [min, max] or hk: h = w × hk }), in even
// sprite px. rand: () => 0..1.
export function newPlantLook(id, rand = Math.random) {
  const L = decorById(id)?.look || {};
  const inRange = ([a, b]) => a + 2 * Math.floor(rand() * (Math.floor((b - a) / 2) + 1));
  const look = { seed: 1 + Math.floor(rand() * 99999) };
  if (L.w) look.w = inRange(L.w);
  if (L.h) look.h = inRange(L.h);
  else if (L.hk && look.w) look.h = Math.round(look.w * L.hk);
  return look;
}

/* ---------- Care: dirt and washing ----------
 * Now and then, at random, a bird gets dirty (js/garden/dirt.js): in the
 * whole garden about one bird every DIRT_MEAN_HOURS hours, never more than
 * DIRT_MAX_SHARE of the flock at once (at least 1, at most DIRT_MAX), and not
 * within DIRT_GRACE_HOURS of coming into the garden or of its last wash. A
 * dirty bird stays dirty until the player washes it (bird card → "Waschen",
 * the washing show wash.js). There is no reward but a happy bird. */
export const DIRT_MEAN_HOURS = 8;
export const DIRT_GRACE_HOURS = 12;
export const DIRT_MAX_SHARE = 0.25;
export const DIRT_MAX = 3;
