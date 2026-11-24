// Shared run state: read by the HUD, written by fight.ts / player.ts / attacks.ts / progression.ts.
import { Color4 } from '@dcl/sdk/math'
import { AbilityId, T, TalentId } from './tuning'

export type Flow = 'lobby' | 'fight' | 'finale' | 'dead' | 'won'

export function freshStats() {
  return {
    elapsed: 0,
    damageDealt: 0,
    casts: 0, // spark bolts fired
    castHits: 0, // … that hit something
    crits: 0,
    weakSpots: 0,
    parries: 0,
    stomps: 0,
    wicklings: 0,
    hitsTaken: 0,
    damageTaken: 0,
    tonics: 0,
    novas: 0,
    lances: 0,
    dashes: 0,
    sunflares: 0,
    sweepsJumped: 0,
    ringsJumped: 0,
    reflections: 0, // mirror reflections (counted by the reflect hook's owner, fight.ts)
    skyfallsSheltered: 0,
    phaseReached: 0,
    xp: 0
  }
}
export type Stats = ReturnType<typeof freshStats>

export function freshCooldowns(): Record<AbilityId, number> {
  return { spark: 0, nova: 0, ward: 0, lance: 0, dash: 0, sunflare: 0, tonic: 0 }
}

export function freshTalents(): Record<TalentId, number> {
  return {
    kindled: 0,
    quickwick: 0,
    tallowskin: 0,
    splitspark: 0,
    wildfire: 0,
    perfectward: 0,
    leech: 0,
    featherflame: 0,
    keen: 0,
    secondwind: 0,
    heavyheel: 0,
    satchel: 0
  }
}

export const run = {
  flow: 'lobby' as Flow,
  stage: 0, // index into T.PHASES
  timeLeft: T.FIGHT_SECONDS,
  frozen: false, // talent picker open: fight time stops
  deathReason: '',
  endDelay: 0,

  // The Matriarch
  bossHp: T.BOSS_HP,
  bossMinHp: 0, // HP can't drop below this (no skipping a phase during a gutter)
  gutter: 0, // seconds of phase-break stun left
  attack: '', // current attack names for the readout
  stagger: 0,

  // The player
  hp: T.PLAYER_HP,
  maxHp: T.PLAYER_HP,
  level: 1,
  xp: 0,
  tonics: T.TONIC_START,
  cooldowns: freshCooldowns(),
  talents: freshTalents(),
  talentOrder: [] as TalentId[], // in the order picked (for the HUD and end screen)
  secondWindUsed: false,
  iframes: 0,
  wardLeft: 0,
  lanceCharge: -1, // -1 = not charging, else seconds held
  inTide: false,
  onCharged: false, // standing on a charged tier (slowed; set by climb.ts)
  pendingPicks: 0,
  picks: [] as TalentId[], // the current offer (empty = picker closed)
  pickLeft: 0,

  // Debug
  god: false,
  noCooldowns: false,
  bossIdle: false, // debug: the scheduler starts no attacks (fire them by hand)
  aim: 'assist' as 'assist' | 'lock' | 'free',
  aimSource: T.AIM_FALLBACK as 'camera' | 'avatar',

  stats: freshStats(),
  bestGrade: '',
  bestWinLeft: -1,
  runs: 0
}

export const fighting = () => run.flow === 'fight'
export const phaseDef = () => T.PHASES[run.stage]
export const bossFrac = () => run.bossHp / T.BOSS_HP

/** XP needed for the next level, or 0 at max level. */
export const xpToNext = () => T.XP_TO_NEXT[run.level - 1] ?? 0
export const maxLevel = () => T.XP_TO_NEXT.length + 1

// ---------------- HUD feedback ----------------

/** The big attack warning line (set by attacks, counted down by fight.ts). */
export const warning = { text: '', sub: '', t: 0, countdown: true, color: 'red' as 'red' | 'orange' | 'cyan' | 'gold' }
export function setWarning(text: string, sub: string, seconds: number, color: typeof warning.color = 'red', countdown = true) {
  warning.text = text
  warning.sub = sub
  warning.t = seconds
  warning.color = color
  warning.countdown = countdown
}

export const screen = {
  flash: 0,
  flashColor: Color4.create(1, 0.1, 0.05, 0.45),
  banner: '',
  bannerSub: '',
  bannerT: 0,
  bannerColor: Color4.White(),
  fade: 0,
  status: '',
  statusT: 0
}

export function flash(color: Color4) {
  screen.flash = T.HURT_FLASH_SECONDS
  screen.flashColor = color
}

export function banner(title: string, sub: string, color: Color4, seconds = T.PHASE_BANNER_SECONDS) {
  screen.banner = title
  screen.bannerSub = sub
  screen.bannerColor = color
  screen.bannerT = seconds
}

export function say(msg: string, seconds = 2.5) {
  screen.status = msg
  screen.statusT = seconds
}
