// EVERY tuning number for The Storm Spire lives here (level positions live in layout.ts). Shared by both builds.
// Scene: 6×6 parcels (96 m × 96 m), height limit log2(37) × 20 ≈ 104 m. Nothing goes above 81 m.
// Impulse/force units are client units we haven't measured yet. The debug "Push" knob scales all
// of them live (lib.ts `tuning.push`). Difficulty comes from patterns and timing, not force.
// No runtime imports: `node --test` loads this file directly.

export type StormAttack =
  | "bolts"
  | "orb"
  | "clap"
  | "sweep"
  | "shards"
  | "skyfall";
export type ClapPattern = "single" | "double" | "cascade" | "tall";
export type StormPhase = {
  name: string;
  hpFrom: number; // phase starts when the Sentinel's HP falls to this fraction (1 = full)
  tier: number; // the tier (0..3) this phase is fought on
  gap: number; // seconds between the end of one attack and the start of the next cast
  bag: StormAttack[][]; // shuffled bag of moves; a move with 2 kinds starts both at once
  forks: 0 | 1 | 2; // extra side bolts per bolt volley
  trailing: boolean; // a trailing bolt follows the aimed one
  orbs: number; // orbs per throw
  claps: ClapPattern[]; // clap patterns this phase may use
  shards: number; // Shardlings per spawn
  shardHp: number;
  shardSpeed: number; // m/s
  sweepSpeed: number; // degrees per second
  sweepBeams: 1 | 2;
  gustEvery: number; // seconds between gusts (0 = no gusts)
  chargeMul: number; // multiplies every telegraph and cast time (never below TELEGRAPH_MIN)
  blurb: string;
};

/** The player's active abilities, all three available from the start. Sunspark isn't one: the wisp fires it on its own (see WISP_*). */
export type AbilityId = "ward" | "dash" | "lance";

export type AbilityDef = {
  name: string;
  key: string; // shown on the HUD slot
  cd: number; // base cooldown in seconds (× the player's cooldown multiplier)
  desc: string;
};

export type TalentId =
  // wisp talents
  | "wisphaste"
  | "wispedge"
  | "splitspark"
  | "keen"
  | "piercing"
  | "twinwisp"
  | "siphon"
  // the rest
  | "quickwick"
  | "tallowskin"
  | "perfectward"
  | "prismheart"
  | "featherflame"
  | "secondwind"
  | "thunderstep"
  // the wisp's path: the first level-up offers the three aspects (take one); each has its own card after that
  | "sunfire"
  | "kindle"
  | "prism"
  | "refract"
  | "swarm"
  | "hive"
  // evolutions: offered (as card 1) once their two talents are maxed
  | "chainspark"
  | "constellation"
  // ability and climbing upgrades
  | "slipstream"
  | "shatterstep"
  | "lightningrod"
  | "updraftrider"
  | "grounded"
  // risky: a big upside with a cost
  | "glasswisp"
  | "stormbound"
  // the Beacon Lance: the second level-up offers the three forms (take one); each has its own card after that
  | "stormpiercer"
  | "overcharge"
  | "forklance"
  | "branching"
  | "quickdraw"
  | "rekindle"
  // plain Lance upgrades (in the pool once a form is taken)
  | "lancefocus"
  | "lancehaste";

/** What a card is, beyond a plain talent (the level-up card shows it as a small line over the name). */
export type TalentTag = "aspect" | "form" | "path" | "evolution" | "risky";

/**
 * `wisp`: powers the wisp (every level-up offers at least one while any is still pickable).
 * `needs`: ranks of other talents that must be reached before it's offered (an aspect's path card needs the aspect,
 * an evolution its two talents maxed). `tag`: aspects are the first level-up's choice and exclude each other.
 */
export type TalentDef = {
  name: string;
  max: number;
  desc: string;
  wisp: boolean;
  tag?: TalentTag;
  needs?: Partial<Record<TalentId, number>>;
};

export const T = {
  // ---- Fight timer ----
  FIGHT_SECONDS: 300, // 5:00. At 0:00 the storm breaks: an unblockable Skyfall kills you.
  DEBUG_SKIP_TO: 30,
  FIRST_ATTACK_DELAY: 3, // a beat to look around before the first move
  // Each phase opens with its new moves, one at a time (phase 1: dodge the disc, then the orb), the rest shuffled.
  OPENING_MOVES: [
    [["bolts"], ["orb"]],
    [["sweep"], ["shards"]],
    [["skyfall"], ["clap"]],
    [],
  ] as StormAttack[][][],
  LAST_TICKS: 10, // a tick sound every second for the last 10 s

  // ---- The Sentinel ----
  BOSS_HP: 5000, // with WISP_DAMAGE, the Lance and the phase thresholds: phase 1 ends ~0:55, a typical run kills it ~4:18 (shared/test/balance.test.ts)
  BOSS_FLASH_SECONDS: 0.09,

  // ---- Phases (by Sentinel HP). The phase index never goes back down. ----
  STORM_PHASES: [
    {
      name: "Overcast",
      hpFrom: 1,
      tier: 0,
      gap: 1.0,
      bag: [
        ["bolts"],
        ["orb"],
        ["bolts"],
        ["clap"],
        ["bolts"],
        ["orb"],
        ["bolts", "clap"],
      ],
      forks: 0,
      trailing: false,
      orbs: 1,
      claps: ["single"],
      shards: 0,
      shardHp: 0,
      shardSpeed: 0,
      sweepSpeed: 80,
      sweepBeams: 1,
      gustEvery: 0,
      chargeMul: 1,
      blurb:
        "Read the cast bar. Step off the red discs, sidestep the orb, jump the clap out and back.",
    },
    {
      name: "Squall",
      hpFrom: 0.9,
      tier: 1,
      gap: 0.9,
      bag: [
        ["bolts"],
        ["orb"],
        ["clap"],
        ["bolts"],
        ["orb"],
        ["sweep"],
        ["bolts"],
        ["shards"],
        ["bolts", "shards"],
      ],
      forks: 1,
      trailing: false,
      orbs: 2,
      claps: ["single", "double"],
      shards: 3,
      shardHp: 12,
      shardSpeed: 3.2,
      sweepSpeed: 80,
      sweepBeams: 1,
      gustEvery: 17,
      chargeMul: 0.95,
      blurb:
        "Beams sweep the ring: jump them. Your wisp burns the Shardlings near you. Gusts push you.",
    },
    {
      name: "Tempest",
      hpFrom: 0.64,
      tier: 2,
      gap: 0.8,
      bag: [
        ["skyfall"],
        ["bolts"],
        ["clap"],
        ["bolts"],
        ["sweep"],
        ["shards"],
        ["orb", "clap"],
        ["skyfall"],
        ["bolts", "orb"],
      ],
      forks: 2,
      trailing: false,
      orbs: 2,
      claps: ["double", "cascade", "tall"],
      shards: 4,
      shardHp: 15,
      shardSpeed: 3.4,
      sweepSpeed: 90,
      sweepBeams: 1,
      gustEvery: 14,
      chargeMul: 0.9,
      blurb:
        "Skyfall: lightning rains on red circles, keep out of them. Claps cascade; the tall one needs a high jump.",
    },
    {
      name: "Eye of the Storm",
      hpFrom: 0.34,
      tier: 3,
      gap: 0.7,
      bag: [
        ["skyfall"],
        ["bolts"],
        ["sweep", "clap"],
        ["bolts", "orb"],
        ["orb", "shards"],
        ["bolts", "clap"],
        ["sweep"],
      ],
      forks: 2,
      trailing: true,
      orbs: 2,
      claps: ["double", "cascade", "tall"],
      shards: 5,
      shardHp: 16,
      shardSpeed: 3.8,
      sweepSpeed: 105,
      sweepBeams: 2,
      gustEvery: 12,
      chargeMul: 0.85,
      blurb:
        "The Crown, face to face with the Titan. Everything at once. Finish it!",
    },
  ] as StormPhase[],
  PHASE_GRACE: 2.5, // no new attacks this long after you arrive on a new phase's tier (banner time)

  // ---- Cast bar: every move is announced first. The HUD shows its name, what to do and a bar that fills; each
  // attack's own telegraph (disc, pillar, ghost beam, red circles) starts so that it fires the moment the bar is full.
  // Seconds at phase 1, × the phase's chargeMul, never shorter than the attack's own telegraph. A move with two
  // attacks casts as long as the longer one, and both fire together.
  CAST_SECONDS: {
    bolts: 2.3,
    orb: 2.0,
    clap: 2.2,
    sweep: 2.4,
    shards: 1.8,
    skyfall: 2.3,
  } as Record<StormAttack, number>,
  DODGE_XP: 8, // a move you come through without being hit (Shardlings and gusts don't count)
  CAST_LIVE_MIN: 0.6, // after it fires, the bar stays up ("NOW") at least this long, and while the attack is still running
  PHASE_BANNER_SECONDS: 2.3, // the phase change: ~0.7 s entrance, then the name holds ~1.5 s
  TELEGRAPH_MIN: 0.8, // no telegraph is ever shorter than this, whatever chargeMul says

  // ---- The eye (the Sentinel): always over the arena centre, it only moves up and down ----
  // Its size and hover heights per tier are in look.ts (titanScale, titanHover, titanSunk): it grows as it climbs.
  EYE_RADIUS: 2, // the body hit sphere at the reference scale (look.ts TITAN.scale); it grows with the Titan
  EYE_CORE_RADIUS: 0.7, // the weak-spot zone at the reference scale; grows with the Titan
  EYE_RISE_SECONDS: 2.5, // rise (and grow) to the next tier when a new phase starts (after an Overload)

  // ---- Phase break: Overload ----
  OVERLOAD_SECONDS: 6.5, // stalled, dim, no attacks; only stomps hurt it, at OVERLOAD_DAMAGE_MUL (wisp, Lance, parries: immune)
  OVERLOAD_DAMAGE_MUL: 1.5,
  OVERLOAD_RUNES: 3, // storm runes that light up for stomping
  OVERLOAD_XP: 50,

  // ---- Attack: bolts ----
  CHARGE_START: 1.8, // the red disc fills this long at 5:00 …
  CHARGE_END: 1.1, // … down to this at 0:00 (× the phase's chargeMul)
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
  TELEGRAPH_FLASH: 0.4,
  BOLT_DAMAGE: 18,
  BOLT_KNOCK: 6, // knockback impulse of a bolt strike (× Push via hurtPlayer)
  VELOCITY_WINDOW: 0.3, // seconds of feet history for the bolt lead estimate
  BOLT_JAG: 1.2, // metres a bolt's joints wander
  BOLT_SHOW_SECONDS: 0.3,

  // ---- Attack: Storm Orb ----
  ORB_WINDUP: 0.9,
  ORB_FOLLOW_WINDUP: 0.35, // wind-up of the 2nd+ orb of a throw (the first carries the telegraph)
  ORB_SPEED: 11,
  ORB_TURN_DEG: 12, // homing, degrees per second. Running sideways beats it; a small step does not.
  ORB_STAGGER: 0.8, // a throw's next orb launches this long after the one before (each aims on its own)
  ORB_SIDE: 1.2, // … and gathers this far to the side of the first
  ORB_HIT_RADIUS: 1.1,
  ORB_SPLASH_RADIUS: 1.6, // a burst this close to your chest hurts like a direct hit …
  ORB_BLAST_RADIUS: 3.2, // … and one this close (flat distance to your feet) splashes you for ORB_SPLASH_DAMAGE
  ORB_SPLASH_HEIGHT: 1.5, // a splash only hurts within this height (not through the pad above you)
  ORB_SPLASH_DAMAGE: 12,
  ORB_SPLASH_KNOCK: 5,
  ORB_BLAST_SECONDS: 0.4, // the magenta shock ring on the floor grows to ORB_BLAST_RADIUS this fast, then fades
  ORB_DAMAGE: 22,
  ORB_KNOCK: 8,
  ORB_MAX_TRAVEL: 65,
  ORB_SIZE: 0.9,

  // ---- Parry (Grounding Ward, F) ----
  WARD_WINDOW: 0.45, // seconds the ward is up after pressing F
  PARRY_RADIUS: 2.4, // an orb this close while the ward is up is sent back
  PARRY_DAMAGE: 25, // parried orb damage (× spell damage multiplier)
  PARRY_SPEED: 24,
  PARRY_STAGGER: 1.2, // the Sentinel's next attack is delayed this long
  PARRY_XP: 15,
  WARD_BLOCK: 0.5, // any other hit taken while the ward is up deals this fraction

  // ---- Attack: Thunderclap (shockwave rings) ----
  CLAP_WARN: 1.5,
  CLAP_SPEED: 11, // m/s outwards
  CLAP_MAX_R: 33,
  CLAP_HOLD: 0.35, // a ring rests this long at its widest …
  CLAP_RETURN_SPEED: 11, // … then comes back to where it started: jump it again
  CLAP_START_R: 0.3, // a ring starts at this radius
  CLAP_HALF_WIDTH: 0.6,
  CLAP_CLEAR: 0.8, // feet this far above the surface = jumped it
  CLAP_TALL_CLEAR: 1.7, // the tall clap needs this much
  CLAP_GAP: 1.0, // second ring follows this much later
  CLAP_CASCADE: 3, // rings in a cascade
  CLAP_CASCADE_STEP: 0.6, // seconds between cascade rings
  CLAP_CENTRE_DIST: 3, // single/double/tall rings start this far from you, towards the arena centre
  CLAP_PILLAR_HEIGHT: 8, // the pillar of light that marks where a ring starts
  CLAP_DAMAGE: 22,
  CLAP_KNOCK: 8, // knockback impulse of a ring hit
  CLAP_RUNES: 2, // runes that appear after a clap
  RING_SEGMENTS: 40,

  // ---- Attack: Prism Sweep (the beam runs from the tier's inner edge to its outer edge) ----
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
  SWEEP_REVERSE_WARN: 0.9, // the beam brakes to a stop this long before reversing
  SWEEP_REVERSE_RAMP: 0.6, // … and is back to full speed this long after
  SWEEP_REVERSE_EVERY: [1.6, 3.2] as [number, number], // random seconds between reversals

  // ---- Attack: Skyfall (a lightning storm) ----
  // Red circles rain across the fight tier, a few right around you (the first under your feet). Each fills, then
  // lightning strikes it; they land in a quick ripple outward from you (rules.skyfallPoints). Step out of every circle.
  SKYFALL_STRIKES: 16, // circles per Skyfall (a small tier fits fewer)
  SKYFALL_NEAR: 4, // of them around you, the first under your feet
  SKYFALL_NEAR_R: 8, // the near ones land within this of you
  SKYFALL_GAP: 5.5, // circle centres at least this far apart: always ground to stand on between them
  SKYFALL_CHARGE: 1.8, // the first circle fills this long (× chargeMul) before it strikes …
  SKYFALL_RIPPLE: 1.1, // … and the last one strikes this much later
  SKYFALL_DAMAGE: 22, // per strike that catches you
  SKYFALL_KNOCK: 6,
  SKYFALL_SKY_Y: 70, // the white sky plate of the 0:00 finale (below the 81 m ceiling)

  // ---- Gust ----
  GUST_WARN: 2.2,
  GUST_SECONDS: 2,
  GUST_FORCE: 7,
  GUST_JITTER: 0.25, // ± fraction of randomness on the gap between gusts

  // ---- Shardlings (adds) ----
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
  SHARD_SPAWN_CLEAR: 4, // they don't rise closer than this to you …
  SHARD_SPAWN_FAR: 14, // … or farther than this, when a few re-rolls find such a spot (else the nearest one past CLEAR)
  SHARD_HOVER: 0.35, // they float this far above their tier (and never higher, so they can't follow you up or down a tier)
  SHARD_BOB: 0.06, // … bobbing this much up and down

  // ---- Potions: one green potion lies at a random spot on each tier, placed at fight start (Retry re-rolls
  // them). Walk over it to drink it; it stays if you're at full HP. There's no potion inventory. ----
  POTION_HEAL: 0.35, // fraction of max HP
  POTION_PICKUP_RADIUS: 1.4, // horizontal, from your feet
  POTION_MARGIN: 1.5, // at least this far from a pad's edge (rules.potionSpot)

  // ---- Climb ----
  CHARGE_DELAY: 8, // seconds after a tier is charged before it starts to burn
  ARRIVE_LIMIT: 8, // seconds you have to reach the fight tier
  CHARGE_TICK: 0.5,
  CHARGE_TICK_DAMAGE: 5,
  CHARGE_SLOW: { walkSpeed: 1.2, jogSpeed: 2.2, runSpeed: 3.2 }, // AvatarLocomotionSettings on charged stone
  WASH_Y: 1, // falling below this above a lower tier triggers a wash-back
  WASH_DAMAGE: 15,
  WASH_COOLDOWN: 3, // seconds between wash-backs (the teleport is async)
  APPROACH_GRACE: 1.5, // seconds on the camp trail during the fight before it washes you back
  // Tier vents: sized for 12 m between tiers (14 m columns); client units, to tune in the client.
  VENT_IMPULSE: 18, // scaled by Push
  VENT_FORCE: 45, // scaled by Push
  // The toss at the top of a vent's lift (level.ts): vents sit mid-platform, so you leave the lift 5-7 m short of the
  // next tier and are thrown out onto it (layout.ts ventLanding). Horizontal impulse = OUT_PER_M x the landing distance,
  // plus UP; it fires when you leave the lift with your feet within TOP_BAND m of its top. Tuned in-world.
  VENT_TOSS: { OUT_PER_M: 1.8, UP: 4, TOP_BAND: 3 },

  // ---- Runes (stomp weak points) ----
  RUNE_RADIUS: 1.5,
  RUNE_SECONDS: 7, // they fade after this long
  RUNE_DAMAGE: 20, // per stomp (× spell damage multiplier × Thunderstep)
  RUNE_XP: 25,
  STOMP_MIN_DROP: 0.9, // you must land from at least this high above the rune
  GROUND_EPS: 0.25, // feet within this of a surface = grounded

  // ---- Player ----
  PLAYER_HP: 100,
  HP_PER_LEVEL: 12,
  DMG_PER_LEVEL: 0.03, // +3 % spell damage per level (the Lance, parries, stomps; NOT the wisp)
  CD_PER_LEVEL: 0.02, // −2 % cooldowns per level
  LEVEL_HEAL: 0.25, // heal this fraction of max HP on level-up
  CRIT_BASE: 0.05,
  CRIT_MUL: 2,
  HIT_IFRAMES: 0.6,
  HURT_FLASH_SECONDS: 0.4,

  // ---- XP curve: XP needed to go from level i+1 to i+2. Max level = length + 1. ----
  // Levels 5+ are stretched so the wisp's late snowball doesn't max you out by 3:00.
  // Checked by test/balance.test.ts: level 2 by ~0:40, 4 by ~1:20, 6 by ~3:30 in a typical run.
  XP_TO_NEXT: [60, 90, 120, 290, 350, 420, 500],
  // Each run rolls its own curve: every step × a random factor in [1 − XP_JITTER, 1 + XP_JITTER] (balance.rollXpCurve),
  // so the level-ups don't land on the same second every run. The average stays XP_TO_NEXT.
  XP_JITTER: 0.12,
  XP_PER_DAMAGE: 0.085, // XP per damage dealt to the Sentinel
  PICK_HOLD_SECONDS: 0.4, // hold E this long to take the highlighted card (a tap moves the highlight)

  // ---- Abilities (all from the start) ----
  ABILITIES: {
    ward: {
      name: "Grounding Ward",
      key: "F",
      cd: 5,
      desc: "Parry a Storm Orb back into the Titan.",
    },
    dash: {
      name: "Gale Dash",
      key: "1",
      cd: 6,
      desc: "Dash where you look, untouchable.",
    },
    lance: {
      name: "Beacon Lance",
      key: "2",
      cd: 16,
      desc: "Hold to charge, release to pierce.",
    },
  } as Record<AbilityId, AbilityDef>,
  ABILITY_ORDER: ["ward", "dash", "lance"] as AbilityId[],

  // Sunspark bolts (fired only by the wisp; its damage and rate are WISP_* below)
  SPARK_SPEED: 34,
  SPARK_RANGE: 60,
  SPARK_SIZE: 0.32,
  SPARK_TURN_DEG: 720, // homing toward the wisp's target
  SPLIT_SPREAD_DEG: 7, // Forkspark side bolts leave at ± this angle
  SPLIT_DAMAGE: 0.5, // … and deal this fraction

  DASH_IMPULSE: 14, // horizontal impulse along the camera (× Push)
  DASH_UP: 3, // plus a small lift (× Push)
  DASH_IFRAMES: 0.45,

  LANCE_MIN_CHARGE: 0.25, // releasing earlier than this fizzles (no cooldown spent)
  LANCE_MAX_CHARGE: 1.4,
  LANCE_DAMAGE: [10, 40] as [number, number], // at min … max charge (× spell damage multiplier)
  LANCE_RANGE: 58,
  LANCE_WIDTH: 1.2, // Shardlings within this of the beam are pierced
  LANCE_AUTO_RELEASE: 3, // holding longer than this fires anyway
  LANCE_BEAM_WIDTH: [1, 2.6] as [number, number], // the beam's glow ribbon (glow.ts), at min … max charge
  LANCE_BEAM_SECONDS: 0.3,

  // ---- Aim (Beacon Lance and Gale Dash) ----
  AIM_ASSIST_DEG: 14, // the Lance snaps onto the eye within this angle of the crosshair
  AIM_DISTANCE: 32, // shots leave the muzzle towards the point this far along the camera ray (fixes 3rd-person parallax)
  AIM_FALLBACK: "camera" as "camera" | "avatar", // initial aim source; avatar is used if the camera has no Transform
  MUZZLE_UP: 0.25, // projectiles leave from the chest, this much higher …
  MUZZLE_FORWARD: 0.8, // … and this far forward

  // ---- The wisp (companion turret): your ONLY Sunspark. Weak at first; levels and wisp talents make it strong ----
  // It fires on its own every WISP_INTERVAL during the fight (debug "Wisp: off" stops it). The generic per-level
  // spell damage (DMG_PER_LEVEL) does NOT apply to it: it grows only by WISP_DMG_PER_LEVEL / WISP_INTERVAL_PER_LEVEL
  // and its talents. Formulas: src/balance.ts (wispDamage, wispInterval, wispDps).
  WISP_DAMAGE: 7, // per main bolt at level 1
  WISP_INTERVAL: 1.0, // seconds between shots at level 1
  WISP_MIN_INTERVAL: 0.25,
  WISP_DMG_PER_LEVEL: 0.1, // +10 % damage per level above 1
  WISP_INTERVAL_PER_LEVEL: 0.03, // −3 % interval per level above 1 (compounding)
  WISP_EDGE_DMG: 0.35, // Wisp Edge: +35 % damage per rank
  WISP_HASTE: 0.15, // Wisp Haste: −15 % interval per rank
  TWIN_WISP_DAMAGE: 0.5, // Twin Wisp: the second wisp deals this fraction
  SIPHON_HEAL: 1, // Soul Siphon: HP per wisp hit on the eye, per rank
  TWIN_OFFSET: { right: -0.9, up: 1.5, back: 0.3 }, // the twin floats on your left shoulder
  COMPANION_OFFSET: { right: 0.9, up: 1.5, back: 0.3 }, // from the avatar's feet, relative to its facing (shoulder height)
  COMPANION_FOLLOW: 6, // follow sharpness (1/s): higher = tighter, lower = trails further behind
  COMPANION_BOB: { amp: 0.12, hz: 0.6 }, // gentle up-down bob (m, cycles per second)
  COMPANION_SNAP: 8, // further than this from where it wants to be (a teleport) it jumps there
  COMPANION_ADD_RANGE: 10, // a Shardling within this of you (horizontal) is shot before the eye

  // ---- Practice crystals at the foot of the trail (layout.ts PRACTICE_CRYSTALS; lobby only) ----
  PRACTICE_RANGE: 11, // the wisp shoots a crystal within this of you (horizontal), in the lobby
  PRACTICE_HITS: 1, // sparks to shatter one
  PRACTICE_XP: 10, // XP per crystal (3 of them stay under the 60 of level 2: no level-up before the gate)
  PRACTICE_HIT_RADIUS: 0.8, // a spark this close to a crystal's centre hits it
  PRACTICE_SIZE: 1.5, // the crystal's height (m)

  // ---- Talents (one pick of 3 on every level-up) ----
  TALENTS: {
    wisphaste: {
      name: "Wisp Haste",
      max: 3,
      desc: "The wisp fires 15 % faster.",
      wisp: true,
    },
    wispedge: {
      name: "Wisp Edge",
      max: 3,
      desc: "+35 % wisp damage.",
      wisp: true,
    },
    splitspark: {
      name: "Forkspark",
      max: 2,
      desc: "The wisp fires +1 side bolt (50 % damage).",
      wisp: true,
    },
    keen: {
      name: "Keen Light",
      max: 3,
      desc: "+12 % critical chance (crits deal x2).",
      wisp: true,
    },
    piercing: {
      name: "Piercing Light",
      max: 1,
      desc: "Wisp bolts pierce Shardlings and fly on to the Titan.",
      wisp: true,
    },
    twinwisp: {
      name: "Twin Wisp",
      max: 1,
      desc: "A second wisp on your left shoulder (50 % damage).",
      wisp: true,
    },
    siphon: {
      name: "Soul Siphon",
      max: 2,
      desc: "Every wisp hit on the Titan heals 1 HP.",
      wisp: true,
    },
    quickwick: {
      name: "Quickflash",
      max: 3,
      desc: "-12 % to all cooldowns.",
      wisp: false,
    },
    tallowskin: {
      name: "Stormhide",
      max: 3,
      desc: "+25 max HP and a full heal.",
      wisp: false,
    },
    perfectward: {
      name: "Perfect Ground",
      max: 2,
      desc: "Ward lasts +0.15 s, parries deal +50 %.",
      wisp: false,
    },
    prismheart: {
      name: "Prismheart",
      max: 2,
      desc: "Parries deal +40 % and heal 10 HP.",
      wisp: false,
    },
    featherflame: {
      name: "Featherlight",
      max: 1,
      desc: "Jump +0.6 m higher, glide falls 40 % slower.",
      wisp: false,
    },
    secondwind: {
      name: "Second Wind",
      max: 1,
      desc: "Once per run, a lethal hit leaves you at 1 HP.",
      wisp: false,
    },
    thunderstep: {
      name: "Thunderstep",
      max: 2,
      desc: "Rune stomps deal +75 % and send a ring that burns Shardlings within 6 m.",
      wisp: false,
    },
    // The path (the first level-up offers these three; you take one, and only its own card follows)
    sunfire: {
      name: "Sunfire",
      max: 1,
      desc: "Wisp hits set the Titan burning: up to 5 stacks, 9 % of a bolt per second each, even out of sight.",
      wisp: true,
      tag: "aspect",
    },
    kindle: {
      name: "Kindle",
      max: 2,
      desc: "Sunfire: +4 burn stacks and +25 % burn damage.",
      wisp: true,
      tag: "path",
      needs: { sunfire: 1 },
    },
    prism: {
      name: "Prism",
      max: 1,
      desc: "Wisp hits on the Titan split off a shard (30 %) at a Shardling near you, else the Titan.",
      wisp: true,
      tag: "aspect",
    },
    refract: {
      name: "Refraction",
      max: 2,
      desc: "Prism: +1 shard split off every hit.",
      wisp: true,
      tag: "path",
      needs: { prism: 1 },
    },
    swarm: {
      name: "Swarm",
      max: 1,
      desc: "The wisp fires 3 motes of 42 % instead of one bolt. Each rolls its own crit.",
      wisp: true,
      tag: "aspect",
    },
    hive: {
      name: "Hive",
      max: 2,
      desc: "Swarm: +1 mote in every volley.",
      wisp: true,
      tag: "path",
      needs: { swarm: 1 },
    },
    // Evolutions
    chainspark: {
      name: "Chain Spark",
      max: 1,
      desc: "Wisp crits arc on for half their damage, to a Shardling near the hit, else the Titan.",
      wisp: true,
      tag: "evolution",
      needs: { splitspark: 2, keen: 3 },
    },
    constellation: {
      name: "Constellation",
      max: 1,
      desc: "A third wisp over your head (50 % damage).",
      wisp: true,
      tag: "evolution",
      needs: { twinwisp: 1, wisphaste: 3 },
    },
    // Ability and climbing upgrades
    slipstream: {
      name: "Slipstream",
      max: 1,
      desc: "Gale Dash leaves a gale trail for 5 s. Wisp bolts through it deal double.",
      wisp: false,
    },
    shatterstep: {
      name: "Shatterstep",
      max: 1,
      desc: "Gale Dash shatters every Shardling you pass through.",
      wisp: false,
    },
    lightningrod: {
      name: "Lightning Rod",
      max: 1,
      desc: "Ward a lightning strike to ground it: no damage, and your next wisp bolt deals x4.",
      wisp: false,
    },
    updraftrider: {
      name: "Updraft Rider",
      max: 1,
      desc: "Riding an updraft fires a free volley of 6 wisp bolts at the Titan.",
      wisp: false,
    },
    grounded: {
      name: "Grounded",
      max: 1,
      desc: "Charged stone no longer slows you and burns for half.",
      wisp: false,
    },
    // Risky
    glasswisp: {
      name: "Glass Wisp",
      max: 1,
      desc: "+60 % wisp damage, but -30 max HP.",
      wisp: true,
      tag: "risky",
    },
    stormbound: {
      name: "Stormbound",
      max: 1,
      desc: "Every move you dodge: +6 % wisp damage (up to 10). Every hit you take: lose 3.",
      wisp: true,
      tag: "risky",
    },
    // The Beacon Lance's form (the second level-up offers these three; you take one, and only its own card follows)
    stormpiercer: {
      name: "Stormpiercer",
      max: 1,
      desc: "Lance: +60 % damage and a wider beam. Shardlings on the line take full damage.",
      wisp: false,
      tag: "form",
    },
    overcharge: {
      name: "Overcharge",
      max: 2,
      desc: "Stormpiercer: +30 % Lance damage, and the beam passes through cover.",
      wisp: false,
      tag: "path",
      needs: { stormpiercer: 1 },
    },
    forklance: {
      name: "Fork Lance",
      max: 1,
      desc: "The Lance forks: 2 more beams leap to Shardlings near you, else the Titan, for 50 %.",
      wisp: false,
      tag: "form",
    },
    branching: {
      name: "Branching",
      max: 2,
      desc: "Fork Lance: +1 fork, and every fork deals +15 %.",
      wisp: false,
      tag: "path",
      needs: { forklance: 1 },
    },
    quickdraw: {
      name: "Quickdraw",
      max: 1,
      desc: "The Lance charges twice as fast and cools down 45 % faster, but deals 20 % less.",
      wisp: false,
      tag: "form",
    },
    rekindle: {
      name: "Rekindle",
      max: 2,
      desc: "Quickdraw: a Lance that hits the Titan gets 25 % of its cooldown back.",
      wisp: false,
      tag: "path",
      needs: { quickdraw: 1 },
    },
    // Plain Lance upgrades
    lancefocus: {
      name: "Focused Beam",
      max: 3,
      desc: "+20 % Beacon Lance damage.",
      wisp: false,
    },
    lancehaste: {
      name: "Swift Beacon",
      max: 2,
      desc: "Beacon Lance: -15 % cooldown, and it charges 15 % faster.",
      wisp: false,
    },
  } as Record<TalentId, TalentDef>,
  QUICKWICK_CD: 0.12,
  TALLOWSKIN_HP: 25,
  PERFECTWARD_WINDOW: 0.15,
  PERFECTWARD_DMG: 0.5,
  PRISMHEART_DMG: 0.4,
  PRISMHEART_HEAL: 10,
  KEEN_CRIT: 0.12,
  SECONDWIND_IFRAMES: 1.5,
  THUNDERSTEP_DMG: 0.75,
  THUNDERSTEP_RADIUS: 6,
  THUNDERSTEP_ADD_DAMAGE: 40,
  // The path
  SUNFIRE_STACKS: 5, // burn stacks on the eye (each wisp hit on it adds one and refreshes them all)
  SUNFIRE_SECONDS: 4, // they burn out this long after the last hit
  SUNFIRE_BURN: 0.09, // each stack burns this fraction of a main bolt's damage per second
  SUNFIRE_TICK: 0.5, // burn ticks this often
  KINDLE_STACKS: 4, // Kindle: + stacks per rank …
  KINDLE_BURN: 0.25, // … and + burn damage per rank
  PRISM_SPLITS: 1, // Prism: shards split off every wisp hit on the eye (+1 per Refraction rank) …
  PRISM_SPLIT_DMG: 0.3, // … each dealing this fraction of the hit
  PRISM_SHARD_RANGE: 10, // a Shardling within this of you takes the shard, else it hits the eye
  SWARM_MOTES: 3, // Swarm: motes per volley instead of the main bolt (+1 per Hive rank) …
  SWARM_MOTE_DMG: 0.42, // … each dealing this fraction of a main bolt
  SWARM_SPREAD_DEG: 11, // they fan out this far and home back in
  // Evolutions
  CHAIN_DMG: 0.5, // Chain Spark: a crit arcs on for this fraction of its damage …
  CHAIN_RANGE: 8, // … to a Shardling within this of the hit, else the eye
  CONSTELLATION_DAMAGE: 0.5, // the third wisp deals this fraction
  CONSTELLATION_OFFSET: { right: 0, up: 2.4, back: 0.45 }, // it floats over your head
  // Ability and climbing upgrades
  SLIP_SECONDS: 5, // Slipstream: the gale trail lasts this long …
  SLIP_RADIUS: 1.8, // … a bolt this close to it is boosted (once) …
  SLIP_MUL: 2, // … by this much
  SLIP_POINTS: 10, // trail points (sampled while the dash runs)
  SLIP_SAMPLE: 0.06, // seconds between trail points
  SHATTER_RADIUS: 2, // Shatterstep: Shardlings this close while the dash's i-frames run shatter …
  SHATTER_DAMAGE: 999,
  ROD_MUL: 4, // Lightning Rod: the next wisp bolt after grounding a strike deals this much …
  ROD_MAX: 3, // … charges stored at most (one per bolt)
  UPDRAFT_VOLLEY: 6, // Updraft Rider: bolts in the free volley (each a full main bolt) …
  UPDRAFT_SPREAD_DEG: 14,
  UPDRAFT_COOLDOWN: 4, // … at most once this often
  GROUNDED_BURN: 0.5, // Grounded: charged stone ticks for this fraction
  // Risky
  GLASS_DMG: 0.6, // Glass Wisp: + wisp damage …
  GLASS_HP: 30, // … − max HP
  STORMBOUND_DMG: 0.06, // Stormbound: + wisp damage per stack …
  STORMBOUND_MAX: 10,
  STORMBOUND_LOSS: 3, // … stacks lost per hit taken
  // The Beacon Lance's forms and upgrades (formulas: balance.ts lance*)
  LANCE_SHARD_DMG: 0.6, // Shardlings on the beam take this fraction (Stormpiercer: all of it)
  STORMPIERCER_DMG: 0.6, // Stormpiercer: + Lance damage …
  STORMPIERCER_WIDTH: 1.5, // … × the beam's width (hit and glow)
  OVERCHARGE_DMG: 0.3, // Overcharge: + Lance damage per rank (any rank: the beam ignores cover)
  FORK_COUNT: 2, // Fork Lance: extra beams on release (+1 per Branching rank) …
  FORK_DMG: 0.5, // … each dealing this fraction of the Lance (+ BRANCH_DMG per Branching rank) …
  BRANCH_DMG: 0.15,
  FORK_RANGE: 12, // … to a Shardling within this of you (nearest first), else the eye
  QUICKDRAW_CHARGE: 2, // Quickdraw: charge speed ×
  QUICKDRAW_CD: 0.45, // … − cooldown
  QUICKDRAW_DMG: 0.2, // … − damage
  REKINDLE_REFUND: 0.25, // Rekindle: cooldown given back per rank when the Lance hits the eye
  FOCUS_DMG: 0.2, // Focused Beam: + Lance damage per rank
  SWIFT_CD: 0.15, // Swift Beacon: − Lance cooldown per rank …
  SWIFT_CHARGE: 0.15, // … + charge speed per rank
  FORK_EYE_SHARE: 0.6, // balance model only: share of forks that reach the eye (the rest go to Shardlings)

  // ---- Movement (AvatarLocomotionSettings for the whole scene) ----
  LOCOMOTION: {
    jumpHeight: 1.8,
    runJumpHeight: 2.2,
    doubleJumpHeight: 2.0,
    glidingSpeed: 9,
    glidingFallingSpeed: 1.8,
  },
  FEATHER_JUMP: 0.6,
  FEATHER_GLIDE_FALL: 0.6, // × glidingFallingSpeed

  // ---- Effects (pooled primitive particles) ----
  FX_EMBERS: 28, // pool sizes
  FX_GLASS: 16,
  FX_SHARDS: 14,
  // Native particle effects (platforms/dcl/src/vfx.ts, recipes in fx.ts): impact slots shared by every lightning
  // strike (Skyfall reuses them round-robin), and sky-bolt flashes.
  VFX_STRIKES: 6,
  VFX_SKY_BOLTS: 4,
  // Glow planes (platforms/dcl/src/glow.ts): how wide each textured plane is drawn. The textures' bright core only
  // fills the middle, so these are wider than the hit sizes they show (hit sizes are the numbers above).
  BOLT_RIBBON_WIDTH: 5, // × a bolt's thickness
  AIM_BEAM_WIDTH: [0.4, 1.4] as [number, number], // the red aim beam from the eye, as the aimed disc fills
  SWEEP_RIBBON_WIDTH: 2.4, // × SWEEP_THICK: the Prism Sweep
  CLAP_RIBBON_WIDTH: 1.6, // × the ring's wall height: the Thunderclap rings
  ORB_GLOW_SIZE: 2.2, // × ORB_SIZE: the orb's glow sprite
  GUST_STREAK_RATE: [12, 55] as [number, number], // wind streaks per second while a gust warns / blows
  GUST_STREAK_FORCE: 40, // m/s² along the wind on each streak
  // What rises out of a live updraft (platforms/dcl/src/updraft.ts): debris always, plus the wind sleeve and/or the
  // painted strokes (the debug panel's Wind button cycles the presets). Sizes are × the vent's radius (1.5 m) unless
  // they say m.
  VENT_WIND: {
    STYLE: 'sleeve' as 'sleeve' | 'sleeve+strokes' | 'strokes',
    MODEL_SCALE: 1.2, // the vent model is drawn this much wider than the updraft's radius (looks only)
    GLOW_ON: 4, // the grate's emissive strength while the vent is on
    SPIN_SPEED: 1, // the grate's `spin` clip speed (1 = one turn every 4 s, tools/models.recipes.mjs)
    LIFT: 0.05, // m the vent model sits above its pad, so the look's floor planes (up to 4.5 cm) don't cut its glass
    // debris: stones tumbling up the column, faster as they climb (plus the ventGrit / ventDust particles)
    DEBRIS: {
      ROCKS: 7, // rock models in flight at once
      SECONDS: [1.3, 2] as [number, number], // one rock's trip up the column
      SIZE: [0.2, 0.45] as [number, number], // m
      SPIN: [90, 260] as [number, number], // tumble, deg/s
      SPREAD: 0.7, // × radius: how far from the axis a rock starts
      SWAY: 0.25 // m of side-to-side drift on the way up
    },
    // sleeve: the windlines texture scrolling up open tubes round the column, each tube FACES double-sided planes
    // round and SECTIONS stacked up (so the ends can fade: the moving texture can't carry a fixed fade). Each plane
    // carries its own slice of the texture coordinates, so the streaks run on unbroken across faces and sections,
    // and Tween.setTextureMoveContinuous scrolls them. (Primitive cylinders drew their end caps as lines.)
    SLEEVE: {
      LAYERS: [
        // radius at the foot / top (× radius), tiling round / up the whole column, scroll speed (tiles per second
        // round / up), opacity
        // (round tiling stays a whole number or the seam shows)
        // one tube: a second, inner one turning the other way read as two separate spirals
        { R: [1, 1.3], TILING: [2, 2.4], SPEED: [-0.22, 1.2], ALPHA: 0.7 }
      ] as { R: [number, number]; TILING: [number, number]; SPEED: [number, number]; ALPHA: number }[],
      FACES: 10, // planes round each tube
      HEIGHT: 0.75, // × the column's height: it stops short of the top, so from above it doesn't pour out of the tier
      // [share of the tube's height, opacity] foot to top: one long even body, short fades at the ends (equal
      // sections with different opacities read as separate bands)
      SECTIONS: [[0.06, 0.4], [0.74, 1], [0.1, 0.6], [0.1, 0.25]] as [number, number][],
      // pbr: alpha-blended (the glow planes' material). cutout: unlit, the streaks cut out hard at CUTOUT alpha (no
      // fades). unlit: unlit with alpha (the client drew it solid, 2026-11-26). The debug panel's Sleeve button cycles them.
      MATERIAL: 'pbr' as 'pbr' | 'cutout' | 'unlit',
      CUTOUT: 0.35,
      GLOW: 1.2, // emissive strength in 'pbr'
      FLIP: false // true scrolls the other way along the cylinder's V (if the client's cylinder UVs run top-down)
    },
    // strokes: hand-painted wind: white brush strokes that wrap round the column, draw on, curl at the head and whip
    // away, some with a thin echo line above. One pool of strokes is shared by every live vent.
    STROKES: {
      BURST: 3, // strokes thrown up when a vent turns on (the sleeve presets); 'strokes' runs them all the time
      PER_SECOND: 3, // new strokes per live vent
      POOL: 24, // strokes alive at once, all vents together
      CULL: 45, // m: vents farther than this from the camera start no new strokes
      SEGMENTS: 10, // planes along a stroke
      ECHO_SEGMENTS: 6, // planes along its echo line
      ECHO_CHANCE: 0.6,
      ECHO_LIFT: 0.3, // m the echo sits above the stroke
      ECHO_WIDTH: 0.45, // × the stroke's width
      LIFE: [1, 1.4] as [number, number], // s
      RISE: [3, 4.5] as [number, number], // m/s
      START: [0.4, 2.2] as [number, number], // m above the grate where a stroke starts
      ARC: [140, 220] as [number, number], // degrees of the column a stroke wraps round
      SPIN: [40, 90] as [number, number], // deg/s the whole stroke drifts round the column (either way)
      RADIUS: [0.85, 1.2] as [number, number], // × radius
      CLIMB: 1.8, // m a stroke climbs from tail to head
      CURL_CHANCE: 0.6,
      CURL: 0.25, // the last part of the stroke that curls
      CURL_TURN: 120, // extra degrees it winds through the curl
      CURL_TIGHTEN: 0.55, // how far the curl pulls in towards the axis
      CURL_LIFT: 0.35, // m it lifts through the curl
      WIDTH: 0.5, // m at its fattest
      BACK: 0.3, // width on the far side of the column (a depth cue; thin, so it doesn't cross the front strokes)
      ALPHA: 0.95,
      GLOW: 1.6
    }
  },

  FADE_SECONDS: 0.9,
  END_SCREEN_DELAY: 1.8,

  // ---- Cinematics (platforms/dcl/src/cinema.ts; the videos are Assets.videos) ----
  CINEMA: {
    seconds: { intro: 5, outro: 5 }, // each clip's length: the cut back happens then
    fadeIn: 0.35, // the screen goes black this fast before the cut to the video
    outroDelay: 1.4, // seconds of the in-game kill (white flash, the death clip starting) before the outro cuts in
    loadTimeout: 4, // a clip that hasn't started playing by then is skipped (straight on with the game)
    volume: 0.5, // the clips play at half volume
    fov: 60, // the cinema camera's vertical field of view (the screen is sized to fill it)
    overscan: 1.06, // the screen is drawn this much bigger than the view, so no edge shows on any aspect ratio
  },

  // ---- Onboarding / HUD timing (strings live in onboarding.ts) ----
  TITLE_CARD_SECONDS: 6, // the lobby title (fades; dismissed early when you walk up the trail)
  TITLE_DISMISS_Z: 2.5, // … i.e. once your feet are this far north of the spawn point
  TALENT_LINE_SECONDS: 2.5, // the line naming a talent you took
  POTION_LINE_SECONDS: 2, // the line for a potion drunk (or left: full HP)
  POP_SECONDS: 0.8, // the skill pop over the avatar (DODGED, PARRY…)
  VIGNETTE_SECONDS: 0.4, // the edge vignette after a hit, heal or level-up

  // ---- HUD look (platforms/dcl/src/hud/, after the approved mock) ----
  HUD: {
    castSlide: 0.16, // the cast slabs slide in from the sides (the "what to do" part starts castDelay later)
    castDelay: 0.08,
    castSlideDist: 140, // px
    seamWipe: 0.42, // the phase-change bolt grows along its zigzag across the screen
    namePopAt: 0.38, // then the phase name pops in…
    namePop: 0.3,
    flashAt: 0.3, // a single soft white flash as the bolt lands (one per phase change)
    flashSeconds: 0.5,
    flashPeak: 0.4,
    bannerFade: 0.25, // the banner fades out over its last this many seconds
    cardRise: 0.22, // the level-up cards rise in one after another
    cardStagger: 0.06,
    cardLift: 32, // px: the selected card sits higher
    wispRing: 0.5, // the wisp badge's ring grows and fades this long after each shot
    lowHp: 0.3, // below this HP fraction the HP bar turns magenta and pulses
    castTips: 2, // each attack's how-to line shows in the middle for its first this many casts, then never again
    // The red "just lost" part of an HP bar (onboarding.ts trailHit/trailStep): after a hit on a quiet bar it
    // holds `hold` s, then slides down to the real HP at `ease` of the gap per second, never slower than `rate` of
    // the bar per second. Hits while it shows don't restart it (the wisp hits all the time). Under steady damage the
    // strip settles at (damage per second) / ease wide.
    trail: { hold: 0.35, rate: 0.01, ease: 2 },
  },

  // ---- Player height ----
  // Every height check (grounded, on a tier, jumped a ring, charged stone) needs the feet: the PlayerEntity
  // transform minus this offset. The repo adapter guesses 0.88 m (chest); if that's wrong the tier under you isn't
  // found and the clap and the charged stone never hit. So the scene measures it (FEET_CAL_*).
  FEET_OFFSET: 0.88, // the starting guess; the scene measures the real one (below)
  // Self-calibration (level.ts updateFeetCalibration): standing still on a pad for FEET_CAL_SECONDS, the chest's
  // height above it is the offset. Two readings in a row must agree within FEET_CAL_AGREE; after that it only takes
  // small corrections (within FEET_CAL_DRIFT), so a shelter roof can't throw it off. The debug Feet −/+ turns it off.
  FEET_CAL_SECONDS: 0.5,
  FEET_CAL_STILL: 0.01, // m: the chest moved less than this = standing still
  FEET_CAL_RANGE: [-0.2, 1.9] as [number, number],
  FEET_CAL_AGREE: 0.05,
  FEET_CAL_DRIFT: 0.3,
};

/**
 * The fight music (platforms/dcl/src/music.ts). Volume is 0..1 on top of the clip's -1 dBFS peak; the sound
 * effects' own volumes sit with their voices in sfx.ts. Base camp has no music.
 */
export const AUDIO = {
  BOSS_VOLUME: 0.3, // the fight (music/boss): under the telegraphs, not over them
  FADE_SECONDS: 1.5, // fade in when the fight starts; on a win or death it fades out so the stinger reads
} as const;

/**
 * The Hearth Ring at base camp (layout.ts CAMPFIRE; platforms/dcl/src/hearth.ts). Sitting: click a sit spot within
 * `reach` m, the avatar is moved in front of it facing the fire and plays a looping sitting emote; walking stands it
 * up. The fire: flames, embers and smoke (fx.ts hearth*) plus one warm point light, lobby only.
 */
export const HEARTH = {
  reach: 6, // m from the avatar: how far a sit spot answers a click
  takenR: 0.5, // m: another avatar this close to a spot's standing point shows it "Taken"
  takenEvery: 0.25, // s between "Taken" checks
  // Where the avatar root stands for its hips to land on the seat: `hipBack` m in front of the sit spot (toward the
  // fire). Measured in the client with an empty entity on AAPT_HIP during sittingChair1/2 (hearth.ts SIT_PROBE).
  hipBack: 0.37,
  arriveR: 0.2, // m: the move counts as arrived this close (x/z) to its target …
  arriveMax: 1.5, // … or after this many seconds, whichever comes first; then the emote plays
  emotes: ["sittingChair1", "sittingChair2"] as const, // logs take the first, stumps the second
  // The light: warm, no shadow, an accent only (the flames carry the fire on Low / mobile, where lights are off).
  light: { color: [1, 0.69, 0.4] as [number, number, number], intensity: 3000, range: 8, y: 1.1 },
  flickerHz: 8, // the light's flicker is written at most this often
  flicker: 0.18, // ± fraction of the intensity
  flameModel: "campfire_flame", // the flame (models.recipes.mjs), with a looping `burn` clip
  // The company flare: 2+ avatars inside CAMPFIRE.company m of the fire (flames: the flame model's scale).
  flare: { light: 1.6, flames: 1.3, embers: 2.5 },
} as const;

/**
 * The kit card in the lobby (platforms/dcl/src/hud/kitcard.tsx): its close button (X) fades in `closeAfter` s after the
 * card opens, over `fadeIn` s. Closed, the card leaves a ? button that reopens it; every return to the lobby (a
 * restart, a death) opens it again.
 */
export const KIT_UI = {
  closeAfter: 2.5,
  fadeIn: 0.3
}
