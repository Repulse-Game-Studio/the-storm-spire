// What tools/make-models.mjs builds. SOURCES are CC0 Quaternius models on poly.pizza (page = credit link).
// RECIPES: output name -> { src, material, fit: { axis, size }, pivot: 'base' | 'center', rotate? }.
// Colours follow src/palette.ts: gameplay hues stay on gameplay things; the arena is muted night stone.

const pp = (id, uuid, title) => ({ page: `https://poly.pizza/m/${id}`, glb: `https://static.poly.pizza/${uuid}.glb`, title })

export const SOURCES = {
  bigCrystal: pp('pf5lzmgr2J', 'f2bbae6a-f84c-493e-8a39-7498e90fbd49', 'Big Crystal'),
  crystal: pp('nBlnK8G6xw', '3b886302-8856-461c-9472-dc34459a21de', 'Crystal'),
  gemBlue: pp('QgQ4rESqNc', '60566587-6940-4642-9feb-44a023791fda', 'Gem Blue'),
  gemPink: pp('PJnKvWluqs', '97fcdb07-9d4d-46f2-8c17-392bb61915e6', 'Gem Pink'),
  mineral: pp('STixpWYaTd', '0440888a-3aa3-4d44-94cd-be2beec1ee7d', 'Mineral'),
  rockA: pp('4vHWF8XUBn', '1bb4bee6-0673-483d-bcdd-74dc64f1f3c8', 'Rock'),
  rockB: pp('6cytS1cPiL', '8352f36b-fe87-43d6-ac84-8b1b06ef902f', 'Rock'),
  mountains: pp('a52gSEEq8X', 'f01e8d13-d978-4d21-8980-d03b907fe362', 'Mountain Group'),
  rockSpire: pp('d2VWOdthtR', 'd7bc2b98-2c73-4e78-b0bd-e5e24d65734a', 'Rock Large'),
  rockPile: pp('li0YBlBEMz', 'a50f220b-3c4c-4226-ae97-0458ed615cd2', 'Rock Large'),
  rockFlat: pp('54jZKTAt5p', 'c14651f6-9ef8-41e8-8aca-cafed61d9ca2', 'Rock Large'),
  arch: pp('QwWdOcNIMh', 'b4f2ce7f-e692-4b4c-aa2e-0d6b6e42d552', 'Arch'),
  column: pp('6y1EFzpRI9', '902b61ab-3073-4d77-8875-bf6a65051738', 'Column'),
  columnB: pp('wLubNpOTX4', '5239f88f-e30b-452b-a19e-89745d580b1e', 'Column'),
  wall: pp('CkF171SeTV', '296ca275-af1d-45a2-a97a-113dad47938e', 'Wall'),
  foxStatue: pp('abxyXID5EA', '9a765c68-38b8-40a8-95a2-892b44ef8b46', 'Fox Statue'),
  stagStatue: pp('cKloIsNcT8', 'a44b71cc-0a88-4fa6-a89e-833f46fd19c2', 'Stag Statue'),
  torch: pp('Gq38E7hFZw', '0dcdbabb-629d-4eee-af16-7c49f6ba6e5e', 'Torch'),
  bonfire: pp('Azj9hJwwwG', 'e96d5573-fa3a-47ad-bae0-0ef9640026fa', 'Bonfire'),
  cloud: pp('KdFNOVn1Gf', 'd9268957-7e64-408f-8bb7-14125af33081', 'Cloud'),
  cloudLong: pp('F6DzCxDz6I', '888b590b-c5cb-474a-aaf6-c8140c4f0b27', 'Cloud'),
  potion: pp('WJxYta4Z96', '7cee3dd7-29f1-4ec7-b57b-cecc748860f7', 'Potion Bottle')
}

/** A glowing crystal material: `c` is the colour, the emissive is a share of it. */
const glass = (c, glow = 0.35, strength = 1.3) => ({ color: [...c, 1], emissive: c.map((v) => v * glow), strength, metallic: 0.1, roughness: 0.25 })

// The Sentinel's per-phase colours (sentinel.ts STAGE_COLORS), its hit flash and its Overload dim.
// Deeper than the HUD colours so the crystal stays saturated under its own glow.
const STAGES = { s0: [0.2, 0.62, 1], s1: [0.18, 0.36, 1], s2: [0.5, 0.25, 1], s3: [1, 0.2, 0.32] }
const HIT = [1, 1, 1]
const DIM = [0.25, 0.3, 0.4]
const SHARD = [0.25, 0.45, 1] // palette.ts HUE.shard
const FUSE = [1, 0.12, 0.08] // palette.ts HUE.lightning: the fuse is lit
// Night stone, matching the pads (level.ts COLORS.stone / stoneDark).
const STONE = { color: [0.27, 0.32, 0.4, 1], roughness: 0.9 }
const STONE_DARK = { color: [0.17, 0.2, 0.26, 1], roughness: 0.95 }
const STONE_LIGHT = { color: [0.38, 0.43, 0.52, 1], roughness: 0.85 }
const FLIP = [1, 0, 0, 0] // 180° about X: upside down
/** Re-tint a model's dark / medium / highlight stone materials to night stone. */
const night = (dark, mid, light, extra = {}) => ({ byName: { ...Object.fromEntries(dark.map((n) => [n, STONE_DARK])), ...Object.fromEntries(mid.map((n) => [n, STONE])), ...Object.fromEntries(light.map((n) => [n, STONE_LIGHT])), ...extra }, default: STONE })
const EMBER = { color: [0.55, 0.25, 0.08, 1], emissive: [0.6, 0.22, 0.05], roughness: 0.8 }
const FLAME = { color: [1, 0.62, 0.2, 1], emissive: [1, 0.5, 0.12], strength: 3, roughness: 0.6 }

const variants = (prefix, src, fit, pivot, extra = {}) =>
  Object.fromEntries([
    ...Object.entries(STAGES).map(([k, c]) => [`${prefix}_${k}`, { src, fit, pivot, material: glass(c), ...extra }]),
    [`${prefix}_hit`, { src, fit, pivot, material: glass(HIT, 0.9, 3), ...extra }],
    [`${prefix}_dim`, { src, fit, pivot, material: { color: [...DIM, 1], roughness: 0.5 }, ...extra }]
  ])

export const RECIPES = {
  // ---- The Sentinel: a storm-crystal cluster, 1 m tall (scaled in code), pivot at its centre ----
  ...variants('sentinel', 'gemPink', { axis: 'y', size: 1 }, 'center'),
  // Smaller crystals growing out of the diamond's lower half (same looks), 1 m tall, on their base.
  ...variants('sentinel_cluster', 'bigCrystal', { axis: 'y', size: 1 }, 'base'),
  // Crown shards: long blue prisms, 1 m tall, centred (they orbit the body)
  ...variants('crown', 'gemBlue', { axis: 'y', size: 1 }, 'center'),

  // ---- Shardlings: a small blue crystal, 1 m tall, standing on its base; white for the hit flash ----
  shardling: { src: 'crystal', fit: { axis: 'y', size: 1 }, pivot: 'base', material: glass(SHARD, 0.5, 1.6) },
  shardling_hit: { src: 'crystal', fit: { axis: 'y', size: 1 }, pivot: 'base', material: glass(HIT, 0.9, 3) },
  shardling_fuse: { src: 'crystal', fit: { axis: 'y', size: 1 }, pivot: 'base', material: glass(FUSE, 0.7, 2.5) },

  // ---- Arena (decoration only; muted so it never competes with the gameplay colours) ----
  // Rock undersides for the floating tiers: flipped upside down, 1 m wide, pivot at the top centre (hangs down).
  rock_under_a: { src: 'rockA', fit: { axis: 'x', size: 1 }, pivot: 'top', rotate: FLIP, material: STONE_DARK },
  rock_under_b: { src: 'rockB', fit: { axis: 'x', size: 1 }, pivot: 'top', rotate: FLIP, material: STONE_DARK },
  // Standing rocks (the peak under the Terrace, crags), 1 m wide, on their base.
  rock_a: { src: 'rockA', fit: { axis: 'x', size: 1 }, pivot: 'base', material: STONE },
  rock_b: { src: 'rockB', fit: { axis: 'x', size: 1 }, pivot: 'base', material: STONE },
  // Distant peaks at the scene edges: night stone with a pale cap.
  mountains: {
    src: 'mountains',
    fit: { axis: 'x', size: 1 },
    pivot: 'base',
    material: { byName: { Stone: STONE, Snow: { color: [0.42, 0.47, 0.56, 1], roughness: 0.9 }, Dirt: STONE_DARK }, default: STONE }
  },
  // Storm glass growing out of the ruins: dim steel-blue (palette.ts steel), a faint glow so it reads at night.
  storm_glass: {
    src: 'mineral',
    fit: { axis: 'max', size: 1 },
    pivot: 'base',
    material: { byName: { Grey: STONE_DARK, Pink: { color: [0.35, 0.45, 0.6, 1], emissive: [0.08, 0.12, 0.2], metallic: 0.2, roughness: 0.3 } }, default: STONE }
  },
  // Crags at the scene edge (a tall rock spire, a heap) and a flat boulder; 1 m wide, on their base.
  crag_spire: { src: 'rockSpire', fit: { axis: 'x', size: 1 }, pivot: 'base', material: STONE },
  crag_pile: { src: 'rockPile', fit: { axis: 'x', size: 1 }, pivot: 'base', material: STONE },
  boulder: { src: 'rockFlat', fit: { axis: 'x', size: 1 }, pivot: 'base', material: STONE },

  // Ruins: the Terrace gate arch (1 m wide), columns (1 m tall), a 1 m wall tile, statues (1 m tall).
  arch: { src: 'arch', fit: { axis: 'x', size: 1 }, pivot: 'base', material: night(['Wall_Dark'], ['Wall_Medium'], ['Wall_Highlights']) },
  column: { src: 'column', fit: { axis: 'y', size: 1 }, pivot: 'base', material: night(['DarkGrey_Floor'], ['Grey_Floor'], []) },
  column_b: { src: 'columnB', fit: { axis: 'y', size: 1 }, pivot: 'base', material: night(['DarkGrey_Floor'], ['Grey_Floor'], []) },
  wall: { src: 'wall', fit: { axis: 'x', size: 1 }, pivot: 'base', material: night([], ['Main'], ['Highlights']) },
  statue_fox: { src: 'foxStatue', fit: { axis: 'y', size: 1 }, pivot: 'base', material: STONE_LIGHT },
  statue_stag: { src: 'stagStatue', fit: { axis: 'y', size: 1 }, pivot: 'base', material: STONE_LIGHT },

  // Base camp: a torch (1 m tall, lit) and a bonfire (1 m wide, lit).
  torch: { src: 'torch', fit: { axis: 'y', size: 1 }, pivot: 'base', material: { byName: { DarkMetal: STONE_DARK, Fire: FLAME }, default: STONE_DARK } },
  bonfire: { src: 'bonfire', fit: { axis: 'x', size: 1 }, pivot: 'base', material: night(['Stone_Dark'], ['Stone_Light'], [], { Wood: { color: [0.16, 0.08, 0.04, 1], roughness: 0.9 }, WoodSide: EMBER }) },

  // Storm clouds: dark slate, 1 m wide, centred.
  cloud: { src: 'cloud', fit: { axis: 'x', size: 1 }, pivot: 'center', material: { color: [0.16, 0.19, 0.25, 1], emissive: [0.03, 0.04, 0.06], roughness: 1 } },
  cloud_long: { src: 'cloudLong', fit: { axis: 'x', size: 1 }, pivot: 'center', material: { color: [0.14, 0.17, 0.23, 1], emissive: [0.03, 0.04, 0.06], roughness: 1 } },

  // The storm tonic vial (palette.ts HUE.heal green), 1 m tall.
  tonic: {
    src: 'potion',
    fit: { axis: 'y', size: 1 },
    pivot: 'center',
    material: { byName: { Glass: { color: [0.25, 1, 0.35, 1], emissive: [0.15, 0.7, 0.22], strength: 2, roughness: 0.2 }, Brown: { color: [0.3, 0.18, 0.1, 1], roughness: 0.8 } }, default: STONE }
  }
}
