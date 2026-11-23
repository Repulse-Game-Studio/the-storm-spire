import { angleDiffDeg, yawDegTowards } from '../math'
import type { Vec3 } from '../types'
import { TUNING } from './tuning'

const T = TUNING.player

/** This frame's buttons, already mapped to intents (see encounter.ts). */
export type PlayerInput = { attack: boolean; block: boolean; dodge: boolean }

/** A boss attack that reached the player. */
export type IncomingHit = {
  damage: number
  blockable: boolean
  dodgeable: boolean
  /** Where the blow comes from, for the block's facing check. */
  from: Vec3
  /** Heavy hits stagger the player. */
  heavy: boolean
}

export type HitResult = 'hit' | 'blocked' | 'guard-break' | 'dodged' | 'ignored'

/**
 * `attack-start`: a combo swing began (play its emote).
 * `attack-hit`: the swing's hit frame; the caller checks whether the boss is in reach.
 * `dodge`: a dodge started; the caller moves the player (see player-motion.ts).
 */
export type PlayerEvent =
  | { type: 'attack-start'; comboIndex: number }
  | { type: 'attack-hit'; comboIndex: number; damage: number }
  | { type: 'dodge' }

type Swing = { index: number; t: number; hitDone: boolean; buffered: boolean }

/**
 * The player's combat rules: HP, stamina, the 3-hit combo, block and dodge.
 * Hit timing runs off the input (the T0.8 fallback), so emotes can be
 * cosmetic. Movement (roll, knockback, lock) is applied by the caller.
 */
export class PlayerCombat {
  hp: number = T.hp
  stamina: number = T.stamina
  blocking = false

  private sinceSpend = Infinity
  private swing: Swing | null = null
  private lastComboIndex = -1
  private sinceSwingEnd = Infinity
  private dodgeT = Infinity
  private staggerLeft = 0
  /** Knocked down by a heavy hit: immune to dodgeable hits until up again. */
  private downLeft = 0

  get dead() {
    return this.hp <= 0
  }
  get attacking() {
    return this.swing !== null
  }
  get dodging() {
    return this.dodgeT < T.dodge.durationSec
  }
  get staggered() {
    return this.staggerLeft > 0
  }
  /** The player's own movement should be off: mid-roll, staggered or dead. */
  get movementLocked() {
    return this.dodging || this.staggered || this.dead
  }

  reset() {
    this.hp = T.hp
    this.stamina = T.stamina
    this.blocking = false
    this.sinceSpend = Infinity
    this.swing = null
    this.lastComboIndex = -1
    this.sinceSwingEnd = Infinity
    this.dodgeT = Infinity
    this.staggerLeft = 0
    this.downLeft = 0
  }

  update(dt: number, input: PlayerInput): PlayerEvent[] {
    const events: PlayerEvent[] = []
    if (this.dead) {
      this.blocking = false
      return events
    }
    this.staggerLeft = Math.max(0, this.staggerLeft - dt)
    this.downLeft = Math.max(0, this.downLeft - dt)
    this.dodgeT += dt
    this.sinceSpend += dt
    this.sinceSwingEnd += dt

    this.advanceSwing(dt, events)

    if (input.dodge && !this.staggered && !this.dodging && this.stamina > 0) {
      this.spend(T.dodge.staminaCost)
      this.dodgeT = 0
      this.swing = null // a dodge cancels the swing
      events.push({ type: 'dodge' })
    }

    if (input.attack && !this.staggered && !this.dodging) {
      const s = this.swing
      if (s) {
        if (T.attack.combo[s.index].durationSec - s.t <= T.attack.bufferSec) s.buffered = true
      } else if (this.stamina > 0) {
        this.startSwing(events)
      }
    }

    this.blocking = input.block && this.stamina > 0 && !this.staggered && !this.dodging && !this.attacking

    if (this.sinceSpend >= T.staminaRegenDelaySec && !this.blocking) {
      this.stamina = Math.min(T.stamina, this.stamina + T.staminaRegenPerSec * dt)
    }
    return events
  }

  /** Apply a boss attack. `playerYaw` is the way the player faces. */
  takeHit(hit: IncomingHit, playerPos: Vec3, playerYaw: number): HitResult {
    if (this.dead) return 'ignored'
    if (hit.dodgeable && (this.dodgeT < T.dodge.iFramesSec || this.downLeft > 0)) return 'dodged'

    const facingBlow = Math.abs(angleDiffDeg(playerYaw, yawDegTowards(playerPos, hit.from))) <= T.block.halfAngleDeg
    if (hit.blockable && this.blocking && facingBlow) {
      const cost = hit.damage * T.block.staminaPerDamage
      this.hurt(hit.damage * T.block.damageTaken)
      if (this.stamina >= cost) {
        this.spend(cost)
        return 'blocked'
      }
      this.spend(this.stamina)
      this.stagger(T.block.guardBreakStaggerSec)
      return 'guard-break'
    }

    this.hurt(hit.damage)
    if (hit.heavy) {
      this.stagger(T.heavyHitStaggerSec)
      this.downLeft = T.heavyHitStaggerSec
    }
    return 'hit'
  }

  private startSwing(events: PlayerEvent[]) {
    const chain = this.sinceSwingEnd <= T.attack.comboWindowSec && this.lastComboIndex < T.attack.combo.length - 1
    const index = chain ? this.lastComboIndex + 1 : 0
    this.spend(T.attack.staminaCost)
    this.swing = { index, t: 0, hitDone: false, buffered: false }
    events.push({ type: 'attack-start', comboIndex: index })
  }

  private advanceSwing(dt: number, events: PlayerEvent[]) {
    const s = this.swing
    if (!s) return
    s.t += dt
    const step = T.attack.combo[s.index]
    if (!s.hitDone && s.t >= step.hitAtSec) {
      s.hitDone = true
      events.push({ type: 'attack-hit', comboIndex: s.index, damage: step.damage })
    }
    if (s.t >= step.durationSec) {
      this.lastComboIndex = s.index
      this.sinceSwingEnd = 0
      this.swing = null
      if (s.buffered && this.stamina > 0) this.startSwing(events)
    }
  }

  private spend(n: number) {
    this.stamina = Math.max(0, this.stamina - n)
    this.sinceSpend = 0
  }

  private hurt(n: number) {
    this.hp = Math.max(0, this.hp - n)
  }

  private stagger(sec: number) {
    this.staggerLeft = Math.max(this.staggerLeft, sec)
    this.swing = null
    this.blocking = false
  }
}
