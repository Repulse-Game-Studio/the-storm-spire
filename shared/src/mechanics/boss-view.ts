import { clamp, quatFromEulerDeg, quatFromYawDeg, vec3 } from '../math'
import type { Platform } from '../platform'
import type { EntityId, Vec3 } from '../types'
import type { BossBrain } from './boss'
import { TUNING } from './tuning'

const B = TUNING.boss
const H = B.height

/** Sword-arm poses as Euler degrees [pitch, yaw, roll]. Positive pitch points the sword down. */
type Pose = [number, number, number]
const REST: Pose = [35, 0, 0]
const POSES: Record<string, { raised: Pose; struck: Pose }> = {
  swing: { raised: [-10, -110, 0], struck: [20, 70, 0] },
  slam: { raised: [-80, 0, 0], struck: [55, 0, 0] },
  enrage: { raised: [-95, 0, 0], struck: [60, 0, 0] }
}
const STRUCK_HOLD_SEC = 0.2
const SPARK_SEC = 0.15

const lerpPose = (a: Pose, b: Pose, t: number): Pose => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const easeOut = (t: number) => 1 - (1 - t) * (1 - t)

/**
 * PLACEHOLDER boss built from primitives (~5.5 m): a body, a head with a
 * glowing visor that shows where it faces, and a sword arm that rises
 * during wind-ups and drops at impact. Replaced by the Harbinger GLB in
 * T1.8; the BossBrain doesn't change.
 */
export class BossView {
  private root: EntityId
  private arm: EntityId
  private sparks: { id: EntityId; t: number }[] = []

  constructor(private readonly p: Platform, brain: BossBrain) {
    this.root = p.spawnEmpty({ position: brain.position, rotation: quatFromYawDeg(brain.yawDeg) })
    const parent = this.root
    const bodyH = H * 0.76
    p.spawnPrimitive(
      'cylinder',
      { parent, position: vec3(0, bodyH / 2, 0), scale: vec3(B.radius * 2, bodyH, B.radius * 2) },
      { color: '#2a1414', roughness: 0.7 }
    )
    p.spawnPrimitive(
      'sphere',
      { parent, position: vec3(0, bodyH + 0.6, 0), scale: vec3(1.6, 1.6, 1.6) },
      { color: '#3a1a1a', roughness: 0.6 },
      { collider: false }
    )
    p.spawnPrimitive(
      'box',
      { parent, position: vec3(0, bodyH + 0.7, 0.7), scale: vec3(0.9, 0.22, 0.3) },
      { color: '#ff5a1f', emissive: '#ff5a1f', emissiveIntensity: 3 },
      { collider: false }
    )
    this.arm = p.spawnEmpty({ parent, position: vec3(B.radius + 0.3, bodyH * 0.85, 0.2), rotation: quatFromEulerDeg(...REST) })
    p.spawnPrimitive(
      'box',
      { parent: this.arm, position: vec3(0, 0, 2.2), scale: vec3(0.25, 0.5, 4.4) },
      { color: '#8a8f99', metallic: 0.8, roughness: 0.35 },
      { collider: false }
    )
  }

  update(dt: number, brain: BossBrain) {
    const sink = brain.state === 'dead' ? -H * easeOut(clamp(brain.stateT / B.deathSinkSec, 0, 1)) : 0
    const grow = brain.state === 'enrage' || brain.state === 'enraged' ? 1.15 : 1
    this.p.setTransform(this.root, {
      position: vec3(brain.position.x, sink, brain.position.z),
      rotation: quatFromYawDeg(brain.yawDeg),
      scale: vec3(grow, grow, grow)
    })
    this.p.setTransform(this.arm, { rotation: quatFromEulerDeg(...this.armPose(brain)) })

    for (const s of this.sparks) {
      s.t += dt
      if (s.t >= SPARK_SEC) this.p.remove(s.id)
    }
    this.sparks = this.sparks.filter((s) => s.t < SPARK_SEC)
  }

  /** A quick glowing burst where the player's blow landed. */
  spark(at: Vec3) {
    const id = this.p.spawnPrimitive(
      'sphere',
      { position: at, scale: vec3(0.6, 0.6, 0.6) },
      { color: '#ffd27a', emissive: '#ffb347', emissiveIntensity: 4 },
      { collider: false }
    )
    this.sparks.push({ id, t: 0 })
  }

  clearEffects() {
    for (const s of this.sparks) this.p.remove(s.id)
    this.sparks = []
  }

  private armPose(brain: BossBrain): Pose {
    const poses = brain.attack ? POSES[brain.attack] : undefined
    if (!poses) return brain.state === 'intro' ? lerpPose(REST, POSES.slam.raised, Math.sin(Math.PI * clamp(brain.stateT / TUNING.fight.introSec, 0, 1))) : REST
    if (brain.state === 'windup' || brain.state === 'enrage') return lerpPose(REST, poses.raised, easeOut(brain.windupProgress))
    if (brain.state === 'recover' || brain.state === 'enraged') {
      if (brain.stateT < STRUCK_HOLD_SEC) return poses.struck
      const recover = brain.attack === 'enrage' ? 1 : B.attacks[brain.attack as 'swing' | 'slam'].recoverSec
      return lerpPose(poses.struck, REST, clamp((brain.stateT - STRUCK_HOLD_SEC) / (recover - STRUCK_HOLD_SEC), 0, 1))
    }
    return REST
  }
}
