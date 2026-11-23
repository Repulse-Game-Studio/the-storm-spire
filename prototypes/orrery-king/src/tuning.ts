// EVERY tuning number for The Orrery King lives here. Throwaway prototype code.
// Scene is 4×4 parcels (64 × 64 m), so the height limit is log2(17) × 20 ≈ 81 m.

/** Centre of the orrery (the king's pedestal), world space. */
export const CENTRE = { x: 32, z: 32 }

// ---- Timer -----------------------------------------------------------------
export const FIGHT_SECONDS = 300 // 5:00 fight clock
export const SPEED_UP_EVERY = 60 // seconds between orbit speed-ups
export const SPEED_STEP = 0.25 // added to the orbit speed multiplier at each speed-up (x1.00 → x1.25 → …)
export const DEBUG_SKIP_TO = 10 // "Skip to 0:10" debug button
export const ECLIPSE_ALIGN_SECONDS = 2.5 // planets swing into a line at 0:00
export const ECLIPSE_BEAM_SECONDS = 2 // expanding eclipse sphere, then you die
export const ECLIPSE_MAX_DIAMETER = 60 // stays inside the 64 m scene
export const ECLIPSE_ALIGN_DEG = 0 // yaw every arm points to when aligned (0 = north)

// ---- Planets (outer → inner) ------------------------------------------------
// radius: metres from CENTRE. height: top of the walkable deck. speed: deg/s (sign = direction).
// Same height → plain jump. Higher → the core geyser below you + double jump.
// Lower, faster → double jump, glide down.
export type PlanetDef = { name: string; radius: number; height: number; speed: number; color: [number, number, number] }
export const PLANETS: PlanetDef[] = [
  { name: 'Ash', radius: 25, height: 8, speed: 6, color: [0.75, 0.55, 0.4] },
  { name: 'Brass', radius: 20, height: 8, speed: -9, color: [0.85, 0.7, 0.3] },
  { name: 'Cinder', radius: 15.5, height: 14, speed: 8, color: [0.85, 0.3, 0.2] },
  { name: 'Dusk', radius: 12, height: 10, speed: -16, color: [0.45, 0.35, 0.8] },
  { name: 'Ember', radius: 8.5, height: 17, speed: 12, color: [0.95, 0.5, 0.15] },
  { name: 'Frost', radius: 5.5, height: 13, speed: -24, color: [0.5, 0.85, 1] }
]
export const DECK_DIAMETER = 4 // walkable flat top of each planet
export const DECK_THICKNESS = 0.5
export const PLANET_SPHERE_DIAMETER = 3 // decorative globe under the deck (no collider)
export const CORE_DIAMETER = 1.2 // glowing weak point on top of each deck
export const START_ANGLES = [180, 120, 200, 90, 240, 30] // initial arm yaw per planet (180 = south, at the start deck)

// ---- Core geyser ------------------------------------------------------------
// Touching a core always launches you up (impulse); the first touch also locks the planet.
export const GEYSER_IMPULSE = 25 // × push multiplier from the debug panel
export const GEYSER_COOLDOWN = 1 // seconds before the same core can fire again

// ---- Carry assist (fallback if the client doesn't carry you on planets) ----
// Force along the planet's travel direction while you stand on it: |v| (m/s) × gain × push.
export const CARRY_ASSIST_DEFAULT = false
export const CARRY_ASSIST_GAIN = 1

// ---- Avatar movement in the whole scene (AvatarLocomotionSettings) --------
// Leave a field out to keep the client default.
export const LOCOMOTION = { glidingSpeed: 8, glidingFallingSpeed: 2 }

// ---- King -------------------------------------------------------------------
export const PEDESTAL_HEIGHT = 13 // top of the pedestal the king sits on
export const PEDESTAL_DIAMETER = 4.4
export const KING_TURN_DEG_PER_S = 25 // how fast he turns to face you
export const SHIELD_SPIN_DEG_PER_S = 40
export const CROWN_ZONE = { y: 19, size: { x: 3.5, y: 2.5, z: 3.5 } } // final glide target (trigger)

// ---- Start ------------------------------------------------------------------
export const RAMP_FOOT = { x: 6, y: 0, z: 2 } // timer starts when you step here
export const START_DECK = { x: CENTRE.x, z: 2, size: 4 } // top of the ramp, P1 passes by its inner edge
export const RESPAWN = { x: 4, y: 1, z: 2 } // where restart teleports you
