import { clamp, forwardFromYawDeg } from '../math'
import type { Vec3 } from '../types'
import { worldBounds } from '../world'
import type { HitResult, IncomingHit } from './player-combat'
import { TUNING } from './tuning'

const P = TUNING.player

/** Where a dodge from `pos` lands. Rolls the way the player is moving, or backwards when standing still. */
export function dodgeTarget(pos: Vec3, velocity: Vec3, yawDeg: number, boss: { center: Vec3; radius: number }): Vec3 {
  const speed = Math.hypot(velocity.x, velocity.z)
  const back = forwardFromYawDeg(yawDeg + 180)
  const dir = speed > P.dodge.moveThreshold ? { x: velocity.x / speed, z: velocity.z / speed } : { x: back.x, z: back.z }
  let d: number = P.dodge.distance

  // Don't roll into the boss: stop where the path first touches its body.
  const r = boss.radius + P.dodge.bossClearance
  const fx = pos.x - boss.center.x
  const fz = pos.z - boss.center.z
  const b = fx * dir.x + fz * dir.z
  const c = fx * fx + fz * fz - r * r
  const disc = b * b - c
  if (c > 0 && disc >= 0) {
    const hitAt = -b - Math.sqrt(disc)
    if (hitAt >= 0 && hitAt < d) d = hitAt
  }

  const w = worldBounds()
  const m = 0.5
  return {
    x: clamp(pos.x + dir.x * d, w.min.x + m, w.max.x - m),
    y: pos.y,
    z: clamp(pos.z + dir.z * d, w.min.z + m, w.max.z - m)
  }
}

/** Knockback for a hit the player took, or null when there's none. Pushes away from `hit.from`. */
export function knockbackVelocity(result: HitResult, hit: IncomingHit, pos: Vec3, yawDeg: number): Vec3 | null {
  const kind = result === 'hit' && hit.heavy ? 'heavy' : result
  if (kind !== 'hit' && kind !== 'heavy' && kind !== 'blocked' && kind !== 'guard-break') return null
  const k = P.knockback[kind]
  let dx = pos.x - hit.from.x
  let dz = pos.z - hit.from.z
  const len = Math.hypot(dx, dz)
  if (len < 0.01) {
    // Standing on the impact point: push backwards.
    const back = forwardFromYawDeg(yawDeg + 180)
    dx = back.x
    dz = back.z
  } else {
    dx /= len
    dz /= len
  }
  return { x: dx * k.speed, y: k.lift, z: dz * k.speed }
}

/** The player's floor velocity, estimated from positions frame to frame (both builds report only positions). */
export class VelocityTracker {
  velocity: Vec3 = { x: 0, y: 0, z: 0 }
  private last: Vec3 | null = null

  update(pos: Vec3 | null, dt: number) {
    if (!pos || dt <= 0) return
    if (this.last) {
      // Light smoothing so one jittery frame doesn't pick the dodge direction.
      const a = Math.min(1, dt * 20)
      this.velocity = {
        x: this.velocity.x + ((pos.x - this.last.x) / dt - this.velocity.x) * a,
        y: 0,
        z: this.velocity.z + ((pos.z - this.last.z) / dt - this.velocity.z) * a
      }
    }
    this.last = { ...pos }
  }
}
