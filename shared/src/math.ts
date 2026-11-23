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

// ---- Yaw helpers -----------------------------------------------------------
// Yaw is in degrees around +Y in world space: 0 = facing +Z (north),
// +90 = facing +X (east). Same as quatFromEulerDeg(0, yaw, 0).

/** Rotation that faces `yawDeg`. */
export const quatFromYawDeg = (yawDeg: number): Quat => quatFromEulerDeg(0, yawDeg, 0)

/** The yaw a rotation faces: where it turns the model's +Z axis, flattened onto the floor. */
export function yawDegFromQuat(q: Quat): number {
  const fx = 2 * (q.x * q.z + q.w * q.y)
  const fz = 1 - 2 * (q.x * q.x + q.y * q.y)
  return Math.atan2(fx, fz) / DEG2RAD
}

/** Unit vector on the floor pointing along `yawDeg`. */
export function forwardFromYawDeg(yawDeg: number): Vec3 {
  const r = yawDeg * DEG2RAD
  return { x: Math.sin(r), y: 0, z: Math.cos(r) }
}

/** Yaw from `from` towards `to`, ignoring height. */
export function yawDegTowards(from: Vec3, to: Vec3): number {
  return Math.atan2(to.x - from.x, to.z - from.z) / DEG2RAD
}

/** Signed difference `b - a`, wrapped to [-180, 180). */
export function angleDiffDeg(a: number, b: number): number {
  return ((((b - a + 180) % 360) + 360) % 360) - 180
}

/** Distance on the floor (XZ only). */
export function distanceXZ(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.z - b.z)
}

export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v))
