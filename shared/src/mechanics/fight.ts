import { TUNING } from './tuning'

/**
 *   lobby ──start()──▶ intro ──(introSec)──▶ combat ──clock 0──▶ enrage ──enrageDone()──▶ timeout
 *                                              │                    │
 *                                              ├─bossDied()──▶ victory
 *                                              └─playerDied()─▶ defeat ◀─playerDied()
 *
 * The clock counts down only during combat. start() from a result phase
 * acts as a retry: the caller resets everything else first.
 */
export type FightPhase = 'lobby' | 'intro' | 'combat' | 'enrage' | 'victory' | 'defeat' | 'timeout'

export type FightEvent = { type: 'combat-start' } | { type: 'enrage' }

export class FightFlow {
  phase: FightPhase = 'lobby'
  /** Seconds left on the clock. */
  clock: number = TUNING.fight.durationSec
  /** Seconds spent in combat; the clear time on victory. */
  combatTime = 0
  /** Seconds spent in the current phase. */
  phaseTime = 0

  get inFight() {
    return this.phase === 'intro' || this.phase === 'combat' || this.phase === 'enrage'
  }

  get finished() {
    return this.phase === 'victory' || this.phase === 'defeat' || this.phase === 'timeout'
  }

  /** Begin the intro. Ignored while a fight is running. */
  start(): boolean {
    if (this.inFight) return false
    this.reset()
    this.setPhase('intro')
    return true
  }

  reset() {
    this.phase = 'lobby'
    this.clock = TUNING.fight.durationSec
    this.combatTime = 0
    this.phaseTime = 0
  }

  update(dt: number): FightEvent[] {
    const events: FightEvent[] = []
    this.phaseTime += dt
    if (this.phase === 'intro' && this.phaseTime >= TUNING.fight.introSec) {
      this.setPhase('combat')
      events.push({ type: 'combat-start' })
    } else if (this.phase === 'combat') {
      this.combatTime += dt
      this.clock = Math.max(0, this.clock - dt)
      if (this.clock === 0) {
        this.setPhase('enrage')
        events.push({ type: 'enrage' })
      }
    }
    return events
  }

  bossDied() {
    if (this.phase === 'combat') this.setPhase('victory')
  }

  playerDied() {
    if (this.phase === 'combat' || this.phase === 'enrage') this.setPhase(this.phase === 'enrage' ? 'timeout' : 'defeat')
  }

  /** The enrage wipe has landed (whether or not it killed the player). */
  enrageDone() {
    if (this.phase === 'enrage') this.setPhase('timeout')
  }

  private setPhase(p: FightPhase) {
    this.phase = p
    this.phaseTime = 0
  }
}
