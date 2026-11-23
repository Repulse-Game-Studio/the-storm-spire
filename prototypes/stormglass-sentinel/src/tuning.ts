// EVERY tuning number for The Stormglass Sentinel lives here. Throwaway prototype code.
// Scene: 3×3 parcels (48 m × 48 m), height limit log2(9+1) × 20 ≈ 66 m.
// Impulse/force units are client units we haven't measured yet; the HUD "Push" knob scales
// all of them live (see lib.ts `tuning.push`).

export const T = {
  // ---- Fight timer ----
  FIGHT_SECONDS: 300, // 5:00 mandatory timer; 0:00 = final huge strike = death
  DEBUG_SKIP_TO: 30, // debug button jumps the timer to 0:30

  // ---- HP ----
  PLAYER_HP: 3,
  EYE_HITS: 5, // reflected bolts needed to win

  // ---- Lightning strike ----
  CHARGE_START: 2.6, // seconds of telegraph at 5:00 …
  CHARGE_END: 1.1, // … shrinking linearly to this at 0:00
  COOLDOWN_START: 2.0, // pause between strikes at 5:00 …
  COOLDOWN_END: 0.8, // … and at 0:00
  FIRST_STRIKE_DELAY: 3, // grace period after the fight starts
  LEAD_FACTOR: 1.0, // 1 = aim exactly where current velocity puts you after the charge; 0 = no lead
  VELOCITY_WINDOW: 0.3, // seconds of position history used to estimate velocity
  MAX_LEAD_SPEED: 12, // m/s cap, so teleports/knockbacks don't throw the aim across the map
  STRIKE_RADIUS: 2.2, // hit radius around the strike point (= telegraph disc radius)
  DODGE_HEIGHT: 1.0, // feet this far above the strike surface when it lands = dodged by jumping
  KNOCKBACK: 18, // impulse on hit, away from (and up out of) the strike point
  BOLT_SHOW_SECONDS: 0.3,

  // ---- Mirrors ----
  MIRROR_GRACE: 0.35, // you must have been on a mirror within this many seconds of the bolt landing
  MIRROR_ABOVE_TOP: 1.2, // feet up to this high above a mirror top still count as "standing on it"

  // ---- Pillars ----
  PILLAR_SIZE: 3.5, // square footprint, metres
  CRUMBLE_PER_HIT: 3, // pillars that crumble after each Sentinel hit (never ones with intact mirrors)
  CRUMBLE_SECONDS: 2,
  // Field layout: x/z centre, h = height of the top. m = holds a mirror (single use, then shatters).
  PILLARS: [
    { x: 10, z: 14, h: 4 },
    { x: 18, z: 12, h: 7, m: true },
    { x: 30, z: 12, h: 5 },
    { x: 38, z: 14, h: 9, m: true },
    { x: 6, z: 22, h: 8 },
    { x: 14, z: 22, h: 11, m: true },
    { x: 24, z: 20, h: 3 },
    { x: 34, z: 22, h: 6 },
    { x: 42, z: 22, h: 12, m: true },
    { x: 8, z: 31, h: 6, m: true },
    { x: 18, z: 30, h: 9 },
    { x: 30, z: 30, h: 10, m: true },
    { x: 40, z: 31, h: 4 },
    { x: 12, z: 39, h: 13 },
    { x: 22, z: 38, h: 6 },
    { x: 28, z: 42, h: 12, m: true },
    { x: 36, z: 39, h: 8 },
    { x: 44, z: 42, h: 5 },
    { x: 6, z: 44, h: 10, m: true },
    { x: 18, z: 45, h: 4 }
  ] as { x: number; z: number; h: number; m?: boolean }[],

  // ---- Updraft vents ----
  VENTS: [
    { x: 14, z: 16 },
    { x: 24, z: 14 },
    { x: 34, z: 17 },
    { x: 10, z: 27 },
    { x: 24, z: 26 },
    { x: 36, z: 27 },
    { x: 16, z: 35 },
    { x: 30, z: 36 },
    { x: 41, z: 36 },
    { x: 24, z: 46 }
  ],
  VENTS_ACTIVE: 3, // how many are on at once
  VENT_SWITCH_SECONDS: 7, // reshuffle which vents are on
  VENT_RADIUS: 1.6,
  VENT_HEIGHT: 18, // column height; force applies while inside it
  VENT_IMPULSE: 12, // one-shot kick on entering an active vent
  VENT_FORCE: 30, // continuous upward force while inside an active vent

  // ---- Glide (AvatarLocomotionSettings, whole scene) ----
  GLIDE: { glidingSpeed: 9, glidingFallingSpeed: 1.6 },

  // ---- The eye ----
  EYE_POS: { x: 24, y: 24, z: 28 },
  EYE_DIAMETER: 4,

  // ---- Finale (timer hits 0:00) ----
  FINALE_CHARGE: 2.5,
  FINALE_RADIUS: 26,
  FINALE_KNOCKBACK: 60,

  // ---- Places ----
  START_POS: { x: 24, y: 0.5, z: 3 }, // restart teleports here (outside the arena trigger)
  ARENA_ENTRY_Z: 7, // walking north past this line starts the fight
  ARENA_SIZE: 48,
  FEET_OFFSET: 0.88 // PlayerEntity transform is at the chest (repo adapter value); subtract for feet
}
