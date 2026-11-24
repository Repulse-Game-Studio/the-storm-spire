// The Stormglass Sentinel's attacks: the facade over bolts.ts, orb.ts, rings.ts, beams.ts and gusts.ts
// (replaces Tallow's attacks). Every attack is telegraphed three ways: a world
// marker, a sound and a HUD line with a countdown. Driven by fight time (`dt` is 0 while the talent picker
// freezes time); every entity is pooled at setup.
//
//  bolts    red discs fill under your path, aim beam from the eye  → change direction / jump; a mirror reflects the aimed one
//  orb      a homing orb from the eye                              → parry with F as it reaches you, or sidestep
//  clap     the eye dives, rings expand across the tier            → jump (violet: double jump)
//  sweep    a prism beam sweeps the tier, can reverse              → jump it, or be out of the eye's sight
//  shards   Shardlings climb onto the tier                         → burn them
//  skyfall  the sky goes white                                     → be out of the eye's sight
//  gusts    (timer, every phase.gustEvery s) wind from a bearing   → brace or move inward
//
// Combo rule: Skyfall never runs at the same time as bolts (the bags never pair them; startAttack refuses too).
import { setupBolts, boltsBusy, resetBolts, startBolts, updateBolts } from './bolts'
import { beamNames, finalSkyfall, resetBeams, setupBeams, skyfallBusy, startSkyfall, startSweep, sweepBusy, updateBeams } from './beams'
import { readyForAttacks } from './climb'
import { forceGust, gustName, pauseGusts, resetGusts, setupGusts, updateGusts } from './gusts'
import { orbBusy, resetOrb, setupOrb, startOrb, updateOrb } from './orb'
import { clapName, resetRings, ringsBusy, setupRings, startClap, updateRings } from './rings'
import { setWarning, warning } from './state'
import { sfx } from './sfx'
import { phase, releaseAllHolds, resetStormFx, setupStormFx, stormHooks } from './stormkit'
import { ClapPattern, StormAttack, T } from './tuning'

export { stormHooks, eyeSeesPlayer } from './stormkit'
export { finalSkyfall }

export function setupStorm() {
  setupStormFx()
  setupBolts()
  setupOrb()
  setupRings()
  setupBeams()
  setupGusts()
}

export function startAttack(kind: StormAttack) {
  if (kind === 'bolts') {
    if (!skyfallBusy()) startBolts()
  } else if (kind === 'skyfall') {
    if (!boltsBusy()) startSkyfall()
  } else if (kind === 'orb') startOrb()
  else if (kind === 'clap') startClap()
  else if (kind === 'sweep') startSweep()
  else if (kind === 'shards') startShards()
}

/** Debug: a clap with a given pattern (the "Tall clap" button). */
export function debugClap(pattern: ClapPattern) {
  startClap(pattern)
}

/** Shardlings: the adds module (stormHooks.spawnShards) places them on the fight tier. */
function startShards() {
  let P = phase()
  if (P.shards <= 0) P = T.STORM_PHASES[T.SHARD_FALLBACK] // phase 1 has none; the debug button still spawns some
  stormHooks.spawnShards(P.shards, P.shardHp, P.shardSpeed)
  sfx('brood')
  setWarning(`SHARDLINGS x${P.shards}`, 'Burn them before they reach you (E = Flare Nova)', T.SHARD_WARN, 'orange', false)
}

/** True while any attack is telegraphing or resolving (the scheduler waits for this). Gusts don't count. */
export function attackBusy(): boolean {
  return boltsBusy() || orbBusy() || ringsBusy() || sweepBusy() || skyfallBusy()
}

/** Names of attacks in progress (debug readout). */
export function attackNames(): string {
  const n: string[] = []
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
  resetBolts()
  resetOrb()
  resetRings()
  resetBeams()
  resetGusts()
  resetStormFx()
  releaseAllHolds()
}

/** Fight time: `dt` is 0 while the talent picker freezes time (only a blowing gust needs to know). */
export function updateStorm(dt: number, clock: number) {
  if (dt <= 0) {
    pauseGusts()
    return
  }
  updateBolts(dt, clock)
  updateOrb(dt, clock)
  updateRings(dt, clock)
  updateBeams(dt)
  updateGusts(dt, skyfallBusy(), readyForAttacks())
}

export function debugGust() {
  forceGust()
}
