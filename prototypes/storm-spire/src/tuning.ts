// EVERY tuning number for The Tallow Matriarch lives here. Throwaway prototype code.
// Scene: 3×3 parcels (48 m × 48 m), height limit log2(9+1) × 20 ≈ 66 m. Tallest thing ≈ 15 m.
// Impulse/force units are client units we haven't measured yet. The debug "Push" knob scales all
// of them live (lib.ts `tuning.push`). Difficulty comes from patterns and timing, not force.

export type AttackKind = 'drip' | 'glob' | 'sweep' | 'brood' | 'tide' | 'slam'

export type PhaseDef = {
  name: string
  hpFrom: number // phase starts when the Matriarch's HP falls to this fraction (1 = full)
  gap: number // seconds between the end of one attack and the start of the next
  bag: AttackKind[][] // shuffled bag of attack "moves"; a move with 2 kinds starts both at once
  drips: number // wax drips per drip volley
  globs: number // globs per glob throw (thrown GLOB_STAGGER apart)
  brood: number // wicklings per brood
  wickHp: number // wickling HP this phase
  wickSpeed: number // m/s
  sweepSpeed: number // degrees per second
  sweepBeams: number // 1 or 2 (opposite)
  slamRings: number // 1 or 2 (second follows SLAM_RING_GAP later)
  chargeMul: number // multiplies every telegraph time (never below TELEGRAPH_MIN)
  blurb: string // phase banner line
}

export type AbilityId = 'spark' | 'nova' | 'ward' | 'lance' | 'dash' | 'sunflare' | 'tonic'

export type AbilityDef = {
  name: string
  key: string // shown on the HUD slot
  unlock: number // player level that unlocks it
  cd: number // base cooldown in seconds (× the player's cooldown multiplier)
  desc: string
}

export type TalentId =
  | 'kindled'
  | 'quickwick'
  | 'tallowskin'
  | 'splitspark'
  | 'wildfire'
  | 'perfectward'
  | 'leech'
  | 'featherflame'
  | 'keen'
  | 'secondwind'
  | 'heavyheel'
  | 'satchel'

export type TalentDef = { name: string; max: number; desc: string }

export const T = {
  // ---- Fight timer ----
  FIGHT_SECONDS: 300, // 5:00. At 0:00 the Last Candle floods the chapel and kills you.
  DEBUG_SKIP_TO: 30,
  FIRST_ATTACK_DELAY: 3,
  LAST_TICKS: 10, // a tick sound every second for the last 10 s

  // ---- The Matriarch ----
  BOSS_HP: 3400,
  BOSS_POS: { x: 24, z: 26 }, // centre of the chapel, she stands on a dais here
  DAIS_RADIUS: 4.5,
  DAIS_HEIGHT: 0.8,
  BOSS_HIT_RADIUS: 3.0, // projectiles inside this horizontal radius (and HIT_Y range) hit her
  BOSS_HIT_Y: [0.8, 14] as [number, number],
  BOSS_HEAD_Y: 10, // hits at or above this height are WEAK SPOT hits (her flame crown): always crit
  BOSS_TURN_DEG: 120, // how fast she turns to face you (degrees per second)
  BOSS_FLASH_SECONDS: 0.09,
  BOSS_POP: 1.04, // body scale pop per hit
  BOSS_FINAL_SCALE: 1.12, // she grows a little for the final phase

  // ---- Phases (by Matriarch HP). The phase index never goes back down. ----
  PHASES: [
    {
      name: 'Vigil',
      hpFrom: 1,
      gap: 2.6,
      bag: [['drip'], ['glob'], ['drip'], ['glob']],
      drips: 3,
      globs: 1,
      brood: 0,
      wickHp: 30,
      wickSpeed: 3,
      sweepSpeed: 80,
      sweepBeams: 1,
      slamRings: 1,
      chargeMul: 1,
      blurb: 'Spark her with LMB. Sidestep the drips, parry or dodge the globs.'
    },
    {
      name: 'Smoulder',
      hpFrom: 0.75,
      gap: 2.2,
      bag: [['drip'], ['glob'], ['sweep'], ['brood'], ['glob'], ['drip']],
      drips: 4,
      globs: 2,
      brood: 3,
      wickHp: 30,
      wickSpeed: 3.2,
      sweepSpeed: 80,
      sweepBeams: 1,
      slamRings: 1,
      chargeMul: 0.95,
      blurb: 'Flame sweeps: JUMP the beam. Wicklings: burn them for XP.'
    },
    {
      name: 'Tallow Tide',
      hpFrom: 0.5,
      gap: 1.9,
      bag: [['tide'], ['slam'], ['glob'], ['brood'], ['sweep'], ['drip', 'glob']],
      drips: 5,
      globs: 3,
      brood: 4,
      wickHp: 36,
      wickSpeed: 3.4,
      sweepSpeed: 90,
      sweepBeams: 1,
      slamRings: 1,
      chargeMul: 0.9,
      blurb: 'Molten wax floods the floor: get onto a candle. Jump her slam rings.'
    },
    {
      name: 'Last Light',
      hpFrom: 0.25,
      gap: 1.6,
      bag: [['sweep', 'drip'], ['slam'], ['tide', 'glob'], ['brood', 'drip'], ['glob'], ['sweep']],
      drips: 6,
      globs: 3,
      brood: 5,
      wickHp: 42,
      wickSpeed: 3.8,
      sweepSpeed: 105,
      sweepBeams: 2,
      slamRings: 2,
      chargeMul: 0.85,
      blurb: 'Everything at once. Burn her down before the last candle goes out!'
    }
  ] as PhaseDef[],
  PHASE_GRACE: 2.5, // no new attacks this long after a phase starts (banner time)
  PHASE_BANNER_SECONDS: 3,
  TELEGRAPH_MIN: 0.8, // no telegraph is ever shorter than this, whatever chargeMul says

  // ---- Phase break: "she gutters" ----
  GUTTER_SECONDS: 6.5, // stunned, flame out, no attacks; she takes GUTTER_DAMAGE_MUL damage
  GUTTER_DAMAGE_MUL: 1.5,
  GUTTER_SEALS: 3, // wax seals that appear for stomping
  GUTTER_XP: 40,

  // ---- Attack: wax drips ----
  DRIP_WARN: 1.5, // seconds from marker to impact (× chargeMul)
  DRIP_STAGGER: 0.18, // each drip of a volley lands this much after the one before
  DRIP_RADIUS: 1.8,
  DRIP_SPREAD: 5, // non-aimed drips land within this many metres of you
  DRIP_DAMAGE: 18,
  DRIP_KNOCK: 6, // knockback impulse (× Push)
  DRIP_FALL_FROM: 16, // the wax drop falls from this height

  // ---- Attack: wax glob (the parry target) ----
  GLOB_WINDUP: 0.9, // her hand swells and glows (× chargeMul)
  GLOB_SPEED: 11, // m/s
  GLOB_TURN_DEG: 12, // homing, degrees per second. Running sideways beats it; a small step does not.
  GLOB_STAGGER: 0.55, // seconds between globs of a multi-throw
  GLOB_HIT_RADIUS: 1.1, // distance from your chest that counts as a hit
  GLOB_SPLASH_RADIUS: 1.6, // if it hits the floor instead, this close still hurts
  GLOB_DAMAGE: 22,
  GLOB_KNOCK: 8,
  GLOB_MAX_TRAVEL: 45,
  GLOB_SIZE: 0.9,

  // ---- Parry (Snuff Ward, F) ----
  WARD_WINDOW: 0.45, // seconds the ward is up after pressing F
  PARRY_RADIUS: 2.4, // a glob this close while the ward is up is reflected
  PARRY_DAMAGE: 90, // reflected glob damage (× your damage multiplier)
  PARRY_SPEED: 24,
  PARRY_STAGGER: 1.2, // the Matriarch's next attack is delayed this long
  PARRY_XP: 12,
  WARD_BLOCK: 0.5, // any other hit taken while the ward is up deals this fraction

  // ---- Attack: flame sweep ----
  SWEEP_WARN: 1.7, // red line on the start angle + arrow (× chargeMul)
  SWEEP_ARC: 360, // degrees each beam travels
  SWEEP_INNER: 4.6, // beam runs from this radius …
  SWEEP_OUTER: 21, // … out to the wall
  SWEEP_HEIGHT: 0.55, // beam centre height
  SWEEP_THICK: 0.7,
  SWEEP_CLEAR: 0.9, // feet this far above the floor (or on a candle / the dais) = jumped it
  SWEEP_DAMAGE: 25,
  SWEEP_KNOCK: 10,

  // ---- Attack: wickling brood (adds) ----
  BROOD_WARN: 1.2, // floor markers before they climb out
  BROOD_RING: [9, 17] as [number, number], // they spawn between these radii from the Matriarch
  WICK_POOL: 8, // at most this many alive
  WICK_FUSE_RANGE: 1.9, // horizontal distance at which a wickling lights its fuse
  WICK_FUSE: 1.0, // seconds of fuse (it stops, glows red, hisses)
  WICK_BLAST_RADIUS: 2.4,
  WICK_BLAST_MAX_FEET: 1.6, // feet higher than this (on a candle) are out of reach
  WICK_DAMAGE: 15,
  WICK_KNOCK: 7,
  WICK_HIT_RADIUS: 0.85, // projectile radius against a wickling
  WICK_XP: 14,
  WICK_EMERGE: 0.7, // seconds to climb out of the floor

  // ---- Loot: wick tonic vials (dropped by wicklings) ----
  TONIC_DROP_CHANCE: 0.3,
  TONIC_START: 1,
  TONIC_MAX: 3,
  TONIC_HEAL: 0.35, // fraction of max HP
  TONIC_OVERFLOW_HEAL: 15, // picking one up when full heals this instead
  TONIC_PICKUP_RADIUS: 1.4,
  TONIC_LIFETIME: 20,
  TONIC_POOL: 4,

  // ---- Attack: tallow tide (floor flood) ----
  TIDE_WARN: 3.0, // floor bubbles, edges glow (× chargeMul)
  TIDE_SECONDS: 5, // molten wax on the floor
  TIDE_SAFE_FEET: 0.5, // feet this far above the floor = out of it (pillars and the dais are safe)
  TIDE_TICK: 0.5, // seconds between damage ticks …
  TIDE_TICK_DAMAGE: 5, // … of this much
  TIDE_SLOW: { walkSpeed: 1.2, jogSpeed: 2.2, runSpeed: 3.2 }, // AvatarLocomotionSettings while wading

  // ---- Attack: slam (shockwave rings) ----
  SLAM_WARN: 1.5, // arms rise, red pulse at the dais (× chargeMul)
  SLAM_SPEED: 8, // ring speed, m/s
  SLAM_FROM: 4.6, // ring starts at this radius …
  SLAM_TO: 21.5, // … and dies at this one
  SLAM_HALF_WIDTH: 0.6, // hit band half-width
  SLAM_CLEAR: 0.8, // feet this far above the floor when it passes = jumped it
  SLAM_RING_GAP: 1.1, // second ring (phase 4) follows this much later
  SLAM_DAMAGE: 22,
  SLAM_KNOCK: 9,
  SLAM_SEALS: 2, // seals that appear after a slam
  RING_SEGMENTS: 28,

  // ---- Wax seals (stomp weak points) ----
  SEAL_RADIUS: 1.5,
  SEAL_RING: [7, 13] as [number, number], // seals appear between these radii from the Matriarch
  SEAL_SECONDS: 7, // they melt away after this long
  SEAL_DAMAGE: 80, // per stomp (× damage multiplier × Heavy Heel)
  SEAL_XP: 20,
  STOMP_MIN_DROP: 0.9, // you must land from at least this high above the seal
  GROUND_EPS: 0.25, // feet within this of a surface = grounded

  // ---- Player ----
  PLAYER_HP: 100,
  HP_PER_LEVEL: 12,
  DMG_PER_LEVEL: 0.06, // +6 % damage per level
  CD_PER_LEVEL: 0.02, // −2 % cooldowns per level
  LEVEL_HEAL: 0.25, // heal this fraction of max HP on level-up
  CRIT_BASE: 0.05,
  CRIT_MUL: 2,
  HIT_IFRAMES: 0.6,
  HURT_FLASH_SECONDS: 0.4,

  // ---- XP curve: XP needed to go from level i+1 to i+2. Max level = length + 1. ----
  XP_TO_NEXT: [60, 90, 120, 150, 180, 220, 260],
  XP_PER_DAMAGE: 0.1, // 1 XP per 10 damage dealt to the Matriarch (≈ 340 XP over a full kill)
  PICK_SECONDS: 12, // the talent picker auto-picks the first card after this (time is frozen)

  // ---- Abilities ----
  ABILITIES: {
    spark: { name: 'Spark Bolt', key: 'LMB', unlock: 1, cd: 0.45, desc: 'Hold to fire. Aim with the camera.' },
    nova: { name: 'Kindle Nova', key: 'E', unlock: 1, cd: 8, desc: 'Burst of fire around you.' },
    tonic: { name: 'Wick Tonic', key: '4', unlock: 1, cd: 1.5, desc: 'Drink: heal 35 %.' },
    ward: { name: 'Snuff Ward', key: 'F', unlock: 2, cd: 5, desc: 'Parry a glob back at her.' },
    lance: { name: 'Flame Lance', key: '1', unlock: 3, cd: 10, desc: 'Hold to charge, release to pierce.' },
    dash: { name: 'Ember Dash', key: '2', unlock: 4, cd: 6, desc: 'Dash where you look, untouchable.' },
    sunflare: { name: 'Sunflare', key: '3', unlock: 6, cd: 45, desc: 'Drop a sun on her. Burns all wicklings.' }
  } as Record<AbilityId, AbilityDef>,
  ABILITY_ORDER: ['spark', 'nova', 'ward', 'lance', 'dash', 'sunflare', 'tonic'] as AbilityId[],

  SPARK_DAMAGE: 9,
  SPARK_SPEED: 34,
  SPARK_RANGE: 42,
  SPARK_SIZE: 0.32,
  SPARK_TURN_DEG: 720, // homing toward the assisted target
  SPLIT_SPREAD_DEG: 7, // Splitspark side bolts leave at ± this angle
  SPLIT_DAMAGE: 0.6, // … and deal this fraction

  NOVA_DAMAGE: 35,
  NOVA_RADIUS: 6, // horizontal; reaches the Matriarch if her hit radius is inside it
  NOVA_PUSH: 3, // wicklings are shoved this far back

  LANCE_MIN_CHARGE: 0.25, // releasing earlier than this fizzles (no cooldown spent)
  LANCE_MAX_CHARGE: 1.4,
  LANCE_DAMAGE: [40, 160] as [number, number], // at min … max charge
  LANCE_RANGE: 40,
  LANCE_WIDTH: 1.2, // wicklings within this of the beam are pierced
  LANCE_AUTO_RELEASE: 3, // holding longer than this fires anyway

  DASH_IMPULSE: 14, // horizontal impulse along the camera (× Push)
  DASH_UP: 3, // plus a small lift (× Push)
  DASH_IFRAMES: 0.45,

  SUNFLARE_WINDUP: 0.8,
  SUNFLARE_DAMAGE: 240,
  SUNFLARE_ADD_DAMAGE: 80,

  // ---- Aim ----
  AIM_ASSIST_DEG: 14, // a target within this angle of the camera's forward gets homed onto
  WICK_YAW_ONLY_RANGE: 9, // wicklings closer than this are assisted by yaw only (ignore camera pitch)
  WICK_PRIORITY_DEG: 6, // a wickling this close to the crosshair (relative to her) is shot before the Matriarch
  AIM_DISTANCE: 25, // shots leave the muzzle towards the point this far along the camera ray (fixes 3rd-person parallax)
  AIM_FALLBACK: 'camera' as 'camera' | 'avatar', // initial aim source; avatar is used if the camera has no Transform
  MUZZLE_UP: 0.25, // projectiles leave from the chest, this much higher …
  MUZZLE_FORWARD: 0.8, // … and this far forward

  // ---- Talents (one pick of 3 on every level-up) ----
  TALENTS: {
    kindled: { name: 'Kindled Core', max: 3, desc: '+20 % damage with every spell.' },
    quickwick: { name: 'Quickwick', max: 3, desc: '−12 % to all cooldowns.' },
    tallowskin: { name: 'Tallow Skin', max: 3, desc: '+25 max HP and a full heal.' },
    splitspark: { name: 'Splitspark', max: 2, desc: 'Spark Bolt fires +1 side bolt (60 % damage).' },
    wildfire: { name: 'Wildfire', max: 2, desc: 'Kindle Nova: +35 % radius, +40 % damage.' },
    perfectward: { name: 'Perfect Ward', max: 2, desc: 'Ward lasts +0.15 s, parries deal +50 %.' },
    leech: { name: 'Ember Leech', max: 2, desc: 'Each Spark hit on her heals 1 HP.' },
    featherflame: { name: 'Featherflame', max: 1, desc: 'Jump +0.6 m higher, glide falls 40 % slower.' },
    keen: { name: 'Keen Flame', max: 3, desc: '+12 % critical chance (crits deal ×2).' },
    secondwind: { name: 'Second Wind', max: 1, desc: 'Once per run, a lethal hit leaves you at 1 HP.' },
    heavyheel: { name: 'Heavy Heel', max: 2, desc: 'Stomps deal +75 % and burn wicklings nearby.' },
    satchel: { name: "Tinker's Satchel", max: 2, desc: '+1 tonic now, +1 tonic capacity, more drops.' }
  } as Record<TalentId, TalentDef>,
  KINDLED_DMG: 0.2,
  QUICKWICK_CD: 0.12,
  TALLOWSKIN_HP: 25,
  WILDFIRE_RADIUS: 0.35,
  WILDFIRE_DMG: 0.4,
  PERFECTWARD_WINDOW: 0.15,
  PERFECTWARD_DMG: 0.5,
  LEECH_HEAL: 1,
  KEEN_CRIT: 0.12,
  SECONDWIND_IFRAMES: 1.5,
  HEAVYHEEL_DMG: 0.75,
  HEAVYHEEL_RADIUS: 6,
  HEAVYHEEL_ADD_DAMAGE: 40,
  SATCHEL_DROP: 0.15,

  // ---- Movement (AvatarLocomotionSettings for the whole scene) ----
  LOCOMOTION: { jumpHeight: 1.8, runJumpHeight: 2.2, doubleJumpHeight: 2.0, glidingSpeed: 9, glidingFallingSpeed: 1.8 },
  FEATHER_JUMP: 0.6,
  FEATHER_GLIDE_FALL: 0.6, // × glidingFallingSpeed

  // ---- Arena ----
  ARENA_SIZE: 48,
  CHAPEL_RADIUS: 20.5, // floor disc (and tide) radius around BOSS_POS
  WALL_RADIUS: 21.5,
  WALL_SEGMENTS: 28,
  WALL_HEIGHT: 4,
  DOOR_SEGMENT: 21, // index of the wall segment that is the door (south, facing the start pad)
  ENTER_RADIUS: 19, // walking inside this radius starts the fight
  START_POS: { x: 24, y: 0.5, z: 2.5 },
  ARENA_ENTRY: { x: 24, y: 0.5, z: 9 }, // Start / Retry teleports here (just inside the door)
  // Candle pillars: angle (degrees, 0 = east, 90 = north) from BOSS_POS at CANDLE_RING, height h.
  CANDLE_RING: 13,
  CANDLE_RADIUS: 1.5,
  CANDLES: [
    { a: 22.5, h: 2.0 },
    { a: 67.5, h: 3.2 },
    { a: 112.5, h: 2.4 },
    { a: 157.5, h: 3.6 },
    { a: 202.5, h: 2.0 },
    { a: 247.5, h: 3.0 },
    { a: 292.5, h: 2.4 },
    { a: 337.5, h: 3.6 }
  ],

  // ---- Finale (timer hits 0:00) ----
  FINALE_SECONDS: 3,

  // ---- Effects (pooled primitive particles) ----
  FX_EMBERS: 28, // pool sizes
  FX_WAX: 16,
  FX_SHARDS: 14,
  FX_NUMBERS: 14, // floating damage numbers
  NUMBER_RISE: 1.6,
  NUMBER_SECONDS: 0.85,
  FADE_SECONDS: 0.9,
  END_SCREEN_DELAY: 1.8,

  // ---- Player height ----
  // The PlayerEntity transform sits at the avatar's chest, about 0.88 m above the feet (repo adapter
  // value, unconfirmed in this scene). Live-tunable with the debug panel's Feet −/+.
  FEET_OFFSET: 0.88
}

/** Grade thresholds on the end screen (score out of 100). */
export const GRADES: [string, number][] = [
  ['S', 90],
  ['A', 75],
  ['B', 60],
  ['C', 45],
  ['D', 0]
]
