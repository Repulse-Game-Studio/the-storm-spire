// Where the art goes: every decoration model (assets/models, built by tools/make-models.mjs), as pure data derived
// from layout.ts. Type-only imports: call buildDecor(layout) (level.ts, tests and tools/preview-art.mjs do).
//
// Rules this file keeps (decor.test.ts checks them):
//  - Decoration never collides and never changes gameplay. Colliders stay the primitives in level.ts.
//  - Nothing sits on a vent's lift column, a rune spot or an entry pad, and nothing hangs into a lower tier's play space
//    by more than HANG (rocks under a tier stay inside that tier's footprint).
//  - Everything stays inside the scene (x 0..SCENE_SIZE, z SCENE_MIN_Z..SCENE_SIZE) and under MAX_Y.
//  - Colours are muted night stone (tools/models.recipes.mjs); only the gate torches and the base-camp fire are lit.
//
// Yaw uses the layout convention (local +X = world (cos yaw, sin yaw)); level.ts converts it for the SDK.
import type * as Layout from './layout'
import type { Pad, Shelter } from './layout'
import type { Quat } from '../types'

/** What a placement is for: tests check each role's rules. `placed`: added by hand in the Creator Hub (placements.ts). */
export type DecoRole = 'peak' | 'under' | 'hang' | 'ruin' | 'shelter' | 'gate' | 'camp' | 'edge' | 'crag' | 'cloud' | 'placed'
/**
 * `flip`: upside down (180 deg about the model's local X), so a base-pivot model hangs down from (x, y, z).
 * `q`: a hand-placed rotation (world space, placements.ts) that replaces yaw and flip.
 */
export type Deco = { m: string; role: DecoRole; x: number; y: number; z: number; sx: number; sy: number; sz: number; yaw: number; flip?: boolean; q?: Quat }

export const SLAB = 1 // pad slab thickness (level.ts uses the same)
export const MAX_Y = 81
const ARC_STEP = 12 // degrees per pad segment (level.ts buildPad)
/** How far a rock underside hangs below its tier's slab (m). */
export const HANG = [0, 2.2, 2, 2]

/**
 * Every decoration placement for `L` (the layout module). `clouds` are relative to CENTER (level.ts turns that ring);
 * `cloudLimit` is how far from CENTER a cloud may reach and still stay inside the scene while it turns.
 */
export function buildDecor(L: typeof Layout): { decor: Deco[]; clouds: Deco[]; cloudLimit: number } {
  const { CAMP_PATH, CENTER, ENTRIES, GATE, PADS, RIM_WALL_H, RUNE_SPOTS, SCENE_MIN_Z, SCENE_SIZE, SHELTERS, SPAWN, TIER_Y, VENTS } = L
  const rad = (d: number) => (d * Math.PI) / 180
  const pol = (r: number, deg: number) => ({ x: CENTER.x + r * Math.cos(rad(deg)), z: CENTER.z + r * Math.sin(rad(deg)) })

  // Deterministic jitter, so the layout is the same every run.
  let seed = 1337
  const rnd = () => {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff
    return seed / 0x7fffffff
  }
  const jitter = (lo: number, hi: number) => lo + rnd() * (hi - lo)

  const out: Deco[] = []
  let role: DecoRole = 'peak'
  const put = (m: string, x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw = 0) => out.push({ m, role, x, y, z, sx, sy, sz, yaw })

  // Model sizes at scale 1 (tools/make-models.mjs prints them). Height per metre of width, etc.
  const ROCK = { a: { h: 0.79, d: 0.76 }, b: { h: 0.93, d: 0.98 } }
  const COLUMN_W = 0.32 // per metre of height
  const WALL_D = 0.14 // wall tile thickness per metre
  const WALL_TILE = 2.2 // target tile length (m) so the stones don't stretch

  // ---------------- Rock under every pad ----------------

  /** Pad segments, the same cut as level.ts buildPad: centre, width along the ring, depth across, yaw. */
  function segments(p: Pad): { x: number; z: number; w: number; d: number; yaw: number }[] {
    if (p.kind === 'box') return [{ x: p.x, z: p.z, w: p.w, d: p.d, yaw: p.yawDeg }]
    const span = Math.min(360, p.a1 - p.a0)
    const n = Math.max(1, Math.ceil(span / ARC_STEP))
    const step = span / n
    const rm = (p.rIn + p.rOut) / 2
    const segs = []
    for (let i = 0; i < n; i++) {
      const a = p.a0 + step * (i + 0.5)
      const c = pol(rm, a)
      segs.push({ x: c.x, z: c.z, w: 2 * rm * Math.sin(rad(step) / 2), d: p.rOut - p.rIn, yaw: a + 90 })
    }
    return segs
  }

  for (const p of PADS) {
    const bottom = p.y - SLAB
    segments(p).forEach((s, i) => {
      const k = i % 2 === 0 ? 'a' : 'b'
      if (p.tier <= 0) {
        // The peak: rock from the ground up into the slab (the top is hidden inside it).
        if (bottom <= 0.2) return
        const h = bottom + 0.3
        role = 'peak'
        put(`rock_${k}`, s.x, 0, s.z, s.w * 1.1, h / ROCK[k].h, (s.d * 0.95) / ROCK[k].d, s.yaw + jitter(-4, 4))
      } else {
        // Floating tiers: rock hanging below the slab, inside the footprint. Wide pads get two rocks across (inner
        // and outer) so the underside looks broken up rather than one smooth pillow.
        role = 'under'
        const box = p.kind === 'box'
        if (s.d < 3) {
          put(`rock_under_${k}`, s.x, bottom + 0.3, s.z, s.w * 0.85, 1.2 / ROCK[k].h, (s.d * 0.7) / ROCK[k].d, s.yaw)
          return
        }
        const w = box ? s.w * 0.85 : s.w * 1.05
        const c = Math.cos(rad(s.yaw)), sn = Math.sin(rad(s.yaw))
        for (const half of [-1, 1]) {
          const kk = half < 0 ? k : k === 'a' ? 'b' : 'a'
          // Local +Z (across the ring) is world (-sin yaw, cos yaw).
          const off = half * s.d * 0.24
          const hang = HANG[p.tier] * (half < 0 ? jitter(0.55, 0.8) : jitter(0.85, 1))
          const ww = w * jitter(0.75, 0.95)
          put(`rock_under_${kk}`, s.x - off * sn, bottom + 0.3, s.z + off * c, ww, (hang + 0.3) / ROCK[kk].h, (s.d * 0.5) / ROCK[kk].d, s.yaw + jitter(-8, 8))
        }
      }
    })
  }

  // ---------------- Keep-out spots on the tiers ----------------

  type Spot = { x: number; z: number; y: number; r: number }
  const keepOut: Spot[] = [
    ...VENTS.map((v) => ({ x: v.x, z: v.z, y: v.y, r: v.r + 1.2 })),
    // A vent's top: you step off its lift onto the next tier there.
    ...VENTS.map((v) => ({ x: v.x, z: v.z, y: TIER_Y[v.to], r: v.r + 2.5 })),
    ...RUNE_SPOTS.map((s) => ({ x: s.x, z: s.z, y: TIER_Y[s.tier], r: 2.2 })),
    ...ENTRIES.flat().map((e) => ({ x: e.x, z: e.z, y: e.y, r: 2.2 })),
    { x: GATE.x, z: GATE.z, y: GATE.y, r: GATE.w / 2 + 3 }
  ]
  const clear = (x: number, y: number, z: number, r: number) => keepOut.every((k) => Math.abs(k.y - y) > 2 || Math.hypot(k.x - x, k.z - z) > k.r + r)
  /** True if angle `deg` lies inside one of `tier`'s arcs, at least `margin` degrees from its ends. */
  const onArc = (tier: number, deg: number, margin: number) =>
    PADS.some((p) => p.kind === 'arc' && p.tier === tier && [deg, deg + 360].some((a) => a >= p.a0 + margin && a <= p.a1 - margin))
  const shelterNear = (tier: number, x: number, z: number, r: number) =>
    SHELTERS.some((s) => s.tier === tier && Math.hypot(s.shape.x - x, s.shape.z - z) < r)

  // ---------------- Ruins on the tiers ----------------

  /** A ring of columns on a tier's outer rim: full ones and broken stumps, alternating models. */
  function colonnade(tier: number, r: number, every: number, tall: number) {
    const y = TIER_Y[tier]
    let n = 0
    for (let deg = every / 2; deg < 360; deg += every) {
      if (!onArc(tier, deg, 3)) continue
      const p = pol(r, deg)
      if (!clear(p.x, y, p.z, 1) || shelterNear(tier, p.x, p.z, 5)) continue
      const broken = n % 3 === 1
      const h = broken ? tall * jitter(0.3, 0.45) : tall * jitter(0.85, 1.05)
      const sw = tall * 1.1 // width = tall * COLUMN_W * 1.1, the same for stumps and full columns
      put(n % 2 === 0 ? 'column' : 'column_b', p.x, y, p.z, sw, h, sw, deg + jitter(-10, 10))
      n++
    }
  }
  role = 'ruin'
  colonnade(0, 16.2, 20, 3.6)
  colonnade(1, 26.3, 18, 3.4)
  colonnade(2, 35.3, 15, 3.2)
  colonnade(3, 43.3, 12, 4.5)

  /** Storm-glass clusters at a tier's rim (dim steel, so they read as rock, not Shardlings). */
  function glassAt(tier: number, r: number, degs: number[], size: number) {
    const y = TIER_Y[tier]
    for (const deg of degs) {
      const p = pol(r, deg)
      if (!clear(p.x, y, p.z, size / 2) || shelterNear(tier, p.x, p.z, 4)) continue
      const s = size * jitter(0.8, 1.2)
      put('storm_glass', p.x, y, p.z, s, s, s, jitter(0, 360))
    }
  }
  glassAt(0, 15.8, [52, 98, 172, 196, 248, 322, 352], 1.6)
  glassAt(1, 25.8, [20, 70, 118, 160, 250, 300], 1.8)
  glassAt(3, 42.8, [35, 145, 215, 325], 2.2)

  // Statues on two rampart platforms' outer edges (beside their vents), looking in at the Titan.
  for (const deg of [48, 132]) {
    const p = pol(35.2, deg)
    put(deg === 48 ? 'statue_stag' : 'statue_fox', p.x, TIER_Y[2], p.z, 2.4, 2.4, 2.4, deg + 90)
  }

  // ---------------- Shelter dressing (visual only; level.ts keeps the box colliders) ----------------

  /** Wall tiles filling a box blocker (w along local X, d thick), standing on y0. */
  function wallTiles(b: { x: number; z: number; w: number; d: number; yawDeg: number; y0: number; y1: number }) {
    const n = Math.max(1, Math.round(b.w / WALL_TILE))
    const len = b.w / n
    const c = Math.cos(rad(b.yawDeg)), s = Math.sin(rad(b.yawDeg))
    for (let i = 0; i < n; i++) {
      const off = -b.w / 2 + len * (i + 0.5)
      put('wall', b.x + off * c, b.y0, b.z + off * s, len * 1.02, b.y1 - b.y0, b.d / WALL_D, b.yawDeg)
    }
  }

  /** Two columns under a roof shelter's ends (where level.ts puts its end-pillar colliders). */
  function roofColumns(sh: Shelter) {
    const k = sh.shape
    if (k.kind !== 'box') return
    const base = TIER_Y[sh.tier]
    const h = k.y0 - base
    const c = Math.cos(rad(k.yawDeg)), s = Math.sin(rad(k.yawDeg))
    for (const side of [-1, 1]) {
      const off = side * (k.w / 2 - 0.3)
      const sw = 0.75 / COLUMN_W // 0.75 m wide, a little wider than the 0.6 m collider
      put(side < 0 ? 'column' : 'column_b', k.x + off * c, base, k.z + off * s, sw, h, sw, k.yawDeg)
    }
  }

  role = 'shelter'
  for (const sh of SHELTERS) {
    if (sh.look === 'arch' || sh.look === 'slab') {
      roofColumns(sh)
      if (sh.back?.kind === 'box') wallTiles(sh.back)
    } else if (sh.shape.kind === 'box') wallTiles(sh.shape)
  }

  // ---------------- The gate and the base camp ----------------

  const ARCH_OPENING = 0.5 // the arch model's opening is about half its width
  role = 'gate'
  const ARCH_W = GATE.w + 1.2 // the model is 1 m wide and 0.98 m tall at scale 1
  put('arch', GATE.x, GATE.y, GATE.z, ARCH_W, 6.2 / 0.98, 3, 0)
  for (const side of [-1, 1]) {
    // Wall torches on the arch's south face, either side of the opening; the bracket points south (-Z).
    put('torch', GATE.x + side * ARCH_W * (ARCH_OPENING / 2 + 0.12), GATE.y + 2.1, GATE.z - 0.55, 1.3, 1.3, 1.3, 180)
  }
  role = 'camp'
  put('bonfire', SPAWN.x - 6, 0, SPAWN.z + 1.5, 1.7, 1.7, 1.7, 20)
  put('statue_fox', SPAWN.x + 6.5, 0, SPAWN.z - 0.5, 2.2, 2.2, 2.2, 160)
  for (const [dx, dz, s] of [[-9, -1, 2.6], [8.5, 3, 2], [-7.5, 5, 1.6], [10, -2.5, 3]] as const) put('boulder', SPAWN.x + dx, 0, SPAWN.z + dz, s, s * 0.9, s, jitter(0, 360))

  // The path from the camp to the trail (the CAMP_ROUTE S-bend): broken columns either side, a few rocks beside them.
  // Columns that would land on the path's other legs (where it doubles back) are left out.
  const onPath = (x: number, z: number, m: number) =>
    L.PRACTICE_CRYSTALS.some((p) => Math.hypot(p.x - x, p.z - z) < 1.6 + m) ||
    L.CAMP_ROUTE.slice(1).some((b, k) => {
      const a = L.CAMP_ROUTE[k], dx = b.x - a.x, dz = b.z - a.z
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)))
      return Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t)) < CAMP_PATH.w / 2 + m
    })
  for (const s of L.routeSpots(3, 1.5, 0.5)) {
    const c = Math.cos(rad(s.yaw)), sn = Math.sin(rad(s.yaw))
    for (const side of [-1, 1]) {
      const h = (s.i + (side > 0 ? 1 : 0)) % 3 === 2 ? jitter(1.2, 1.8) : jitter(2.6, 3.4) // every third one broken off
      const o = side * (CAMP_PATH.w / 2 + 1)
      if (!onPath(s.x + o * c, s.z + o * sn, 0.6)) put(side > 0 ? 'column' : 'column_b', s.x + o * c, 0, s.z + o * sn, h, h, h, jitter(0, 360))
    }
    const o = (s.i % 4 === 1 ? -1 : 1) * (CAMP_PATH.w / 2 + 3.2)
    if (s.i % 2 === 1 && !onPath(s.x + o * c, s.z + o * sn, 1.2)) put('boulder', s.x + o * c, 0, s.z + o * sn, 1.6, 1.4, 1.6, jitter(0, 360))
  }

  // ---------------- The cliff rim around the scene edge ----------------
  // A ring of crags along all four edges, in front of the RIM_WALL_H cliff wall (level.ts): together they wall the
  // scene in, so nothing of the client's terrain and trees outside shows from the camp or the tiers. The crags break up
  // the wall's flat face (most reach most of its height, some stand above it). Each footprint stays inside the scene.

  role = 'crag'
  const RIM_STEP = 7
  /**
   * The underside (lowest rock) of every floating tier a footprint at distance `d` from CENTER, `reach` across,
   * would stand under (radially; the arcs run all the way round). Infinity if none: then it may stand full height.
   */
  const underside = (d: number, reach: number) =>
    PADS.filter((p) => p.tier >= 1 && p.kind === 'arc' && d - reach < p.rOut + 0.5 && d + reach > p.rIn - 0.5).reduce(
      (lo, p) => Math.min(lo, p.y - SLAB - HANG[p.tier] - 0.5),
      Infinity
    )
  // The south row is only 16 m deep and holds the camp: its crags are slim spires, so they stay behind the plaza.
  // Along the other edges the Crown runs 4 m from the cliff: crags that would reach under it are slim spires too,
  // and stop below its underside, so they read as the cliff holding the ring up.
  const rim = (x: number, z: number, i: number, slim = false) => {
    const place = (slimNow: boolean) => {
      const w = slimNow ? jitter(3.8, 4.6) : i % 3 === 0 ? jitter(7, 8.5) : jitter(8.5, 10)
      const inset = w * 0.72 // the crag's half-diagonal: its footprint stays inside the edge
      const cx = Math.min(SCENE_SIZE - inset, Math.max(inset, x))
      const cz = Math.min(SCENE_SIZE - inset, Math.max(SCENE_MIN_Z + inset, z))
      return { w, cx, cz, under: underside(Math.hypot(cx - CENTER.x, cz - CENTER.z), inset) }
    }
    let c = place(slim)
    if (!slim && c.under < Infinity) c = place((slim = true))
    const tall = slim || i % 3 === 0
    const h = Math.min(c.under, RIM_WALL_H * (tall ? jitter(0.95, 1.15) : jitter(0.7, 0.95)))
    if (tall) put('crag_spire', c.cx, 0, c.cz, c.w, h / 1.4, c.w, jitter(0, 360))
    else put('crag_pile', c.cx, 0, c.cz, c.w, h / 0.96, c.w, jitter(0, 360))
  }
  let n = 0
  for (let x = 0; x <= SCENE_SIZE; x += RIM_STEP) {
    rim(x, SCENE_MIN_Z, n++, true) // south, behind the camp
    rim(x, SCENE_SIZE, n++) // north
  }
  for (let z = SCENE_MIN_Z + RIM_STEP; z < SCENE_SIZE; z += RIM_STEP) {
    rim(0, z, n++) // west
    rim(SCENE_SIZE, z, n++) // east
  }
  // Distant peaks in the four corners (the scene's square leaves room there).
  for (const deg of [45, 135, 225, 315]) {
    const p = pol(55, deg) // out past the Crown's corners
    const w = deg === 225 || deg === 315 ? 13 : 15
    put('mountains', p.x, 0, p.z, w, w * 1.6, w * 0.9, deg + 90)
  }

  // ---------------- Storm clouds (level.ts turns this ring slowly around CENTER) ----------------

  const CLOUDS: Deco[] = []
  for (let i = 0; i < 9; i++) {
    const deg = i * 40 + jitter(-8, 8)
    const r = jitter(26, 34)
    const w = jitter(9, 13)
    const long = i % 3 === 2
    CLOUDS.push({ m: long ? 'cloud_long' : 'cloud', role: 'cloud', x: r * Math.cos(rad(deg)), y: jitter(58, 70), z: r * Math.sin(rad(deg)), sx: w, sy: long ? w : w * 0.7, sz: long ? w : w * 0.8, yaw: deg + 90 })
  }
  return { decor: out, clouds: CLOUDS, cloudLimit: SCENE_SIZE / 2 - 1 }
}
