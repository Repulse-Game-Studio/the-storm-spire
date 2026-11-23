import { PlayerEmotes, type PlayerEmoteName } from '../generated/emotes'
import type { Platform } from '../platform'
import type { HitResult } from './player-combat'
import { TUNING } from './tuning'

/**
 * Plays the player's emotes from what the combat rules report. Timing never
 * comes from here: hits, i-frames and locks run off PlayerCombat, so emotes
 * stay cosmetic (the T0.8 fallback) even if the client starts them late.
 *
 * Attacks and block use the upper-body mask so walking doesn't cancel them;
 * dodge, hit, knockdown and death are full-body (movement is locked for
 * dodge, knockdown and death anyway).
 */
export class PlayerEmoteView {
  private current: PlayerEmoteName | null = null
  /** Seconds until the current one-shot ends (null for loops). */
  private left: number | null = null
  /** Death plays once, then the `dead` loop holds the pose. */
  private dying = false

  constructor(private readonly p: Platform) {}

  attack(comboIndex: number) {
    this.play(TUNING.player.attack.combo[comboIndex].emote.name, true)
  }

  dodge() {
    this.play('dodge', false)
  }

  /** A boss attack reached the player. */
  hit(result: HitResult, heavy: boolean, dead: boolean) {
    if (dead) {
      this.play('death', false)
      this.dying = true
    } else if (result === 'hit') this.play(heavy ? 'knockdown' : 'hit', false)
    else if (result === 'guard-break') this.play('hit', false)
  }

  /** Call every frame. `blocking` = the player is holding a block right now. */
  update(dt: number, blocking: boolean) {
    if (this.left !== null) {
      this.left -= dt
      if (this.left <= 0) {
        this.left = null
        if (this.dying) {
          this.dying = false
          this.play('dead', false)
        } else this.current = null // the avatar is back to its own idle
      }
    }
    if (this.dying || this.current === 'dead') return
    if (blocking && this.current !== 'block') this.play('block', true)
    else if (!blocking && this.current === 'block') this.stop()
  }

  /** Retry / new fight: back to the avatar's own animation. */
  reset() {
    if (this.current !== null) this.p.stopPlayerEmote()
    this.current = null
    this.left = null
    this.dying = false
  }

  private play(name: PlayerEmoteName, upperBody: boolean) {
    const e = PlayerEmotes[name]
    this.p.playPlayerEmote(e.path, { loop: e.loop, upperBody })
    this.current = name
    this.left = e.loop ? null : e.duration
  }

  private stop() {
    this.p.stopPlayerEmote()
    this.current = null
    this.left = null
  }
}
