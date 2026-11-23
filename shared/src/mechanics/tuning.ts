import { PlayerEmotes } from '../generated/emotes'
import { HARBINGER_NATIVE_HEIGHT, HarbingerClips, type HarbingerClipName } from '../generated/harbinger'

/**
 * Every gameplay number in one place. Starting values come from the design
 * (docs/superpowers/specs/2026-11-23-harbinger-boss-fight-design.md) and
 * from the clips themselves (timings traced from the GLBs; see
 * docs/superpowers/plans/2026-11-23-boss-and-emotes-integration.md).
 * Tune them by playing (T4.3). Times are seconds, distances metres
 * (world scale), angles degrees.
 */

/** Boss height in the world (design target 5–6 m). */
const BOSS_HEIGHT = 6
const BOSS_SCALE = BOSS_HEIGHT / HARBINGER_NATIVE_HEIGHT

/**
 * A boss attack driven by one clip, played from its first frame at `speed`.
 * `impactAt` and `endAt` are clip times (seconds at speed 1): the hit lands at
 * `impactAt`, and the boss blends back to idle at `endAt`. The telegraph's
 * wind-up is exactly the time until the impact frame.
 */
function clipAttack(clip: HarbingerClipName, speed: number, impactAt: number, endAt: number) {
  return { clip, speed, windupSec: impactAt / speed, recoverSec: (endAt - impactAt) / speed }
}

const intro = { clip: 'BattleEntrance' as const, speed: 1.3 }

export const TUNING = {
  fight: {
    durationSec: 300,
    /** The boss's battle entrance; the clock starts after it. */
    introSec: HarbingerClips[intro.clip].duration / intro.speed,
    clockWarningSec: 30,
    /** How long the results banner shows before the results panel. */
    resultDelaySec: 1.5
  },

  player: {
    hp: 100,
    stamina: 100,
    staminaRegenPerSec: 25,
    staminaRegenDelaySec: 0.8,
    attack: {
      staminaCost: 15,
      /** Hit-check distance from the player to the boss's body surface. */
      reach: 3.5,
      /** Half-angle in front of the player that a swing covers. */
      halfAngleDeg: 60,
      /**
       * One entry per combo hit, matched to the attack1–3 emotes: when the blow
       * lands, when the next action is allowed, and damage.
       */
      combo: [
        { emote: PlayerEmotes.attack1, hitAtSec: 0.27, durationSec: 0.45, damage: 10 },
        { emote: PlayerEmotes.attack2, hitAtSec: 0.27, durationSec: 0.55, damage: 10 },
        { emote: PlayerEmotes.attack3, hitAtSec: 0.67, durationSec: 1.0, damage: 18 }
      ],
      /** A click within this time after a swing ends continues the combo. */
      comboWindowSec: 0.4,
      /** A click this close to the end of a swing is buffered as the next hit. */
      bufferSec: 0.3
    },
    block: {
      halfAngleDeg: 75,
      damageTaken: 0.2,
      /** Stamina lost per point of the hit's raw damage. */
      staminaPerDamage: 1.2,
      guardBreakStaggerSec: 1.0
    },
    dodge: {
      staminaCost: 25,
      /** Matches the dodge emote's dive (0.1–0.9 s): movement time and lock. */
      durationSec: 0.75,
      iFramesSec: 0.5,
      distance: 4,
      /** Moving faster than this (m/s) rolls the way you move; slower rolls backwards. */
      moveThreshold: 0.8,
      /** Stop this far short of the boss's body. */
      bossClearance: 0.4
    },
    /** Heavy hits knock the player down for the knockdown emote's length (up by ~2.2 s); immune to dodgeable hits meanwhile. */
    heavyHitStaggerSec: 2.2,
    /** Push away from the blow (m/s on the floor, plus a small lift so the player leaves the ground). */
    knockback: {
      hit: { speed: 6, lift: 1.5 },
      heavy: { speed: 11, lift: 3 },
      blocked: { speed: 3, lift: 0 },
      'guard-break': { speed: 7, lift: 1.5 }
    }
  },

  boss: {
    name: 'THE HARBINGER',
    /** The headless sim's kiting bot (runs 16 m away from every telegraph) clears it in ~4:00; players who stay close are faster. Balance in T4.3. */
    hp: 1000,
    height: BOSS_HEIGHT,
    /** Model scale from native size. */
    scale: BOSS_SCALE,
    /** Hurtbox and body radius (the source capsule, scaled). */
    radius: 0.56 * BOSS_SCALE,
    intro: { ...intro, travel: HarbingerClips[intro.clip].travel.forward * BOSS_SCALE },
    /** From the Walk clip, so the feet don't slide. */
    walkSpeed: (HarbingerClips.Walk.travel.forward / HarbingerClips.Walk.duration) * BOSS_SCALE,
    turnDegPerSec: 120,
    /** Must face the player within this before starting a wind-up. */
    faceToleranceDeg: 20,
    /** Give up walking after this long and slam anyway (a whiff the player can punish). */
    approachTimeoutSec: 4,
    /** Pause before the first attack after the intro. */
    firstAttackDelaySec: 1,
    /** Seconds to blend between clips. */
    clipFadeSec: 0.25,
    attacks: {
      swing: {
        // Horizontal sweep at 1.6–2.0 s; cut at 2.9 s, before the slam half of the clip.
        ...clipAttack('SwingAndSlam', 1.5, 1.8, 2.9),
        damage: 25,
        blockable: true,
        heavy: false,
        angleDeg: 120,
        /** The sword tip reaches ~3.7 m; the arc adds a margin for the player's body. */
        radius: 5.5,
        /** Starts the wind-up when the player is this close. */
        range: 4.5,
        weight: 0.55
      },
      slam: {
        // Overhead; the tip lands ~3.4 m in front at 2.0 s.
        ...clipAttack('Attack05', 1.4, 2.0, 4.0),
        damage: 35,
        blockable: false,
        heavy: true,
        radius: 3.5,
        /** Centre of the impact in front of the boss. */
        offset: 3.4,
        range: 5.5,
        weight: 0.45
      }
    },
    enrage: {
      // The leap lands at 1.62 s; slowed down for a longer, readable wind-up.
      ...clipAttack('AirHammerSlam', 0.7, 1.62, HarbingerClips.AirHammerSlam.duration),
      damage: 9999,
      /** Covers the whole 48×48 m arena from its centre (half-diagonal ≈ 34 m). */
      radius: 36
    },
    /** Hit reaction when the player lands a blow while the boss is idle or walking. */
    flinch: { clip: 'Hit' as const, sec: HarbingerClips.Hit.duration }
  }
} as const

export type AttackName = keyof typeof TUNING.boss.attacks
