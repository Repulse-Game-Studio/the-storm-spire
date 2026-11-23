// The Lighthouse Warden: EVERY tuning number lives in this one block.
// Throwaway prototype. Values marked (GUESS) depend on client units nobody has measured yet.

export const T = {
  // ── Fight clock ─────────────────────────────────────────────
  FIGHT_SECONDS: 300, // 5:00 fight timer; 0:00 = death
  TIDE_AT_SECONDS_LEFT: 60, // the tide starts rising with this much time left
  DEBUG_SKIP_TO_SECONDS: 65, // the debug "skip timer" button jumps the clock to this (1:05)
  DEATH_SCREEN_SECONDS: 3.5, // death screen shows this long, then the fight restarts
  STAGGER_SECONDS: 10, // beam pauses this long after a ring's braziers are all lit

  // ── Beam (searchlight) ──────────────────────────────────────
  BEAM_SPEED_DEG_PER_SEC: [18, 26, 34], // sweep speed while fighting on ring 1 / 2 / 3 (stage = rings beaten)
  BEAM_IDLE_SPEED_DEG_PER_SEC: 8, // slow sweep before the fight starts (harmless)
  BEAM_REVERSE_EVERY_SEC: [5, 11], // random interval (min, max) between direction reversals
  BEAM_HALF_ARC_DEG: 14, // half-width of the beam, measured as azimuth around the tower
  BEAM_PITCH_DEG: 65.5, // beam axis angle below horizontal (aims down the ring "cone")
  BEAM_HALF_PITCH_DEG: 9, // half-height of the beam in elevation; covers every ring
  BEAM_LENGTH: 50, // visual cone length in metres
  BEAM_PUSH: 5, // (GUESS) outward force while you stand in the beam; × IMPULSE_SCALE; 0 = off

  // ── Burn meter ──────────────────────────────────────────────
  BURN_FILL_SECONDS: 2.2, // seconds of continuous beam exposure from empty to dead
  BURN_DECAY_PER_SEC: 0.3, // fraction of the meter that cools per second in shadow

  // ── Braziers ────────────────────────────────────────────────
  BRAZIER_LIGHT_SECONDS: 2, // stand on a brazier plate this long to light it (leaving resets)
  BRAZIER_PLATE_RADIUS: 1.4, // how close to the plate centre counts as "on it"

  // ── Tide ────────────────────────────────────────────────────
  SEA_LEVEL: 0,
  FLOOD_LEVEL: 5.4, // tide top: above ring 1 (top at y 4) and the dock
  TIDE_RISE_SECONDS: 8,
  SEA_KILLS_BEFORE_FLOOD: false, // false: falling in the sea before the flood washes you back to the dock

  // ── Movement built-ins ──────────────────────────────────────
  IMPULSE_SCALE: 1, // (GUESS) multiplies every impulse and force; also tunable live in the debug panel
  LEDGE_VENT_IMPULSE: 22, // (GUESS) upward kick from the vent on each bridge's launch ledge
  LOCOMOTION: {
    // AvatarLocomotionSettings applied inside the scene. Glide numbers are what make the ring gaps work.
    jumpHeight: 1.5,
    runJumpHeight: 1.8,
    doubleJumpHeight: 1.8,
    glidingSpeed: 9,
    glidingFallingSpeed: 1.6
  },
  FEET_BELOW_PLAYER_TRANSFORM: 0.88 // PlayerEntity transform is at the chest; feet are this far below
}

// ── Layout (metres, Decentraland world space; scene is 4×4 parcels = 64×64, height cap 81.7 m) ──
export const CENTER = { x: 32, z: 32 }
export const TOWER = { radius: 2.5, top: 30 }
export const LANTERN_Y = 42 // the Warden's lantern head, where the beam comes from

export type RingSpec = {
  radius: number // distance from the tower axis to platform centres
  top: number // y of the platform tops
  count: number
  platformRadius: number
  braziers: number[] // platform indices with a brazier
  shelters: number[] // platform indices with a stone canopy (shade from the beam)
  bridgeFrom?: number // platform index where the stairs to the next ring start (none on the top ring)
}

export const RINGS: RingSpec[] = [
  { radius: 20, top: 4, count: 14, platformRadius: 2.6, braziers: [3, 7, 11], shelters: [1, 5, 9, 13], bridgeFrom: 8 },
  { radius: 13, top: 14, count: 10, platformRadius: 2.3, braziers: [2, 5, 8], shelters: [1, 4, 7], bridgeFrom: 6 },
  { radius: 7, top: 24, count: 6, platformRadius: 2.0, braziers: [1, 4], shelters: [0, 3] }
]
export const RING1_START_DEG = 180 // ring 1 platform 0 sits south, next to the dock

export const BRIDGE = {
  out: 4.5, // stairs run this far outside the ring they start on (sets the glide gap)
  maxRise: 1.3, // max height between steps
  chord: 2.7, // spacing between step centres
  stepRadius: 1.2,
  ledgeRadius: 2,
  ledgeAboveNext: 3, // the launch ledge sits this far above the next ring's tops
  riseSeconds: 3, // how long the stairs take to rise out of the sea
  hiddenY: -9 // where unbuilt steps wait (under the sea floor)
}

export const DOCK = { x: 32, z0: 0.5, z1: 9.6, width: 6, top: 4 }
export const SPAWN = { x: 32, y: DOCK.top + 1, z: 2.5 }
export const SEA_FLOOR_TOP = -3
