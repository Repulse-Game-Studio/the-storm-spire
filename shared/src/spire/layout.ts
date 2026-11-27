// Level data for The Storm Spire. No runtime imports (tests load this with `node --test`).
//
// Conventions
//  - The arena is 96 x 96 m (6 x 6 parcels, z 0..96) plus the base-camp row south of it (6 x 1 parcels, z -16..0):
//    the scene is 96 x 112 m. Arena centre CENTER (open sky: no centre column; the Titan hovers there).
//    Radii below are metres from CENTER. Tiers are 12 m apart (TIER_Y).
//  - Arc pads: degrees, 0 = +X (east), counter-clockwise toward +Z, around CENTER. a0 < a1, a1 may exceed 360 (wraps).
//  - Box pads/blockers: x,z is the box CENTRE, w along local X, d along local Z, rotated by yawDeg about +Y with
//    the same sense as the arcs: local +X points at world (cos yaw, sin yaw), local +Z at (-sin yaw, cos yaw).
//  - "South" is -Z: the base camp sits in the south row, a walk under the outer rings to the gate on the Terrace.
//
//  The Bowl: the tiers are stands around the Titan, each one higher AND further out than the last, so no tier roofs
//  another and the room grows as the fight climbs. Top-down (north = +Z up):
//    Terrace  r6-17     arcs [38,142] [158,202] [218,382]   (gaps at 30, 150, 210)   around the 6 m pit
//    Gallery  r18.5-27  4 arcs, 14 deg gaps at 0, 90, 180, 270
//    Ramparts r29.5-36  6 platforms centred on 30, 90 ... 330, 6 deg gaps
//    Crown    r38-44    full ring along the cliff
//  Vents sit on a tier's OUTER edge and lift you beside the next tier's inner edge (1.5-2 m across).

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
/** Tier surface heights, 12 m apart. Everything vertical (vents, roofs, entries, runes, the eye) derives from these. */
export const TIER_Y: number[] = [4, 16, 28, 40]
export const TIER_NAMES: string[] = ['Terrace', 'Gallery', 'Ramparts', 'Crown']

const rad = (d: number) => (d * Math.PI) / 180
/** Point at radius r (already spread), angle deg around CENTER. */
const pol = (r: number, deg: number) => ({ x: CENTER.x + r * Math.cos(rad(deg)), z: CENTER.z + r * Math.sin(rad(deg)) })
/** Box tangent to the ring at angle deg (long side along the ring). */
const tangentYaw = (deg: number) => deg + 90

const arc = (tier: number, rIn: number, rOut: number, a0: number, a1: number): Pad => ({ tier, kind: 'arc', y: TIER_Y[tier], rIn, rOut, a0, a1 })

// ---- Pads -------------------------------------------------------------------------------------------------
/** Arcs [a0, a1] split by gaps of `gap` degrees centred on each angle in `at` (a0..a1 wrap past 360 allowed). */
const ring = (tier: number, rIn: number, rOut: number, a0: number, a1: number, at: number[], gap: number): Pad[] => {
  const cuts = at.map((a) => (a < a0 ? a + 360 : a)).filter((a) => a > a0 && a < a1).sort((p, q) => p - q)
  const out: Pad[] = []
  let from = a0
  for (const c of cuts) {
    out.push(arc(tier, rIn, rOut, from, c - gap / 2))
    from = c + gap / 2
  }
  out.push(arc(tier, rIn, rOut, from, a1))
  return out
}
/** `n` equal arcs around the ring, centred on offset + k * 360/n, with `gap` degrees between them. */
const split = (tier: number, rIn: number, rOut: number, n: number, gap: number, offset: number): Pad[] =>
  Array.from({ length: n }, (_, k) => {
    const c = offset + (k * 360) / n
    return arc(tier, rIn, rOut, c - 180 / n + gap / 2, c + 180 / n - gap / 2)
  })

// Terrace gaps are 16 deg: 4.7 m at the outer edge, 1.7 m at the pit.
export const TERRACE_R = { rIn: 6, rOut: 17 }
const TERRACE: Pad[] = ring(0, TERRACE_R.rIn, TERRACE_R.rOut, 38, 382, [150, 210], 16)
const GALLERY: Pad[] = ring(1, 18.5, 27, 7, 353, [90, 180, 270], 14) // gaps 4.5 m at the inner edge, 6.6 m outside
const RAMPARTS: Pad[] = split(2, 29.5, 36, 6, 6, 30) // gaps 3.1-3.8 m
const CROWN: Pad[] = [arc(3, 38, 44, 0, 360)] // along the cliff: the outer edge is 4 m from the scene edge

// Approach: the base camp in the south row, a flagstone path north to the foot of the trail, then a stepped trail up
// to the Terrace gate, walked and hopped (no updraft: one here would fling you over the Terrace). Four 0.8 m
// steps (a single jump) climb the 4 m; each step runs 1 m on under the next one so there are no gaps, and the last one
// runs under the Terrace. The camp and the path sit 15 cm proud of the floor so their stone shows over the ground.
const TERRACE_SOUTH_Z = CENTER.z - TERRACE_R.rOut // the Terrace's outer edge, due south
const AZ = TERRACE_SOUTH_Z - 9 // the trail starts 9 m south of the Terrace edge
const STEP_RISE = TIER_Y[0] / 5 // 0.8 m
const STEP_TREAD = 5 / 4 // the 5 m between the trail's foot pad and the Terrace edge, over 4 steps
const CAMP_Z = SCENE_MIN_Z + 11 // the base camp's centre: a 12 x 8 m flagged plaza (the cliff rim behind it)
const FLAG_Y = 0.15 // clear of the ground box (top 0.05) and a look's textured floor (looks.ts FLOOR_Y 0.08)
const PATH_Z0 = CAMP_Z + 4 // the path runs from the plaza's north edge …
const PATH_Z1 = AZ + 4 // … to the first step
/** The path's width (m). */
export const CAMP_PATH_W = 4.5
/**
 * The forest path from the plaza to the first step: a gentle S-bend (east, back west, then straight onto the trail),
 * about 43 m, long enough to read the kit card on the way (hud/kitcard.tsx). Corner points, south to north.
 */
export const CAMP_ROUTE: { x: number; z: number }[] = [
  { x: CENTER.x, z: PATH_Z0 },
  { x: CENTER.x + 8, z: PATH_Z0 + 7 },
  { x: CENTER.x - 7, z: PATH_Z0 + 14.5 },
  { x: CENTER.x, z: PATH_Z1 - 5 },
  { x: CENTER.x, z: PATH_Z1 }
]
/** Layout yaw of a box whose local +Z (its length, `d`) runs from a to b. */
const yawAlong = (a: { x: number; z: number }, b: { x: number; z: number }) => (Math.atan2(-(b.x - a.x), b.z - a.z) * 180) / Math.PI
/**
 * The path's legs and its corner squares as pads. Nothing that overlaps is coplanar (that z-fights): neighbouring legs
 * alternate between two heights (at a sharp bend they overlap well past the corner square), the corners sit above both
 * and the first leg sits above the plaza. 1 cm apart: enough for the depth buffer at walking distance, too little to trip on.
 */
const LEG_Y = [FLAG_Y + 0.01, FLAG_Y + 0.02]
const CORNER_Y = FLAG_Y + 0.03
function routePads(): Pad[] {
  const out: Pad[] = []
  for (let i = 0; i + 1 < CAMP_ROUTE.length; i++) {
    const a = CAMP_ROUTE[i], b = CAMP_ROUTE[i + 1]
    out.push({ tier: -1, kind: 'box', y: LEG_Y[i % 2], x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, w: CAMP_PATH_W, d: Math.hypot(b.x - a.x, b.z - a.z), yawDeg: yawAlong(a, b) })
    if (i > 0) out.push({ tier: -1, kind: 'box', y: CORNER_Y, x: a.x, z: a.z, w: CAMP_PATH_W, d: CAMP_PATH_W, yawDeg: (yawAlong(CAMP_ROUTE[i - 1], a) + yawAlong(a, b)) / 2 })
  }
  return out
}
/**
 * Spots along the camp path every `every` m (from `from` m after the plaza to `to` m before the first step): the
 * point on the path's centre line, the layout yaw of a box lying along the path there (its local +X points across the
 * path, to the walker's right) and a running index. decor.ts and lookdecor.ts line the path with these.
 */
export function routeSpots(every: number, from = 1, to = 0.5): { x: number; z: number; yaw: number; i: number }[] {
  const legs = CAMP_ROUTE.slice(1).map((b, k) => ({ a: CAMP_ROUTE[k], b, len: Math.hypot(b.x - CAMP_ROUTE[k].x, b.z - CAMP_ROUTE[k].z) }))
  const total = legs.reduce((t, l) => t + l.len, 0)
  const out: { x: number; z: number; yaw: number; i: number }[] = []
  for (let d = from, i = 0; d <= total - to; d += every, i++) {
    let left = d, k = 0
    while (k < legs.length - 1 && left > legs[k].len) left -= legs[k++].len
    const { a, b, len } = legs[k]
    const t = Math.min(1, left / len)
    out.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, yaw: yawAlong(a, b), i })
  }
  return out
}
const APPROACH: Pad[] = [
  { tier: -1, kind: 'box', y: FLAG_Y, x: CENTER.x, z: CAMP_Z, w: 12, d: 8, yawDeg: 0 },
  ...routePads(),
  ...[1, 2, 3, 4].map((i): Pad => {
    const z0 = AZ + 4 + (i - 1) * STEP_TREAD
    return { tier: -1, kind: 'box', y: i * STEP_RISE, x: CENTER.x, z: z0 + (STEP_TREAD + 1) / 2, w: 5, d: STEP_TREAD + 1, yawDeg: 0 }
  }),
]

export const PADS: Pad[] = [...APPROACH, ...TERRACE, ...GALLERY, ...RAMPARTS, ...CROWN]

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
  // Terrace: stone arches (roof slab 3 m up, 0.5 thick) with a back wall towards the pit
  leanTo(0, 13, 90, 6, 4.5, 3, 0.5, 'arch'),
  leanTo(0, 13, 180, 6, 4.5, 3, 0.5, 'arch'),
  leanTo(0, 13, 300, 6, 4.5, 3, 0.5, 'arch'),
  // Gallery: collapsed roof slabs leaning on a back wall
  leanTo(1, 23.5, 70, 6, 4.5, 2.5, 0.5, 'slab'),
  leanTo(1, 23.5, 160, 6, 4.5, 2.5, 0.5, 'slab'),
  leanTo(1, 23.5, 250, 6, 4.5, 2.5, 0.5, 'slab'),
  leanTo(1, 23.5, 340, 6, 4.5, 2.5, 0.5, 'slab'),
  // Ramparts: parapet walls on three platforms, with floor behind them out to the edge
  wall(2, 33, 90, 6.75, 0.8, 2.5, 'parapet'),
  wall(2, 33, 210, 6.75, 0.8, 2.5, 'parapet'),
  wall(2, 33, 330, 6.75, 0.8, 2.5, 'parapet'),
  // Crown: four arches along the cliff, between the vents' landings
  leanTo(3, 41.5, 60, 6, 4, 3, 0.5, 'arch'),
  leanTo(3, 41.5, 120, 6, 4, 3, 0.5, 'arch'),
  leanTo(3, 41.5, 240, 6, 4, 3, 0.5, 'arch'),
  leanTo(3, 41.5, 300, 6, 4, 3, 0.5, 'arch'),
]

/** Everything that blocks line of sight (the eye's beams, and your spells: cover works both ways). Shelters only. */
export const BLOCKERS: Blocker[] = SHELTERS.flatMap((s) => (s.back ? [s.shape, s.back] : [s.shape]))

// ---- Vents, runes, entries ---------------------------------------------------------------------------

// Vents keep their 1.5 m radius. Each sits on its tier's outer edge, 1.5-2 m short of the next tier's inner edge, so
// the lift never meets a slab underside; at the top you step outward onto the next tier.
const VENT_R = 1.5
const vent = (tier: number, to: number, r: number, deg: number): Vent => ({ tier, to, ...pol(r, deg), r: VENT_R, y: TIER_Y[tier] })
export const VENTS: Vent[] = [
  // Terrace -> Gallery (inner edge 18.5)
  vent(0, 1, 15.3, 60), vent(0, 1, 15.3, 120), vent(0, 1, 15.3, 240), vent(0, 1, 15.3, 330),
  // Gallery -> Ramparts (inner edge 29.5)
  vent(1, 2, 26.3, 45), vent(1, 2, 26.3, 135), vent(1, 2, 26.3, 225), vent(1, 2, 26.3, 315),
  // Ramparts -> Crown (inner edge 38), on the platforms without a parapet
  vent(2, 3, 35, 30), vent(2, 3, 35, 150), vent(2, 3, 35, 270),
]

/**
 * A vent's lid: an invisible ceiling VENT_LID_ABOVE m over the tier it lifts you to, VENT_LID_R m around the vent, so
 * the lift's momentum (plus a jump or a dash) can't carry you up past your tier toward the next one. level.ts turns a
 * lid's collider on only while you ride its vent (and a moment after), so it never stands in mid-air as a platform.
 */
export const VENT_LID_ABOVE = 5.5
export const VENT_LID_R = 6
export const VENT_LIDS: { x: number; z: number; y: number; r: number }[] = VENTS.map((v) => ({ x: v.x, z: v.z, y: TIER_Y[v.to] + VENT_LID_ABOVE, r: VENT_LID_R }))

const spot = (tier: number, r: number, deg: number) => ({ tier, ...pol(r, deg) })
export const RUNE_SPOTS: { tier: number; x: number; z: number }[] = [
  spot(0, 9, 60), spot(0, 9, 110), spot(0, 9, 180), spot(0, 9, 240), spot(0, 9, 320),
  spot(1, 22.5, 20), spot(1, 22.5, 110), spot(1, 22.5, 200), spot(1, 22.5, 290),
  spot(2, 31, 15), spot(2, 31, 135), spot(2, 31, 255), spot(2, 31, 315),
  spot(3, 40.5, 0), spot(3, 40.5, 90), spot(3, 40.5, 180), spot(3, 40.5, 270),
]

const E = (tier: number, r: number, deg: number) => { const p = pol(r, deg); return { x: p.x, y: TIER_Y[tier], z: p.z } }
export const ENTRIES: { x: number; y: number; z: number }[][] = [
  [E(0, 8.5, 75), E(0, 8.5, 170), E(0, 8.5, 285)],
  [E(1, 20.5, 30), E(1, 20.5, 120), E(1, 20.5, 210), E(1, 20.5, 300)],
  [E(2, 31, 65), E(2, 31, 185), E(2, 31, 305)],
  [E(3, 41, 15), E(3, 41, 105), E(3, 41, 195), E(3, 41, 285)],
]

export const SPAWN = { x: CENTER.x, y: 0, z: CAMP_Z }
/** The path's ends and width (the route itself is CAMP_ROUTE). */
export const CAMP_PATH = { x: CENTER.x, z0: PATH_Z0, z1: AZ, w: CAMP_PATH_W }
/**
 * The practice crystals at the foot of the trail (platforms/dcl/src/practice.ts): your wisp shoots them as you pass,
 * they shatter and give a little XP, so you see "your wisp attacks, you dodge" before the fight. Beside the last,
 * straight stretch of the path.
 */
export const PRACTICE_CRYSTALS: { x: number; z: number }[] = [
  { x: CENTER.x + 3.5, z: PATH_Z1 - 8 },
  { x: CENTER.x + 4.8, z: PATH_Z1 - 4.5 },
  { x: CENTER.x - 4.4, z: PATH_Z1 - 2.2 }
]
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
