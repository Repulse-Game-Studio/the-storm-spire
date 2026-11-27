// Shared run state: read by the HUD, written by fight.ts / player.ts / the storm modules / climb.ts / progression.ts.
import { Color4 } from '@dcl/sdk/math'
import { POP, PopKind, Trail, trailHit, trailStep, warnSub, WarnKind } from '@shared/spire/onboarding'
import { rollXpCurve } from '@shared/spire/balance'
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
    burnDamage: 0, // Sunfire burn dealt
    rodStrikes: 0, // lightning strikes grounded by Lightning Rod
    lances: 0,
    dashes: 0,
    sweepsJumped: 0,
    ringsJumped: 0,
    skyfallsDodged: 0, // Skyfalls come through without a strike hitting you
    dodges: 0, // moves come through without being hit (DODGE_XP each)
    washBacks: 0,
    phaseReached: 0,
    xp: 0
  }
}

export function freshCooldowns(): Record<AbilityId, number> {
  return { ward: 0, dash: 0, lance: 0 }
}

export function freshTalents(): Record<TalentId, number> {
  const r = {} as Record<TalentId, number>
  for (const id of Object.keys(T.TALENTS) as TalentId[]) r[id] = 0
  return r
}

/** A new run's XP curve: XP_TO_NEXT with each step jittered by up to ±XP_JITTER. */
export const freshXpCurve = () => rollXpCurve(T.XP_TO_NEXT, T.XP_JITTER, Math.random)

export const run = {
  flow: 'lobby' as Flow,
  stage: 0, // index into T.STORM_PHASES
  timeLeft: T.FIGHT_SECONDS,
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
  xpCurve: freshXpCurve(), // this run's XP_TO_NEXT (rolled again on every reset)
  cooldowns: freshCooldowns(),
  talents: freshTalents(),
  talentOrder: [] as TalentId[], // in the order picked (for the HUD and end screen)
  secondWindUsed: false,
  rodCharges: 0, // Lightning Rod: grounded strikes waiting to overcharge the next wisp bolts
  stormStacks: 0, // Stormbound: dodged moves held (hits take STORMBOUND_LOSS off)
  burnStacks: 0, // Sunfire: burn stacks on the eye …
  burnLeft: 0, // … seconds until they burn out
  iframes: 0,
  wardLeft: 0,
  lanceCharge: -1, // -1 = not charging, else seconds held
  onCharged: false, // standing on a charged tier (slowed; set by climb.ts)
  pendingPicks: 0,
  picks: [] as TalentId[], // the current offer (empty = tray closed). The fight is paused while it's open
  pickHighlight: 0, // the highlighted card (tap E or a click moves it; hold E or a second click takes it)
  pickHold: -1, // seconds E has been held on the tray (-1 = not held)

  // Debug
  god: false,
  noCooldowns: false,
  bossIdle: false, // debug: the scheduler starts no attacks (fire them by hand)
  calm: false, // debug: effects preview: no attacks, no gusts, no damage, the clock stands still
  wisp: true, // debug: the wisps fire (off = they only follow you; you deal no Sunspark damage)
  aimSource: T.AIM_FALLBACK as 'camera' | 'avatar',

  stats: freshStats(),
  bestScore: -1, // the best style score this session (-1: no run finished yet)
  bestWinLeft: -1,
  runs: 0
}

export const fighting = () => run.flow === 'fight'
export const phaseDef = () => T.STORM_PHASES[Math.max(0, Math.min(run.stage, T.STORM_PHASES.length - 1))]
export const bossFrac = () => run.bossHp / T.BOSS_HP

/** XP needed for the next level, or 0 at max level. */
export const xpToNext = () => run.xpCurve[run.level - 1] ?? 0
export const maxLevel = () => T.XP_TO_NEXT.length + 1

// ---------------- HUD feedback ----------------

/** The big attack warning line (set by the storm modules and climb.ts, counted down by fight.ts). */
export const warning = { text: '', sub: '', t: 0, countdown: true, color: 'red' as 'red' | 'orange' | 'cyan' | 'gold', icon: '' }
export function setWarning(text: string, sub: string, seconds: number, color: typeof warning.color = 'red', countdown = true) {
  warning.text = text
  warning.sub = sub
  warning.t = seconds
  warning.color = color
  warning.countdown = countdown
  warning.icon = ''
}

const WARN_ICON: Partial<Record<WarnKind, string>> = { gust: 'gust', overload: 'stomp', charging: 'charged' }

/** Warning kinds already shown this run (their first showing gets the longer FIRST TIME line). Cleared on restart. */
export const seenWarnings = new Set<string>()
/** An attack / event warning: the first time `kind` shows in a run its sub-line is onboarding.FIRST_TIME[kind]. */
export function warnFor(kind: WarnKind, text: string, shortSub: string, seconds: number, color: typeof warning.color = 'red', countdown = true) {
  const sub = warnSub(kind, shortSub, seenWarnings)
  seenWarnings.add(kind)
  setWarning(text, sub, seconds, color, countdown)
  warning.icon = WARN_ICON[kind] ?? ''
}

export const screen = {
  banner: '',
  bannerKicker: '', // the small line over the banner name ("PHASE 2")
  bannerSub: '',
  bannerPhase: false, // a phase change (the only banner with the white flash)
  bannerT: 0,
  bannerLen: 1,
  bannerColor: Color4.White(),
  fade: 0,
  status: '',
  statusT: 0,
  titleT: 0 // the arrival title card (lobby)
}

/** The edge vignette: a colour that fades out over `len` seconds (red hit, green heal, gold level-up). */
export function flash(color: Color4, seconds = T.VIGNETTE_SECONDS) {
  hud.vignette = color
  hud.vignetteT = seconds
  hud.vignetteLen = seconds
}

/** The phase-change treatment (bolt across the screen, the name pops in): `kicker` over `title`, `sub` under it. */
export function banner(title: string, sub: string, color: Color4, seconds = T.PHASE_BANNER_SECONDS, kicker = '', phase = false) {
  screen.banner = title
  screen.bannerKicker = kicker
  screen.bannerPhase = phase
  screen.bannerSub = sub
  screen.bannerColor = color
  screen.bannerT = seconds
  screen.bannerLen = seconds
}

export function say(msg: string, seconds = 2.5) {
  screen.status = msg
  screen.statusT = seconds
}

// ---------------- HUD feed (written by the fight, read and counted down by hud/) ----------------

export type PopTone = 'gold' | 'vital' | 'steel'
const POP_TONE: Record<PopKind, PopTone> = { dodged: 'vital', jumped: 'vital', parry: 'gold', stomp: 'gold', sheltered: 'steel' }

export function freshHud() {
  return {
    pop: { text: '', tone: 'gold' as PopTone, t: 0 },
    bossTrail: { hp: 0, hold: 0, idle: 99 } as Trail, // the red "just lost" end of the boss bar (HP); tickHud moves it
    hpTrail: { hp: 0, hold: 0, idle: 99 } as Trail, // the same on the player's HP bar
    healFlash: { from: 0, t: 0 }, // player HP before a heal: the gained part shows white for t seconds
    vignette: Color4.create(1, 0.1, 0.05, 1),
    vignetteT: 0,
    vignetteLen: 1,
    weakPop: 0, // the WEAK SPOT chip flashes white on every weak-spot hit
    levelPop: 0,
    slotFlash: {} as Partial<Record<AbilityId, number>>, // a key press flashes its slot (even on cooldown)
    trayT: 0 // seconds since the level-up cards opened (they rise in)
  }
}
export const hud = freshHud()
export function resetHud() {
  Object.assign(hud, freshHud())
}

/** The skill pop over the avatar (replaces the old one). */
export function popSkill(kind: PopKind) {
  hud.pop = { text: POP[kind], tone: POP_TONE[kind], t: T.POP_SECONDS }
}

/** A hit on the Sentinel: the chip on its HP bar and the WEAK SPOT pop. */
export function bossHitFeed(before: number, weak: boolean) {
  trailHit(hud.bossTrail, before, T.HUD.trail)
  if (weak) hud.weakPop = 0.12
}

/** The player lost `dmg` HP (call before it's taken off): the red "just lost" part on the HP bar. */
export function hurtFeed(hpBefore: number, dmg: number) {
  if (dmg <= 0) return
  trailHit(hud.hpTrail, hpBefore, T.HUD.trail)
  hud.healFlash.t = 0
}

/** The player gained HP (call after it's added): the gained part shows white for a moment. */
export function healFeed(hpBefore: number) {
  hud.healFlash = { from: hpBefore, t: 0.3 }
}

/** Count every HUD timer down (real time). */
export function tickHud(dt: number) {
  const dec = (v: number) => Math.max(0, v - dt)
  hud.pop.t = dec(hud.pop.t)
  hud.healFlash.t = dec(hud.healFlash.t)
  trailStep(hud.bossTrail, run.bossHp, T.BOSS_HP, dt, T.HUD.trail)
  trailStep(hud.hpTrail, run.hp, run.maxHp, dt, T.HUD.trail)
  hud.vignetteT = dec(hud.vignetteT)
  hud.weakPop = dec(hud.weakPop)
  hud.levelPop = dec(hud.levelPop)
  for (const k of Object.keys(hud.slotFlash) as AbilityId[]) hud.slotFlash[k] = dec(hud.slotFlash[k] ?? 0)
  hud.trayT = run.picks.length ? hud.trayT + dt : 0
}
