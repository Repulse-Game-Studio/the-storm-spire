// Fight flow: lobby → fight (4 phases by the Sentinel's HP, each on the next tier up, an Overload before each
// phase change) → 0:00 (an unblockable Skyfall) → dead | won. Owns the attack scheduler, damage to the Sentinel,
// the 5:00 clock, the time freeze for the talent picker, wash-backs, run stats, grades, restart and every debug hook.
// Every per-frame update of the fight runs from here (the storm, climb, sentinel and adds modules add no systems).
import { engine, InputModifier } from '@dcl/sdk/ecs'
import { Color4 } from '@dcl/sdk/math'
import { movePlayerTo, triggerEmote } from '~system/RestrictedActions'
import { aliveShards, clearShardlings, resetAdds, updateAdds } from './adds'
import { advanceTo, armWashGrace, climb, climbHooks, nearestEntry, readyForAttacks, resetClimb, setTierImmediate, updateClimb } from './climb'
import { resetCompanion, updateCompanion } from './companion'
import { resetGuide, updateGuide } from './guide'
import { floatText, glassBurst, NUM, resetFx } from './fx'
import { deathFx, overloadFx, resetVfx } from './vfx'
import { CENTER, SPAWN, TERRACE_START, TIER_NAMES, TIER_Y } from '@shared/spire/layout'
import { clearRunes, onGateEnter, resetLevel, spawnRunes, updateFeetCalibration, updateRunes } from './level'
import { after, clearTimers, playerChest, playerFeet, shuffle, v3, V3 } from './lib'
import { applyLocomotion, closePicker, computeMaxHp, dmgMul, grantXp, parryMul, prismMul, resetProgression, updatePicker } from './progression'
import { fallDamage, heal, playerHooks, resetPlayer, updatePlayer } from './player'
import { resetPotions, updatePotions } from './potions'
import {
  eyePos,
  resetSentinel,
  sentinelHitFx,
  setOverload,
  setSentinelStage,
  shatterSentinel,
  updateSentinel
} from './sentinel'
import {
  banner,
  bossFrac,
  flash,
  freshCooldowns,
  freshStats,
  freshTalents,
  phaseDef,
  run,
  say,
  screen,
  seenWarnings,
  warnFor,
  warning
} from './state'
import { sfx, stopAllSfx } from './sfx'
import { attackBusy, attackNames, beginCast, debugCast, debugClap, debugGust, finalSkyfall, resetStorm, stormHooks, updateStorm } from './storm'
import { openingBag } from '@shared/spire/stormrules'
import { ClapPattern, GRADES, StormAttack, T } from '@shared/spire/tuning'

const PHASES = T.STORM_PHASES

let clock = 0
let nextIn = 0 // seconds until the next attack may start
let grace = 0 // counts down only once you've reached the fight tier (readyForAttacks)
let bag: StormAttack[][] = []
let nextStage = -1 // phase that begins when the current Overload ends
let lastTick = 0
let lastMove: StormAttack[] = []

export const fightDebug = {
  nextIn: () => nextIn,
  attack: () => attackNames(),
  shards: () => aliveShards().length,
  lastMove: () => lastMove.join('+') || '-',
  grace: () => grace,
  ready: () => readyForAttacks()
}

// ---------------- Flow ----------------

export function startFight() {
  if (run.flow !== 'lobby') return
  // Started from the debug panel below the Terrace: step onto it first.
  if (playerFeet().y < TIER_Y[0] - 0.5) teleport(TERRACE_START)
  armWashGrace() // the teleport is async: you're still on the ground (below WASH_Y) for a few frames
  run.flow = 'fight'
  run.timeLeft = T.FIGHT_SECONDS
  run.stats = freshStats()
  run.runs++
  screen.titleT = 0 // the arrival card goes as the fight starts
  nextIn = T.FIRST_ATTACK_DELAY
  bag = []
  sfx('phase')
  setStage(0)
}

function teleport(p: { x: number; y: number; z: number }) {
  void movePlayerTo({ newRelativePosition: v3(p.x, p.y + 0.5, p.z), cameraTarget: v3(CENTER.x, p.y + 4, CENTER.z) })
}

export function restart() {
  clearTimers()
  stopAllSfx()
  resetStorm()
  resetAdds()
  resetPotions()
  resetFx()
  resetVfx()
  resetPlayer()
  resetCompanion()
  resetSentinel()
  resetLevel()
  resetGuide()
  closePicker()
  resetProgression()
  InputModifier.deleteFrom(engine.PlayerEntity)
  Object.assign(run, {
    flow: 'lobby',
    stage: 0,
    timeLeft: T.FIGHT_SECONDS,
    frozen: false,
    deathReason: '',
    endDelay: 0,
    bossHp: T.BOSS_HP,
    bossMinHp: 0,
    overload: 0,
    stagger: 0,
    hp: T.PLAYER_HP,
    maxHp: T.PLAYER_HP,
    level: 1,
    xp: 0,
    cooldowns: freshCooldowns(),
    talents: freshTalents(),
    talentOrder: [],
    secondWindUsed: false,
    iframes: 0,
    wardLeft: 0,
    lanceCharge: -1,
    onCharged: false,
    stats: freshStats()
  })
  resetClimb() // after the run reset: it re-applies locomotion with the fresh talents
  run.maxHp = computeMaxHp()
  run.hp = run.maxHp
  applyLocomotion()
  nextStage = -1
  grace = 0
  warning.t = 0
  screen.bannerT = 0
  screen.fade = 1 // alpha: it fades out over FADE_SECONDS
  screen.titleT = T.TITLE_CARD_SECONDS // the arrival card again
  screen.toastT = 0
  screen.newT = 0
  seenWarnings.clear() // FIRST TIME lines again
  lastTick = 0
  teleport(SPAWN) // the arrival card and the objective line tell you what to do
}

/** Restart and immediately start again on the Terrace (end screen "Retry"). */
export function retry() {
  restart()
  after(0.6, () => {
    teleport(TERRACE_START)
    startFight()
  })
}

function endRun() {
  run.endDelay = T.END_SCREEN_DELAY
  resetStorm()
  closePicker()
  clearRunes()
  clearShardlings() // no Shardling stays frozen behind the end screen
  run.overload = 0
}

function die(reason: string) {
  if (run.flow === 'dead' || run.flow === 'won') return
  run.flow = 'dead'
  run.deathReason = reason
  endRun()
  sfx('lose')
  flash(Color4.create(0.6, 0, 0, 0.6))
  InputModifier.createOrReplace(engine.PlayerEntity, { mode: InputModifier.Mode.Standard({ disableAll: true }) })
  recordGrade(false)
}

function win() {
  run.flow = 'won'
  run.bossHp = 0
  endRun() // resetStorm: no telegraph, force or eye hold survives the win
  run.bestWinLeft = Math.max(run.bestWinLeft, run.timeLeft)
  sfx('win')
  const h = eyePos()
  shatterSentinel()
  sfx('shatter')
  deathFx(h, TIER_Y[climb.fightTier])
  banner('THE SENTINEL SHATTERS', 'The storm breaks apart over the peak.', Color4.create(0.6, 0.95, 1, 1), 3)
  void triggerEmote({ predefinedEmote: 'fistpump' }).catch(() => undefined)
  recordGrade(true)
}

// ---------------- Phases ----------------

function setStage(i: number) {
  run.stage = i
  run.stats.phaseReached = Math.max(run.stats.phaseReached, i)
  const P = PHASES[i]
  banner(`PHASE ${i + 1} · ${P.name.toUpperCase()}`, P.blurb, i >= 2 ? Color4.create(0.75, 0.5, 1, 1) : Color4.create(0.5, 0.85, 1, 1))
  setSentinelStage(i)
  // Phase 1 always opens with the same lesson order (T.OPENING_MOVES), the rest shuffled.
  bag = i === 0 ? openingBag(P.bag, T.OPENING_MOVES, Math.random) : []
  if (i > 0) {
    grace = T.PHASE_GRACE // starts counting once you arrive (updateScheduler)
    sfx('phase')
    glassBurst(eyePos(), 12, 5)
    if (!readyForAttacks()) say(`The storm climbs: ride the updrafts to the ${TIER_NAMES[P.tier]}`, T.ARRIVE_LIMIT)
  }
}

/** HP threshold (absolute) where phase `i` begins. */
const threshold = (i: number) => (PHASES[i] ? PHASES[i].hpFrom * T.BOSS_HP : 0)

/**
 * Lowest HP a hit may leave it at: no hit can skip a phase. Outside an Overload it can drop past the next
 * threshold (that starts the Overload) but not the one after.
 */
function floorHp() {
  if (run.overload > 0) return run.bossMinHp
  return PHASES[run.stage + 1] ? Math.max(1, threshold(run.stage + 2) + 1) : 0
}

function startOverload(toStage: number) {
  nextStage = toStage
  run.overload = T.OVERLOAD_SECONDS
  run.bossMinHp = Math.max(1, threshold(toStage + 1) + 1) // no skipping the next phase during this break
  resetStorm() // also clears the HUD warning
  clearShardlings() // they don't follow you up: no stale adds on the old tier taking pool slots or aim assist
  setOverload(true)
  sfx('overload')
  overloadFx(eyePos(), TIER_Y[climb.fightTier])
  spawnRunes(climb.fightTier, T.OVERLOAD_RUNES, T.OVERLOAD_SECONDS)
  banner('THE SENTINEL OVERLOADS!', `Stomp the glowing runes: jump and land on them. It takes x${T.OVERLOAD_DAMAGE_MUL} damage.`, Color4.create(0.6, 0.95, 1, 1), 3)
  warnFor('overload', 'OVERLOAD', 'Free hits! Stomp the glowing runes', T.OVERLOAD_SECONDS, 'gold')
  grantXp(T.OVERLOAD_XP, playerChest())
}

function endOverload() {
  run.overload = 0
  run.bossMinHp = 0
  setOverload(false)
  if (nextStage >= 0) {
    const next = nextStage
    advanceTo(PHASES[next].tier) // vents on, the eye rises, the tier left behind starts to crackle
    setStage(next)
  }
  nextStage = -1
}

// ---------------- Damage to the Sentinel ----------------

export type DamageKind = 'wisp' | 'lance' | 'parry' | 'stomp' | 'sunflare' | 'debug'

export function damageBoss(amount: number, kind: DamageKind, at: V3, crit = false, weak = false) {
  if (run.flow !== 'fight') return
  let dmg = amount
  if (run.overload > 0) dmg *= T.OVERLOAD_DAMAGE_MUL
  dmg = Math.max(1, Math.round(dmg))
  const before = run.bossHp
  run.bossHp = Math.max(floorHp(), run.bossHp - dmg)
  const dealt = before - run.bossHp
  run.stats.damageDealt += dealt
  grantXp(dealt * T.XP_PER_DAMAGE)

  const sentBack = kind === 'parry'
  const big = crit || sentBack || kind === 'stomp' || kind === 'lance' || kind === 'sunflare'
  sentinelHitFx(big)
  const color = sentBack ? NUM.parry : weak ? NUM.weak : crit ? NUM.crit : NUM.normal
  const text = weak ? `${dmg} WEAK SPOT` : crit ? `${dmg}!` : `${dmg}`
  floatText(v3(at.x, at.y + 0.5, at.z), text, color, big ? 5.5 : 4)
  sfx(crit || big ? 'crit' : 'hit')
  if (kind === 'parry') {
    run.stagger = Math.max(run.stagger, T.PARRY_STAGGER)
    nextIn = Math.max(nextIn, T.PARRY_STAGGER) // Tallow's parry stagger
  }

  if (run.bossHp <= 0) return win()
  // Phase break when its HP crosses the next phase's threshold.
  const next = run.stage + 1
  if (run.overload <= 0 && PHASES[next] && bossFrac() <= PHASES[next].hpFrom) startOverload(next)
}

/** A parried orb reaching the eye: Prismheart adds damage and heals. */
function sendBack(base: number, at: V3) {
  if (run.flow !== 'fight') return
  damageBoss(base * dmgMul() * prismMul(), 'parry', at, false, false)
  if (run.talents.prismheart > 0) heal(T.PRISMHEART_HEAL * run.talents.prismheart, true)
}

// ---------------- Attack scheduler ----------------

function updateScheduler(dt: number) {
  if (run.stagger > 0) run.stagger -= dt
  // Nothing starts until you reach the fight tier (or the arrival limit runs out); grace starts on arrival.
  if (!readyForAttacks()) return
  if (grace > 0) grace -= dt
  if (run.overload > 0 || attackBusy() || run.bossIdle) return
  nextIn -= dt
  if (nextIn > 0 || grace > 0) return
  if (!bag.length) bag = shuffle(phaseDef().bag)
  const move = bag.shift()!
  lastMove = move
  beginCast(move) // the cast bar fills, then the move fires; the gap counts once it has fully resolved
  nextIn = phaseDef().gap
}

// ---------------- 0:00: the storm breaks ----------------

function stormBreaks() {
  run.timeLeft = 0
  // die() resets the storm first, so the final strike's visuals (drawn after) survive.
  die('The storm broke.')
  finalSkyfall()
}

// ---------------- Wash-back (fell off the mountain) ----------------

function washBack() {
  if (run.flow !== 'fight') return
  screen.fade = 1
  const p = nearestEntry(climb.fightTier, playerFeet())
  teleport(p)
  fallDamage(T.WASH_DAMAGE, 'The storm threw you off the mountain.') // flat: not a hit, no knockback, no ward
  run.stats.washBacks++
  say(`Washed back to the ${TIER_NAMES[climb.fightTier]} (−${T.WASH_DAMAGE} HP)`, 2)
}

// ---------------- Grades ----------------

/** Score out of 100 → letter. */
export function runScore(won: boolean) {
  const s = run.stats
  const dealtFrac = Math.min(1, s.damageDealt / T.BOSS_HP)
  const base = won ? 55 + 20 * (run.timeLeft / T.FIGHT_SECONDS) : 40 * dealtFrac
  const defence = 15 * Math.max(0, 1 - s.hitsTaken / 15)
  // Skill: you don't aim the wisp, so it's parries and stomps, plus Beacon Lance hits at half weight and clean
  // dodges at a quarter; 10 of those = the full 10 points.
  const skill = 10 * Math.min(1, (s.parries + s.stomps + s.lanceHits * 0.5 + s.dodges * 0.25) / 10)
  return Math.round(Math.min(100, base + defence + skill))
}
export const gradeFor = (score: number) => (GRADES.find(([, min]) => score >= min) ?? GRADES[GRADES.length - 1])[0]

const ORDER = ['S', 'A', 'B', 'C', 'D']
function recordGrade(won: boolean) {
  const g = gradeFor(runScore(won))
  if (!run.bestGrade || ORDER.indexOf(g) < ORDER.indexOf(run.bestGrade)) run.bestGrade = g
}

// ---------------- Per frame ----------------

function update(dt: number) {
  clock += dt
  const fdt = run.frozen ? 0 : dt // fight time: stops while the talent picker is open
  if (screen.flash > 0) screen.flash = Math.max(0, screen.flash - dt)
  if (screen.bannerT > 0) screen.bannerT = Math.max(0, screen.bannerT - dt)
  if (screen.fade > 0) screen.fade = Math.max(0, screen.fade - dt / T.FADE_SECONDS)
  if (screen.statusT > 0) screen.statusT -= dt
  if (warning.t > 0) warning.t = Math.max(0, warning.t - fdt)
  if (run.endDelay > 0) run.endDelay = Math.max(0, run.endDelay - dt)
  // Onboarding timers (real time; the toast waits while the picker covers the screen).
  if (screen.titleT > 0) {
    screen.titleT = Math.max(0, screen.titleT - dt)
    // Walking up the trail dismisses the arrival card early (it fades over its last 0.6 s).
    if (run.flow === 'lobby' && playerFeet().z > SPAWN.z + T.TITLE_DISMISS_Z) screen.titleT = Math.min(screen.titleT, 0.6)
  }
  if (screen.newT > 0) screen.newT = Math.max(0, screen.newT - dt)
  if (screen.toastT > 0 && run.picks.length === 0) screen.toastT = Math.max(0, screen.toastT - dt)

  updateFeetCalibration(dt) // first: every height check below uses the feet
  updatePicker(dt)
  updateSentinel(fdt, playerChest())
  updateClimb(fdt) // charges, arrival, wash-back (it checks the flow itself)
  updatePlayer(dt, fdt)
  updateCompanion(dt, fdt) // the wisps: follow on real time, fire on fight time
  updateGuide(dt) // world guidance: gate beam, updraft pillars, STOMP labels

  if (run.flow !== 'fight') return

  run.timeLeft -= fdt
  run.stats.elapsed += fdt
  if (run.timeLeft <= T.LAST_TICKS && run.timeLeft > 0 && Math.ceil(run.timeLeft) !== lastTick) {
    lastTick = Math.ceil(run.timeLeft)
    sfx('tick')
  }
  if (run.timeLeft <= 0) {
    stormBreaks()
    return
  }
  if (run.overload > 0) {
    run.overload -= fdt
    if (run.overload <= 0) endOverload()
  }
  updateScheduler(fdt)
  updateStorm(fdt, clock)
  updateRunes(fdt, clock)
  updateAdds(fdt, clock)
  updatePotions(fdt, clock)
}

export function setupFight() {
  playerHooks.damageBoss = (amount, kind, at, crit, weak) => damageBoss(amount, kind as DamageKind, at, crit, weak)
  playerHooks.die = (reason) => die(reason)
  playerHooks.canAct = () => run.flow === 'fight' && !run.frozen
  stormHooks.parry = (at) => sendBack(T.PARRY_DAMAGE * parryMul(), at)
  climbHooks.washBack = washBack
  onGateEnter(() => startFight())
  run.maxHp = computeMaxHp()
  run.hp = run.maxHp
  applyLocomotion()
  screen.titleT = T.TITLE_CARD_SECONDS // the arrival card on first load
  engine.addSystem(update)
}

// ---------------- Debug hooks ----------------

const ensureFight = () => {
  if (run.flow === 'lobby') startFight()
  return run.flow === 'fight'
}

export function skipTimer() {
  if (ensureFight()) run.timeLeft = Math.min(run.timeLeft, T.DEBUG_SKIP_TO)
}

/** Jump straight to phase i (sets its HP to that phase's start, no Overload) and onto its tier. */
export function debugStage(i: number) {
  if (!ensureFight() || i <= run.stage) {
    if (run.flow === 'fight' && i <= run.stage) say('Phases only go forward. Restart to go back.')
    return
  }
  if (run.overload > 0) {
    nextStage = -1 // don't advance twice
    endOverload()
  }
  run.bossHp = Math.min(run.bossHp, Math.floor(threshold(i)))
  resetStorm()
  clearShardlings()
  setTierImmediate(PHASES[i].tier) // lower tiers charged, vents on, eye there, you teleported there
  setStage(i)
}

export function debugBossHit() {
  if (ensureFight()) damageBoss(T.BOSS_HP * 0.1, 'debug', eyePos())
}

export function debugAttack(kind: StormAttack) {
  if (ensureFight()) debugCast(kind)
}

export function debugClapPattern(pattern: ClapPattern) {
  if (ensureFight()) debugClap(pattern)
}

export function debugGustNow() {
  if (ensureFight()) debugGust()
}

export function debugRunes() {
  if (ensureFight()) spawnRunes(climb.fightTier, 3, T.RUNE_SECONDS)
}

export function debugOverload() {
  if (!ensureFight() || run.overload > 0) return
  const next = run.stage + 1
  if (PHASES[next]) {
    run.bossHp = Math.min(run.bossHp, Math.floor(threshold(next)))
    startOverload(next)
  } else say('Already in the final phase.')
}

export function debugXp(n: number) {
  grantXp(n, playerChest())
}

export function debugLevel() {
  const need = (T.XP_TO_NEXT[run.level - 1] ?? 0) - run.xp
  if (need > 0) grantXp(need, playerChest())
  else say('Max level.')
}

export function debugKill() {
  if (ensureFight()) die('Debug kill.')
}

export function toggleGod() {
  run.god = !run.god
}
