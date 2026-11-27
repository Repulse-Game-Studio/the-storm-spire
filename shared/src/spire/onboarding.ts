// Onboarding and HUD text for The Storm Spire: every player-facing string and the pure rules that pick them: the
// lobby title, the urgent status line, the first-time "how to answer" lines, the cast slab, skill pops,
// the level-up cards, the phase change and the end screen. No runtime imports: `node --test` loads it directly
// (test/onboarding.test.ts). The HUD (platforms/dcl/src/hud/) renders what it returns. The HUD draws most text in
// capitals (the mock's text-transform), so those strings are written in capitals here.
// No emoji or decorative Unicode: the client fonts don't carry them. Use "x" for multiply, "-" for minus. The only
// exception is the middle dot (Latin-1), which the HUD fonts carry.

/** Colour language (hud/theme.ts maps these): gold = you / your wisp / upgrades, cyan = the Sentinel / storm,
 * red = danger now, orange = warning soon, white = neutral. */
export type Tone = 'gold' | 'cyan' | 'red' | 'orange' | 'white'

// ---------------- Lobby ----------------

/** The lobby: the logo alone on the left (the two title lines are its fallback text), and the gate call. */
export const LOBBY = {
  title: ['THE STORM', 'SPIRE'],
  /** The goal, on the yellow stroke centred under the kit card, for the whole lobby walk. */
  goal: 'WALK THROUGH THE GATE TO START',
  /** The label on the fight timer (the kit card's bottom right corner): YOU HAVE, then the time under it. */
  rule: 'YOU HAVE'
}

/**
 * The kit card (right of the screen) from the camp to the gate: what you have and what each key does. `glyph` is the
 * HUD icon (uiatlas.ts), `key` the key cap ('' = none: the row gets the `auto` tag, it runs by itself). One short line
 * each: it's read while walking. Words between asterisks are drawn yellow.
 */
export const KIT_CARD = {
  title: 'YOUR KIT',
  auto: 'AUTO',
  rows: [
    { glyph: 'wisp', key: '', name: 'YOUR WISP', line: 'Attacks on its own. You just *dodge*' },
    { glyph: 'ward', key: 'F', name: 'GROUNDING WARD', line: 'Tap as an orb hits you to *parry* it' },
    { glyph: 'dash', key: '1', name: 'GALE DASH', line: 'Get out of *red* zones fast' },
    { glyph: 'lance', key: '2', name: 'BEACON LANCE', line: 'Hold to charge, release at the *glowing core*' }
  ],
  /** The last lines, without an icon: jumping and climbing. */
  tips: ['*Jump* rings, *double-jump* violet ones', '*Ride* mint updrafts when the storm climbs'],
  /** A hint about the crystals at the foot of the trail (cyan). */
  crystals: 'Pass the crystals. Your wisp farms them for *XP*',
  /** The button that closes the card (it appears after a moment), and the one that brings it back. */
  close: 'X',
  help: '?'
}

/** The status line when a practice crystal shatters. */
export const PRACTICE = {
  shattered: (xp: number) => `Crystal shattered: +${xp} XP`
}

/** The hover text on a Hearth Ring sit spot (platforms/dcl/src/hearth.ts): free, or another avatar is on it. */
export const HEARTH_HOVER = { sit: 'Sit', taken: 'Taken' }

// ---------------- The urgent status line ----------------

export type ObjectiveState = {
  flow: 'lobby' | 'fight' | 'dead' | 'won'
  onCharged: boolean // standing on charged stone
  belowFightTier: boolean // not yet arrived on the fight tier, or standing on a tier below it
  fightTierName: string
  crackleLeft: number // > 0: the tier you stand on is crackling, it charges in this many seconds
  overload: boolean
}
export type Objective = { text: string; sub: string; tone: Tone } | null

/** What the player must do right now beyond the cast, or null. The HUD shows it in the cast slot when no cast,
 * warning or status line is up. First match wins. */
export function objective(s: ObjectiveState): Objective {
  if (s.flow !== 'fight') return null
  if (s.onCharged) return { text: 'GET OFF THE CHARGED STONE', sub: `Ride an updraft up to the ${s.fightTierName}`, tone: 'red' }
  if (s.belowFightTier) {
    const sub = s.crackleLeft > 0 ? `This tier charges in ${Math.ceil(s.crackleLeft)} s` : 'Look for the mint columns'
    return { text: `UP TO THE ${s.fightTierName.toUpperCase()}`, sub, tone: 'orange' }
  }
  if (s.overload) return { text: 'STOMP THE RUNES', sub: 'Jump and land on them', tone: 'gold' }
  return null
}

// ---------------- First-time lines ----------------

export type WarnKind = 'gust' | 'overload' | 'charging' | 'cast' | 'skyfall'

/** The longer "how to answer" line shown the first time each warning appears in a run. `cast` and `skyfall` show in
 * the tracker during the first cast / the first Skyfall of a run (the cast bar itself names the answer). */
export const FIRST_TIME: Record<WarnKind, string> = {
  gust: 'Walk into the wind, away from the edge',
  overload: 'Only stomps hurt it now. Stomp the runes',
  charging: 'This floor will burn. Ride an updraft up',
  cast: 'Read the attack, then dodge',
  skyfall: 'Step out of your red circle'
}

/** The warning's sub-line: the first-time line the first time `kind` shows this run, else the short one. */
export const warnSub = (kind: WarnKind, short: string, seen: ReadonlySet<string>) => (seen.has(kind) ? short : FIRST_TIME[kind])

// ---------------- Cast bar ----------------

export type CastKind = 'bolts' | 'orb' | 'clap' | 'sweep' | 'shards' | 'skyfall'
export type ClapKind = 'single' | 'double' | 'cascade' | 'tall'
export type CastCtx = {
  clap: ClapKind // the pattern this clap will use
  bolts: number // bolts in the volley (1 + forks)
  orbs: number
  twinSweep: boolean
}
/** What the cast slab says: the attack's name (magenta part) and what to do (violet part). `key`, when set, is
 * drawn in yellow before `todo` ("F" + "parry or sidestep"). Keep `todo` short: the slab is one line. */
export type CastLine = { name: string; todo: string; key?: string }
export function castLine(kind: CastKind, c: CastCtx): CastLine {
  if (kind === 'bolts') return { name: c.bolts > 1 ? `LIGHTNING x${c.bolts}` : 'LIGHTNING', todo: 'STEP OFF THE RED DISC' }
  if (kind === 'orb') {
    const name = c.orbs > 1 ? `STORM ORBS x${c.orbs}` : 'STORM ORB'
    return { name, key: 'F', todo: 'PARRY OR SIDESTEP' }
  }
  if (kind === 'clap') {
    if (c.clap === 'tall') return { name: 'TALL THUNDERCLAP', todo: 'DOUBLE JUMP VIOLET TWICE' }
    if (c.clap === 'double') return { name: 'DOUBLE THUNDERCLAP', todo: 'JUMP BOTH RINGS TWICE' }
    if (c.clap === 'cascade') return { name: 'THUNDER CASCADE', todo: 'JUMP EVERY RING TWICE' }
    return { name: 'THUNDERCLAP', todo: 'JUMP THE CYAN RING TWICE' }
  }
  if (kind === 'sweep') return { name: c.twinSweep ? 'TWIN PRISM SWEEP' : 'PRISM SWEEP', todo: 'JUMP THE BEAM OR HIDE' }
  if (kind === 'shards') return { name: 'SHARDLINGS', todo: 'KEEP MOVING' }
  return { name: 'SKYFALL', todo: 'STEP OUT OF THE RED CIRCLES' }
}

/** The status lines for the tier potions (potions.ts). */
export const POTION = {
  drunk: (pct: number) => `Potion: +${pct} % HP`,
  full: 'Full HP: the potion stays here'
}

// ---------------- Feedback words ----------------

/** A hit that isn't a stomp during an Overload (the boss is immune to it), once per Overload. */
export const OVERLOAD_IMMUNE = 'Immune while stunned: only stomps hurt it'

/** The skill pop over the avatar. */
export const POP = { dodged: 'DODGED', jumped: 'JUMPED', parry: 'PARRY', stomp: 'STOMP', sheltered: 'SHELTERED' }
export type PopKind = keyof typeof POP
/** Boss block text. */
export const BOSS = {
  name: 'TEMPEST TITAN',
  /** The state label under the boss bar. */
  staggered: 'STAGGERED',
  /** The cast bar's seconds while the attack is live. */
  now: 'NOW',
  weakSpot: (mul: number) => `WEAK SPOT  x${mul}`,
  overload: (left: number, mul: number) => `OVERLOAD ${left.toFixed(1)} S  x${mul}`
}
/** The Beacon Lance charge meter in the middle of the screen: under the minimum (a release fizzles), charging, full. */
export const LANCE = {
  hold: 'HOLD 2',
  charging: 'CHARGING',
  full: 'RELEASE!'
}
/** Short labels: the wisp badge. */
export const CHIPS = {
  wisp: (dps: string) => `WISP ${dps}/S`,
  wispOff: 'WISP OFF',
  god: 'GOD',
  /** Under the XP bar. */
  xp: (have: number, need: number) => `XP   ${have}  /  ${need}`,
  xpMax: 'MAX LEVEL',
  /** Over the wisp badge: Sunfire stacks, stored Lightning Rod charges, Stormbound stacks ('' = none of them). */
  wispState: (s: { burn: number; rod: number; storm: number; stormOn: boolean }) =>
    [s.burn > 0 ? `BURN ${s.burn}` : '', s.rod > 0 ? `ROD x${s.rod}` : '', s.stormOn ? `STORM ${s.storm}` : ''].filter(Boolean).join(' \u00b7 ')
}

// ---------------- HP bar damage trail ----------------

/** The red "just lost" part of an HP bar: its own HP value that chases the real HP down. `hold` = seconds left
 * before it starts to move; `idle` = seconds it has sat caught up with the real HP. */
export type Trail = { hp: number; hold: number; idle: number }
export type TrailTuning = { hold: number; rate: number; ease: number }

/** A hit took HP down from `before`. A trail already showing keeps going, so a stream of hits (the wisp) never
 * restarts it. One that had caught up starts at `before`, and holds only if it had been quiet for a hold or more
 * (so shots that land just after it caught up don't make it stutter). */
export function trailHit(tr: Trail, before: number, k: TrailTuning) {
  if (tr.hp > before) return
  tr.hp = before
  tr.hold = tr.idle >= k.hold ? k.hold : 0
}

/** Move the trail toward `now` (HP) after its hold: at least `rate` of `max` per second, faster on a wide gap
 * (`ease` of the gap per second). It never sits under the real HP (heals and resets lift it). */
export function trailStep(tr: Trail, now: number, max: number, dt: number, k: TrailTuning) {
  if (tr.hp <= now) {
    tr.hp = now
    tr.hold = 0
    tr.idle += dt
    return
  }
  tr.idle = 0
  if (tr.hold > 0) {
    tr.hold = Math.max(0, tr.hold - dt)
    return
  }
  const speed = Math.max(k.rate * max, (tr.hp - now) * k.ease)
  tr.hp = Math.max(now, tr.hp - speed * dt)
}

// ---------------- Level-up cards ----------------

export const TRAY = {
  title: 'LEVEL UP!',
  /** The first level-up: the three aspects. */
  aspectTitle: 'CHOOSE YOUR WISP!',
  /** The second level-up: the Beacon Lance's three forms. */
  formTitle: 'CHOOSE YOUR LANCE!',
  next: 'NEXT \u00b7 HOLD',
  take: 'TO TAKE',
  /** Under the keys: the fight waits for you, and the mouse works too (a stray click never takes a card). */
  paused: 'PAUSED \u00b7 OR CLICK A CARD TWICE',
  /** The rank line under a card's pips: a talent you don't have yet, or the rank this pick takes it to. */
  isNew: 'NEW!',
  rank: (n: number) => `RANK ${n}`,
  /** The tag in a card's corner: the card's kind (aspect, Lance form, path card, evolution, risky), else WISP or PLAYER. */
  tag: { aspect: 'WISP PATH', form: 'LANCE FORM', path: 'PATH CARD', evolution: 'EVOLUTION', risky: 'RISKY' } as Record<string, string>,
  wisp: 'WISP',
  player: 'PLAYER'
}

// ---------------- Phase change and other banners ----------------

export const BANNERS = {
  phase: (n: number) => `PHASE ${n}`,
  /** One short line per phase under its name (the slab is one line). */
  phaseSub: ['F WARDS · 1 DASHES · READ THE CAST', 'SWEEPS AND SHARDLINGS JOIN THE FIGHT', 'SKYFALL: STEP OUT OF THE RED CIRCLES', 'EVERYTHING AT ONCE. FINISH IT!'],
  overload: 'OVERLOAD',
  overloadSub: (mul: number) => `ONLY STOMPS HURT IT: x${mul} DAMAGE`,
  climbKicker: 'THE STORM CLIMBS',
  climbSub: (tier: string) => `RIDE THE UPDRAFTS TO THE ${String(tier).toUpperCase()}`,
  climb: (tier: string) => `The storm climbs: ride the updrafts to the ${tier}`,
  win: 'SHATTERED',
  winKicker: 'THE TITAN',
  winSub: 'THE STORM BREAKS APART OVER THE PEAK'
}

/** The hint in the corner while a cinematic plays. */
export const CINEMA_SKIP = 'E  SKIP'

// ---------------- Touch (phones: no keyboard) ----------------

/**
 * What the HUD says on a touch screen instead of naming keys. The ability squares are the buttons there (tap the
 * Ward and the Dash, hold the Lance), the level-up cards and the end screen's buttons are tapped.
 */
export const TOUCH = {
  /** A key's name on a touch screen, by the key ('' = no key). */
  keys: { F: 'WARD', '1': 'DASH', '2': 'LANCE', E: 'TAP' } as Record<string, string>,
  /** The kit card's key column: what you do with each square. */
  kitTap: 'TAP',
  kitHold: 'HOLD',
  /** The level-up foot: one line, no keys. */
  trayLine: 'TAP A CARD, TAP IT AGAIN TO TAKE IT',
  trayPaused: 'PAUSED',
  cinemaSkip: 'TAP TO SKIP',
  /** The first phase's subtitle and the parry tip, without keys. */
  phaseSub0: 'WARD · DASH · READ THE CAST',
  parryTip: 'Tap the Ward just as a Storm Orb reaches you. A parry sends it back into the Titan.'
}

/** `key` as the HUD shows it: itself, or its TOUCH name on a touch screen. */
export const keyLabel = (key: string, touch: boolean) => (touch ? TOUCH.keys[key] ?? key : key)

// ---------------- End screen ----------------

export const END = {
  won: 'THE TITAN SHATTERS',
  lost: 'THE STORM BROKE YOU',
  retry: 'RETRY',
  back: 'BACK TO START',
  /** The style score (shared/src/spire/score.ts): one line per row, the total, the rank and the boss bar. */
  style: {
    rows: {
      dodges: 'Last-second dodges',
      parries: 'Perfect parries',
      weakSpots: 'Weak-spot Lances',
      lanceHits: 'Lance hits',
      stomps: 'Rune stomps',
      shardlings: 'Shardlings shattered',
      damage: 'Damage dealt',
      time: 'Time left',
      hurt: 'Hits taken',
      washBacks: 'Wash-backs'
    },
    total: 'TOTAL',
    best: 'BEST THIS SESSION',
    fell: 'YOU FELL HERE',
    hpLeft: 'OF THE TITAN LEFT',
    phase: (n: number, of: number) => `PHASE ${n} OF ${of}`,
    wonLine: (left: string) => `CLEARED WITH ${left} ON THE CLOCK`
  },
  tips: {
    time: 'The storm breaks at 0:00. Your wisp is your damage: take wisp talents and keep it in sight of the Titan.',
    wash: 'Ride the updrafts, not the edges. A fall washes you back and costs HP.',
    parry: 'Press F just as a Storm Orb reaches you. A parry sends it back into the Titan.',
    skyfall: 'Skyfall drops lightning on red circles, one under your feet. Step out of it and stand between them.',
    sweep: "Jump the prism sweep as the beam reaches you, or get out of the Titan's sight.",
    potion: 'Every tier has one green potion (a green light marks it). Walk over it to heal 35 %.',
    move: 'Keep moving. Jump the rings, stay off charged stone, stomp the runes in an Overload.'
  }
}
