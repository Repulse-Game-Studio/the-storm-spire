// The level's looks: how the pads, shelters, sky and decoration look, separate from what they ARE (layout.ts). Every
// look keeps the same colliders, cover and gameplay pieces; only visual-only parts and decoration change.
//
//  - garden (the game's look): the Overgrown Garden, built from the Creator Hub Fantasy pack (fantasy.ts, placed by
//    lookdecor.ts). The pads float (no rock under them): each gets a textured top (a Creator Hub ground texture,
//    tiled at real size), textured side faces, an edge band and a stepped underside cut from boxes, with blue
//    crystals and vines hanging from it. The day turns to night as the fight climbs (skyAt).
//  - classic: the original look (Quaternius models, rock hanging under every tier; decor.ts). The web build still
//    draws it (shared/src/level.ts).
//
// Pure data and maths, no engine imports: the Decentraland level (platforms/dcl/src/level.ts) and the preview tool
// (tools/preview-looks.mjs) build the same parts from buildLookParts.
import type * as Layout from './layout'
import type { Pad, Shelter } from './layout'
import type { FloorKey } from './fantasy'

export type RGB = [number, number, number]
export type LookKey = 'classic' | 'garden'
export const LOOK_KEYS: LookKey[] = ['classic', 'garden']
/** The look the Decentraland game builds. */
export const DEFAULT_LOOK: LookKey = 'garden'

/** A surface: a flat colour, or a Creator Hub ground texture tiled every `tile` m and tinted by `color`. */
export type Surface = { color: RGB; floor?: FloorKey; tile?: number; glow?: number; rough?: number; metallic?: number; alpha?: number }

export type Look = {
  key: LookKey
  name: string
  blurb: string
  /** The pad collider boxes' own colour (what shows wherever no part covers them). */
  body: RGB
  /** Textured top and side faces (null: the classic flat boxes). */
  top: Surface | null
  side: Surface | null
  /** A strip along the top of every side face (h m tall), drawn over the side. */
  band: { h: number; s: Surface } | null
  /**
   * Stepped layers under every floating pad, top to bottom: each is `inset` m in from the pad's edges, `h` m tall.
   * `mesh`: the layer's surface on a meshed pad (padMesh), which can carry a texture (its UVs tile it); the parts
   * under other pads are plain boxes, so they keep `s`.
   */
  under: { inset: number; h: number; s: Surface; mesh?: Surface }[]
  /** Shelter roofs: the roof box and a textured plane on top. */
  roof: { body: RGB; top: Surface | null; trim: RGB }
  sky: { time: number; fog: RGB; density: number; ground: RGB; cliff: RGB }
  /**
   * The sky over the Crown, the last tier: as the fight climbs, each tier's sky moves from `sky` toward this one
   * (skyAt), so the day turns to night by the climax. Left out: the same sky on every tier.
   */
  dusk?: { time: number; fog: RGB; density: number }
  /** A textured surface over the whole scene floor (null: the plain ground box). */
  floor?: Surface | null
  /**
   * A swamp instead of the textured floor: the `swamp` models (tools/make-camp.mjs: the camp's land, the bank and the
   * swamp's bed, the plaza's flagstones; the edge stones are decoration, lookdecor.ts) under a see-through `water` surface at WATER_Y. `floor` is then unused.
   */
  water?: Surface
  swamp?: string[]
  /** Blue crystals hang from the stepped underside (lookdecor.ts). */
  crystals?: boolean
}

const hex = (h: number): RGB => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255]

export const LOOKS: Record<LookKey, Look> = {
  classic: {
    key: 'classic',
    name: 'Classic',
    blurb: 'The current look: flat slate pads, Quaternius ruins and rock hanging under every tier.',
    body: [0.27, 0.32, 0.4],
    top: null,
    side: null,
    band: null,
    under: [],
    roof: { body: [0.17, 0.2, 0.26], top: null, trim: [0.35, 0.45, 0.6] },
    sky: { time: 22 * 3600, fog: [0.12, 0.15, 0.22], density: 0.008, ground: [0.1, 0.12, 0.16], cliff: [0.11, 0.13, 0.19] }
  },
  garden: {
    key: 'garden',
    name: 'Overgrown Garden',
    blurb: 'Mossy brick tops on thick earth with blue crystals hanging beneath and vines spilling over every edge; blossoming acacias, grass, ferns and mushrooms. Afternoon light.',
    body: hex(0x5a4532),
    top: { color: [0.95, 1, 0.92], floor: 'mossy_keystone', tile: 4 },
    side: { color: [0.62, 0.55, 0.45], floor: 'mossy_keystone', tile: 3 },
    band: { h: 0.07, s: { color: hex(0x35502a), rough: 0.95 } }, // a thin dark-moss lip, not a painted line
    // On the Terrace mesh the layers are grey Flagstone rock, each a shade darker going down, so the walkable mossy
    // top reads apart from what holds it up.
    under: [
      { inset: 0.3, h: 1.1, s: { color: hex(0x4a3726) }, mesh: { color: [0.78, 0.78, 0.8], floor: 'grey_flagstone', tile: 3 } },
      { inset: 1.2, h: 0.9, s: { color: hex(0x3b2b1e) }, mesh: { color: [0.58, 0.58, 0.61], floor: 'grey_flagstone', tile: 3 } },
      { inset: 2.3, h: 0.6, s: { color: hex(0x2e2218) }, mesh: { color: [0.42, 0.42, 0.45], floor: 'grey_flagstone', tile: 3 } }
    ],
    roof: { body: hex(0x4a3a2c), top: { color: [0.9, 1, 0.88], floor: 'mossy_keystone', tile: 3 }, trim: hex(0x6fa34f) },
    // Late afternoon (16:00): bright enough to read the art, the glows still show. A light haze, not night fog.
    sky: { time: 16 * 3600, fog: hex(0x9fb9b2), density: 0.0035, ground: hex(0x2f4a36), cliff: hex(0x56685f) },
    // The fight runs from late afternoon to night: 16:00 on the Terrace, about 18:00, 19:50, then 21:40 on the Crown.
    dusk: { time: 21.7 * 3600, fog: hex(0x1d2a44), density: 0.006 },
    floor: { color: [0.55, 0.62, 0.5], floor: 'mossy_keystone', tile: 6 },
    // Swamp water over a bed that darkens away from land (make-camp.mjs): see-through, a little sheen.
    water: { color: hex(0x0f201c), rough: 0.85, metallic: 0, alpha: 0.5 },
    swamp: ['fantasy/swamp_ground', 'fantasy/camp_flagstones'],
    crystals: true
  }
}

// ---------------- Visual-only parts ----------------

/** A visual-only piece: a box, or a plane (w along its local X, h along its local Y). `flat` lays a plane down. */
export type LookPart = {
  kind: 'box' | 'plane'
  x: number
  y: number
  z: number
  w: number
  h: number
  d: number
  /** Layout yaw (local +X = world (cos yaw, sin yaw)), like layout.ts. */
  yaw: number
  /** A plane lying flat (facing up) instead of standing upright. */
  flat?: boolean
  s: Surface
  /** Texture repeats along w and h (planes with a floor texture). */
  uv?: [number, number]
  /** The tier it belongs to (its top and sides tint when the tier charges); -1 for the approach. */
  tier: number
  role: 'top' | 'side' | 'band' | 'under' | 'roof' | 'ground'
}

const rad = (d: number) => (d * Math.PI) / 180
/**
 * The gap that keeps a part's face off the face under it. Neighbouring pad segments overlap a little (no seams), so
 * their tops would be coplanar where they overlap and flicker: odd segments sit a further STAGGER up (and their
 * under layers a little lower and narrower), so no two faces ever share a plane.
 */
const LIFT = 0.02
const STAGGER = 0.025
/** The scene floor's textured plane: above the ground box (top 0.05 m, level.ts), under the camp's flagstones. */
export const FLOOR_Y = 0.08
/** The swamp's water surface: under the land (FLOOR_Y), over the bed (make-camp.mjs BED_Y 0.015). */
export const WATER_Y = 0.055

type Seg = { x: number; y: number; z: number; w: number; wIn: number; d: number; yaw: number; first: boolean; last: boolean; open: boolean }

/** A pad cut into the same segments as arena.ts padBoxes (centre at slab mid-height), with what the parts need. */
function segments(p: Pad, center: { x: number; z: number }, slab: number, step: number): Seg[] {
  const y = p.y - slab / 2
  if (p.kind === 'box') return [{ x: p.x, y, z: p.z, w: p.w, wIn: p.w, d: p.d, yaw: p.yawDeg, first: true, last: true, open: false }]
  const span = Math.min(360, p.a1 - p.a0)
  const n = Math.max(1, Math.ceil(span / step))
  const st = span / n
  const rm = (p.rIn + p.rOut) / 2
  const open = span < 360
  const out: Seg[] = []
  for (let i = 0; i < n; i++) {
    const a = p.a0 + st * (i + 0.5)
    out.push({
      x: center.x + rm * Math.cos(rad(a)),
      y,
      z: center.z + rm * Math.sin(rad(a)),
      w: 2 * p.rOut * Math.sin(rad(st) / 2) + 0.06,
      wIn: 2 * p.rIn * Math.sin(rad(st) / 2) + 0.06,
      d: p.rOut - p.rIn,
      yaw: a + 90,
      first: open && i === 0,
      last: open && i === n - 1,
      open
    })
  }
  return out
}

/** Local (lx along the segment, lz across it: +lz points to the centre for arcs) to world. */
const at = (s: { x: number; z: number; yaw: number }, lx: number, lz: number) => {
  const c = Math.cos(rad(s.yaw)), sn = Math.sin(rad(s.yaw))
  return { x: s.x + lx * c - lz * sn, z: s.z + lx * sn + lz * c }
}

/**
 * Every visual-only part of look `look` for the layout `L`: pad tops, side faces and edge bands (all pads, the
 * approach too), stepped undersides (floating tiers 0-3 only) and shelter roof tops. Empty for a look without tops.
 * `slab` is arena.ts SLAB, `step` its ARC_STEP (passed in: this module imports nothing at runtime).
 */
export function buildLookParts(L: typeof Layout, look: Look, slab: number, step: number): LookPart[] {
  const out: LookPart[] = []
  if (!look.top) return out
  const T = look.top, S = look.side ?? look.top
  const uv = (s: Surface, w: number, h: number): [number, number] | undefined => (s.floor ? [w / (s.tile ?? 4), h / (s.tile ?? 4)] : undefined)
  if (look.floor) {
    const depth = L.SCENE_SIZE - L.SCENE_MIN_Z
    // The swamp: only the water surface here (the land and the bed are the swamp models).
    if (look.water) out.push({ kind: 'plane', flat: true, x: L.SCENE_SIZE / 2, y: WATER_Y, z: L.SCENE_MIN_Z + depth / 2, w: L.SCENE_SIZE, h: depth, d: 0, yaw: 0, s: look.water, tier: -2, role: 'ground' })
    else out.push({ kind: 'plane', flat: true, x: L.SCENE_SIZE / 2, y: FLOOR_Y, z: L.SCENE_MIN_Z + depth / 2, w: L.SCENE_SIZE, h: depth, d: 0, yaw: 0, s: look.floor, uv: uv(look.floor, L.SCENE_SIZE, depth), tier: -2, role: 'ground' })
  }
  for (const p of L.PADS) {
    if (p.mesh && look.top) continue // one generated model draws it (padMesh, pathMesh)
    let k = 0
    for (const g of segments(p, L.CENTER, slab, step)) {
      const top = g.y + slab / 2
      const odd = k++ % 2 === 1
      const lift = LIFT + (odd ? STAGGER : 0)
      // The top, lying flat over the collider (which the look hides: these parts are every visible face).
      out.push({ kind: 'plane', flat: true, x: g.x, y: top + lift, z: g.z, w: g.w, h: g.d, d: 0, yaw: g.yaw, s: T, uv: uv(T, g.w, g.d), tier: p.tier, role: 'top' })
      // The slab's underside (floating tiers; under the stepped layers it is hidden inside them).
      if (p.tier >= 0) out.push({ kind: 'plane', flat: true, x: g.x, y: top - slab - lift, z: g.z, w: g.w, h: g.d, d: 0, yaw: g.yaw, s: S, uv: uv(S, g.w, g.d), tier: p.tier, role: 'side' })
      // Side faces: outer (-lz) and inner (+lz); for box pads and arc ends the end faces too.
      const faces: { lx: number; lz: number; w: number; yaw: number }[] = [
        { lx: 0, lz: -(g.d / 2 + LIFT), w: g.w, yaw: g.yaw },
        { lx: 0, lz: g.d / 2 + LIFT, w: g.wIn, yaw: g.yaw }
      ]
      if (p.kind === 'box' || g.first) faces.push({ lx: -(g.w / 2 + LIFT) + (p.kind === 'box' ? 0 : 0.03), lz: 0, w: g.d, yaw: g.yaw + 90 })
      if (p.kind === 'box' || g.last) faces.push({ lx: g.w / 2 + LIFT - (p.kind === 'box' ? 0 : 0.03), lz: 0, w: g.d, yaw: g.yaw + 90 })
      for (const f of faces) {
        const c = at(g, f.lx, f.lz)
        // Tall enough to meet the lifted top and bottom (the hidden collider would show through a gap).
        const sh = slab + 2 * lift
        out.push({ kind: 'plane', x: c.x, y: g.y, z: c.z, w: f.w, h: sh, d: 0, yaw: f.yaw, s: S, uv: uv(S, f.w, sh), tier: p.tier, role: 'side' })
        if (look.band) {
          const b = look.band, k = 1 + LIFT * 2 / Math.max(0.01, Math.hypot(f.lx, f.lz))
          const cb = at(g, f.lx * k, f.lz * k)
          out.push({ kind: 'plane', x: cb.x, y: top + lift - b.h / 2, z: cb.z, w: f.w, h: b.h, d: 0, yaw: f.yaw, s: b.s, tier: p.tier, role: 'band' })
        }
      }
      // The stepped underside: floating tiers only (the approach steps stand on the ground).
      if (p.tier < 0) continue
      let yTop = top - slab
      for (const u of look.under) {
        const d = Math.max(0.6, g.d - 2 * u.inset)
        // Arcs: the chord at the layer's outer radius (segments still meet); boxes: inset all round.
        let w = p.kind === 'box' ? Math.max(0.6, g.w - 2 * u.inset) : (g.w - 0.06) * ((p.rOut - u.inset) / p.rOut) + 0.06
        let lx = 0
        if (g.first) (w -= u.inset), (lx += u.inset / 2)
        if (g.last) (w -= u.inset), (lx -= u.inset / 2)
        const c = at(g, lx, 0)
        const dz = odd ? 0.05 : 0, dy = odd ? STAGGER : 0
        out.push({ kind: 'box', x: c.x, y: yTop - u.h / 2 - dy, z: c.z, w: Math.max(0.4, w), h: u.h, d: d - dz, yaw: g.yaw, s: u.s, tier: p.tier, role: 'under' })
        yTop -= u.h
      }
    }
  }
  // Shelter roofs: a textured top on every roof slab.
  if (look.roof.top) {
    for (const s of L.SHELTERS as Shelter[]) {
      const k = s.shape
      if (k.kind !== 'box' || !(s.look === 'arch' || s.look === 'slab')) continue
      out.push({ kind: 'plane', flat: true, x: k.x, y: k.y1 + LIFT, z: k.z, w: k.w, h: k.d, d: 0, yaw: k.yawDeg, s: look.roof.top, uv: uv(look.roof.top, k.w, k.d), tier: s.tier, role: 'roof' })
    }
  }
  return out
}

// ---------------- Pad meshes ----------------

/** One part of a pad mesh: its node under the model's root, its surface, and whether it tints when its tier charges. */
export type PadMeshNode = { path: string; s: Surface; tint: boolean }

/**
 * A meshed pad (layout.ts `mesh`, a full ring) in look `look`: the model tools/make-pads.mjs builds for it
 * (Assets.model(model), its origin at the ring's centre on the pad's top) and the surface of each of its nodes. The
 * model bakes each surface in (colour, texture, one repeat every `tile` m in its UVs), so a node override needs no
 * tiling. Null for a look without textured tops (the pad stays its boxes).
 */
export function padMesh(p: Pad, look: Look): { model: string; root: string; nodes: PadMeshNode[] } | null {
  if (p.kind !== 'arc' || !p.mesh || !look.top) return null
  return meshSpec(p.mesh, look)
}

/**
 * Every platform of look `look` drawn as a model: one entry per meshed pad (a ring, or one arc of a tier), with its
 * model (shared by all the arcs with the same `mesh` name: they are the same shape), the turn round CENTER that puts it
 * in place (`yaw`, layout degrees: the model's arc is built centred on angle 0) and the arc it draws. The model's origin
 * is CENTER at the pad's top (y). Empty for a look without textured tops.
 */
export function padMeshes(L: typeof Layout, look: Look): { model: string; root: string; nodes: PadMeshNode[]; tier: number; y: number; yaw: number; arc: Extract<Pad, { kind: 'arc' }>; span: number }[] {
  if (!look.top) return []
  const out: ReturnType<typeof padMeshes> = []
  for (const p of L.PADS) {
    if (p.kind !== 'arc' || !p.mesh) continue
    const span = Math.min(360, p.a1 - p.a0)
    out.push({ ...meshSpec(p.mesh, look), tier: p.tier, y: p.y, yaw: span >= 360 ? 0 : (p.a0 + p.a1) / 2, arc: p, span })
  }
  // One shape per model: every arc that shares a `mesh` must be the same arc (radii and span), only turned.
  const shape = new Map<string, string>()
  for (const m of out) {
    const k = `${m.arc.rIn}/${m.arc.rOut}/${m.span.toFixed(4)}`
    if ((shape.get(m.model) ?? k) !== k) throw new Error(`${m.model}: arcs of different shapes share one mesh name`)
    shape.set(m.model, k)
  }
  return out
}

function meshSpec(mesh: string, look: Look): { model: string; root: string; nodes: PadMeshNode[] } {
  if (!look.top) throw new Error('a pad mesh needs a textured look')
  const T = look.top, S = look.side ?? look.top
  const root = `${mesh}_${look.key}`
  const nodes: PadMeshNode[] = [
    { path: `${root}/top`, s: T, tint: true },
    { path: `${root}/side`, s: S, tint: true }
  ]
  if (look.band) nodes.push({ path: `${root}/band`, s: look.band.s, tint: false })
  look.under.forEach((u, i) => nodes.push({ path: `${root}/under${i}`, s: u.mesh ?? u.s, tint: false }))
  return { model: `pads/${root}`, root, nodes }
}

/**
 * The approach path (layout.ts APPROACH_PATH: the curved path and its stair) in look `look`: the model
 * tools/make-pads.mjs builds for it, placed at the world origin (its vertices are world positions), with a textured top
 * (treads), side (walls, risers) and under (the stair's slanted underside, in the Terrace's rock). Null for a look
 * without textured tops (the path stays its boxes).
 */
export function pathMesh(L: typeof Layout, look: Look): { model: string; root: string; nodes: PadMeshNode[] } | null {
  if (!look.top) return null
  const root = `${L.APPROACH_PATH.mesh}_${look.key}`
  const rock = look.under[0] ? look.under[0].mesh ?? look.under[0].s : look.side ?? look.top
  return {
    model: `pads/${root}`,
    root,
    nodes: [
      { path: `${root}/top`, s: look.top, tint: false },
      { path: `${root}/side`, s: look.side ?? look.top, tint: false },
      { path: `${root}/under`, s: rock, tint: false } // the stair's slanted underside: the Terrace's rock
    ]
  }
}

/**
 * The sky of look `look` while the fight is on tier `tier` (0 Terrace .. lastTier Crown): `sky` on the Terrace,
 * `dusk` on the last tier, evenly in between. Times are seconds since midnight.
 */
export function skyAt(look: Look, tier: number, lastTier = 3): { time: number; fog: RGB; density: number } {
  const d = look.dusk
  if (!d) return { time: look.sky.time, fog: look.sky.fog, density: look.sky.density }
  const k = Math.max(0, Math.min(1, tier / lastTier))
  const mix = (a: number, b: number) => a + (b - a) * k
  return { time: mix(look.sky.time, d.time), fog: [0, 1, 2].map((i) => mix(look.sky.fog[i], d.fog[i])) as RGB, density: mix(look.sky.density, d.density) }
}

/** How far below a tier's surface its look's underside reaches (m): the slab plus every under layer. */
export const undersideDepth = (look: Look, slab: number) => slab + look.under.reduce((a, u) => a + u.h, 0) + (look.under.length ? STAGGER : 0)
