import { angleDiffDeg, distanceXZ, forwardFromYawDeg } from '../math'
import type { Vec3 } from '../types'

/**
 * Areas that attacks hit, tested on the floor (XZ plane; height is ignored).
 * Yaw is in degrees: 0 = facing +Z, +90 = facing +X (see math.ts).
 */
export type CircleShape = { kind: 'circle'; center: Vec3; radius: number }

/** A pie slice: everything within `radius` of `origin` and within ±angleDeg/2 of `yawDeg`. */
export type ArcShape = { kind: 'arc'; origin: Vec3; yawDeg: number; angleDeg: number; radius: number }

/** A rectangle that starts at `origin` and runs `length` forward along `yawDeg`, `width` wide. */
export type RectShape = { kind: 'rect'; origin: Vec3; yawDeg: number; length: number; width: number }

/** A band between two radii, e.g. a shockwave. */
export type RingShape = { kind: 'ring'; center: Vec3; inner: number; outer: number }

export type HitShape = CircleShape | ArcShape | RectShape | RingShape

/** Is point `p` inside `shape`? Edges count as inside. */
export function shapeContains(shape: HitShape, p: Vec3): boolean {
  switch (shape.kind) {
    case 'circle':
      return distanceXZ(shape.center, p) <= shape.radius
    case 'ring': {
      const d = distanceXZ(shape.center, p)
      return d >= shape.inner && d <= shape.outer
    }
    case 'arc': {
      const d = distanceXZ(shape.origin, p)
      if (d > shape.radius) return false
      if (d < 1e-6) return true
      const toP = Math.atan2(p.x - shape.origin.x, p.z - shape.origin.z) * (180 / Math.PI)
      return Math.abs(angleDiffDeg(shape.yawDeg, toP)) <= shape.angleDeg / 2
    }
    case 'rect': {
      const f = forwardFromYawDeg(shape.yawDeg)
      const dx = p.x - shape.origin.x
      const dz = p.z - shape.origin.z
      const along = dx * f.x + dz * f.z
      const across = dx * f.z - dz * f.x
      return along >= 0 && along <= shape.length && Math.abs(across) <= shape.width / 2
    }
  }
}
