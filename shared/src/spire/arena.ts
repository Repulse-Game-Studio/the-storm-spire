// The Storm Spire's static geometry as plain boxes, so both builds cut it the same way: the Decentraland runtime
// (platforms/dcl/src/level.ts) and the shared web level (shared/src/level.ts). Pure data, no engine imports.
//
// Like every module in shared/src/spire, it imports other modules as types only (so `node --test` can load it);
// layout values come in as arguments.
//
// Box convention (layout.ts): x, y, z is the box CENTRE; w along local X, h tall, d along local Z, rotated by
// `yaw` degrees about +Y so local +X points at world (cos yaw, sin yaw). Engines convert yaw themselves.
import type { Pad, Shelter } from './layout'

type XZ = { x: number; z: number }

export type ArenaBox = { x: number; y: number; z: number; w: number; h: number; d: number; yaw: number }
/** What a shelter box is: the roof and trim are visible; pillars, back walls and walls are colliders under models. */
export type ShelterPart = ArenaBox & { part: 'roof' | 'pillar' | 'back' | 'wall' | 'trim' }

/** Pad slab thickness: a pad's top is at `pad.y`, its underside at `pad.y - SLAB`. */
export const SLAB = 1
/** Degrees per arc segment: arcs are built from straight boxes this wide. */
export const ARC_STEP = 12

const rad = (d: number) => (d * Math.PI) / 180

/** The slab boxes of one pad: one box for a box pad, ARC_STEP-wide segments (slightly overlapping) for an arc. */
export function padBoxes(p: Pad, center: XZ): ArenaBox[] {
  const y = p.y - SLAB / 2
  if (p.kind === 'box') return [{ x: p.x, y, z: p.z, w: p.w, h: SLAB, d: p.d, yaw: p.yawDeg }]
  const span = Math.min(360, p.a1 - p.a0)
  const n = Math.max(1, Math.ceil(span / ARC_STEP))
  const step = span / n
  const rm = (p.rIn + p.rOut) / 2
  const out: ArenaBox[] = []
  for (let i = 0; i < n; i++) {
    const a = p.a0 + step * (i + 0.5)
    const w = 2 * p.rOut * Math.sin(rad(step) / 2) + 0.06
    out.push({ x: center.x + rm * Math.cos(rad(a)), y, z: center.z + rm * Math.sin(rad(a)), w, h: SLAB, d: p.rOut - p.rIn, yaw: a + 90 })
  }
  return out
}

/**
 * The boxes of one shelter. Roof shelters ('arch', 'slab'): the roof, two end pillars and the centre-facing back
 * wall. Wall shelters ('parapet', 'stub'): the wall. Every shelter gets a thin trim along its top. `tierY` is
 * layout.TIER_Y (the pillars stand on the shelter's tier).
 */
export function shelterParts(s: Shelter, tierY: number[]): ShelterPart[] {
  const k = s.shape
  if (k.kind !== 'box') return []
  const h = k.y1 - k.y0
  const out: ShelterPart[] = []
  const roofed = s.look === 'arch' || s.look === 'slab'
  out.push({ part: roofed ? 'roof' : 'wall', x: k.x, y: k.y0 + h / 2, z: k.z, w: k.w, h, d: k.d, yaw: k.yawDeg })
  if (roofed) {
    const base = tierY[s.tier]
    const ph = k.y0 - base
    const c = Math.cos(rad(k.yawDeg)), sn = Math.sin(rad(k.yawDeg))
    for (const side of [-1, 1]) {
      const off = side * (k.w / 2 - 0.3)
      out.push({ part: 'pillar', x: k.x + off * c, y: base + ph / 2, z: k.z + off * sn, w: 0.6, h: ph, d: Math.max(0.6, k.d - 0.4), yaw: k.yawDeg })
    }
  }
  const b = s.back
  if (b && b.kind === 'box') {
    const bh = b.y1 - b.y0
    out.push({ part: 'back', x: b.x, y: b.y0 + bh / 2, z: b.z, w: b.w, h: bh, d: b.d, yaw: b.yawDeg })
  }
  out.push({ part: 'trim', x: k.x, y: k.y1 + 0.03, z: k.z, w: k.w, h: 0.06, d: k.d, yaw: k.yawDeg })
  return out
}
