import { Assets } from '../assets'
import type { HarbingerClipName } from '../generated/harbinger'
import { quatFromYawDeg, vec3 } from '../math'
import type { Platform } from '../platform'
import type { EntityId, Vec3 } from '../types'
import type { BossBrain } from './boss'
import { TUNING } from './tuning'

const B = TUNING.boss
const SPARK_SEC = 0.15
/** Keep walking this long after the last step, so brief turns don't flicker Walk ↔ Idle. */
const WALK_HOLD_SEC = 0.3

type ClipChoice = { clip: HarbingerClipName; speed: number; loop: boolean; /** Changes when the same clip must restart. */ key: string }

/**
 * The Harbinger on screen: the GLB (scaled to TUNING.boss.height) plus an
 * invisible cylinder collider, playing the clip that matches the brain's
 * state. All timing lives in the brain and tuning.ts; this only shows it.
 */
export class BossView {
  private root: EntityId
  private model: EntityId
  private current = ''
  private flinchLeft = 0
  private walkLeft = 0
  private sparks: { id: EntityId; t: number }[] = []

  constructor(private readonly p: Platform, brain: BossBrain) {
    this.root = p.spawnEmpty({ position: brain.position, rotation: quatFromYawDeg(brain.yawDeg) })
    const s = B.scale
    // No collider on the skinned mesh (22k triangles): the cylinder below stands in for the body.
    this.model = p.spawnModel(Assets.models.harbinger, { parent: this.root, scale: vec3(s, s, s) }, { collider: false })
    const bodyH = B.height * 0.75
    p.spawnPrimitive(
      'cylinder',
      { parent: this.root, position: vec3(0, bodyH / 2, 0), scale: vec3(B.radius * 1.6, bodyH, B.radius * 1.6) },
      {},
      { visible: false }
    )
  }

  update(dt: number, brain: BossBrain) {
    this.p.setTransform(this.root, { position: vec3(brain.position.x, 0, brain.position.z), rotation: quatFromYawDeg(brain.yawDeg) })

    this.flinchLeft = Math.max(0, this.flinchLeft - dt)
    this.walkLeft = brain.moving ? WALK_HOLD_SEC : Math.max(0, this.walkLeft - dt)
    const c = this.choose(brain)
    if (c.key !== this.current) {
      this.current = c.key
      this.p.playAnimation(this.model, c.clip, { loop: c.loop, speed: c.speed, fadeSeconds: B.clipFadeSec })
    }

    for (const sp of this.sparks) {
      sp.t += dt
      if (sp.t >= SPARK_SEC) this.p.remove(sp.id)
    }
    this.sparks = this.sparks.filter((sp) => sp.t < SPARK_SEC)
  }

  /** The player's blow landed: a spark, and a flinch if the boss isn't mid-attack. */
  hit(at: Vec3, brain: BossBrain) {
    const id = this.p.spawnPrimitive(
      'sphere',
      { position: at, scale: vec3(0.6, 0.6, 0.6) },
      { color: '#ffd27a', emissive: '#ffb347', emissiveIntensity: 4 },
      { collider: false }
    )
    this.sparks.push({ id, t: 0 })
    if ((brain.state === 'idle' || brain.state === 'approach') && this.flinchLeft === 0) this.flinchLeft = B.flinch.sec
  }

  reset() {
    for (const sp of this.sparks) this.p.remove(sp.id)
    this.sparks = []
    this.flinchLeft = 0
    this.walkLeft = 0
    this.current = '' // replay the right clip on the next update
  }

  private choose(brain: BossBrain): ClipChoice {
    const once = (clip: HarbingerClipName, speed = 1, key: string = clip): ClipChoice => ({ clip, speed, loop: false, key })
    const loop = (clip: HarbingerClipName): ClipChoice => ({ clip, speed: 1, loop: true, key: clip })
    switch (brain.state) {
      case 'intro':
        return once(B.intro.clip, B.intro.speed)
      case 'windup':
      case 'recover': {
        const a = brain.attack === 'swing' || brain.attack === 'slam' ? B.attacks[brain.attack] : null
        return a ? once(a.clip, a.speed, `${a.clip}#${brain.attackId}`) : loop('Idle')
      }
      case 'enrage':
      case 'enraged':
        return once(B.enrage.clip, B.enrage.speed, `${B.enrage.clip}#${brain.attackId}`)
      case 'dead':
        return once('Death')
      case 'gloat':
        return once('Taunt')
      case 'idle':
      case 'approach':
        if (this.flinchLeft > 0) return once(B.flinch.clip, 1, `${B.flinch.clip}#flinch`)
        return loop(this.walkLeft > 0 ? 'Walk' : 'Idle')
      default:
        return loop('Idle')
    }
  }
}
