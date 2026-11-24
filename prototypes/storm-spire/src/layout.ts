// Level data for The Storm Spire. No runtime imports (tests load this with `node --test`).
//
// Conventions
//  - Scene is 64 x 64 m, spire centre CENTER.
//  - Arc pads: degrees, 0 = +X (east), counter-clockwise toward +Z, around CENTER. a0 < a1, a1 may exceed 360 (wraps).
//  - Box pads/blockers: x,z is the box CENTRE, w along local X, d along local Z, rotated by yawDeg about +Y with
//    the same sense as the arcs: local +X points at world (cos yaw, sin yaw), local +Z at (-sin yaw, cos yaw).
//  - "South" is -Z: the base camp is at z ~ 2, the Terrace gate at (32, 10).
//
//  Top-down sketch (north = +Z up):
//    Terrace  r13-24  arcs [40,140] [160,200] [220,380]   gaps 140-160, 200-220, 20-40
//    Gallery  r9-17   arcs [10,80] [110,170] [200,260] [290,350], bridges across the 4 gaps
//    Ramparts r6-12   6 box platforms at 30,90,150,210,270,330 deg
//    Crown    r3-7    full ring

export type Pad =
  | { tier: number; kind: 'arc'; y: number; rIn: number; rOut: number; a0: number; a1: number }
  | { tier: number; kind: 'box'; y: number; x: number; z: number; w: number; d: number; yawDeg: number }
export type Blocker =
  | { kind: 'cyl'; x: number; z: number; r: number; y0: number; y1: number }
  | { kind: 'box'; x: number; z: number; w: number; d: number; yawDeg: number; y0: number; y1: number }
export type Shelter = { tier: number; shape: Blocker; look: 'arch' | 'slab' | 'parapet' | 'stub' }
export type Mirror = { tier: number; x: number; z: number; r: number; y: number }
export type Vent = { tier: number; to: number; x: number; z: number; r: number; y: number } // tier -1 = approach

export const SCENE_SIZE = 64 // 4 x 4 parcels
export const CENTER = { x: 32, z: 32 } as const
export const TIER_Y: number[] = [4, 12, 20, 28]
export const TIER_NAMES: string[] = ['Terrace', 'Gallery', 'Ramparts', 'Crown']
export const SPIRE = { r: 3, top: 34 } as const

const rad = (d: number) => (d * Math.PI) / 180
/** Point at radius r, angle deg around CENTER. */
const pol = (r: number, deg: number) => ({ x: CENTER.x + r * Math.cos(rad(deg)), z: CENTER.z + r * Math.sin(rad(deg)) })
/** Box tangent to the ring at angle deg (long side along the ring). */
const tangentYaw = (deg: number) => deg + 90

const arc = (tier: number, rIn: number, rOut: number, a0: number, a1: number): Pad => ({ tier, kind: 'arc', y: TIER_Y[tier], rIn, rOut, a0, a1 })

// ---- Pads -------------------------------------------------------------------------------------------------
const TERRACE: Pad[] = [arc(0, 13, 24, 40, 140), arc(0, 13, 24, 160, 200), arc(0, 13, 24, 220, 380)]

const GALLERY_ARCS: [number, number][] = [[10, 80], [110, 170], [200, 260], [290, 350]]
const GALLERY: Pad[] = GALLERY_ARCS.map(([a, b]) => arc(1, 9, 17, a, b))
// 1.5 m-wide bridges across the 4 gaps (gap centres 95, 185, 275, 0)
const BRIDGES: Pad[] = [95, 185, 275, 0].map((g): Pad => {
  const c = pol(13, g)
  return { tier: 1, kind: 'box', y: TIER_Y[1], x: c.x, z: c.z, w: 8.5, d: 1.5, yawDeg: tangentYaw(g) }
})

const RAMPART_ANGLES = [30, 90, 150, 210, 270, 330]
const RAMPARTS: Pad[] = RAMPART_ANGLES.map((g): Pad => {
  const c = pol(9, g)
  return { tier: 2, kind: 'box', y: TIER_Y[2], x: c.x, z: c.z, w: 7, d: 6, yawDeg: tangentYaw(g) }
})

const CROWN: Pad[] = [arc(3, 3, 7, 0, 360)]

// Approach: short stepped trail from the base camp (z ~ 2) north to the Terrace gate. Last step overlaps the Terrace.
const APPROACH: Pad[] = [
  { tier: -1, kind: 'box', y: 0, x: 32, z: 2, w: 8, d: 4, yawDeg: 0 },
  { tier: -1, kind: 'box', y: 1.3, x: 32, z: 5, w: 5, d: 3, yawDeg: 0 },
  { tier: -1, kind: 'box', y: 2.6, x: 32, z: 7.5, w: 5, d: 3, yawDeg: 0 },
]

export const PADS: Pad[] = [...APPROACH, ...TERRACE, ...GALLERY, ...BRIDGES, ...RAMPARTS, ...CROWN]

// ---- Shelters -----------------------------------------------------------------------------------------------
const roof = (tier: number, r: number, deg: number, w: number, d: number, up: number, thick: number, look: Shelter['look']): Shelter => {
  const c = pol(r, deg)
  const y = TIER_Y[tier]
  return { tier, look, shape: { kind: 'box', x: c.x, z: c.z, w, d, yawDeg: tangentYaw(deg), y0: y + up, y1: y + up + thick } }
}
const wall = (tier: number, r: number, deg: number, w: number, d: number, h: number, look: Shelter['look']): Shelter => roof(tier, r, deg, w, d, 0, h, look)

export const SHELTERS: Shelter[] = [
  // Terrace: stone arches (roof slab 3 m up, 0.5 thick)
  roof(0, 19, 80, 4, 3, 3, 0.5, 'arch'),
  roof(0, 19, 180, 4, 3, 3, 0.5, 'arch'),
  roof(0, 19, 300, 4, 3, 3, 0.5, 'arch'),
  // Gallery: collapsed roof slabs
  roof(1, 13, 60, 4, 3, 2.5, 0.5, 'slab'),
  roof(1, 13, 120, 4, 3, 2.5, 0.5, 'slab'),
  roof(1, 13, 230, 4, 3, 2.5, 0.5, 'slab'),
  // Ramparts: parapet walls
  wall(2, 11.3, 90, 4, 0.8, 2.5, 'parapet'),
  wall(2, 11.3, 270, 4, 0.8, 2.5, 'parapet'),
  // Crown: stub walls
  wall(3, 5.5, 60, 2.5, 1, 2, 'stub'),
  wall(3, 5.5, 240, 2.5, 1, 2, 'stub'),
]

export const BLOCKERS: Blocker[] = [{ kind: 'cyl', x: CENTER.x, z: CENTER.z, r: SPIRE.r, y0: 0, y1: SPIRE.top }, ...SHELTERS.map((s) => s.shape)]

// ---- Mirrors, vents, runes, entries ---------------------------------------------------------------------------
const mirror = (tier: number, r: number, deg: number): Mirror => ({ tier, ...pol(r, deg), r: 1.2, y: TIER_Y[tier] })
export const MIRRORS: Mirror[] = [
  mirror(0, 21, 55), mirror(0, 21, 235), mirror(0, 21, 340),
  mirror(1, 15, 25), mirror(1, 15, 320),
  mirror(2, 7.3, 150), mirror(2, 7.3, 330),
  mirror(3, 5, 150),
]

const vent = (tier: number, to: number, r: number, deg: number): Vent => ({ tier, to, ...pol(r, deg), r: 1.5, y: tier < 0 ? 1.3 : TIER_Y[tier] })
export const VENTS: Vent[] = [
  { tier: -1, to: 0, x: 32, z: 5, r: 1.5, y: 1.3 },
  // Terrace -> Gallery: just outside the Gallery's outer edge (r 17), so the lift never meets a slab underside
  vent(0, 1, 18.5, 45), vent(0, 1, 18.5, 135), vent(0, 1, 18.5, 230),
  // Gallery -> Ramparts: outboard of the rampart platforms (max r ~12.5), on the Gallery
  vent(1, 2, 14.5, 40), vent(1, 2, 14.5, 150), vent(1, 2, 14.5, 210), vent(1, 2, 14.5, 340),
  // Ramparts -> Crown: just OUTSIDE the Crown ring (r 3-7) so a rising player never bumps its underside, then steps on
  vent(2, 3, 8.7, 90), vent(2, 3, 8.7, 270),
]

const spot = (tier: number, r: number, deg: number) => ({ tier, ...pol(r, deg) })
export const RUNE_SPOTS: { tier: number; x: number; z: number }[] = [
  spot(0, 16, 60), spot(0, 16, 110), spot(0, 16, 170), spot(0, 16, 250), spot(0, 16, 330),
  spot(1, 14, 30), spot(1, 14, 130), spot(1, 14, 240), spot(1, 14, 320),
  spot(2, 9, 90), spot(2, 9, 150), spot(2, 9, 270), spot(2, 9, 330),
  spot(3, 5, 0), spot(3, 5, 90), spot(3, 5, 180), spot(3, 5, 270),
]

const E = (tier: number, r: number, deg: number) => { const p = pol(r, deg); return { x: p.x, y: TIER_Y[tier], z: p.z } }
export const ENTRIES: { x: number; y: number; z: number }[][] = [
  [E(0, 17, 50), E(0, 17, 125), E(0, 17, 235)],
  [E(1, 12.5, 40), E(1, 12.5, 125), E(1, 12.5, 225), E(1, 12.5, 315)],
  [E(2, 9, 90), E(2, 9, 210), E(2, 9, 330)],
  [E(3, 5, 0), E(3, 5, 180)],
]

export const SPAWN = { x: 32, y: 0, z: 2 }
export const GATE = { x: 32, z: 10, w: 8, d: 4, y: 4 } // stepping in starts the fight
export const TERRACE_START = { x: 32, y: 4, z: 14 } // Retry lands here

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
