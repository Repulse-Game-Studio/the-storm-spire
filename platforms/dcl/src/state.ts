// Shared run state: read by the HUD, written by fight.ts / player.ts / the storm modules / climb.ts / progression.ts.
import { Color4 } from '@dcl/sdk/math'
import { warnSub, WarnKind } from '@shared/spire/onboarding'
import { AbilityId, T, TalentId } from '@shared/spire/tuning'

export type Flow = 'lobby' | 'fight' | 'dead' | 'won'

export function freshStats() {
  return {
    elapsed: 0,
    damageDealt: 0,
    wispShots: 0, // Sunspark bolts the wisps fired
    wispHits: 0, // … that hit something
    lanceHits: 0, // Beacon Lances that reached the eye
    crits: 0,
    weakSpots: 0,
    parries: 0,
    stomps: 0,
    shardlings: 0,
    hitsTaken: 0,
    damageTaken: 0,
    potions: 0, // potions drunk (one lies on each tier)
    lances: 0,
    dashes: 0,
    sunflares: 0,
    sweepsJumped: 0,
    ringsJumped: 0,
    skyfallsDodged: 0, // Skyfalls come through without a strike hitting you
    dodges: 0, // moves come through without being hit (DODGE_XP each)
    washBacks: 0,
    phaseReached: 0,
    xp: 0
  }
}
export type Stats = ReturnType<typeof freshStats>

export function freshCooldowns(): Record<AbilityId, number> {
  return { ward: 0, lance: 0, dash: 0, sunflare: 0 }
}

export function freshTalents(): Record<TalentId, number> {
  return {
    wisphaste: 0,
    wispedge: 0,
    splitspark: 0,
    keen: 0,
    piercing: 0,
    twinwisp: 0,
    siphon: 0,
    quickwick: 0,
    tallowskin: 0,
    perfectward: 0,
    prismheart: 0,
    featherflame: 0,
    secondwind: 0,
    thunderstep: 0
  }
}

export const run = {
  flow: 'lobby' as Flow,
  stage: 0, // index into T.STORM_PHASES
  timeLeft: T.FIGHT_SECONDS,
  frozen: false, // talent picker open: fight time stops
  deathReason: '',
  endDelay: 0,

  // The Sentinel
  bossHp: T.BOSS_HP,
  bossMinHp: 0, // HP can't drop below this (no skipping a phase during an Overload)
  overload: 0, // seconds of phase-break Overload left
  attack: '', // current attack names for the readout
  stagger: 0,

  // The player
  hp: T.PLAYER_HP,
  maxHp: T.PLAYER_HP,
  level: 1,
  xp: 0,
  cooldowns: freshCooldowns(),
  talents: freshTalents(),
  talentOrder: [] as TalentId[], // in the order picked (for the HUD and end screen)
  secondWindUsed: false,
  iframes: 0,
  wardLeft: 0,
  lanceCharge: -1, // -1 = not charging, else seconds held
  onCharged: false, // standing on a charged tier (slowed; set by climb.ts)
  pendingPicks: 0,
  picks: [] as TalentId[], // the current offer (empty = picker closed)
  pickLeft: 0,

  // Debug
  god: false,
  noCooldowns: false,
  bossIdle: false, // debug: the scheduler starts no attacks (fire them by hand)
  wisp: true, // debug: the wisps fire (off = they only follow you; you deal no Sunspark damage)
  aimSource: T.AIM_FALLBACK as 'camera' | 'avatar',

  stats: freshStats(),
  bestGrade: '',
  bestWinLeft: -1,
  runs: 0
}

export const fighting = () => run.flow === 'fight'
export const phaseDef = () => T.STORM_PHASES[Math.max(0, Math.min(run.stage, T.STORM_PHASES.length - 1))]
export const bossFrac = () => run.bossHp / T.BOSS_HP

/** XP needed for the next level, or 0 at max level. */
export const xpToNext = () => T.XP_TO_NEXT[run.level - 1] ?? 0
export const maxLevel = () => T.XP_TO_NEXT.length + 1

// ---------------- HUD feedback ----------------

/** The big attack warning line (set by the storm modules and climb.ts, counted down by fight.ts). */
export const warning = { text: '', sub: '', t: 0, countdown: true, color: 'red' as 'red' | 'orange' | 'cyan' | 'gold' }
export function setWarning(text: string, sub: string, seconds: number, color: typeof warning.color = 'red', countdown = true) {
  warning.text = text
  warning.sub = sub
  warning.t = seconds
  warning.color = color
  warning.countdown = countdown
}

/** Warning kinds already shown this run (their first showing gets the longer FIRST TIME line). Cleared on restart. */
export const seenWarnings = new Set<string>()
/** An attack / event warning: the first time `kind` shows in a run its sub-line is onboarding.FIRST_TIME[kind]. */
export function warnFor(kind: WarnKind, text: string, shortSub: string, seconds: number, color: typeof warning.color = 'red', countdown = true) {
  const sub = warnSub(kind, shortSub, seenWarnings)
  seenWarnings.add(kind)
  setWarning(text, sub, seconds, color, countdown)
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
  statusT: 0,
  titleT: 0, // the arrival title card (lobby)
  toast: '', // one-line unlock toast above the player panel
  toastT: 0,
  newAbility: '' as AbilityId | '', // its slot pulses NEW
  newT: 0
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
