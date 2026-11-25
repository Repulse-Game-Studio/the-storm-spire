// Level data for The Storm Spire. No runtime imports (tests load this with `node --test`).
//
// Conventions
//  - The arena is 96 x 96 m (6 x 6 parcels, z 0..96) plus the base-camp row south of it (6 x 1 parcels, z -16..0):
//    the scene is 96 x 112 m. Arena centre CENTER (open sky: no centre column; the eye hovers there).
//    Radii below are the original 64 m layout x SPREAD. Tiers are 12 m apart (TIER_Y).
//  - Arc pads: degrees, 0 = +X (east), counter-clockwise toward +Z, around CENTER. a0 < a1, a1 may exceed 360 (wraps).
//  - Box pads/blockers: x,z is the box CENTRE, w along local X, d along local Z, rotated by yawDeg about +Y with
//    the same sense as the arcs: local +X points at world (cos yaw, sin yaw), local +Z at (-sin yaw, cos yaw).
//  - "South" is -Z: the base camp sits in the south row, a walk from the trail up to the gate on the Terrace's edge.
//
//  Top-down sketch (north = +Z up), radii before SPREAD:
//    Terrace  r13-24  arcs [40,140] [160,200] [220,380]   gaps 140-160, 200-220, 20-40
//    Gallery  r9-17   arcs [10,80] [110,170] [200,260] [290,350], bridges across the 4 gaps
//    Ramparts r6-12   6 box platforms at 30,90,150,210,270,330 deg
//    Crown    r3-7    full ring around the open centre

export type Pad =
  | { tier: number; kind: 'arc'; y: number; rIn: number; rOut: number; a0: number; a1: number }
  | { tier: number; kind: 'box'; y: number; x: number; z: number; w: number; d: number; yawDeg: number }
export type Blocker =
  | { kind: 'cyl'; x: number; z: number; r: number; y0: number; y1: number }
  | { kind: 'box'; x: number; z: number; w: number; d: number; yawDeg: number; y0: number; y1: number }
/** `shape` is the roof (arch, slab) or the wall (parapet, stub); `back` is a roof shelter's centre-facing back wall. */
export type Shelter = { tier: number; shape: Blocker; back?: Blocker; look: 'arch' | 'slab' | 'parapet' | 'stub' }
export type Vent = { tier: number; to: number; x: number; z: number; r: number; y: number }

export const SCENE_SIZE = 96 // the scene's width (6 parcels) and its north edge; the arena parcels run z 0..96
/** The scene's south edge: one more row of parcels (z -16..0) holds the base camp and the walk to the trail. */
export const SCENE_MIN_Z = -16
/**
 * The cliff wall along the whole scene edge (level.ts draws it, decor.ts stands the crags in front of it). Clients draw
 * their own terrain with trees around a scene's parcels (a deployed World too) and a scene can't switch it off, so the
 * wall must be taller than any eye in the arena: from the Crown (TIER_Y[3]) you then only see sky over it.
 */
export const RIM_WALL_H = 50
export const CENTER = { x: 48, z: 48 } as const
/** Horizontal spread of the whole arena around CENTER (1 = the original 64 m layout). Horizontal only: heights come from TIER_Y. */
export const SPREAD = 1.5
/** Tier surface heights, 12 m apart. Everything vertical (vents, roofs, entries, runes, the eye) derives from these. */
export const TIER_Y: number[] = [4, 16, 28, 40]
export const TIER_NAMES: string[] = ['Terrace', 'Gallery', 'Ramparts', 'Crown']

const S = SPREAD
const rad = (d: number) => (d * Math.PI) / 180
/** Point at radius r (already spread), angle deg around CENTER. */
const pol = (r: number, deg: number) => ({ x: CENTER.x + r * Math.cos(rad(deg)), z: CENTER.z + r * Math.sin(rad(deg)) })
/** Box tangent to the ring at angle deg (long side along the ring). */
const tangentYaw = (deg: number) => deg + 90

const arc = (tier: number, rIn: number, rOut: number, a0: number, a1: number): Pad => ({ tier, kind: 'arc', y: TIER_Y[tier], rIn, rOut, a0, a1 })

// ---- Pads -------------------------------------------------------------------------------------------------
// Terrace gaps (centred on 30, 150 and 210 deg) are narrowed in degrees by 1/S so they stay the same jumpable
// width in metres (~4.5 m at the inner edge).
const TG = 10 / S // half-width of each gap, degrees
const TERRACE: Pad[] = [
  arc(0, 13 * S, 24 * S, 30 + TG, 150 - TG),
  arc(0, 13 * S, 24 * S, 150 + TG, 210 - TG),
  arc(0, 13 * S, 24 * S, 210 + TG, 390 - TG),
]

const GALLERY_ARCS: [number, number][] = [[10, 80], [110, 170], [200, 260], [290, 350]]
const GALLERY: Pad[] = GALLERY_ARCS.map(([a, b]) => arc(1, 9 * S, 17 * S, a, b))
// 2 m-wide bridges across the 4 gaps (gap centres 95, 185, 275, 0)
const BRIDGES: Pad[] = [95, 185, 275, 0].map((g): Pad => {
  const c = pol(13 * S, g)
  return { tier: 1, kind: 'box', y: TIER_Y[1], x: c.x, z: c.z, w: 8.5 * S, d: 2, yawDeg: tangentYaw(g) }
})

const RAMPART_ANGLES = [30, 90, 150, 210, 270, 330]
const RAMPARTS: Pad[] = RAMPART_ANGLES.map((g): Pad => {
  const c = pol(9 * S, g)
  return { tier: 2, kind: 'box', y: TIER_Y[2], x: c.x, z: c.z, w: 7 * S, d: 6 * S, yawDeg: tangentYaw(g) }
})

const CROWN: Pad[] = [arc(3, 3.5 * S, 7 * S, 0, 360)] // inner 5.25 m: the Tempest Titan (look.ts TITAN.scale) rises through it

// Approach: the base camp in the south row, a flagstone path north to the foot of the trail, then a stepped trail up
// to the Terrace gate, walked and hopped (no updraft: the old base-camp vent flung you over the Terrace). Four 0.8 m
// steps (a single jump) climb the 4 m; each step runs 1 m on under the next one so there are no gaps, and the last one
// runs under the Terrace. The camp and the path sit 6 cm proud of the floor so their stone shows over the ground.
const TERRACE_SOUTH_Z = CENTER.z - 24 * S // the Terrace's outer edge, due south
const AZ = TERRACE_SOUTH_Z - 9 // the trail starts 9 m south of the Terrace edge
const STEP_RISE = TIER_Y[0] / 5 // 0.8 m
const STEP_TREAD = 5 / 4 // the 5 m between the trail's foot pad and the Terrace edge, over 4 steps
const CAMP_Z = SCENE_MIN_Z + 11 // the base camp's centre: a 12 x 8 m flagged plaza (the cliff rim behind it)
const FLAG_Y = 0.06
const PATH_Z0 = CAMP_Z + 4 // the path runs from the plaza's north edge …
const PATH_Z1 = AZ + 4 // … to the first step
const APPROACH: Pad[] = [
  { tier: -1, kind: 'box', y: FLAG_Y, x: CENTER.x, z: CAMP_Z, w: 12, d: 8, yawDeg: 0 },
  { tier: -1, kind: 'box', y: FLAG_Y, x: CENTER.x, z: (PATH_Z0 + PATH_Z1) / 2, w: 4.5, d: PATH_Z1 - PATH_Z0, yawDeg: 0 },
  ...[1, 2, 3, 4].map((i): Pad => {
    const z0 = AZ + 4 + (i - 1) * STEP_TREAD
    return { tier: -1, kind: 'box', y: i * STEP_RISE, x: CENTER.x, z: z0 + (STEP_TREAD + 1) / 2, w: 5, d: STEP_TREAD + 1, yawDeg: 0 }
  }),
]

export const PADS: Pad[] = [...APPROACH, ...TERRACE, ...GALLERY, ...BRIDGES, ...RAMPARTS, ...CROWN]

// ---- Shelters -----------------------------------------------------------------------------------------------
const roof = (tier: number, r: number, deg: number, w: number, d: number, up: number, thick: number, look: Shelter['look']): Shelter => {
  const c = pol(r, deg)
  const y = TIER_Y[tier]
  return { tier, look, shape: { kind: 'box', x: c.x, z: c.z, w, d, yawDeg: tangentYaw(deg), y0: y + up, y1: y + up + thick } }
}
const wall = (tier: number, r: number, deg: number, w: number, d: number, h: number, look: Shelter['look']): Shelter => roof(tier, r, deg, w, d, 0, h, look)
/** Back-wall thickness of a lean-to. */
export const BACK_WALL = 0.4
/**
 * A lean-to: a roof plus a solid back wall on its centre-facing (inner) edge, from the tier floor up to the roof top,
 * as wide as the roof. The eye hovers over the centre, so the wall and roof together hide everything under the roof;
 * the open side faces outward.
 */
const leanTo = (tier: number, r: number, deg: number, w: number, d: number, up: number, thick: number, look: Shelter['look']): Shelter => {
  const s = roof(tier, r, deg, w, d, up, thick, look)
  const c = pol(r - d / 2 + BACK_WALL / 2, deg)
  const y = TIER_Y[tier]
  return { ...s, back: { kind: 'box', x: c.x, z: c.z, w, d: BACK_WALL, yawDeg: tangentYaw(deg), y0: y, y1: y + up + thick } }
}

export const SHELTERS: Shelter[] = [
  // Terrace: stone arches (roof slab 3 m up, 0.5 thick) with a back wall towards the centre
  leanTo(0, 19 * S, 80, 4 * S, 3 * S, 3, 0.5, 'arch'),
  leanTo(0, 19 * S, 180, 4 * S, 3 * S, 3, 0.5, 'arch'),
  leanTo(0, 19 * S, 300, 4 * S, 3 * S, 3, 0.5, 'arch'),
  // Gallery: collapsed roof slabs leaning on a back wall
  leanTo(1, 13 * S, 60, 4 * S, 3 * S, 2.5, 0.5, 'slab'),
  leanTo(1, 13 * S, 120, 4 * S, 3 * S, 2.5, 0.5, 'slab'),
  leanTo(1, 13 * S, 230, 4 * S, 3 * S, 2.5, 0.5, 'slab'),
  // Ramparts: parapet walls, set in from the platforms' outer edge so there's floor to hide on behind them
  wall(2, 10.5 * S, 90, 4.5 * S, 0.8, 2.5, 'parapet'),
  wall(2, 10.5 * S, 270, 4.5 * S, 0.8, 2.5, 'parapet'),
  // Crown: stub walls
  wall(3, 5.5 * S, 60, 3.2 * S, 1, 2.5, 'stub'),
  wall(3, 5.5 * S, 240, 3.2 * S, 1, 2.5, 'stub'),
]

/** Everything that blocks line of sight (the eye's beams, and your spells: cover works both ways). Shelters only. */
export const BLOCKERS: Blocker[] = SHELTERS.flatMap((s) => (s.back ? [s.shape, s.back] : [s.shape]))

// ---- Vents, runes, entries ---------------------------------------------------------------------------

// Vents keep their 1.5 m radius; each sits just outside its destination tier's pads (outer edge + 0.75 m) so the
// lift never meets a slab underside, then you step on.
const VENT_R = 1.5
const vent = (tier: number, to: number, r: number, deg: number): Vent => ({ tier, to, ...pol(r, deg), r: VENT_R, y: TIER_Y[tier] })
export const VENTS: Vent[] = [
  // Terrace -> Gallery: just outside the Gallery's outer edge
  vent(0, 1, 17 * S + VENT_R + 0.75, 45), vent(0, 1, 17 * S + VENT_R + 0.75, 135), vent(0, 1, 17 * S + VENT_R + 0.75, 230),
  // Gallery -> Ramparts: outboard of the rampart platforms (~12.5 * S), on the Gallery
  vent(1, 2, 12.5 * S + VENT_R + 0.5, 40), vent(1, 2, 12.5 * S + VENT_R + 0.5, 150), vent(1, 2, 12.5 * S + VENT_R + 0.5, 210), vent(1, 2, 12.5 * S + VENT_R + 0.5, 340),
  // Ramparts -> Crown: just outside the Crown ring
  vent(2, 3, 7 * S + VENT_R + 0.6, 90), vent(2, 3, 7 * S + VENT_R + 0.6, 270),
]

const spot = (tier: number, r: number, deg: number) => ({ tier, ...pol(r * S, deg) })
export const RUNE_SPOTS: { tier: number; x: number; z: number }[] = [
  spot(0, 16, 60), spot(0, 16, 110), spot(0, 16, 170), spot(0, 16, 250), spot(0, 16, 330),
  spot(1, 14, 30), spot(1, 14, 130), spot(1, 14, 240), spot(1, 14, 320),
  spot(2, 9, 90), spot(2, 9, 150), spot(2, 9, 270), spot(2, 9, 330),
  spot(3, 5, 0), spot(3, 5, 90), spot(3, 5, 180), spot(3, 5, 270),
]

const E = (tier: number, r: number, deg: number) => { const p = pol(r * S, deg); return { x: p.x, y: TIER_Y[tier], z: p.z } }
export const ENTRIES: { x: number; y: number; z: number }[][] = [
  [E(0, 17, 50), E(0, 17, 125), E(0, 17, 235)],
  [E(1, 12.5, 40), E(1, 12.5, 125), E(1, 12.5, 225), E(1, 12.5, 315)],
  [E(2, 9, 90), E(2, 9, 210), E(2, 9, 330)],
  [E(3, 5, 0), E(3, 5, 180)],
]

export const SPAWN = { x: CENTER.x, y: 0, z: CAMP_Z }
/** The path from the camp to the trail (decor.ts lines it with ruins). */
export const CAMP_PATH = { x: CENTER.x, z0: PATH_Z0, z1: AZ, w: 4.5 }
export const GATE = { x: CENTER.x, z: TERRACE_SOUTH_Z + 2, w: 8, d: 4, y: 4 } // stepping in starts the fight
export const TERRACE_START = { x: CENTER.x, y: 4, z: TERRACE_SOUTH_Z + 6 } // Retry lands here

// ---- Onboarding: the gate beam (the gate marker floats inside it) ----
/** A tall soft light beam over the GATE while you're in the lobby. */
export const GATE_BEAM = { x: GATE.x, z: GATE.z, y: GATE.y, h: 24, r: 1.6 }

/** Smallest distance from CENTER of any point on a tier's pads (arc rIn, or a box's nearest point); Infinity if none. */
export function tierInnerR(tier: number): number {
  let r = Infinity
  for (const p of PADS) {
    if (p.tier !== tier) continue
    if (p.kind === 'arc') {
      r = Math.min(r, p.rIn)
      continue
    }
    // CENTER in the box's local frame (same yaw convention as rules.ts), clamped onto the box.
    const c = Math.cos(rad(p.yawDeg)), s = Math.sin(rad(p.yawDeg))
    const dx = CENTER.x - p.x, dz = CENTER.z - p.z
    const lx = dx * c + dz * s, lz = -dx * s + dz * c
    const qx = Math.max(-p.w / 2, Math.min(p.w / 2, lx)), qz = Math.max(-p.d / 2, Math.min(p.d / 2, lz))
    r = Math.min(r, Math.hypot(lx - qx, lz - qz))
  }
  return r
}

/** Largest distance from CENTER of any point on a tier's pads (arc rOut, or a box's farthest corner); 0 if none. */
export function tierOuterR(tier: number): number {
  let r = 0
  for (const p of PADS) {
    if (p.tier !== tier) continue
    if (p.kind === 'arc') {
      r = Math.max(r, p.rOut)
      continue
    }
    const c = Math.cos(rad(p.yawDeg)), s = Math.sin(rad(p.yawDeg))
    for (const [lx, lz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const x = p.x + (lx * p.w / 2) * c - (lz * p.d / 2) * s
      const z = p.z + (lx * p.w / 2) * s + (lz * p.d / 2) * c
      r = Math.max(r, Math.hypot(x - CENTER.x, z - CENTER.z))
    }
  }
  return r
}
