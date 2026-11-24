// EVERY tuning number for The Storm Spire lives here (level positions live in layout.ts). Throwaway prototype code.
// Scene: 4×4 parcels (64 m × 64 m), height limit log2(17) × 20 ≈ 81 m. Nothing goes above 81 m.
// Impulse/force units are client units we haven't measured yet. The debug "Push" knob scales all
// of them live (lib.ts `tuning.push`). Difficulty comes from patterns and timing, not force.
// No runtime imports: `node --test` loads this file directly.

export type StormAttack = 'bolts' | 'orb' | 'clap' | 'sweep' | 'shards' | 'skyfall'
export type ClapPattern = 'single' | 'double' | 'cascade' | 'tall'
export type StormPhase = {
  name: string
  hpFrom: number // phase starts when the Sentinel's HP falls to this fraction (1 = full)
  tier: number // the tier (0..3) this phase is fought on
  gap: number // seconds between the end of one attack and the start of the next
  bag: StormAttack[][] // shuffled bag of moves; a move with 2 kinds starts both at once
  forks: 0 | 1 | 2 // extra side bolts per bolt volley
  trailing: boolean // a trailing bolt follows the aimed one
  orbs: number // orbs per throw
  claps: ClapPattern[] // clap patterns this phase may use
  shards: number // Shardlings per spawn
  shardHp: number
  shardSpeed: number // m/s
  sweepSpeed: number // degrees per second
  sweepBeams: 1 | 2
  gustEvery: number // seconds between gusts (0 = no gusts)
  orbit: boolean // the eye orbits the spire
  chargeMul: number // multiplies every telegraph time (never below TELEGRAPH_MIN)
  blurb: string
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
  | 'prismheart'
  | 'featherflame'
  | 'keen'
  | 'secondwind'
  | 'thunderstep'
  | 'satchel'

export type TalentDef = { name: string; max: number; desc: string }

export const T = {
  // ---- Fight timer ----
  FIGHT_SECONDS: 300, // 5:00. At 0:00 the storm breaks: an unblockable Skyfall kills you.
  DEBUG_SKIP_TO: 30,
  FIRST_ATTACK_DELAY: 3,
  LAST_TICKS: 10, // a tick sound every second for the last 10 s

  // ---- The Sentinel ----
  BOSS_HP: 3400,
  BOSS_FLASH_SECONDS: 0.09,

  // ---- Phases (by Sentinel HP). The phase index never goes back down. ----
  STORM_PHASES: [
    {
      name: 'Overcast', hpFrom: 1, tier: 0, gap: 2.6,
      bag: [['bolts'], ['orb'], ['clap'], ['bolts'], ['orb']],
      forks: 0, trailing: false, orbs: 1, claps: ['single'],
      shards: 0, shardHp: 0, shardSpeed: 0, sweepSpeed: 80, sweepBeams: 1, gustEvery: 0, orbit: false, chargeMul: 1,
      blurb: 'Climb. Sidestep the bolts, reflect an orb with the Ward, jump the clap.'
    },
    {
      name: 'Squall', hpFrom: 0.75, tier: 1, gap: 2.2,
      bag: [['bolts'], ['orb'], ['clap'], ['bolts'], ['orb'], ['sweep'], ['shards']],
      forks: 1, trailing: false, orbs: 2, claps: ['single', 'double'],
      shards: 3, shardHp: 30, shardSpeed: 3.2, sweepSpeed: 80, sweepBeams: 1, gustEvery: 17, orbit: false, chargeMul: 0.95,
      blurb: 'Beams sweep the ring: jump them. Burn the Shardlings. Gusts push you.'
    },
    {
      name: 'Tempest', hpFrom: 0.5, tier: 2, gap: 1.9,
      bag: [['skyfall'], ['clap'], ['bolts'], ['sweep'], ['shards'], ['orb', 'clap'], ['skyfall']],
      forks: 2, trailing: false, orbs: 2, claps: ['double', 'cascade', 'tall'],
      shards: 4, shardHp: 36, shardSpeed: 3.4, sweepSpeed: 90, sweepBeams: 1, gustEvery: 14, orbit: false, chargeMul: 0.9,
      blurb: 'Skyfall: get under an arch. Claps cascade; the tall one needs a high jump.'
    },
    {
      name: 'Eye of the Storm', hpFrom: 0.25, tier: 3, gap: 1.6,
      bag: [['skyfall'], ['sweep', 'clap'], ['bolts'], ['orb', 'shards'], ['clap'], ['sweep']],
      forks: 2, trailing: true, orbs: 2, claps: ['double', 'cascade', 'tall'],
      shards: 5, shardHp: 42, shardSpeed: 3.8, sweepSpeed: 105, sweepBeams: 2, gustEvery: 12, orbit: true, chargeMul: 0.85,
      blurb: 'The eye circles the spire. Everything at once. Finish it!'
    }
  ] as StormPhase[],
  PHASE_GRACE: 2.5, // no new attacks this long after you arrive on a new phase's tier (banner time)
  PHASE_BANNER_SECONDS: 3,
  TELEGRAPH_MIN: 0.8, // no telegraph is ever shorter than this, whatever chargeMul says

  // ---- The eye (the Sentinel) ----
  EYE_RADIUS: 2,
  EYE_CORE_RADIUS: 0.7,
  EYE_ABOVE: 10, // hovers this far above the fight tier's surface
  EYE_BEARING_R: 5, // repositions to a bearing at this radius from the spire centre
  EYE_REPOSITION_CHANCE: 0.35, // per attack
  EYE_REPOSITION_SECONDS: 2,
  EYE_ORBIT_R: 8,
  EYE_ORBIT_SECONDS: 26, // one full orbit (phase 4)
  EYE_RISE_SECONDS: 2.5, // rise to the next tier after an Overload
  EYE_DIVE_SECONDS: 0.6, // Thunderclap telegraph: glide down to the pillar (and back) in this long
  OVERLOAD_HOVER: 3.5, // during an Overload the eye sinks to tier y + this, so Flare Nova can reach it

  // ---- Phase break: Overload ----
  OVERLOAD_SECONDS: 6.5, // stalled, dim, no attacks; it takes OVERLOAD_DAMAGE_MUL damage
  OVERLOAD_DAMAGE_MUL: 1.5,
  OVERLOAD_RUNES: 3, // storm runes that light up for stomping
  OVERLOAD_XP: 40,

  // ---- Attack: bolts (ported from Stormglass) ----
  CHARGE_START: 2.6,
  CHARGE_END: 1.1,
  CHARGE_MIN: 0.9,
  LEAD_FACTOR: 1.0,
  MAX_LEAD_SPEED: 12,
  FORK_SPREAD: 5,
  FORK_STAGGER: 0.45,
  TRAIL_DELAY: 0.9,
  TRAIL_MIN_GAP: 4.5,
  STRIKE_RADIUS: 2.2,
  STRIKE_SCENE_MARGIN: 1, // strike discs stay this far inside the scene edge (out-of-bounds entities are culled)
  DODGE_HEIGHT: 1,
  MIRROR_GRACE: 0.35,
  TELEGRAPH_FLASH: 0.4,
  BOLT_DAMAGE: 18,
  BOLT_KNOCK: 6, // knockback impulse of a bolt strike (× Push via hurtPlayer)
  VELOCITY_WINDOW: 0.3, // Stormglass: seconds of feet history for the bolt lead estimate
  BOLT_JAG: 1.2, // Stormglass: metres a bolt's joints wander
  BOLT_SHOW_SECONDS: 0.3,

  // ---- Reflection (a mirror sends the aimed bolt back) ----
  REFLECT_DAMAGE: 250,
  REFLECT_STAGGER: 2,
  REFLECT_XP: 30,

  // ---- Attack: Storm Orb ----
  ORB_WINDUP: 0.9,
  ORB_FOLLOW_WINDUP: 0.35, // wind-up of the 2nd+ orb of a throw (the first carries the telegraph)
  ORB_SPEED: 11,
  ORB_TURN_DEG: 12, // homing, degrees per second. Running sideways beats it; a small step does not.
  ORB_STAGGER: 0.55,
  ORB_HIT_RADIUS: 1.1,
  ORB_SPLASH_RADIUS: 1.6,
  ORB_SPLASH_HEIGHT: 1.5, // a floor splash only hurts within this height (not through the pad above you)
  ORB_DAMAGE: 22,
  ORB_KNOCK: 8,
  ORB_MAX_TRAVEL: 45,
  ORB_SIZE: 0.9,

  // ---- Parry (Grounding Ward, F) ----
  WARD_WINDOW: 0.45, // seconds the ward is up after pressing F
  PARRY_RADIUS: 2.4, // an orb this close while the ward is up is sent back
  PARRY_DAMAGE: 90, // parried orb damage (× your damage multiplier)
  PARRY_SPEED: 24,
  PARRY_STAGGER: 1.2, // the Sentinel's next attack is delayed this long
  PARRY_XP: 12,
  WARD_BLOCK: 0.5, // any other hit taken while the ward is up deals this fraction

  // ---- Attack: Thunderclap (shockwave rings) ----
  CLAP_WARN: 1.5,
  CLAP_SPEED: 8,
  CLAP_MAX_R: 22,
  CLAP_START_R: 0.3, // a ring starts at this radius
  CLAP_HALF_WIDTH: 0.6,
  CLAP_CLEAR: 0.8, // feet this far above the surface = jumped it
  CLAP_TALL_CLEAR: 1.7, // the tall clap needs this much
  CLAP_GAP: 1.0, // second ring follows this much later
  CLAP_CASCADE: 3, // rings in a cascade
  CLAP_CASCADE_STEP: 0.6, // seconds between cascade rings
  CLAP_CENTRE_DIST: 3, // single/double/tall rings start this far from you, towards the spire
  CLAP_DIVE_ABOVE: 4, // the eye dives to this far above the clap centre
  CLAP_DAMAGE: 22,
  CLAP_KNOCK: 8, // knockback impulse of a ring hit
  CLAP_RUNES: 2, // runes that appear after a clap
  RING_SEGMENTS: 28,

  // ---- Attack: Prism Sweep (the beam runs from SPIRE.r to the tier's outer radius) ----
  SWEEP_WARN: 1.7, // ghost beam on the start angle + arrow (× chargeMul)
  SWEEP_ARC: 360, // degrees each beam travels
  SWEEP_HEIGHT: 0.55, // beam centre height above the tier
  SWEEP_THICK: 0.7,
  SWEEP_CLEAR: 0.9, // feet this far above the surface = jumped it
  SWEEP_DAMAGE: 25,
  SWEEP_KNOCK: 10,
  SWEEP_LEAD_SECONDS: 1.3, // the beam starts this much travel behind you …
  SWEEP_LEAD_DEG: [70, 150] as [number, number], // … clamped to this many degrees
  SWEEP_RANGE_SLACK: 0.3, // radial slack on the beam's reach (m)
  SWEEP_TIER_EPS: 0.3, // the surface under you must be within this of the fight tier
  SWEEP_REVERSE_WARN: 0.9, // Lighthouse: brake to a stop before reversing
  SWEEP_REVERSE_RAMP: 0.6, // Lighthouse: back to full speed after
  SWEEP_REVERSE_EVERY: [1.6, 3.2] as [number, number], // random seconds between reversals

  // ---- Attack: Skyfall ----
  SKYFALL_WARN: 3,
  SKYFALL_DAMAGE: 45,
  SKYFALL_KNOCK: 10,
  SKYFALL_SKY_Y: 70, // the white sky plate (below the 81 m ceiling)

  // ---- Gust (ported from Stormglass) ----
  GUST_WARN: 2.2,
  GUST_SECONDS: 3,
  GUST_FORCE: 14,
  GUST_JITTER: 0.25, // ± fraction of randomness on the gap between gusts

  // ---- Shardlings (adds) ----
  SHARD_WARN: 1.6, // the HUD line stays this long
  SHARD_FALLBACK: 1, // phase whose shard numbers the debug button uses in phase 1 (which has none)
  SHARD_POOL: 8, // at most this many alive
  SHARD_FUSE_RANGE: 1.9, // horizontal distance at which a Shardling starts to burst …
  SHARD_FUSE_HEIGHT: 2.5, // … if you're within this height of it
  SHARD_FUSE: 1.0, // seconds of fuse (it stops, glows red, chimes)
  SHARD_BLAST_RADIUS: 2.4,
  SHARD_BLAST_MAX_FEET: 1.6, // feet this far above the Shardling's surface are out of reach
  SHARD_DAMAGE: 15,
  SHARD_KNOCK: 7,
  SHARD_HIT_RADIUS: 0.85, // projectile radius against a Shardling
  SHARD_XP: 14,
  SHARD_EMERGE: 0.7, // seconds to rise out of the stone
  SHARD_SPAWN_CLEAR: 4, // they don't rise closer than this to you (a few re-rolls)
  SHARD_STEP_EPS: 0.5, // a step may change the surface height by at most this, so they can't leave the pads

  // ---- Loot: storm tonic vials (dropped by Shardlings) ----
  TONIC_DROP_CHANCE: 0.3,
  TONIC_START: 1,
  TONIC_MAX: 3,
  TONIC_HEAL: 0.35, // fraction of max HP
  TONIC_OVERFLOW_HEAL: 15, // picking one up when full heals this instead
  TONIC_PICKUP_RADIUS: 1.4,
  TONIC_LIFETIME: 20,
  TONIC_POOL: 4,

  // ---- Climb ----
  CHARGE_DELAY: 8, // seconds after a tier is charged before it starts to burn
  ARRIVE_LIMIT: 8, // seconds you have to reach the fight tier
  CHARGE_TICK: 0.5,
  CHARGE_TICK_DAMAGE: 5,
  CHARGE_SLOW: { walkSpeed: 1.2, jogSpeed: 2.2, runSpeed: 3.2 }, // AvatarLocomotionSettings on charged stone
  WASH_Y: 1, // falling below this above a lower tier triggers a wash-back
  WASH_DAMAGE: 15,
  WASH_COOLDOWN: 3, // seconds between wash-backs (the teleport is async)
  VENT_IMPULSE: 12, // from Stormglass; scaled by Push
  VENT_FORCE: 30, // from Stormglass; scaled by Push
  VENT_HEIGHT: 10,

  // ---- Runes (stomp weak points) ----
  RUNE_RADIUS: 1.5,
  RUNE_SECONDS: 7, // they fade after this long
  RUNE_DAMAGE: 80, // per stomp (× damage multiplier × Thunderstep)
  RUNE_XP: 20,
  STOMP_MIN_DROP: 0.9, // you must land from at least this high above the rune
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
  XP_PER_DAMAGE: 0.1, // 1 XP per 10 damage dealt to the Sentinel (≈ 340 XP over a full kill)
  PICK_SECONDS: 12, // the talent picker auto-picks the first card after this (time is frozen)

  // ---- Abilities ----
  ABILITIES: {
    spark: { name: 'Sunspark', key: 'LMB', unlock: 1, cd: 0.45, desc: 'Hold to fire. Aim with the camera. Pupil hits crit.' },
    nova: { name: 'Flare Nova', key: 'E', unlock: 1, cd: 8, desc: 'A ring of light around you.' },
    tonic: { name: 'Storm Tonic', key: '4', unlock: 1, cd: 1.5, desc: 'Drink: heal 35 %.' },
    ward: { name: 'Grounding Ward', key: 'F', unlock: 2, cd: 5, desc: 'Parry a Storm Orb back into the eye.' },
    lance: { name: 'Beacon Lance', key: '1', unlock: 3, cd: 10, desc: 'Hold to charge, release to pierce.' },
    dash: { name: 'Gale Dash', key: '2', unlock: 4, cd: 6, desc: 'Dash where you look, untouchable.' },
    sunflare: { name: 'Dawnbreak', key: '3', unlock: 6, cd: 45, desc: 'Drop a sun on the eye. Burns every Shardling.' }
  } as Record<AbilityId, AbilityDef>,
  ABILITY_ORDER: ['spark', 'nova', 'ward', 'lance', 'dash', 'sunflare', 'tonic'] as AbilityId[],

  SPARK_DAMAGE: 9,
  SPARK_SPEED: 34,
  SPARK_RANGE: 42,
  SPARK_SIZE: 0.32,
  SPARK_TURN_DEG: 720, // homing toward the assisted target
  SPLIT_SPREAD_DEG: 7, // Forkspark side bolts leave at ± this angle
  SPLIT_DAMAGE: 0.6, // … and deal this fraction

  NOVA_DAMAGE: 35,
  NOVA_RADIUS: 6, // reaches the eye if its body is inside this distance from your feet
  NOVA_PUSH: 3, // Shardlings are shoved this far back

  LANCE_MIN_CHARGE: 0.25, // releasing earlier than this fizzles (no cooldown spent)
  LANCE_MAX_CHARGE: 1.4,
  LANCE_DAMAGE: [40, 160] as [number, number], // at min … max charge
  LANCE_RANGE: 40,
  LANCE_WIDTH: 1.2, // Shardlings within this of the beam are pierced
  LANCE_AUTO_RELEASE: 3, // holding longer than this fires anyway

  DASH_IMPULSE: 14, // horizontal impulse along the camera (× Push)
  DASH_UP: 3, // plus a small lift (× Push)
  DASH_IFRAMES: 0.45,

  SUNFLARE_WINDUP: 0.8,
  SUNFLARE_DAMAGE: 240,
  SUNFLARE_ADD_DAMAGE: 80,
  SUNFLARE_FROM: 14, // the sun falls from this far above the eye

  // ---- Aim ----
  AIM_ASSIST_DEG: 14, // a target within this angle of the camera's forward gets homed onto
  SHARD_YAW_ONLY_RANGE: 9, // Shardlings closer than this are assisted by yaw only (ignore camera pitch)
  SHARD_PRIORITY_DEG: 6, // a Shardling this close to the crosshair (relative to the eye) is shot first
  AIM_DISTANCE: 25, // shots leave the muzzle towards the point this far along the camera ray (fixes 3rd-person parallax)
  AIM_FALLBACK: 'camera' as 'camera' | 'avatar', // initial aim source; avatar is used if the camera has no Transform
  MUZZLE_UP: 0.25, // projectiles leave from the chest, this much higher …
  MUZZLE_FORWARD: 0.8, // … and this far forward

  // ---- Talents (one pick of 3 on every level-up) ----
  TALENTS: {
    kindled: { name: 'Sunforged', max: 3, desc: '+20 % damage with every spell.' },
    quickwick: { name: 'Quickflash', max: 3, desc: '−12 % to all cooldowns.' },
    tallowskin: { name: 'Stormhide', max: 3, desc: '+25 max HP and a full heal.' },
    splitspark: { name: 'Forkspark', max: 2, desc: 'Sunspark fires +1 side bolt (60 % damage).' },
    wildfire: { name: 'Flareburst', max: 2, desc: 'Flare Nova: +35 % radius, +40 % damage.' },
    perfectward: { name: 'Perfect Ground', max: 2, desc: 'Ward lasts +0.15 s, parries deal +50 %.' },
    prismheart: { name: 'Prismheart', max: 2, desc: 'Reflections and parries deal +40 % and heal 10 HP.' },
    featherflame: { name: 'Featherlight', max: 1, desc: 'Jump +0.6 m higher, glide falls 40 % slower.' },
    keen: { name: 'Keen Light', max: 3, desc: '+12 % critical chance (crits deal ×2).' },
    secondwind: { name: 'Second Wind', max: 1, desc: 'Once per run, a lethal hit leaves you at 1 HP.' },
    thunderstep: { name: 'Thunderstep', max: 2, desc: 'Rune stomps deal +75 % and send a ring that burns Shardlings within 6 m.' },
    satchel: { name: "Tinker's Satchel", max: 2, desc: '+1 tonic now, +1 tonic capacity, more drops.' }
  } as Record<TalentId, TalentDef>,
  KINDLED_DMG: 0.2,
  QUICKWICK_CD: 0.12,
  TALLOWSKIN_HP: 25,
  WILDFIRE_RADIUS: 0.35,
  WILDFIRE_DMG: 0.4,
  PERFECTWARD_WINDOW: 0.15,
  PERFECTWARD_DMG: 0.5,
  PRISMHEART_DMG: 0.4,
  PRISMHEART_HEAL: 10,
  KEEN_CRIT: 0.12,
  SECONDWIND_IFRAMES: 1.5,
  THUNDERSTEP_DMG: 0.75,
  THUNDERSTEP_RADIUS: 6,
  THUNDERSTEP_ADD_DAMAGE: 40,
  SATCHEL_DROP: 0.15,

  // ---- Movement (AvatarLocomotionSettings for the whole scene) ----
  LOCOMOTION: { jumpHeight: 1.8, runJumpHeight: 2.2, doubleJumpHeight: 2.0, glidingSpeed: 9, glidingFallingSpeed: 1.8 },
  FEATHER_JUMP: 0.6,
  FEATHER_GLIDE_FALL: 0.6, // × glidingFallingSpeed

  // ---- Effects (pooled primitive particles) ----
  FX_EMBERS: 28, // pool sizes
  FX_GLASS: 16,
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
