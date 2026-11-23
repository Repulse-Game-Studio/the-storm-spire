// ============================================================================
// THE GRAVEWELL COLOSSUS: every tuning number lives here.
// Force/impulse magnitudes are GUESSES (the lab used ~15–35 for impulses and
// ~20–25 for forces); tune them live with the debug buttons, then copy here.
// ============================================================================
export const CFG = {
  // --- Timer ---------------------------------------------------------------
  FIGHT_SECONDS: 300, // 5:00 fight clock
  DEBUG_SKIP_TO: 20, // "Skip to 0:20" debug button

  // --- Global force scale (multiplies EVERY force and impulse) -------------
  FORCE_SCALE: 1,

  // --- Pull toward the colossus (horizontal continuous force) --------------
  PULL_BASE: 14, // force at the centre pit edge in minute 0
  PULL_RIM_FRACTION: 0.2, // fraction of PULL_BASE felt out at the rim (scales linearly in between)
  PULL_STEP_PER_MIN: 0.25, // +25 % of base per elapsed minute (minute 4 = x2.0)
  PULL_CORE_MULT: 0.35, // pull multiplier while the chest core is open
  PULL_COLLAPSE_MULT: 4, // pull multiplier during the 0:00 collapse
  PULL_UPDATE_SECONDS: 0.1, // how often the force vector is recomputed

  // --- Pit (centre) --------------------------------------------------------
  // Chosen rule: the pit costs 1 HP and launches you back out (instant death felt too harsh
  // with an unknown-strength pull). HP 0 = death.
  MAX_HP: 3,
  PIT_LAUNCH_UP: 18, // impulse, upward part
  PIT_LAUNCH_OUT: 14, // impulse, outward part (away from the centre)
  PIT_GRACE_SECONDS: 1.5, // pull is off and no further HP loss for this long after a pit hit
  PIT_RESCUE_SECONDS: 1.5, // still in the pit after this long → teleported to tier 2 (impulse fallback)

  // --- Debris ----------------------------------------------------------------
  DEBRIS_INTERVAL: 4, // seconds between throws in minute 0
  DEBRIS_INTERVAL_STEP_PER_MIN: 0.5, // throws come this much faster each minute
  DEBRIS_INTERVAL_MIN: 1.5,
  DEBRIS_FLIGHT_SECONDS: 2.2, // time from hand to landing spot
  DEBRIS_ARC_HEIGHT: 8, // extra apex height of the arc
  DEBRIS_SPREAD: 4, // random offset (m) around the player's position at throw time
  DEBRIS_SIZE: 1.6,
  DEBRIS_HIT_RADIUS: 1.8,
  DEBRIS_KNOCK: 16, // knockback impulse toward the centre
  DEBRIS_KNOCK_UP: 0.35, // upward share of the knockback direction
  DEBRIS_LINGER_SECONDS: 1.2, // chunk stays (and still hurts) after landing

  // --- Anchors / core ----------------------------------------------------------
  ANCHOR_HOLD_SECONDS: 2, // stand on an anchor this long to chain that arm
  ARM_LASH_SECONDS: 0.6, // arm swing-down animation

  // --- Collapse / death ----------------------------------------------------------
  COLLAPSE_SECONDS: 5, // tiers sink toward the centre, then you die
  COLLAPSE_SINK: 7, // how far (m) tiers drop during the collapse
  COLLAPSE_INWARD: 0.45, // fraction of the way to the centre tiers slide
  DEATH_SCREEN_SECONDS: 4, // then auto-restart (or press the button)

  // --- Movement (AvatarLocomotionSettings for the whole scene) ----------------
  LOCOMOTION: { jumpHeight: 2, runJumpHeight: 2.5, doubleJumpHeight: 2, glidingSpeed: 10, glidingFallingSpeed: 1.5 },

  // --- Sliding floor panels ----------------------------------------------------
  PANEL_SLIDE_SECONDS: 2.5 // one way
}

/** Live debug multipliers (UI buttons). */
export const live = { pullMul: 1, forceMul: 1 }
export const forceScale = () => CFG.FORCE_SCALE * live.forceMul

// --- Layout (3×3 parcels = 48 m; height limit log2(10)×20 ≈ 66 m, tallest thing ~19 m) ---
export const CENTER = { x: 24, z: 24 }
export const PIT_R = 6
/** Bowl tiers, inner → outer. The last one is the rim. */
export const TIERS = [
  { inner: 6, outer: 10, top: 2.5 },
  { inner: 10, outer: 14, top: 5 },
  { inner: 14, outer: 18, top: 7.5 },
  { inner: 18, outer: 23, top: 10 }
]
export const RIM = TIERS[TIERS.length - 1]
export const SEGMENTS = 20
/** Tiers with sliding panels: segment i is a gap with a panel when (i + offset) % every === 0. */
export const PANEL_TIERS = [
  { tier: 1, every: 5, offset: 2 },
  { tier: 2, every: 5, offset: 4 }
]
export const ARENA_R = RIM.outer + 0.5 // pull applies inside this radius
export const START_R = RIM.inner + 2 // crossing inside this radius starts the fight
export const START_POS = { x: 4, y: 11, z: 4 }
export const ANCHOR_R = (RIM.inner + RIM.outer) / 2
