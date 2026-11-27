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
  /** `mesh`: drawn as one generated model in the textured looks (tools/make-pads.mjs, with every arc of that name). */
  | { tier: number; kind: 'arc'; y: number; rIn: number; rOut: number; a0: number; a1: number; mesh?: string }
  /** `mesh`: drawn by a generated model in the textured looks (the approach path), not as parts. */
  | { tier: number; kind: 'box'; y: number; x: number; z: number; w: number; d: number; yawDeg: number; mesh?: string }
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

// The Terrace, the first tier: one full ring round the pit, no gaps, drawn as one mesh (`terrace`, make-pads.mjs).
export const TERRACE_R = { rIn: 6, rOut: 17 }
const TERRACE: Pad[] = [{ ...arc(0, TERRACE_R.rIn, TERRACE_R.rOut, 0, 360), mesh: 'terrace' } as Pad]
// Harder going up, and no gap ever over a gap below (a fall always lands one tier down): the Terrace is a full ring,
// the Gallery 3 arcs, the Ramparts 6, the Crown a full ring again. Gaps stay about as wide in metres (jumpable), so
// it's the number of gaps that climbs. Angles here run counter-clockwise from east (compass bearing = 90 - angle).
// Gallery: arcs centred N (90), 210, 330; 10 deg gaps (3.2 m at the inner edge, 4.7 m outside) at 30, 150, 270 (S).
const GALLERY: Pad[] = split(1, 18.5, 27, 3, 10, 90).map((p) => ({ ...p, mesh: 'gallery' }) as Pad)
// Ramparts: 6 arcs centred 30, 90 (N), 150 … ; 7 deg gaps (3.6-4.4 m) at 0, 60, 120 …, each halfway between two
// Gallery gaps (the nearest is 21.5 deg, ~10 m, away).
const RAMPARTS: Pad[] = split(2, 29.5, 36, 6, 7, 30).map((p) => ({ ...p, mesh: 'ramparts' }) as Pad)
const CROWN: Pad[] = [{ ...arc(3, 38, 44, 0, 360), mesh: 'crown' } as Pad] // along the cliff: the outer edge is 4 m from the scene edge
// Each platform is ONE entity of a generated model in the textured looks (tools/make-pads.mjs), never hundreds of
// parts: the Terrace and the Crown a ring each; every Gallery / Ramparts arc its own entity of its tier's ONE arc model
// (`mesh` names the shape: all of a tier's arcs are the same, so the model and its textures load once), turned to the
// arc's angle round CENTER (its origin), so an arc can be moved on its own. Colliders are the arcs' boxes (padBoxes).

// Approach: the base camp in the south row, a curved path north through the forest to the foot of a straight stair,
// and the stair straight up to the Terrace gate, walked all the way (no jumps, and no updraft: one here would fling
// you over the Terrace). Path and stair are drawn as ONE generated mesh (tools/make-pads.mjs, `approach`); its pads
// below are the invisible walking surface the game queries, one box per path stretch and per step.
const TERRACE_SOUTH_Z = CENTER.z - TERRACE_R.rOut // the Terrace's outer edge, due south
const AZ = TERRACE_SOUTH_Z - 9 // where the old straight trail started: the practice crystals still sit by it
const CAMP_Z = SCENE_MIN_Z + 11 // the base camp's centre: a 12 x 8 m flagged plaza (the cliff rim behind it)
const FLAG_Y = 0.15 // clear of the ground box (top 0.05) and a look's textured floor (looks.ts FLOOR_Y 0.08)
/**
 * The plaza's walking height: just over the camp's grass (looks.ts FLOOR_Y 0.08, where the swamp look's floor collider
 * is), so its flagstones (tools/make-camp.mjs, tops here) sit 2 cm proud and stepping on and off them is level.
 */
export const PLAZA_Y = 0.1
const PATH_Z0 = CAMP_Z + 4 // the path runs from the plaza's north edge …
/** The path's width (m). */
export const CAMP_PATH_W = 4.5
/** The stair: STEPS steps of equal rise from the path up to the Terrace, each STEP_TREAD m deep along the centre line. */
const STEPS = 20
const STEP_TREAD = 0.6
const STEP_RISE = (TIER_Y[0] - FLAG_Y) / STEPS // ~0.19 m: walked, not jumped (the avatar steps up to 0.4 m)
/**
 * The stair runs due north on the gate's line (x = CENTER.x) and ends where the Terrace's edge meets its sides, so its
 * top step tucks under the round edge with no gap (that sliver sits 5 mm under the Terrace top, never on its plane).
 */
const STAIR_Z1 = CENTER.z - Math.sqrt(TERRACE_R.rOut ** 2 - (CAMP_PATH_W / 2) ** 2)
const STAIR_Z0 = STAIR_Z1 - STEPS * STEP_TREAD
/**
 * The path's centre line runs through these, south to north: one S from 1 m inside the plaza to the stair's foot
 * (sin 2πt · sin πt, PATH_SWAY m at most), so it leaves the plaza and reaches the stair heading north. 3.5 m keeps
 * its tightest bend at ~2.5 m, wider than half the path (its inner edge never folds); with the stair the route is ~36 m.
 */
const PATH_SWAY = 3.5
const PATH_CONTROL: { x: number; z: number }[] = (() => {
  const z0 = PATH_Z0 - 1, z1 = STAIR_Z0, n = 16
  return Array.from({ length: n + 1 }, (_, k) => {
    const z = z0 + ((z1 - z0) * k) / n
    return { x: CENTER.x + PATH_SWAY * Math.sin((2 * Math.PI * k) / n) * Math.sin((Math.PI * k) / n), z }
  })
})()

/** A smooth curve through `pts` (Catmull-Rom, the ends held), sampled every `ds` m of arc length. */
function smoothPath(pts: { x: number; z: number }[], ds: number) {
  const P = [pts[0], ...pts, pts[pts.length - 1]]
  const dense: { x: number; z: number }[] = []
  for (let i = 1; i + 2 < P.length; i++) {
    for (let k = 0; k < 40; k++) {
      const t = k / 40, t2 = t * t, t3 = t2 * t
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3)
      dense.push({ x: f(P[i - 1].x, P[i].x, P[i + 1].x, P[i + 2].x), z: f(P[i - 1].z, P[i].z, P[i + 1].z, P[i + 2].z) })
    }
  }
  dense.push(pts[pts.length - 1])
  const out: { x: number; z: number; s: number }[] = [{ ...dense[0], s: 0 }]
  let s = 0, carry = 0
  for (let i = 1; i < dense.length; i++) {
    const a = dense[i - 1], b = dense[i]
    const len = Math.hypot(b.x - a.x, b.z - a.z)
    let u = ds - carry
    while (u <= len) {
      out.push({ x: a.x + ((b.x - a.x) * u) / len, z: a.z + ((b.z - a.z) * u) / len, s: s + u })
      u += ds
    }
    carry = len - (u - ds)
    s += len
  }
  const last = dense[dense.length - 1]
  if (s - out[out.length - 1].s > 0.01) out.push({ ...last, s })
  return out
}
/** Layout yaw of a box whose local +Z (its length, `d`) runs from a to b. */
const yawAlong = (a: { x: number; z: number }, b: { x: number; z: number }) => (Math.atan2(-(b.x - a.x), b.z - a.z) * 180) / Math.PI

/** The route's centre line: the curved path, then the straight stair (0.25 m samples, arc length s). */
const CENTRE_LINE = (() => {
  const curve = smoothPath(PATH_CONTROL, 0.25)
  const s0 = curve[curve.length - 1].s
  const stair = Array.from({ length: Math.round((STAIR_Z1 - STAIR_Z0) / 0.25) }, (_, k) => {
    const z = Math.min(STAIR_Z1, STAIR_Z0 + (k + 1) * 0.25)
    return { x: CENTER.x, z, s: s0 + (z - STAIR_Z0) }
  })
  // The curve's last sample sits on the stair's foot: drop any within 0.2 m of it (a hair-short segment's heading is noise).
  return [...curve.filter((p) => p.s < s0 - 0.2), { x: CENTER.x, z: STAIR_Z0, s: s0 }, ...stair]
})()
const PATH_LEN = CENTRE_LINE[CENTRE_LINE.length - 1].s
/** Where the stair starts along the route (the curved path's length). */
const STAIR_S0 = PATH_LEN - (STAIR_Z1 - STAIR_Z0)
/** The centre line at arc length s (interpolated) and the layout yaw of the path there. */
function along(s: number) {
  const next = CENTRE_LINE.findIndex((p) => p.s > s) // -1: at or past the end
  const i = Math.max(0, Math.min(CENTRE_LINE.length - 2, (next < 0 ? CENTRE_LINE.length : next) - 1))
  const a = CENTRE_LINE[i], b = CENTRE_LINE[i + 1]
  const t = Math.max(0, Math.min(1, (s - a.s) / (b.s - a.s)))
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, yaw: yawAlong(a, b) }
}

/**
 * The approach path for the mesh (tools/make-pads.mjs) and the decoration: its centre line every 0.25 m (x, z, arc
 * length s: the curved path, then the straight stair), its width, and each step's start and end along it (arc length)
 * with its walking height. `stair` is the straight stair's footprint (its centre x and its ends' z).
 */
export const APPROACH_PATH = {
  mesh: 'approach',
  w: CAMP_PATH_W,
  line: CENTRE_LINE,
  length: PATH_LEN,
  flatY: FLAG_Y,
  // `under`: the stair's underside slants from the ground at its foot up to this height at the Terrace, the Terrace
  // slab's underside (TIER_Y[0] - arena.ts SLAB), so at the top the stair is as thick as the platform it joins.
  stair: { x: CENTER.x, z0: STAIR_Z0, z1: STAIR_Z1, under: TIER_Y[0] - 1 },
  steps: Array.from({ length: STEPS }, (_, k) => ({ s0: STAIR_S0 + k * STEP_TREAD, s1: STAIR_S0 + (k + 1) * STEP_TREAD, y: FLAG_Y + (k + 1) * STEP_RISE }))
}
/**
 * The route's centre line as a polyline, south to north (every ~1.5 m; the path, then the stair): decor.ts and
 * lookdecor.ts line the route with it (routeSpots) and keep their models off it.
 */
export const CAMP_ROUTE: { x: number; z: number }[] = CENTRE_LINE.filter((_, i) => i % 6 === 0 || i === CENTRE_LINE.length - 1).map(({ x, z }) => ({ x, z }))

/**
 * The path's pads, the walking surface (invisible in a textured look: the mesh draws the path): the flat part in
 * ~2 m stretches along the curve, then one box per step. Flat stretches overlap their neighbours a little and cycle
 * through three heights 1 cm apart (the classic look shows them: overlapping tops, even round a bend, must not share a
 * plane); each step's box runs
 * 0.3 m on under the next step, and the top step's 1.2 m under the Terrace, so there are no gaps.
 */
function pathPads(): Pad[] {
  const out: Pad[] = []
  const box = (s0: number, s1: number, y: number): Pad => {
    const a = along(s0), b = along(s1), m = along((s0 + s1) / 2)
    return { tier: -1, kind: 'box', y, x: m.x, z: m.z, w: CAMP_PATH_W, d: Math.hypot(b.x - a.x, b.z - a.z), yawDeg: yawAlong(a, b), mesh: 'approach' }
  }
  const n = Math.max(1, Math.round(STAIR_S0 / 2))
  for (let i = 0; i < n; i++) out.push(box((i * STAIR_S0) / n, Math.min(STAIR_S0 + 0.3, ((i + 1) * STAIR_S0) / n + 0.3), FLAG_Y + 0.01 * (1 + (i % 3))))
  for (const st of APPROACH_PATH.steps) {
    const last = st === APPROACH_PATH.steps[APPROACH_PATH.steps.length - 1]
    if (!last) out.push(box(st.s0, st.s1 + 0.3, st.y))
    else {
      // Straight on under the Terrace.
      const a = along(st.s0), e = along(PATH_LEN), k = 1.2 / Math.max(0.01, Math.hypot(e.x - a.x, e.z - a.z))
      const b = { x: e.x + (e.x - a.x) * k, z: e.z + (e.z - a.z) * k }
      out.push({ tier: -1, kind: 'box', y: st.y, x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, w: CAMP_PATH_W, d: Math.hypot(b.x - a.x, b.z - a.z), yawDeg: yawAlong(a, b), mesh: 'approach' })
    }
  }
  return out
}

/**
 * Spots along the camp path every `every` m (from `from` m after the plaza to `to` m before its end): the point on
 * the path's centre line, the layout yaw of a box lying along the path there (its local +X points across the path, to
 * the walker's right) and a running index. decor.ts and lookdecor.ts line the path with these.
 */
export function routeSpots(every: number, from = 1, to = 0.5): { x: number; z: number; yaw: number; i: number }[] {
  const out: { x: number; z: number; yaw: number; i: number }[] = []
  for (let d = from, i = 0; d <= PATH_LEN - to; d += every, i++) {
    const a = along(d)
    out.push({ x: a.x, z: a.z, yaw: a.yaw, i })
  }
  return out
}
// The plaza (mesh 'camp': a textured look draws it as tools/make-camp.mjs's flagstones, the box only walks), then the path.
const APPROACH: Pad[] = [{ tier: -1, kind: 'box', y: PLAZA_Y, x: CENTER.x, z: CAMP_Z, w: 12, d: 8, yawDeg: 0, mesh: 'camp' }, ...pathPads()]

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

// No shelters: removed by design (2026-11-27), so nothing on the tiers blocks the eye's beams. The roof, wall and
// leanTo helpers above still build them; the old list (3 Terrace arches, 4 Gallery slabs, 3 Rampart parapets, 4 Crown
// arches) is in git history before this change.
export const SHELTERS: Shelter[] = []

/** Everything that blocks line of sight (the eye's beams, and your spells: cover works both ways). Shelters only. */
export const BLOCKERS: Blocker[] = SHELTERS.flatMap((s) => (s.back ? [s.shape, s.back] : [s.shape]))

// ---- Vents, runes, entries ---------------------------------------------------------------------------

// Vents keep their 1.5 m radius. Each sits on its tier's outer edge, 1.5-2 m short of the next tier's inner edge, so
// the lift never meets a slab underside; at the top you step outward onto the next tier.
const VENT_R = 1.5
const vent = (tier: number, to: number, r: number, deg: number): Vent => ({ tier, to, ...pol(r, deg), r: VENT_R, y: TIER_Y[tier] })
// A vent sits in the MIDDLE of its platform: across its width (half way between its tier's inner and outer radius)
// and, on a tier of arcs, along its arc (layout.test.ts checks both; tools/hub.mjs snaps a vent dragged in the Creator
// Hub to its arc's middle). The lift goes straight up, and at the top tosses you outward onto the next tier (ventLanding,
// platforms/dcl/src/level.ts), the next tier's inner edge being 5-7 m further out.
const MID = { t0: (TERRACE_R.rIn + TERRACE_R.rOut) / 2, t1: (18.5 + 27) / 2, t2: (29.5 + 36) / 2 }
export const VENTS: Vent[] = [
  // Terrace -> Gallery: the Terrace is a full ring (no middle along it), so these sit 30 deg round from the Gallery's own
  // vents: the toss sets you on a Gallery arc ~9 m from its ends and well clear of the next lift (not on top of it)
  vent(0, 1, MID.t0, 60), vent(0, 1, MID.t0, 180), vent(0, 1, MID.t0, 300),
  // Gallery -> Ramparts: the middle of each Gallery arc (under a Ramparts arc's middle too)
  vent(1, 2, MID.t1, 90), vent(1, 2, MID.t1, 210), vent(1, 2, MID.t1, 330),
  // Ramparts -> Crown: the middle of three Ramparts arcs
  vent(2, 3, MID.t2, 30), vent(2, 3, MID.t2, 150), vent(2, 3, MID.t2, 270),
]

/** How far past the next tier's inner edge a vent's toss sets you down (m). */
export const VENT_LAND_IN = 2.5
/**
 * Where a vent's toss lands you: straight out from CENTER through the vent, VENT_LAND_IN m past the inner edge of the
 * tier it lifts you to, on that tier's top. `dist` is how far that is from the vent (horizontally), `dir` the unit
 * direction (x, z).
 */
export function ventLanding(v: Vent): { x: number; y: number; z: number; dist: number; dir: { x: number; z: number } } {
  const above = PADS.filter((p) => p.tier === v.to && p.kind === 'arc')
  const rIn = Math.min(...above.map((p) => (p.kind === 'arc' ? p.rIn : Infinity)))
  const dx = v.x - CENTER.x, dz = v.z - CENTER.z, rv = Math.hypot(dx, dz)
  const dir = { x: dx / rv, z: dz / rv }
  const r = rIn + VENT_LAND_IN
  return { x: CENTER.x + dir.x * r, y: TIER_Y[v.to], z: CENTER.z + dir.z * r, dist: r - rv, dir }
}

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
  [E(1, 20.5, 50), E(1, 20.5, 120), E(1, 20.5, 210), E(1, 20.5, 300)], // clear of the Gallery's gaps (30, 150, 270)
  [E(2, 31, 75), E(2, 31, 195), E(2, 31, 315)], // well inside Ramparts arcs (gaps every 60 from 0)
  [E(3, 41, 15), E(3, 41, 105), E(3, 41, 195), E(3, 41, 285)],
]

export const SPAWN = { x: CENTER.x, y: 0, z: CAMP_Z }
/** The path's start, where its stair starts, and its width (the route itself is CAMP_ROUTE). */
export const CAMP_PATH = { x: CENTER.x, z0: PATH_Z0, z1: AZ, w: CAMP_PATH_W }
/**
 * The practice crystals before the stair (platforms/dcl/src/practice.ts): your wisp shoots them as you pass, they
 * shatter and give a little XP, so you see "your wisp attacks, you dodge" before the fight. Beside the path.
 */
export const PRACTICE_CRYSTALS: { x: number; z: number }[] = [
  [STAIR_S0 - 11, 1],
  [STAIR_S0 - 6.5, -1],
  [STAIR_S0 - 2, 1]
].map(([at, side]) => {
  // Beside the path (its right is +1), 4 m from its centre line, before the stair.
  const a = along(at), c = Math.cos((a.yaw * Math.PI) / 180), sn = Math.sin((a.yaw * Math.PI) / 180)
  return { x: a.x + side * 4.2 * c, z: a.z + side * 4.2 * sn }
})
// ---- The Hearth Ring (docs/concepts/camp-hub, concept A): a campfire west of the plaza, open toward it ----
/**
 * One place to sit. `x, z` is the spot on the seat the hips land on and `y` the seat's top; the sitter faces the
 * fire. `kind` is the model under it, `base` the index of that model in CAMPFIRE.logs or CAMPFIRE.stumps.
 */
export type Seat = { x: number; y: number; z: number; kind: 'log' | 'stump'; base: number }
/** A model of the ring: its centre on the ground and its layout yaw (a log's long side runs along local X). */
export type RingProp = { x: number; z: number; yaw: number }
const RING_R = 3.2 // seat ring radius round the fire
const LOG_SEAT_H = 0.5 // a Medium Log's top (the model is 0.496 m tall)
const STUMP_SEAT_H = 0.5 // a Tree Stump (0.48 m) scaled to the log's height: the sitting emotes put the hips ~0.72 m up
const LOG_SPOTS = [-0.75, 0.75] // two sit spots per log, m along it from its middle
/** The sit spots on a ring's logs (two each, along the log) and stumps (one each, on top). */
export function ringSeats(logs: RingProp[], stumps: RingProp[]): Seat[] {
  const seats: Seat[] = []
  logs.forEach((l, base) => {
    const c = Math.cos(rad(l.yaw)), s = Math.sin(rad(l.yaw))
    for (const o of LOG_SPOTS) seats.push({ x: l.x + o * c, y: LOG_SEAT_H, z: l.z + o * s, kind: 'log', base })
  })
  stumps.forEach((p, base) => seats.push({ x: p.x, y: STUMP_SEAT_H, z: p.z, kind: 'stump', base }))
  return seats
}
/**
 * The fire pit, the seats round it and the props beside it. Logs lie tangent to the ring at N, W and S (two spots
 * each), stumps stand on the four diagonals: 10 spots, every one facing the fire. The east side stays open toward
 * the plaza and the path mouth; two torches flank the mouth. decor (lookdecor.ts) places the models from this and
 * the runtime (platforms/dcl/src/hearth.ts) puts the sit spots, the flames and the light on the same numbers.
 */
export const CAMPFIRE = (() => {
  const fire = { x: CENTER.x - 11, z: CAMP_Z + 0.5 } // (37, -4.5): 2 m clear of the plaza's west edge (x 42)
  const at = (r: number, deg: number) => ({ x: fire.x + r * Math.cos(rad(deg)), z: fire.z + r * Math.sin(rad(deg)) })
  const logs: RingProp[] = [90, 180, 270].map((deg) => ({ ...at(RING_R, deg), yaw: tangentYaw(deg) }))
  const stumps: RingProp[] = [45, 135, 225, 315].map((deg) => ({ ...at(RING_R, deg), yaw: deg }))
  const seats = ringSeats(logs, stumps)
  return {
    fire,
    /** The seat ring's radius; the company zone (2+ players inside it flare the fire) is `company` m. */
    r: RING_R,
    company: 5,
    seatH: { log: LOG_SEAT_H, stump: STUMP_SEAT_H },
    logs,
    stumps,
    seats,
    /** Behind the west log: the fairy fountain moved here from inside the ring. */
    fountain: { x: fire.x - 7.6, z: fire.z },
    woodpile: { x: fire.x - 5, z: fire.z - 3.5, yaw: 15 },
    barrel: { x: fire.x - 4.4, z: fire.z + 3.3 },
    /** Two gemstone torches on the plaza's north edge, flanking the path mouth: the next warm points after the fire. */
    torches: [-1, 1].map((side) => ({ x: CENTER.x + side * 3, z: PATH_Z0 - 0.4 }))
  }
})()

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

// ---- The swamp (looks.ts `water`): where the camp's land ends, and the stone edges you can't cross ----
/** How far the edge stones sit out from the path's side (their middle), m. */
export const KERB_OUT = 0.35
/**
 * The camp's shoreline: the z of the water's edge at x. Wavy (two sines), never closer than 1 m to the plaza's
 * north edge line, and held back 1.8 m or more round the path's mouth so the banner pillars stand on dry land.
 */
export function shoreZ(x: number): number {
  const z = 2.2 + 0.9 * Math.sin(0.21 * x + 0.7) + 0.45 * Math.sin(0.67 * x + 2.1)
  return Math.max(Math.abs(x - CENTER.x) < 9 ? 1.8 : 1, z)
}
/**
 * Where the swamp look's brick causeway starts: a straight east-west line just short of the shore at the path's
 * mouth (the plaza's flagstones lead up to it; tools/make-pads.mjs and make-camp.mjs).
 */
export const PATH_HEAD_Z = shoreZ(CENTER.x) - 0.4
/** The walking height s m along the path: flat, then each step's top. */
export function pathY(s: number): number {
  if (s < STAIR_S0) return FLAG_Y
  for (const st of APPROACH_PATH.steps) if (s < st.s1) return st.y
  return APPROACH_PATH.steps[APPROACH_PATH.steps.length - 1].y
}
/** The path's arc length where its centre line leaves the camp's land (crosses the shore). */
export const SHORE_S = (() => {
  for (let s = 0; s < PATH_LEN; s += 0.25) {
    const a = along(s)
    if (a.z > shoreZ(a.x)) return s
  }
  return 0
})()
/** A point on an edge line, with the height you walk at beside it. */
export type EdgePoint = { x: number; z: number; y: number }
/**
 * The swamp's edges, every ~1 m: the shore either side of the path's mouth (west, then east), and the path's left
 * and right sides from the shore to the Terrace. The edge stones (tools/make-camp.mjs) and their colliders
 * (platforms/dcl/src/swampwalls.ts) both follow these lines, so you bump into the stones you see.
 */
export const SWAMP_EDGES: EdgePoint[][] = (() => {
  const side = (k: -1 | 1): EdgePoint[] => {
    const out: EdgePoint[] = []
    for (let s = SHORE_S; s <= PATH_LEN; s = Math.min(PATH_LEN, s + 1)) {
      // On the stair the stones sit on its own edge (beside it there's only air); along the flat path, just outside it.
      const a = along(s), c = Math.cos(rad(a.yaw)), sn = Math.sin(rad(a.yaw)), o = k * (s >= STAIR_S0 ? CAMP_PATH_W / 2 - 0.3 : CAMP_PATH_W / 2 + KERB_OUT)
      out.push({ x: a.x + o * c, z: a.z + o * sn, y: pathY(s) })
      if (s === PATH_LEN) break
    }
    return out
  }
  const left = side(-1), right = side(1)
  const shore = (x0: number, x1: number): EdgePoint[] => {
    const n = Math.max(1, Math.round(Math.abs(x1 - x0)))
    return Array.from({ length: n + 1 }, (_, i) => {
      const x = x0 + ((x1 - x0) * i) / n
      return { x, z: shoreZ(x), y: 0 }
    })
  }
  // The shore runs to where each path side starts, so the stones close round the path's mouth.
  const join = (q: EdgePoint): EdgePoint => ({ x: q.x, z: q.z, y: 0 })
  return [[...shore(0, left[0].x), join(left[0])], [join(right[0]), ...shore(right[0].x, SCENE_SIZE)], left, right]
})()
