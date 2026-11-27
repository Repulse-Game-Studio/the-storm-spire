// Fight flow: lobby → fight (4 phases by the Sentinel's HP, each on the next tier up, an Overload before each
// phase change) → 0:00 (an unblockable Skyfall) → dead | won. Owns the attack scheduler, damage to the Sentinel,
// the 5:00 clock, the pause while the talent tray is open, wash-backs, run stats, grades, restart and every debug hook.
// Every per-frame update of the fight runs from here (the storm, climb, sentinel and adds modules add no systems).
import { Animator, engine, Entity, InputModifier } from '@dcl/sdk/ecs'
import { Color4 } from '@dcl/sdk/math'
import { movePlayerTo, triggerEmote } from '~system/RestrictedActions'
import { aliveShards, clearShardlings, resetAdds, updateAdds } from './adds'
import { Clip, cinema, cinemaActive, playCinematic, stopCinematic, videoUnsupported } from './cinema'
import { resetGusts } from './gusts'
import { advanceTo, armWashGrace, climb, climbHooks, nearestEntry, readyForAttacks, resetClimb, setTierImmediate, updateClimb } from './climb'
import { resetCompanion, updateCompanion } from './companion'
import { resetGuide, updateGuide } from './guide'
import { glassBurst, resetFx } from './fx'
import { deathFx, overloadFx, resetVfx } from './vfx'
import { CENTER, SPAWN, TERRACE_START, TIER_NAMES, TIER_Y } from '@shared/spire/layout'
import { clearRunes, onGateEnter, padUnderPlayer, resetLevel, spawnRunes, updateFeetCalibration, updateRunes } from './level'
import { after, clearTimers, playerChest, playerFeet, shuffle, v3, V3 } from './lib'
import { applyLocomotion, closePicker, computeMaxHp, dmgMul, grantXp, parryMul, prismMul, resetProgression } from './progression'
import { fallDamage, heal, playerHooks, resetPlayer, updatePlayer } from './player'
import { resetPotions, updatePotions } from './potions'
import { resetPractice } from './practice'
import { setSkyTier } from './looks'
import {
  eyePos,
  resetSentinel,
  sentinelHitFx,
  setOverload,
  setSentinelShown,
  setSentinelStage,
  shatterSentinel,
  updateSentinel
} from './sentinel'
import {
  banner,
  bossFrac,
  bossHitFeed,
  flash,
  freshCooldowns,
  freshStats,
  freshTalents,
  freshXpCurve,
  phaseDef,
  resetHud,
  run,
  say,
  screen,
  seenWarnings,
  tickHud,
  warnFor,
  warning,
  xpToNext
} from './state'
import { sfx, stopAllSfx } from './sfx'
import { attackBusy, attackNames, beginCast, clapOut, debugCast, debugClap, debugGust, finalSkyfall, resetStorm, stormHooks, updateStorm } from './storm'
import { openingBag } from '@shared/spire/stormrules'
import { BANNERS, OVERLOAD_IMMUNE } from '@shared/spire/onboarding'
import { rankIndex, scoreRows, scoreTotal } from '@shared/spire/score'
import { ClapPattern, StormAttack, T } from '@shared/spire/tuning'

const PHASES = T.STORM_PHASES

let clock = 0
let nextIn = 0 // seconds until the next attack may start
let grace = 0 // counts down only once you've reached the fight tier (readyForAttacks)
let bag: StormAttack[][] = []
let nextStage = -1 // phase that begins when the current Overload ends
let lastTick = 0
let lastMove: StormAttack[] = []
let introSeen = false // the intro video plays the first time you step through the gate this session
let lobbyT = 0 // seconds in the lobby since the last (re)start: the teleport back to the camp is async
const LOBBY_SETTLE = 1.5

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

/** Stepping through the gate (or onto the arena any other way): the intro video the first time this session, then the fight. */
function enterGate() {
  if (run.flow !== 'lobby' || cinemaActive()) return
  if (introSeen) return startFight()
  introSeen = true
  playCinematic('intro', startFight)
}

function teleport(p: { x: number; y: number; z: number }) {
  void movePlayerTo({ newRelativePosition: v3(p.x, p.y + 0.5, p.z), cameraTarget: v3(CENTER.x, p.y + 4, CENTER.z) })
}

export function restart() {
  stopCinematic()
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
  setSkyTier(0) // back to the afternoon
  resetPractice()
  resetGuide()
  closePicker()
  resetProgression()
  InputModifier.deleteFrom(engine.PlayerEntity)
  Object.assign(run, {
    flow: 'lobby',
    stage: 0,
    timeLeft: T.FIGHT_SECONDS,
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
    xpCurve: freshXpCurve(),
    cooldowns: freshCooldowns(),
    talents: freshTalents(),
    talentOrder: [],
    secondWindUsed: false,
    rodCharges: 0,
    stormStacks: 0,
    burnStacks: 0,
    burnLeft: 0,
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
  resetHud()
  seenWarnings.clear() // FIRST TIME lines again
  lastTick = 0
  lobbyT = 0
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

/** The Titan falls: the kill in game (white flash, death clip), then the outro video, then the win banner and end screen. */
function win() {
  run.flow = 'won'
  run.bossHp = 0
  endRun() // resetStorm: no telegraph, force or eye hold survives the win
  run.endDelay = Infinity // the end screen waits for the outro (celebrate sets the usual delay)
  run.bestWinLeft = Math.max(run.bestWinLeft, run.timeLeft)
  const h = eyePos()
  shatterSentinel()
  sfx('shatter')
  deathFx(h, TIER_Y[climb.fightTier])
  recordGrade(true)
  after(T.CINEMA.outroDelay, () => playCinematic('outro', celebrate))
}

/** Back from the outro: the fanfare, the win banner, a fist pump, then the end screen. */
function celebrate() {
  if (run.flow !== 'won') return
  run.endDelay = T.END_SCREEN_DELAY
  sfx('win')
  banner(BANNERS.win, BANNERS.winSub, Color4.create(0.6, 0.95, 1, 1), 3, BANNERS.winKicker)
  void triggerEmote({ predefinedEmote: 'fistpump' }).catch(() => undefined)
}

// ---------------- Phases ----------------

function setStage(i: number) {
  run.stage = i
  run.stats.phaseReached = Math.max(run.stats.phaseReached, i)
  const P = PHASES[i]
  banner(P.name.toUpperCase(), BANNERS.phaseSub[i] ?? '', Color4.create(0.75, 0.5, 1, 1), T.PHASE_BANNER_SECONDS, BANNERS.phase(i + 1), true)
  setSentinelStage(i)
  setSkyTier(P.tier) // the day turns toward night as the fight climbs (looks.ts skyAt)
  // Each phase opens with its new moves in a fixed order (T.OPENING_MOVES), the rest shuffled.
  bag = openingBag(P.bag, T.OPENING_MOVES[i] ?? [], Math.random)
  if (i > 0) {
    grace = T.PHASE_GRACE // starts counting once you arrive (updateScheduler)
    sfx('phase')
    glassBurst(eyePos(), 12, 5)
    if (!readyForAttacks()) say(BANNERS.climb(TIER_NAMES[P.tier]), T.ARRIVE_LIMIT)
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
  immuneSaid = false
  run.bossMinHp = Math.max(1, threshold(toStage + 1) + 1) // no skipping the next phase during this break
  resetStorm() // also clears the HUD warning
  clearShardlings() // they don't follow you up: no stale adds on the old tier taking pool slots or aim assist
  setOverload(true)
  sfx('overload')
  overloadFx(eyePos(), TIER_Y[climb.fightTier])
  spawnRunes(climb.fightTier, T.OVERLOAD_RUNES, T.OVERLOAD_SECONDS)
  banner(BANNERS.overload, BANNERS.overloadSub(T.OVERLOAD_DAMAGE_MUL), Color4.create(0.6, 0.95, 1, 1), 3)
  warnFor('overload', 'OVERLOAD', 'Stomp the runes', T.OVERLOAD_SECONDS, 'gold')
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

/** burn = Sunfire ticks, prism = Prism shards into the eye, chain = Chain Spark arcs into the eye. */
export type DamageKind = 'wisp' | 'lance' | 'burn' | 'prism' | 'chain' | 'parry' | 'stomp' | 'debug'
/** Small follow-on hits: the HP bar chip only (no flash, no sound: they come with a wisp hit, or every tick). */
const QUIET: DamageKind[] = ['burn', 'prism', 'chain']

/** Shown once per Overload when a hit that isn't a stomp lands (the boss is immune to it). */
let immuneSaid = false

/** Returns false when the hit didn't land (no fight, or the boss is immune), so callers don't score it. */
export function damageBoss(amount: number, kind: DamageKind, at: V3, crit = false, weak = false): boolean {
  if (run.flow !== 'fight') return false
  // Between phases (the Overload) only stomps hurt it, at OVERLOAD_DAMAGE_MUL. The debug button still works.
  if (run.overload > 0 && kind !== 'stomp' && kind !== 'debug') {
    if (!immuneSaid && !QUIET.includes(kind)) {
      immuneSaid = true
      say(OVERLOAD_IMMUNE, 2)
    }
    return false
  }
  let dmg = amount
  if (run.overload > 0) dmg *= T.OVERLOAD_DAMAGE_MUL
  dmg = Math.max(1, Math.round(dmg))
  const before = run.bossHp
  run.bossHp = Math.max(floorHp(), run.bossHp - dmg)
  const dealt = before - run.bossHp
  run.stats.damageDealt += dealt
  if (kind === 'burn') run.stats.burnDamage += dealt
  grantXp(dealt * T.XP_PER_DAMAGE)

  const sentBack = kind === 'parry'
  const big = crit || sentBack || kind === 'stomp' || kind === 'lance'
  if (QUIET.includes(kind)) bossHitFeed(before, false)
  else {
    sentinelHitFx(big)
    bossHitFeed(before, weak) // the HP bar chip and the WEAK SPOT pop
    if (big) sfx('crit') // crits, parries sent back and stomps; ordinary wisp hits on the boss are silent (too frequent)
  }
  if (kind === 'parry') {
    run.stagger = Math.max(run.stagger, T.PARRY_STAGGER)
    nextIn = Math.max(nextIn, T.PARRY_STAGGER)
  }

  if (run.bossHp <= 0) {
    win()
    return true
  }
  // Phase break when its HP crosses the next phase's threshold.
  const next = run.stage + 1
  if (run.overload <= 0 && PHASES[next] && bossFrac() <= PHASES[next].hpFrom) startOverload(next)
  return true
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
  if (run.overload > 0 || attackBusy() || run.bossIdle || run.calm) return
  nextIn -= dt
  if (nextIn > 0 || grace > 0) return
  if (!bag.length) bag = shuffle(phaseDef().bag)
  let move = bag.shift()!
  // The last clap's rings are still out: that move waits at the back of the bag (beginCast drops a clap it can't start).
  if (move.includes('clap') && clapOut() && bag.length) {
    bag.push(move)
    move = bag.shift()!
  }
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

// ---------------- Style score ----------------

/** The finished run's style score rows and total (shared/src/spire/score.ts). */
export function runStyle(won: boolean) {
  const rows = scoreRows(run.stats, won, run.timeLeft)
  const total = scoreTotal(rows)
  return { rows, total, rank: rankIndex(total) }
}

function recordGrade(won: boolean) {
  run.bestScore = Math.max(run.bestScore, runStyle(won).total)
}

// ---------------- Pause (the talent tray) ----------------

let paused = false
const heldSpeeds = new Map<Entity, Map<string, number>>() // every Animator's clip speeds, kept while paused

/**
 * The talent tray pauses the fight: fight time stops (fdt = 0), the avatar can't move, and every model's clips hold
 * still. The camera still turns, and the mouse can be freed to click the cards.
 */
function setPaused(on: boolean) {
  if (on === paused) return
  paused = on
  if (on) {
    InputModifier.createOrReplace(engine.PlayerEntity, { mode: InputModifier.Mode.Standard({ disableAll: true }) })
    for (const [e] of engine.getEntitiesWith(Animator)) {
      const speeds = new Map<string, number>()
      for (const st of Animator.getMutable(e).states) {
        speeds.set(st.clip, st.speed ?? 1)
        st.speed = 0
      }
      heldSpeeds.set(e, speeds)
    }
    return
  }
  // Only lift the movement lock if the run is still on (death and the end screen keep theirs).
  if (run.flow === 'fight') InputModifier.deleteFrom(engine.PlayerEntity)
  for (const [e, speeds] of heldSpeeds) {
    const a = Animator.getMutableOrNull(e)
    if (a) for (const st of a.states) st.speed = speeds.get(st.clip) ?? st.speed ?? 1
  }
  heldSpeeds.clear()
}

// ---------------- Per frame ----------------

function update(dt: number) {
  clock += dt
  setPaused(run.flow === 'fight' && run.picks.length > 0)
  const fdt = paused ? 0 : dt // fight time: stops while the talent tray is open
  tickHud(dt)
  if (screen.bannerT > 0) screen.bannerT = Math.max(0, screen.bannerT - dt)
  if (screen.fade > 0) screen.fade = Math.max(0, screen.fade - dt / T.FADE_SECONDS)
  if (screen.statusT > 0) screen.statusT -= dt
  if (warning.t > 0) warning.t = Math.max(0, warning.t - fdt)
  if (run.endDelay > 0) run.endDelay = Math.max(0, run.endDelay - dt)
  // Onboarding timers (real time).
  if (screen.titleT > 0) {
    screen.titleT = Math.max(0, screen.titleT - dt)
    // Walking up the trail dismisses the arrival card early (it fades over its last 0.6 s).
    // (Not in its first second: the teleport back to the spawn point is async.)
    const settled = screen.titleT < T.TITLE_CARD_SECONDS - 1
    if (run.flow === 'lobby' && settled && playerFeet().z > SPAWN.z + T.TITLE_DISMISS_Z) screen.titleT = Math.min(screen.titleT, 0.6)
  }
  // The intro video is the Titan's entrance: until it has played, the lobby has no Titan. It stays hidden through the
  // fade to black after the gate too, and appears only once the screen is black and the video has cut in. A client
  // that can't play the video shows it from the start; every fight shows it.
  const introFading = cinema.clip === 'intro' && cinema.step === 'in'
  setSentinelShown(run.flow !== 'lobby' || (introSeen && !introFading) || videoUnsupported('intro'))

  updateFeetCalibration(dt) // first: every height check below uses the feet
  updateSentinel(fdt, playerChest())
  updateClimb(fdt) // charges, arrival, wash-back (it checks the flow itself)
  updatePlayer(dt, fdt)
  updateCompanion(dt, fdt) // the wisps: follow on real time, fire on fight time
  updateGuide(dt) // world guidance: gate beam and markers, updraft pillars, stomp and shelter markers

  // Climbing onto the arena from the side counts as the gate: standing on any tier's pad starts it.
  if (run.flow === 'lobby') {
    lobbyT += dt
    if (lobbyT > LOBBY_SETTLE && (padUnderPlayer()?.tier ?? -1) >= 0) enterGate()
  }

  if (run.flow !== 'fight') return

  if (!run.calm) run.timeLeft -= fdt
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
  playerHooks.canAct = () => run.flow === 'fight' && !paused
  playerHooks.endScreen = () => (run.flow === 'dead' || run.flow === 'won') && run.endDelay <= 0
  playerHooks.retry = retry
  playerHooks.restart = restart
  stormHooks.parry = (at) => sendBack(T.PARRY_DAMAGE * parryMul(), at)
  climbHooks.washBack = washBack
  onGateEnter(enterGate)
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
  const need = xpToNext() - run.xp
  if (need > 0) grantXp(need, playerChest())
  else say('Max level.')
}

export function debugKill() {
  if (ensureFight()) die('Debug kill.')
}

/** Play a cinematic on its own (the game carries on underneath as it was). */
export function debugCinematic(clip: Clip) {
  playCinematic(clip, () => undefined)
}

/** Debug: the effects preview. No attacks, gusts or damage and a frozen clock; the buttons still fire anything. */
export function toggleCalm() {
  run.calm = !run.calm
  if (!run.calm) return
  // Clear what's already in the air: the attack, its adds and any gust.
  resetStorm()
  clearShardlings()
  resetGusts()
}

export function toggleGod() {
  run.god = !run.god
}
