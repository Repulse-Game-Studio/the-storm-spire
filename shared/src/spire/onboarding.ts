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

/** The lobby title (left of the screen): a small caption, the two title lines and the yellow tape. */
export const LOBBY = {
  kicker: 'A BOSS FIGHT IN A THUNDERSTORM',
  title: ['THE STORM', 'SPIRE'],
  tape: 'WALK THROUGH THE GATE \u00b7 5:00 ON THE CLOCK'
}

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
  gust: 'FIRST TIME: the wind will shove you sideways. Move inward, away from the edge',
  overload: 'FIRST TIME: the eye is stunned. Jump and land on the glowing runes to stomp them',
  charging: 'FIRST TIME: this tier is about to burn. Ride a glowing updraft up after the eye',
  cast: 'The cast bar names the attack and what to do',
  skyfall: 'Lightning strikes every red circle. One lands under your feet: step out, stand between them'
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
    if (c.clap === 'tall') return { name: 'TALL THUNDERCLAP', todo: 'DOUBLE JUMP THE VIOLET RING' }
    if (c.clap === 'double') return { name: 'DOUBLE THUNDERCLAP', todo: 'JUMP BOTH RINGS' }
    if (c.clap === 'cascade') return { name: 'THUNDER CASCADE', todo: 'JUMP EVERY RING' }
    return { name: 'THUNDERCLAP', todo: 'JUMP THE CYAN RING' }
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

/** The skill pop over the avatar. */
export const POP = { dodged: 'DODGED', jumped: 'JUMPED', parry: 'PARRY', stomp: 'STOMP', sheltered: 'SHELTERED' }
export type PopKind = keyof typeof POP
/** Boss block text. */
export const BOSS = {
  name: 'STORMGLASS SENTINEL',
  staggered: 'STAGGERED',
  weakSpot: 'WEAK SPOT',
  overload: (left: number, mul: number) => `OVERLOAD ${left.toFixed(1)} S  x${mul}`
}
/** Short labels: the wisp badge. */
export const CHIPS = {
  wisp: (dps: string) => `WISP ${dps}/S`,
  wispOff: 'WISP OFF',
  god: 'GOD',
  /** Over the wisp badge: Sunfire stacks, stored Lightning Rod charges, Stormbound stacks ('' = none of them). */
  wispState: (s: { burn: number; rod: number; storm: number; stormOn: boolean }) =>
    [s.burn > 0 ? `BURN ${s.burn}` : '', s.rod > 0 ? `ROD x${s.rod}` : '', s.stormOn ? `STORM ${s.storm}` : ''].filter(Boolean).join(' \u00b7 ')
}

// ---------------- Level-up cards ----------------

export const TRAY = {
  title: (n: number) => `Level ${n}!`,
  /** The first level-up: the three aspects. */
  aspectTitle: 'Choose your wisp',
  /** The small line over a card's name (plain talents have none). */
  tag: { aspect: 'WISP PATH', path: 'PATH CARD', evolution: 'EVOLUTION', risky: 'RISKY' } as Record<string, string>,
  more: (n: number) => `+${n}`,
  next: 'NEXT \u00b7 HOLD',
  take: 'TO TAKE',
  /** Under the keys: the fight waits for you, and the mouse works too (a stray click never takes a card). */
  paused: 'PAUSED \u00b7 OR CLICK A CARD TWICE'
}

// ---------------- Phase change and other banners ----------------

export const BANNERS = {
  phase: (n: number) => `PHASE ${n}`,
  /** One short line per phase under its name (the slab is one line). */
  phaseSub: ['READ THE CAST, THEN DODGE', 'SWEEPS AND SHARDLINGS JOIN THE FIGHT', 'SKYFALL: STEP OUT OF THE RED CIRCLES', 'EVERYTHING AT ONCE. FINISH IT!'],
  overload: 'OVERLOAD',
  overloadSub: (mul: number) => `STOMP THE RUNES: IT TAKES x${mul} DAMAGE`,
  climbKicker: 'THE STORM CLIMBS',
  climbSub: (tier: string) => `RIDE THE UPDRAFTS TO THE ${String(tier).toUpperCase()}`,
  climb: (tier: string) => `The storm climbs: ride the updrafts to the ${tier}`,
  win: 'SHATTERED',
  winKicker: 'THE SENTINEL',
  winSub: 'THE STORM BREAKS APART OVER THE PEAK'
}

/** The hint in the corner while a cinematic plays. */
export const CINEMA_SKIP = 'E  SKIP'

// ---------------- End screen ----------------

export const END = {
  won: 'THE SENTINEL SHATTERS',
  lost: 'THE STORM BROKE YOU',
  wonLine: (left: string, hp: number, max: number) => `Victory with ${left} left and ${hp}/${max} HP`,
  retry: 'RETRY',
  back: 'BACK TO START',
  head: { score: 'Score', time: 'Time on the spire', phase: 'Phase reached', hp: 'Sentinel HP left', level: 'Level reached' },
  rows: {
    damage: 'Damage dealt',
    wisp: 'Wisp hits',
    crits: 'Crits / weak spots',
    skill: 'Dodges / parries / stomps',
    spells: 'Gale Dashes',
    shards: 'Shardlings shattered',
    jumps: 'Sweeps / rings jumped',
    skyfalls: 'Skyfalls dodged / wash-backs',
    hits: 'Hits / damage taken',
    potions: 'Potions drunk',
    best: 'Best win this session',
    god: 'God mode'
  },
  tips: {
    time: 'The storm breaks at 0:00. Your wisp is your damage: take wisp talents and keep it in sight of the eye.',
    wash: 'Ride the updrafts, not the edges. A fall washes you back and costs HP.',
    parry: 'Press F just as a Storm Orb reaches you. A parry sends it back into the eye.',
    skyfall: 'Skyfall drops lightning on red circles, one under your feet. Step out of it and stand between them.',
    sweep: "Jump the prism sweep as the beam reaches you, or get out of the eye's sight.",
    potion: 'Every tier has one green potion (a green light marks it). Walk over it to heal 35 %.',
    move: 'Keep moving. Jump the rings, stay off charged stone, stomp the runes in an Overload.'
  }
}
