import type { Quat, Vec3 } from './types'

// Engine-free maths, written to match @dcl/sdk/math exactly so shared code
// produces identical numbers on both platforms.

const DEG2RAD = Math.PI / 180

export const vec3 = (x = 0, y = 0, z = 0): Vec3 => ({ x, y, z })
export const ONE: Vec3 = { x: 1, y: 1, z: 1 }
export const IDENTITY: Quat = { x: 0, y: 0, z: 0, w: 1 }

/**
 * Same as Decentraland's `Quaternion.fromEulerDegrees(x, y, z)`
 * (Unity convention: rotate around Z, then X, then Y).
 */
export function quatFromEulerDeg(x: number, y: number, z: number): Quat {
  const halfPitch = x * DEG2RAD * 0.5
  const halfYaw = y * DEG2RAD * 0.5
  const halfRoll = z * DEG2RAD * 0.5
  const c1 = Math.cos(halfPitch)
  const c2 = Math.cos(halfYaw)
  const c3 = Math.cos(halfRoll)
  const s1 = Math.sin(halfPitch)
  const s2 = Math.sin(halfYaw)
  const s3 = Math.sin(halfRoll)
  return {
    x: c2 * s1 * c3 + s2 * c1 * s3,
    y: s2 * c1 * c3 - c2 * s1 * s3,
    z: c2 * c1 * s3 - s2 * s1 * c3,
    w: c2 * c1 * c3 + s2 * s1 * s3
  }
}

/** Same as Decentraland's `Quaternion.multiply(a, b)` (apply b, then a). */
export function quatMultiply(a: Quat, b: Quat): Quat {
  return {
    x: a.x * b.w + a.y * b.z - a.z * b.y + a.w * b.x,
    y: -a.x * b.z + a.y * b.w + a.z * b.x + a.w * b.y,
    z: a.x * b.y - a.y * b.x + a.z * b.w + a.w * b.z,
    w: -a.x * b.x - a.y * b.y - a.z * b.z + a.w * b.w
  }
}

export function distance(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}
