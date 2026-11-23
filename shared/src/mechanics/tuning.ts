/**
 * Every gameplay number in one place. Starting values come from the design
 * (docs/superpowers/specs/2026-11-23-harbinger-boss-fight-design.md);
 * tune them by playing (T4.3). Times are seconds, distances metres,
 * angles degrees.
 */
export const TUNING = {
  fight: {
    durationSec: 300,
    /** Stand-in intro length. The real intro (battle entrance + taunt) sets this in T2.12. */
    introSec: 3,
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
      /** One entry per combo hit: when the hit lands, how long the swing lasts, and damage. */
      combo: [
        { hitAtSec: 0.25, durationSec: 0.55, damage: 10 },
        { hitAtSec: 0.25, durationSec: 0.55, damage: 10 },
        { hitAtSec: 0.35, durationSec: 0.8, damage: 16 }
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
      durationSec: 0.4,
      iFramesSec: 0.3,
      distance: 4,
      /** Moving faster than this (m/s) rolls the way you move; slower rolls backwards. */
      moveThreshold: 0.8,
      /** Stop this far short of the boss's body. */
      bossClearance: 0.4
    },
    heavyHitStaggerSec: 0.5,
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
    hp: 1500,
    /** Stand-in body: about 5.5 m tall (target 5–6 m). */
    height: 5.5,
    /** Hurtbox and body radius. */
    radius: 1.4,
    walkSpeed: 3.2,
    turnDegPerSec: 120,
    /** Must face the player within this before starting a wind-up. */
    faceToleranceDeg: 20,
    /** Give up walking after this long and slam wherever the player is. */
    approachTimeoutSec: 4,
    /** Pause before the first attack after the intro. */
    firstAttackDelaySec: 1,
    attacks: {
      swing: {
        windupSec: 0.9,
        recoverSec: 1.0,
        damage: 25,
        blockable: true,
        heavy: false,
        angleDeg: 120,
        radius: 8,
        /** Starts the wind-up when the player is this close. */
        range: 6.5,
        weight: 0.55
      },
      slam: {
        windupSec: 1.2,
        recoverSec: 1.4,
        damage: 35,
        blockable: false,
        heavy: true,
        radius: 5,
        /** How far in front of itself the boss can place the slam's centre. */
        reach: 7,
        range: 9,
        weight: 0.45
      }
    },
    enrage: {
      /** Wind-up of the arena-wide wipe when the clock reaches 0. */
      windupSec: 2.5,
      damage: 9999,
      /** Covers the whole 48×48 m arena from its centre (half-diagonal ≈ 34 m). */
      radius: 36
    },
    deathSinkSec: 2.5
  }
} as const

export type AttackName = keyof typeof TUNING.boss.attacks
