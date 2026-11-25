// Onboarding for The Storm Spire: every player-facing teaching string and the pure rules that pick them: the
// arrival title card, the trail signs, the one always-visible objective line (+ a rotating hint), the first-time
// "how to answer" lines for attack warnings, and the toasts when an ability unlocks. No runtime imports:
// `node --test` loads it directly (test/onboarding.test.ts). ui.tsx / guide.ts / state.ts render what it returns.

/**
 * Glyphs used in the text. ASCII-safe on purpose (the Decentraland UI font may not render ✦ ◆ ▲ ↑); swap here to try
 * fancier ones in the client.
 */
export const GLYPH = { wisp: '*', dodge: '!', climb: '^', up: '^' }

/** Colour language (ui.tsx maps these): gold = you / your wisp / upgrades, cyan = the Sentinel / storm,
 * red = danger now, orange = warning soon, white = neutral. */
export type Tone = 'gold' | 'cyan' | 'red' | 'orange' | 'white'

// ---------------- Arrival ----------------

export const TITLE_CARD = {
  title: 'THE STORM SPIRE',
  goal: 'Shatter the Stormglass Sentinel before the storm breaks · 5:00',
  lines: [
    `${GLYPH.wisp}  Your wisp shoots for you`,
    `${GLYPH.dodge}  Read its cast bar, then dodge`,
    `${GLYPH.climb}  Climb when the storm climbs`
  ],
  footer: 'Walk up the trail to the GATE to begin'
}

/** World signs along the base-camp trail, read in order (positions: layout.SIGNS). Title + one line each. */
export const SIGN_TEXT: { title: string; line: string }[] = [
  { title: 'YOUR WISP FIGHTS FOR YOU', line: 'It auto-fires at the Sentinel' },
  { title: 'WATCH THE CAST BAR', line: 'It says what is coming and what to do' },
  { title: 'STEP OUT OF RED CIRCLES', line: 'Lightning strikes them a moment later' }
]
export const GATE_LABEL = 'GATE · starts the fight'
export const updraftLabel = (tier: string) => `UPDRAFT ${GLYPH.up} ${tier}`
export const STOMP_LABEL = 'STOMP'

// ---------------- The objective line ----------------

export type ObjectiveState = {
  flow: 'lobby' | 'fight' | 'dead' | 'won'
  picking: boolean // the talent picker is open
  onCharged: boolean // standing on charged stone
  belowFightTier: boolean // not yet arrived on the fight tier, or standing on a tier below it
  fightTierName: string
  crackleLeft: number // > 0: the tier you stand on is crackling, it charges in this many seconds
  overload: boolean
  wispOn: boolean
  hint: string // the current rotating / priority hint (fightHint); only shown while fighting
}
export type Objective = { text: string; sub: string; tone: Tone } | null

/** The one objective line. First match wins (change-4 brief §2). */
export function objective(s: ObjectiveState): Objective {
  if (s.flow === 'lobby') return { text: 'Climb the trail to the GATE', sub: 'Walk through it to start the fight', tone: 'gold' }
  if (s.flow !== 'fight') return null
  if (s.picking) return { text: 'Pick an upgrade (1 / 2 / 3)', sub: 'Time is frozen while you choose', tone: 'gold' }
  if (s.onCharged) return { text: 'GET OFF THE CHARGED STONE — ride an updraft up', sub: `Up to the ${s.fightTierName}`, tone: 'red' }
  if (s.belowFightTier) {
    const sub = s.crackleLeft > 0 ? `This tier charges in ${Math.ceil(s.crackleLeft)} s` : 'Look for the glowing columns'
    return { text: `Ride a glowing UPDRAFT up to the ${s.fightTierName}`, sub, tone: 'orange' }
  }
  if (s.overload) return { text: 'OVERLOAD — stomp the glowing runes (jump and land on them)', sub: 'It takes extra damage while it overloads', tone: 'gold' }
  return { text: s.wispOn ? 'Survive — your wisp is firing' : 'Survive (debug: wisp off)', sub: s.hint, tone: 'gold' }
}

// ---------------- Rotating hints while fighting ----------------

export type HintState = {
  kinds: string[] // attack kinds in the fight so far (the bags of every phase up to the current one)
  wardUnlocked: boolean
  lanceUnlocked: boolean
  sunflareUnlocked: boolean
  wispBlockedFor: number // seconds the wisp has had nothing in the clear to shoot
  hpFrac: number
  potionHere: boolean // the fight tier's potion is still lying there
}
export type HintParams = { rotateSeconds: number; blockedSeconds: number; lowHp: number }

/** Every hint that applies right now, in rotation order. Never a hint for something not yet in the fight. */
export function fightHints(s: HintState): string[] {
  const has = (k: string) => s.kinds.includes(k)
  const h: string[] = []
  if (has('bolts'))
    h.push('Lightning: step off the red disc before it fills')
  if (has('orb')) h.push(s.wardUnlocked ? 'Storm Orb: press F as it reaches you to parry' : 'Storm Orb: run sideways, it turns slowly')
  if (has('clap')) h.push('Thunderclap: jump the ring as it reaches you')
  if (has('sweep')) h.push('Prism Sweep: jump the beam, or get behind cover')
  if (has('shards')) h.push('Shardlings: keep moving, your wisp shoots the close ones')
  if (has('skyfall')) h.push('Skyfall: lightning rains on red circles, step out of every one')
  if (s.lanceUnlocked) h.push('Hold 1 to charge the Beacon Lance, release at the eye')
  if (s.sunflareUnlocked) h.push('Press 3: Dawnbreak drops a sun on the eye')
  return h
}

/** The hint to show at `clock` seconds: a priority one (wisp blocked, low HP) or the rotation. */
export function fightHint(s: HintState, clock: number, P: HintParams): string {
  if (s.wispBlockedFor > P.blockedSeconds) return "Out of sight? Your wisp can't fire through cover"
  if (s.hpFrac < P.lowHp && s.potionHere) return 'Low HP — grab the green potion on this tier'
  const h = fightHints(s)
  if (!h.length) return ''
  return h[Math.floor(Math.max(0, clock) / P.rotateSeconds) % h.length]
}

/** Attack kinds that have appeared in the bags of phases 0..stage. */
export function kindsUpTo(phases: { bag: string[][] }[], stage: number): string[] {
  const out = new Set<string>()
  phases.slice(0, Math.max(0, stage) + 1).forEach((p) => p.bag.forEach((m) => m.forEach((k) => out.add(k))))
  return [...out]
}

// ---------------- First-time warning lines ----------------

export type WarnKind = 'gust' | 'overload' | 'charging'

/** The longer "how to answer" sub-line shown the first time each warning appears in a run (attacks are taught by
 * their cast bar line instead). */
export const FIRST_TIME: Record<WarnKind, string> = {
  gust: 'FIRST TIME: the wind will shove you sideways. Move inward, away from the edge',
  overload: 'FIRST TIME: the eye is stunned. Jump and land on the glowing runes to stomp them',
  charging: 'FIRST TIME: this tier is about to burn. Ride a glowing updraft up after the eye'
}

/** The warning's sub-line: the first-time line the first time `kind` shows this run, else the short one. */
export const warnSub = (kind: WarnKind, short: string, seen: ReadonlySet<string>) => (seen.has(kind) ? short : FIRST_TIME[kind])

// ---------------- Cast bar ----------------

export type CastKind = 'bolts' | 'orb' | 'clap' | 'sweep' | 'shards' | 'skyfall'
export type ClapKind = 'single' | 'double' | 'cascade' | 'tall'
export type CastCtx = {
  ward: boolean // Grounding Ward unlocked (the orb line says "press F")
  clap: ClapKind // the pattern this clap will use
  bolts: number // bolts in the volley (1 + forks)
  orbs: number
  twinSweep: boolean
}
/** What the cast bar says: the attack's name and a few words on what to do (colour words match palette.ts). */
export type CastLine = { name: string; todo: string }

export function castLine(kind: CastKind, c: CastCtx): CastLine {
  if (kind === 'bolts') return { name: c.bolts > 1 ? `LIGHTNING x${c.bolts}` : 'LIGHTNING', todo: 'Step off the red disc' }
  if (kind === 'orb') return { name: c.orbs > 1 ? `STORM ORBS x${c.orbs}` : 'STORM ORB', todo: c.ward ? 'Press F as it hits, or run sideways' : 'Run sideways' }
  if (kind === 'clap') {
    if (c.clap === 'tall') return { name: 'TALL THUNDERCLAP', todo: 'DOUBLE jump the violet ring' }
    if (c.clap === 'double') return { name: 'DOUBLE THUNDERCLAP', todo: 'Jump both rings' }
    if (c.clap === 'cascade') return { name: 'THUNDER CASCADE', todo: 'Jump every ring' }
    return { name: 'THUNDERCLAP', todo: 'Jump the cyan ring' }
  }
  if (kind === 'sweep') return { name: c.twinSweep ? 'TWIN PRISM SWEEP' : 'PRISM SWEEP', todo: 'Jump the beam, or take cover' }
  if (kind === 'shards') return { name: 'SHARDLINGS', todo: 'Keep moving' }
  return { name: 'SKYFALL', todo: 'Step out of every red circle' }
}

// ---------------- Ability unlocks ----------------

/** The one-line toast when an ability unlocks (keys match tuning AbilityId). */
export const UNLOCK_TOAST: Record<string, string> = {
  ward: 'Grounding Ward unlocked — press F as an orb reaches you',
  lance: 'Beacon Lance unlocked — hold 1, release it at the eye',
  dash: 'Gale Dash unlocked — press 2 to dash where you look',
  sunflare: 'Dawnbreak unlocked — press 3 to drop a sun on the eye'
}
