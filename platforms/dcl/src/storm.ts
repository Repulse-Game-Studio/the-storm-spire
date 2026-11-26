// The Stormglass Sentinel's attacks: the facade over bolts.ts, orb.ts, rings.ts, beams.ts and gusts.ts
// (replaces Tallow's attacks). Every move starts with a CAST: the boss panel shows a cast bar with the attack's name
// and a few words on what to do, in the attack's colour (palette.ts), and the boss's core and eyes glow that colour. Each attack's own world
// telegraph (disc, pillar, ghost beam, white sky) starts during the cast so that it fires the moment the bar is
// full (stormrules.castPlan). Driven by fight time; every
// entity is pooled at setup. A move you come through without being hit gives DODGE_XP.
//
//  bolts    red discs fill under your path, red aim beam from the eye → step off the disc, or jump
//  orb      a magenta homing orb from the eye                  → parry with F as it reaches you, or sidestep
//  clap     a pillar of light, rings expand and come back    → jump the cyan ring twice, double jump the violet one twice
//  sweep    an orange prism beam sweeps the tier, can reverse  → jump it, or be out of the eye's sight
//  shards   blue Shardlings climb onto the tier                → keep moving; the wisp burns them
//  skyfall  the sky goes white                                 → be out of the eye's sight
//  gusts    (timer, every phase.gustEvery s) wind from a bearing → brace or move inward (no cast: a status line)
//
// Combo rule: Skyfall never runs at the same time as bolts (the bags never pair them; beginCast and fire() refuse too).
import { boltChargeLen, setupBolts, boltsBusy, resetBolts, startBolts, updateBolts } from './bolts'
import { beamNames, finalSkyfall, resetBeams, setupBeams, startSweep, sweepBusy, updateBeams } from './beams'
import { resetSkyfall, setupSkyfall, skyfallBusy, skyfallCharge, startSkyfall, updateSkyfall } from './skyfall'
import { readyForAttacks } from './climb'
import { forceGust, gustName, resetGusts, setupGusts, updateGusts } from './gusts'
import { orbBusy, resetOrb, setupOrb, startOrb, updateOrb } from './orb'
import { clapName, resetRings, ringsBusy, ringsPending, setupRings, startClap, updateRings } from './rings'
import { playerChest, v3 } from './lib'
import { grantXp, stormboundGain } from './progression'
import { castLine, FIRST_TIME } from '@shared/spire/onboarding'
import { castHue } from './palette'
import { sentinelCast, sentinelCastOff, sentinelFire } from './sentinel'
import { popSkill, run, say, seenWarnings, warning } from './state'
import { sfx } from './sfx'
import { cast, casting, hold, phase, releaseAllHolds, resetStormFx, setupStormFx, stormHooks, teleT } from './stormkit'
import { castPlan } from '@shared/spire/stormrules'
import { ClapPattern, StormAttack, T } from '@shared/spire/tuning'

export { stormHooks, eyeSeesPlayer, cast, casting } from './stormkit'
export { finalSkyfall }

export function setupStorm() {
  setupStormFx()
  setupBolts()
  setupOrb()
  setupRings()
  setupBeams()
  setupSkyfall()
  setupGusts()
}

// ---------------- The cast ----------------

/** The attack's own telegraph: how long before it fires once started. */
function teleFor(kind: StormAttack): number {
  if (kind === 'bolts') return boltChargeLen()
  if (kind === 'orb') return teleT(T.ORB_WINDUP)
  if (kind === 'clap') return teleT(T.CLAP_WARN)
  if (kind === 'sweep') return teleT(T.SWEEP_WARN)
  if (kind === 'skyfall') return skyfallCharge()
  return 0 // Shardlings rise the moment the bar fills
}

/**
 * Start casting a move (one or two attacks that fire together). `clapPattern` forces a clap pattern (debug "Tall
 * clap"); otherwise one of the phase's is rolled now, so the bar can name it. Returns false if a cast is running.
 */
export function beginCast(move: StormAttack[], clapPattern?: ClapPattern): boolean {
  if (casting()) return false
  // Combo rule: Skyfall never runs at the same time as bolts. And no clap while the last one's rings are still out.
  const kinds = move.filter((k) => !(k === 'bolts' && skyfallBusy()) && !(k === 'skyfall' && boltsBusy()) && !(k === 'clap' && ringsBusy()))
  if (!kinds.length) return false
  const P = phase()
  const clap = clapPattern ?? P.claps[Math.floor(Math.random() * P.claps.length)] ?? 'single'
  const tele = kinds.map(teleFor)
  const plan = castPlan(kinds.map((k) => T.CAST_SECONDS[k]), tele, P.chargeMul, T.TELEGRAPH_MIN)
  const ctx = {
    clap,
    bolts: 1 + P.forks,
    orbs: Math.max(1, P.orbs),
    twinSweep: P.sweepBeams > 1
  }
  const lines = kinds.map((k) => castLine(k, ctx))
  Object.assign(cast, {
    state: 'cast',
    t: 0,
    len: plan.len,
    liveT: 0,
    kinds,
    startAt: plan.startAt,
    started: kinds.map(() => false),
    tele,
    clap,
    name: lines.map((l) => l.name).join(' + '),
    key: lines.length === 1 ? (lines[0].key ?? '') : '',
    todo: lines.length === 1 ? lines[0].todo : lines.map((l) => (l.key ? `${l.key} ${l.todo}` : l.todo)).join(' / '),
    color: castHue(kinds[0], kinds[0] === 'clap' && clap === 'tall'),
    hitsAtStart: run.stats.hitsTaken,
    teach: firstTimeLine(kinds)
  })
  hold('cast', true) // the eye holds still (and its core is a weak spot) while it casts
  sentinelCast(kinds[0], cast.color) // core + eyes glow the colour; windup_<kind>, then charge_<kind> (a combo: the first kind's clips)
  sfx('charge')
  return true
}

/** The tracker's first-time line for this cast: the first cast of a run, then the first Skyfall. */
function firstTimeLine(kinds: StormAttack[]): string {
  const kind = !seenWarnings.has('cast') ? 'cast' : kinds.includes('skyfall') && !seenWarnings.has('skyfall') ? 'skyfall' : ''
  if (!kind) return ''
  seenWarnings.add(kind)
  if (kind === 'cast' && kinds.includes('skyfall')) seenWarnings.add('skyfall')
  return FIRST_TIME[kind]
}

function fire(kind: StormAttack, tele: number) {
  if (kind === 'bolts') {
    if (!skyfallBusy()) startBolts(tele)
  } else if (kind === 'skyfall') {
    if (!boltsBusy()) startSkyfall(tele)
  } else if (kind === 'orb') startOrb()
  else if (kind === 'clap') startClap(cast.clap)
  else if (kind === 'sweep') startSweep()
  else if (kind === 'shards') startShards()
}

/** Is any attack of the current cast still telegraphing or running? */
function castAttacksBusy(): boolean {
  return cast.kinds.some((k) =>
    k === 'bolts' ? boltsBusy() : k === 'orb' ? orbBusy() : k === 'clap' ? ringsPending() : k === 'sweep' ? sweepBusy() : k === 'skyfall' ? skyfallBusy() : false
  )
}

function updateCast(dt: number) {
  if (cast.state === 'off') return
  if (cast.state === 'cast') {
    cast.t += dt
    cast.kinds.forEach((k, i) => {
      if (cast.started[i] || cast.t < cast.startAt[i]) return
      cast.started[i] = true
      fire(k, cast.tele[i])
    })
    if (cast.t < cast.len) return
    cast.state = 'live'
    cast.liveT = 0
    hold('cast', false)
    sentinelFire() // fire_<kind>, then idle
    return
  }
  cast.liveT += dt
  if (cast.liveT < T.CAST_LIVE_MIN || castAttacksBusy()) return
  cast.state = 'off'
  // Came through it without a hit: a little XP (Shardlings alone don't count: they haven't attacked yet).
  if (run.flow === 'fight' && run.stats.hitsTaken === cast.hitsAtStart && cast.kinds.some((k) => k !== 'shards')) {
    run.stats.dodges++
    popSkill('dodged')
    grantXp(T.DODGE_XP, playerChest())
    stormboundGain()
  }
}

function resetCast() {
  cast.state = 'off'
  cast.kinds = []
  sentinelCastOff()
}

/** Debug: cast a clap with a given pattern (the "Tall clap" button). */
export function debugClap(pattern: ClapPattern) {
  if (!beginCast(['clap'], pattern)) say('Wait for the current cast to finish')
}

/** Debug: cast one attack now, in any phase. */
export function debugCast(kind: StormAttack) {
  if (!beginCast([kind])) say('Wait for the current cast to finish')
}

/** Shardlings: the adds module (stormHooks.spawnShards) places them on the fight tier. */
function startShards() {
  let P = phase()
  if (P.shards <= 0) P = T.STORM_PHASES[T.SHARD_FALLBACK] // phase 1 has none; the debug button still spawns some
  stormHooks.spawnShards(P.shards, P.shardHp, P.shardSpeed)
  sfx('brood') // the cast bar carries the HUD line
}

/**
 * True while a cast or any attack is telegraphing or resolving (the scheduler waits for this). Gusts don't count, and
 * neither do Thunderclap rings once they're all out: the boss casts on while they travel out and back.
 */
export function attackBusy(): boolean {
  return casting() || boltsBusy() || orbBusy() || ringsPending() || sweepBusy() || skyfallBusy()
}

/** A clap's rings are still out (the scheduler puts a clap move back in the bag for now). */
export const clapOut = ringsBusy

/** Names of attacks in progress (debug readout). */
export function attackNames(): string {
  const n: string[] = []
  if (casting()) n.push(`cast:${cast.kinds.join('+')}(${cast.state})`)
  if (boltsBusy()) n.push('bolts')
  if (orbBusy()) n.push('orb')
  const c = clapName()
  if (c) n.push(c)
  const b = beamNames()
  if (b) n.push(b)
  const g = gustName()
  if (g) n.push(g)
  return n.join(' ') || '-'
}

/** Cancel everything in flight (Overload, death, win, restart): no telegraph, HUD warning, force or hold is left behind. */
export function resetStorm() {
  warning.t = 0
  resetCast()
  resetBolts()
  resetOrb()
  resetRings()
  resetBeams()
  resetSkyfall()
  resetGusts()
  resetStormFx()
  releaseAllHolds()
}

/** Fight time. */
export function updateStorm(dt: number, clock: number) {
  if (dt <= 0) return
  updateCast(dt)
  updateBolts(dt, clock)
  updateOrb(dt, clock)
  updateRings(dt, clock)
  updateBeams(dt)
  updateSkyfall(dt)
  updateGusts(dt, skyfallBusy(), readyForAttacks())
}

export function debugGust() {
  forceGust()
}
