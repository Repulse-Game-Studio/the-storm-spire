// ─── THE BELLROOT: every tuning number lives here ────────────────────────────
// Impulse/force units are only known once tried in the client, so the HUD also
// has a live "push" multiplier (tuning.push) on top of KNOCKBACK_IMPULSE.
export const TUNING = {
  // Fight clock
  FIGHT_SECONDS: 300, // 5:00 timer; 0:00 kills the player
  TOLL_EVERY_SECONDS: 60, // the bell tolls each minute (visual pulse + HUD flash + sound)
  FINAL_RUSH_SECONDS: 30, // last 30 s: continuous waves from several roots
  DEBUG_SKIP_TO_SECONDS: 35, // the debug "skip" button sets the clock to this

  // Player
  MAX_HP: 3,
  SEEDS_TO_WIN: 5,
  INVULN_SECONDS: 1.5, // grace after a hit, so one wave can't hit twice
  PLAYER_FEET_OFFSET: 0.88, // PlayerEntity transform is at the chest; feet = y - this
  PLAYER_RADIUS: 0.45, // added to the wave band when testing hits

  // Shockwaves (rings that expand from root tips)
  WAVE_SPEED: 5, // m/s with 0 seeds delivered
  WAVE_SPEED_PER_SEED: 1.2, // +m/s for each seed delivered
  WAVE_HEIGHT: 0.6, // band height; feet above this = jumped it
  WAVE_THICKNESS: 0.35, // band thickness (visual + hit width)
  WAVE_MAX_RADIUS: 30, // a ring dies once it is this wide
  WAVE_INTERVAL: 4.5, // seconds between root slams with 0 seeds
  WAVE_INTERVAL_PER_SEED: 0.6, // each seed takes this much off the interval
  WAVE_INTERVAL_MIN: 1.6,
  WAVES_PER_SLAM: 1, // rings per slam with 0 seeds (each from a different root)
  WAVES_PER_SLAM_PER_SEED: 0.6, // floor(WAVES_PER_SLAM + seeds × this)
  WAVE_TELEGRAPH_SECONDS: 0.7, // root tip glows this long before it slams
  RUSH_INTERVAL: 0.8, // final rush: seconds between slams
  RUSH_ROOTS: 3, // final rush: roots slamming at once
  MAX_WAVES: 16, // pool size; extra slams are skipped
  RING_SEGMENTS: 28, // boxes per ring

  // Knockback when a wave hits you
  KNOCKBACK_IMPULSE: 14, // × tuning.push
  KNOCKBACK_UP: 0.7, // upward part of the knockback direction (horizontal part is 1)

  // Seed pods
  POD_INTERVAL: 5, // seconds between pod drops while no pod is out and you carry nothing
  POD_FALL_SPEED: 5, // m/s
  POD_DROP_HEIGHT: 27,
  POD_MIN_RADIUS: 10, // from the trunk centre
  POD_MAX_RADIUS: 20,
  POD_PICKUP_RADIUS: 1.6,

  // Glide (AvatarLocomotionSettings while the fight runs)
  GLIDE_SPEED: 7,
  GLIDE_FALL_SPEED: 2.5,

  // Layout
  ARENA_RADIUS: 24, // stepping inside starts the fight
  TRUNK_HEIGHT: 14,
  TRUNK_OUTER_RADIUS: 4.5,
  TRUNK_INNER_RADIUS: 3.5,
  BELL_TOP: 9.5,
  ROOT_COUNT: 6,
  ROOT_TIP_RADIUS: 11,
  SPIRAL_PLATFORMS: 13,
  SPIRAL_RADIUS: 8,
  SPIRAL_START_Y: 1.2,
  SPIRAL_RISE: 1.4, // height between consecutive branch platforms
  SPIRAL_STEP_DEG: 30,
  PERCH_RADIUS: 12 // glide-off perch distance from the trunk centre
}

/** Live knob from the debug panel: scales every impulse. */
export const tuning = { push: 1 }

/** Trunk centre = scene centre (4×4 parcels). */
export const CENTER = { x: 32, z: 32 }
export const START = { x: 32, y: 0, z: 3 }
