import { angleDiffDeg, clamp, distanceXZ, forwardFromYawDeg, yawDegTowards } from '../math'
import type { Vec3 } from '../types'
import { worldBounds, worldCentre } from '../world'
import type { IncomingHit } from './player-combat'
import type { HitShape } from './shapes'
import { TUNING, type AttackName } from './tuning'

const B = TUNING.boss

export type BossAttack = AttackName | 'enrage'

export type BossState =
  | 'dormant' // before the fight
  | 'intro'
  | 'idle' // short pause, then picks an attack
  | 'approach' // turning and walking into range
  | 'windup' // telegraph showing; facing is locked
  | 'recover'
  | 'enrage' // the clock ran out: arena-wide wind-up
  | 'enraged' // wipe done
  | 'gloat' // the player lost
  | 'dead'

export type BossEvent =
  | { type: 'windup'; attack: BossAttack; shape: HitShape; duration: number }
  | {
      type: 'impact'
      attack: BossAttack
      shape: HitShape
      hit: IncomingHit
      /** Hits the player wherever they are (the enrage wipe). */
      global: boolean
    }
  /** A wind-up was interrupted (death or enrage); remove its telegraph. */
  | { type: 'cancel' }

type Pending = { attack: BossAttack; shape: HitShape; hit: IncomingHit; global: boolean; duration: number }

/**
 * The Harbinger's behaviour as pure state: no rendering, no platform calls.
 * choose → approach → windup → impact → recover → choose …
 */
export class BossBrain {
  state: BossState = 'dormant'
  position: Vec3
  yawDeg: number
  hp: number = B.hp
  /** Seconds in the current state. */
  stateT = 0
  /** The attack being approached for or wound up. */
  attack: BossAttack | null = null
  /** Goes up by one at every wind-up, so views can tell two swings in a row apart. */
  attackId = 0
  /** Walked this frame (views play Walk instead of Idle). */
  moving = false

  private pending: Pending | null = null
  private history: AttackName[] = []

  constructor(
    private readonly home: Vec3,
    private readonly homeYawDeg: number,
    private readonly rng: () => number = Math.random
  ) {
    this.position = { ...home }
    this.yawDeg = homeYawDeg
  }

  get alive() {
    return this.state !== 'dead'
  }

  /** 0 → 1 over the current wind-up, else 0. */
  get windupProgress() {
    if (!this.pending || (this.state !== 'windup' && this.state !== 'enrage')) return 0
    return clamp(this.stateT / this.pending.duration, 0, 1)
  }

  reset() {
    this.state = 'dormant'
    this.position = { ...this.home }
    this.yawDeg = this.homeYawDeg
    this.hp = B.hp
    this.stateT = 0
    this.attack = null
    this.attackId = 0
    this.moving = false
    this.pending = null
    this.history = []
  }

  /** The battle entrance: walks in from behind its spot over the intro, ending at home. */
  startIntro() {
    const f = forwardFromYawDeg(this.homeYawDeg)
    const d = B.intro.travel
    this.position = { x: this.home.x - f.x * d, y: 0, z: this.home.z - f.z * d }
    this.yawDeg = this.homeYawDeg
    this.setState('intro')
  }

  beginCombat() {
    if (this.state !== 'intro' && this.state !== 'dormant') return
    this.position = { ...this.home } // the intro ends exactly on its spot
    this.yawDeg = this.homeYawDeg
    this.setState('idle')
  }

  /** The clock ran out: drop whatever was coming and wind up the arena-wide wipe. */
  enrage(): BossEvent[] {
    if (!this.alive) return []
    const events: BossEvent[] = this.pending ? [{ type: 'cancel' }] : []
    const e = B.enrage
    this.pending = {
      attack: 'enrage',
      shape: { kind: 'circle', center: worldCentre(), radius: e.radius },
      hit: { damage: e.damage, blockable: false, dodgeable: false, from: { ...this.position }, heavy: true },
      global: true,
      duration: e.windupSec
    }
    this.attack = 'enrage'
    this.attackId++
    this.moving = false
    this.setState('enrage')
    events.push({ type: 'windup', attack: 'enrage', shape: this.pending.shape, duration: e.windupSec })
    return events
  }

  /** Stop fighting where it stands and gloat (the player lost). */
  halt() {
    if (!this.alive) return
    this.pending = null
    this.attack = null
    this.moving = false
    this.setState('gloat')
  }

  /** Can be hurt right now: not before the fight, during the intro, once enraged (time's up) or after it won. */
  get vulnerable() {
    const s = this.state
    return s !== 'dead' && s !== 'dormant' && s !== 'intro' && s !== 'enrage' && s !== 'enraged' && s !== 'gloat'
  }

  /** Returns true if this blow killed the boss. */
  takeDamage(n: number): boolean {
    if (!this.vulnerable) return false
    this.hp = Math.max(0, this.hp - n)
    if (this.hp > 0) return false
    this.pending = null
    this.attack = null
    this.setState('dead')
    return true
  }

  update(dt: number, player: Vec3 | null): BossEvent[] {
    const events: BossEvent[] = []
    this.stateT += dt
    this.moving = false
    switch (this.state) {
      case 'intro': {
        const k = clamp(this.stateT / TUNING.fight.introSec, 0, 1)
        const f = forwardFromYawDeg(this.homeYawDeg)
        const d = B.intro.travel * (1 - k)
        this.position = { x: this.home.x - f.x * d, y: 0, z: this.home.z - f.z * d }
        break
      }
      case 'idle': {
        const wait = this.history.length === 0 ? B.firstAttackDelaySec : 0.2
        if (player) this.turnTowards(player, dt)
        if (this.stateT >= wait) {
          this.attack = this.chooseAttack()
          this.setState('approach')
        }
        break
      }
      case 'approach': {
        if (!player) break
        let name = this.attack as AttackName
        const dist = distanceXZ(this.position, player)
        const facing = this.turnTowards(player, dt)
        const timedOut = this.stateT >= B.approachTimeoutSec
        if (timedOut) name = this.attack = 'slam'
        const inRange = dist <= B.attacks[name].range || timedOut
        if (inRange && Math.abs(facing) <= B.faceToleranceDeg) {
          this.startWindup(name, events)
        } else if (!inRange && Math.abs(facing) < 60) {
          this.walk(dt, dist - B.attacks[name].range)
        }
        break
      }
      case 'windup':
      case 'enrage': {
        const p = this.pending
        if (p && this.stateT >= p.duration) {
          events.push({ type: 'impact', attack: p.attack, shape: p.shape, hit: p.hit, global: p.global })
          this.pending = null
          this.setState(this.state === 'enrage' ? 'enraged' : 'recover')
        }
        break
      }
      case 'recover': {
        const name = this.attack as AttackName
        if (this.stateT >= B.attacks[name].recoverSec) {
          this.attack = null
          this.setState('idle')
        }
        break
      }
    }
    return events
  }

  private startWindup(name: AttackName, events: BossEvent[]) {
    const a = B.attacks[name]
    let shape: HitShape
    if (name === 'swing') {
      const s = B.attacks.swing
      shape = { kind: 'arc', origin: { ...this.position }, yawDeg: this.yawDeg, angleDeg: s.angleDeg, radius: s.radius }
    } else {
      // Slam lands where the sword hits the floor, in front of the boss.
      const s = B.attacks.slam
      const f = forwardFromYawDeg(this.yawDeg)
      shape = { kind: 'circle', center: { x: this.position.x + f.x * s.offset, y: 0, z: this.position.z + f.z * s.offset }, radius: s.radius }
    }
    // Knockback (and the block check) push away from the swinging boss, or from the slam's centre.
    const from = shape.kind === 'circle' ? { ...shape.center } : { ...this.position }
    const hit: IncomingHit = { damage: a.damage, blockable: a.blockable, dodgeable: true, from, heavy: a.heavy }
    this.pending = { attack: name, shape, hit, global: false, duration: a.windupSec }
    this.history.push(name)
    this.attackId++
    this.setState('windup')
    events.push({ type: 'windup', attack: name, shape, duration: a.windupSec })
  }

  /** Weighted pick that never chooses the same attack three times in a row. */
  private chooseAttack(): AttackName {
    const names = Object.keys(B.attacks) as AttackName[]
    const [a, b] = this.history.slice(-2)
    const banned = a !== undefined && a === b ? a : null
    const options = names.filter((n) => n !== banned)
    const total = options.reduce((sum, n) => sum + B.attacks[n].weight, 0)
    let r = this.rng() * total
    for (const n of options) {
      r -= B.attacks[n].weight
      if (r <= 0) return n
    }
    return options[options.length - 1]
  }

  /** Turn towards `target` at the turn rate; returns the angle still left to turn. */
  private turnTowards(target: Vec3, dt: number): number {
    const diff = angleDiffDeg(this.yawDeg, yawDegTowards(this.position, target))
    const step = clamp(diff, -B.turnDegPerSec * dt, B.turnDegPerSec * dt)
    this.yawDeg += step
    return diff - step
  }

  private walk(dt: number, maxDistance: number) {
    const f = forwardFromYawDeg(this.yawDeg)
    const d = Math.min(B.walkSpeed * dt, Math.max(0, maxDistance))
    this.moving = d > 0
    const b = worldBounds()
    const r = B.radius
    this.position = {
      x: clamp(this.position.x + f.x * d, b.min.x + r, b.max.x - r),
      y: 0,
      z: clamp(this.position.z + f.z * d, b.min.z + r, b.max.z - r)
    }
  }

  private setState(s: BossState) {
    this.state = s
    this.stateT = 0
  }
}
