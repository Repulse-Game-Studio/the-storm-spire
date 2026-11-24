// Fight flow: lobby → fight (4 phases by the Matriarch's HP, phase breaks where she gutters) →
// finale at 0:00 → dead | won. Owns the attack scheduler, boss damage, the 5:00 clock, the
// time freeze for the talent picker, run stats, grades, restart and every debug hook.
import { engine, InputModifier } from '@dcl/sdk/ecs'
import { Color4 } from '@dcl/sdk/math'
import { movePlayerTo, triggerEmote } from '~system/RestrictedActions'
import { aliveWicks, resetAdds, updateAdds } from './adds'
import { clearSeals, closeDoor, finaleTide, openDoor, paintTide, setCandleFlames, spawnSeals, updateSeals } from './arena'
import { atkHooks, attackBusy, attackNames, resetAttacks, startAttack, updateAttacks } from './attacks'
import { bossHitFx, headPos, meltBoss, resetBoss, setBossStage, setGutter, setPose, updateBoss } from './boss'
import { emberBurst, floatText, NUM, resetFx, shardBurst, waxBurst } from './fx'
import { after, clearTimers, playerChest, playerFeet, polar, rand, shuffle, v3, V3 } from './lib'
import { applyLocomotion, closePicker, computeMaxHp, dmgMul, grantXp, parryMul, resetProgression, updatePicker } from './progression'
import { playerHooks, resetPlayer, updatePlayer } from './player'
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
  setWarning,
  warning
} from './state'
import { sfx, stopAllSfx } from './sfx'
import { AttackKind, GRADES, T } from './tuning'

let clock = 0
let nextIn = 0 // seconds until the next attack may start
let grace = 0
let bag: AttackKind[][] = []
let nextStage = -1 // phase that begins when the current gutter ends
let finaleT = 0
let lastTick = 0
let lastMove: AttackKind[] = []
let lobbyArmed = false // the walk-in start only arms once you've been seen outside (restart teleports are async)

export const fightDebug = {
  nextIn: () => nextIn,
  attack: () => attackNames(),
  wicks: () => aliveWicks().length,
  lastMove: () => lastMove.join('+') || '-'
}

// ---------------- Flow ----------------

export function startFight() {
  if (run.flow !== 'lobby') return
  // Started from the debug panel while outside: step inside first.
  if (polar(playerFeet()).r > T.ENTER_RADIUS) teleport(T.ARENA_ENTRY)
  run.flow = 'fight'
  run.timeLeft = T.FIGHT_SECONDS
  run.stats = freshStats() // lobby aim practice doesn't count
  run.runs++
  nextIn = T.FIRST_ATTACK_DELAY
  bag = []
  closeDoor()
  sfx('phase')
  setStage(0)
}

function teleport(p: V3) {
  void movePlayerTo({ newRelativePosition: v3(p.x, p.y, p.z), cameraTarget: v3(T.BOSS_POS.x, 8, T.BOSS_POS.z) })
}

export function restart() {
  clearTimers()
  stopAllSfx()
  resetAttacks()
  resetAdds()
  resetFx()
  resetPlayer()
  resetBoss()
  clearSeals()
  closePicker()
  resetProgression()
  paintTide('off')
  setCandleFlames(true)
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
    gutter: 0,
    stagger: 0,
    hp: T.PLAYER_HP,
    maxHp: T.PLAYER_HP,
    level: 1,
    xp: 0,
    tonics: T.TONIC_START,
    cooldowns: freshCooldowns(),
    talents: freshTalents(),
    talentOrder: [],
    secondWindUsed: false,
    iframes: 0,
    wardLeft: 0,
    lanceCharge: -1,
    inTide: false,
    stats: freshStats()
  })
  run.maxHp = computeMaxHp()
  run.hp = run.maxHp
  applyLocomotion()
  nextStage = -1
  finaleT = 0
  lobbyArmed = false
  warning.t = 0
  screen.bannerT = 0
  screen.fade = T.FADE_SECONDS
  openDoor()
  teleport(T.START_POS)
  say('Walk through the door (or press Start) to begin.', 4)
}

/** Restart and immediately start again inside the chapel (end screen "Retry"). */
export function retry() {
  restart()
  after(0.6, () => {
    teleport(T.ARENA_ENTRY)
    startFight()
  })
}

function endRun() {
  run.endDelay = T.END_SCREEN_DELAY
  resetAttacks()
  closePicker()
  clearSeals()
  run.inTide = false
  applyLocomotion()
}

function die(reason: string) {
  if (run.flow === 'dead' || run.flow === 'won') return
  run.flow = 'dead'
  run.deathReason = reason
  endRun()
  sfx('lose')
  flash(Color4.create(0.6, 0, 0, 0.6))
  setPose('idle')
  InputModifier.createOrReplace(engine.PlayerEntity, { mode: InputModifier.Mode.Standard({ disableAll: true }) })
  recordGrade(false)
}

function win() {
  run.flow = 'won'
  run.bossHp = 0
  endRun()
  run.bestWinLeft = Math.max(run.bestWinLeft, run.timeLeft)
  sfx('win')
  meltBoss()
  const h = headPos()
  shardBurst(h, 14, 8)
  waxBurst(v3(T.BOSS_POS.x, 2, T.BOSS_POS.z), 14, 6)
  after(0.5, () => emberBurst(h, 12, 6))
  after(1.0, () => waxBurst(v3(T.BOSS_POS.x, 1, T.BOSS_POS.z), 12, 7))
  banner('THE MATRIARCH MELTS', 'The chandlery falls quiet.', Color4.create(1, 0.85, 0.4, 1), 3)
  void triggerEmote({ predefinedEmote: 'fistpump' }).catch(() => undefined)
  recordGrade(true)
}

// ---------------- Phases ----------------

function setStage(i: number) {
  run.stage = i
  run.stats.phaseReached = Math.max(run.stats.phaseReached, i)
  const P = T.PHASES[i]
  banner(`PHASE ${i + 1} · ${P.name.toUpperCase()}`, P.blurb, i >= 2 ? Color4.create(1, 0.45, 0.2, 1) : Color4.create(1, 0.8, 0.35, 1))
  setBossStage(i)
  bag = []
  if (i > 0) {
    grace = T.PHASE_GRACE
    sfx('phase')
    emberBurst(headPos(), 12, 5)
  }
}

/** HP threshold (absolute) where phase `i` begins. */
const threshold = (i: number) => (T.PHASES[i] ? T.PHASES[i].hpFrom * T.BOSS_HP : 0)

/**
 * Lowest HP a hit may leave her at: no hit can skip a phase (or her final relight). Outside a
 * gutter she can drop past the next threshold (that starts the gutter) but not the one after.
 */
function floorHp() {
  if (run.gutter > 0) return run.bossMinHp
  return T.PHASES[run.stage + 1] ? Math.max(1, threshold(run.stage + 2) + 1) : 0
}

function startGutter(toStage: number) {
  nextStage = toStage
  run.gutter = T.GUTTER_SECONDS
  run.bossMinHp = Math.max(1, threshold(toStage + 1) + 1) // no skipping the next phase during this break
  resetAttacks()
  setPose('gutter')
  setGutter(true)
  setCandleFlames(false)
  sfx('gutter')
  waxBurst(headPos(), 10, 4)
  spawnSeals(T.GUTTER_SEALS, T.GUTTER_SECONDS)
  banner('SHE GUTTERS!', `Stomp the glowing wax seals: jump and land on them. She takes x${T.GUTTER_DAMAGE_MUL} damage.`, Color4.create(1, 0.85, 0.4, 1), 3)
  setWarning('GUTTERING', 'Free hits! Stomp the seals.', T.GUTTER_SECONDS, 'gold')
  grantXp(T.GUTTER_XP, playerChest())
}

function endGutter() {
  run.gutter = 0
  run.bossMinHp = 0
  setGutter(false)
  setCandleFlames(true)
  setPose('idle')
  if (nextStage >= 0) setStage(nextStage)
  nextStage = -1
}

// ---------------- Damage to the Matriarch ----------------

export type DamageKind = 'spark' | 'nova' | 'lance' | 'parry' | 'stomp' | 'sunflare' | 'debug'

export function damageBoss(amount: number, kind: DamageKind, at: V3, crit = false, weak = false) {
  if (run.flow !== 'fight') return
  let dmg = amount
  if (run.gutter > 0) dmg *= T.GUTTER_DAMAGE_MUL
  dmg = Math.max(1, Math.round(dmg))
  const before = run.bossHp
  run.bossHp = Math.max(floorHp(), run.bossHp - dmg)
  const dealt = before - run.bossHp
  run.stats.damageDealt += dealt
  grantXp(dealt * T.XP_PER_DAMAGE)

  const big = crit || kind === 'parry' || kind === 'stomp' || kind === 'lance' || kind === 'sunflare'
  bossHitFx(big)
  const color = kind === 'parry' ? NUM.parry : weak ? NUM.weak : crit ? NUM.crit : NUM.normal
  const text = weak ? `${dmg} WEAK SPOT` : crit ? `${dmg}!` : `${dmg}`
  floatText(v3(at.x, at.y + 0.5, at.z), text, color, big ? 5.5 : 4)
  sfx(crit || big ? 'crit' : 'hit')
  if (kind === 'parry') {
    run.stagger = T.PARRY_STAGGER
    nextIn = Math.max(nextIn, T.PARRY_STAGGER)
  }

  if (run.bossHp <= 0) return win()
  // Phase break when her HP crosses the next phase's threshold.
  const next = run.stage + 1
  if (run.gutter <= 0 && T.PHASES[next] && bossFrac() <= T.PHASES[next].hpFrom) startGutter(next)
}

// ---------------- Attack scheduler ----------------

function updateScheduler(dt: number) {
  if (grace > 0) grace -= dt
  if (run.stagger > 0) run.stagger -= dt
  if (run.gutter > 0 || attackBusy() || run.bossIdle) return
  nextIn -= dt
  if (nextIn > 0 || grace > 0) return
  if (!bag.length) bag = shuffle(phaseDef().bag)
  const move = bag.shift()!
  lastMove = move
  for (const k of move) startAttack(k)
  nextIn = phaseDef().gap
}

// ---------------- Finale (timer ran out) ----------------

function startFinale() {
  run.flow = 'finale'
  run.timeLeft = 0
  finaleT = 0
  resetAttacks()
  closePicker()
  clearSeals()
  setCandleFlames(false)
  setPose('raise')
  banner('THE LAST CANDLE', 'Time is up. The tallow rises.', Color4.Red(), T.FINALE_SECONDS)
  sfx('tide')
}

function updateFinale(dt: number) {
  finaleT += dt
  const k = Math.min(1, finaleT / T.FINALE_SECONDS)
  finaleTide(k)
  if (Math.random() < 0.5) waxBurst(v3(T.BOSS_POS.x + rand(-15, 15), 0.5 + k * 4, T.BOSS_POS.z + rand(-15, 15)), 2, 1.5)
  if (finaleT >= T.FINALE_SECONDS) {
    die('The last candle went out. The chapel drowned in tallow.')
  }
}

// ---------------- Grades ----------------

/** Score out of 100 → letter. */
export function runScore(won: boolean) {
  const s = run.stats
  const acc = s.casts > 0 ? s.castHits / s.casts : 0
  const dealtFrac = Math.min(1, s.damageDealt / T.BOSS_HP)
  const base = won ? 55 + 20 * (run.timeLeft / T.FIGHT_SECONDS) : 40 * dealtFrac
  const defence = 15 * Math.max(0, 1 - s.hitsTaken / 15)
  const skill = 10 * Math.min(1, acc * 0.6 + Math.min(1, (s.parries + s.stomps) / 10) * 0.4)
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
  const fdt = run.frozen ? 0 : dt
  if (screen.flash > 0) screen.flash = Math.max(0, screen.flash - dt)
  if (screen.bannerT > 0) screen.bannerT = Math.max(0, screen.bannerT - dt)
  if (screen.fade > 0) screen.fade = Math.max(0, screen.fade - dt / T.FADE_SECONDS)
  if (screen.statusT > 0) screen.statusT -= dt
  if (warning.t > 0) warning.t = Math.max(0, warning.t - fdt)
  if (run.endDelay > 0) run.endDelay = Math.max(0, run.endDelay - dt)

  updatePicker(dt)
  updatePlayer(dt, fdt)
  const feet = playerFeet()
  updateBoss(dt, run.frozen, clock, run.flow === 'fight' || run.flow === 'finale' ? feet : null)

  if (run.flow === 'lobby') {
    const r = polar(feet).r
    if (r > T.ENTER_RADIUS + 1) lobbyArmed = true
    if (lobbyArmed && r < T.ENTER_RADIUS) startFight()
    return
  }
  if (run.flow === 'finale') {
    updateFinale(dt)
    return
  }
  if (run.flow !== 'fight') return

  run.timeLeft -= fdt
  run.stats.elapsed += fdt
  if (run.timeLeft <= T.LAST_TICKS && run.timeLeft > 0 && Math.ceil(run.timeLeft) !== lastTick) {
    lastTick = Math.ceil(run.timeLeft)
    sfx('tick')
  }
  if (run.timeLeft <= 0) {
    startFinale()
    return
  }
  if (run.gutter > 0) {
    run.gutter -= fdt
    if (run.gutter <= 0) endGutter()
  }
  updateScheduler(fdt)
  updateAttacks(fdt, clock)
  updateAdds(fdt, clock)
  updateSeals(fdt, clock)
}

export function setupFight() {
  playerHooks.damageBoss = (amount, kind, at, crit, weak) => damageBoss(amount, kind as DamageKind, at, crit, weak)
  playerHooks.die = (reason) => die(reason)
  playerHooks.canAct = () => run.flow === 'fight' && !run.frozen
  atkHooks.damageBoss = (amount, kind, at) => damageBoss(amount * dmgMul() * parryMul(), kind, at, false, false)
  atkHooks.slamSeals = () => {
    if (run.flow === 'fight') spawnSeals(T.SLAM_SEALS, T.SEAL_SECONDS)
  }
  run.maxHp = computeMaxHp()
  run.hp = run.maxHp
  applyLocomotion()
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

/** Jump straight to phase i (sets her HP to that phase's start, no gutter). */
export function debugStage(i: number) {
  if (!ensureFight() || i <= run.stage) {
    if (run.flow === 'fight' && i <= run.stage) say('Phases only go forward. Restart to go back.')
    return
  }
  if (run.gutter > 0) endGutter()
  run.bossHp = Math.min(run.bossHp, Math.floor(threshold(i)))
  resetAttacks()
  setStage(i)
}

export function debugBossHit() {
  if (ensureFight()) damageBoss(T.BOSS_HP * 0.1, 'debug', headPos())
}

export function debugAttack(kind: AttackKind) {
  if (ensureFight()) startAttack(kind)
}

export function debugSeals() {
  if (ensureFight()) spawnSeals(3, T.SEAL_SECONDS)
}

export function debugGutter() {
  if (!ensureFight() || run.gutter > 0) return
  const next = run.stage + 1
  if (T.PHASES[next]) {
    run.bossHp = Math.min(run.bossHp, Math.floor(threshold(next)))
    startGutter(next)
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
