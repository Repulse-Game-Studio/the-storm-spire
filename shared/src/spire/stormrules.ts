// Pure helpers for the Sentinel's attacks (bolts, rings, sweep, gusts). No runtime imports, so
// `node --test` can load this file directly (test/storm.test.ts).
import type { P } from './rules'

const rad = (d: number) => (d * Math.PI) / 180

/** A telegraph time: `base` × the phase's chargeMul, never shorter than `min` (TELEGRAPH_MIN). */
export function tele(base: number, chargeMul: number, min: number): number {
  return Math.max(min, base * chargeMul)
}

/**
 * Bolt charge time (Stormglass): CHARGE_START → CHARGE_END as the fight clock runs down (`progress`
 * 0 at 5:00 → 1 at 0:00), × chargeMul, never below CHARGE_MIN or TELEGRAPH_MIN.
 */
export function boltCharge(progress: number, start: number, end: number, chargeMul: number, chargeMin: number, teleMin: number): number {
  const k = Math.min(1, Math.max(0, progress))
  return Math.max(chargeMin, teleMin, (start + (end - start) * k) * chargeMul)
}

/**
 * Side bolts across your path (Stormglass beginVolley): perpendicular to your velocity, or a random axis
 * if you're standing still. `forks` 1 = one random side, 2 = both sides.
 */
export function forkPoints(px: number, pz: number, vel: P, forks: number, spread: number, rnd: () => number): { x: number; z: number }[] {
  if (forks <= 0) return []
  const speed = Math.hypot(vel.x, vel.z)
  let nx: number, nz: number
  if (speed > 1) {
    nx = -vel.z / speed
    nz = vel.x / speed
  } else {
    const a = rnd() * Math.PI * 2
    nx = Math.cos(a)
    nz = Math.sin(a)
  }
  const sides = forks >= 2 ? [1, -1] : [rnd() < 0.5 ? 1 : -1]
  return sides.map((s) => ({ x: px + nx * spread * s, z: pz + nz * spread * s }))
}

/** A point `dist` m from the player towards the arena centre (the centre itself if closer). */
export function clapCentre(feet: { x: number; z: number }, center: { x: number; z: number }, dist: number): { x: number; z: number } {
  const dx = center.x - feet.x, dz = center.z - feet.z
  const d = Math.hypot(dx, dz)
  if (d <= dist) return { x: center.x, z: center.z }
  return { x: feet.x + (dx / d) * dist, z: feet.z + (dz / d) * dist }
}

/**
 * What a bursting Storm Orb does to you: 'full' (it hit you, or burst within `full` m of your chest), 'splash' (within
 * `blast` m of your feet, flat, and within `height` up or down: not through the pad above you), else 'none'.
 */
export function orbBlast(
  burst: { x: number; y: number; z: number },
  chest: { x: number; y: number; z: number },
  feet: { x: number; y: number; z: number },
  direct: boolean,
  full: number,
  blast: number,
  height: number
): 'full' | 'splash' | 'none' {
  if (direct || Math.hypot(burst.x - chest.x, burst.y - chest.y, burst.z - chest.z) <= full) return 'full'
  if (Math.hypot(burst.x - feet.x, burst.z - feet.z) <= blast && Math.abs(burst.y - feet.y) < height) return 'splash'
  return 'none'
}

export type RingLeg = 'out' | 'hold' | 'back' | 'done'

/**
 * A Thunderclap ring `age` seconds after it fired: it expands from startR to maxR at `outSpeed`, holds there for
 * `hold` seconds, then comes back to startR at `backSpeed` (so every ring crosses you twice). Returns its radius and leg.
 */
export function clapRing(age: number, startR: number, maxR: number, outSpeed: number, hold: number, backSpeed: number): { r: number; leg: RingLeg } {
  const span = Math.max(0, maxR - startR)
  const tOut = outSpeed > 0 ? span / outSpeed : 0
  if (age < tOut) return { r: startR + outSpeed * age, leg: 'out' }
  if (age < tOut + hold) return { r: maxR, leg: 'hold' }
  const tBack = backSpeed > 0 ? span / backSpeed : 0
  const b = age - tOut - hold
  if (b < tBack) return { r: maxR - backSpeed * b, leg: 'back' }
  return { r: startR, leg: 'done' }
}

/** Wrap degrees into (-180, 180]. */
export function wrapDeg(d: number): number {
  let a = d % 360
  if (a > 180) a -= 360
  if (a <= -180) a += 360
  return a
}

/**
 * Tallow's sweep test: did a beam moving from angle a0 to a1 (travel direction `dir`, +1 = CCW) pass over
 * the player's angle this frame? Angles in degrees, any range (wraps).
 */
export function beamCrossed(a0: number, a1: number, playerDeg: number, dir: number): boolean {
  const d0 = wrapDeg(playerDeg - a0) * dir
  const d1 = wrapDeg(playerDeg - a1) * dir
  return d0 >= 0 && d1 <= 0 && d0 < 90
}

/**
 * Lighthouse readable reversal: speed factor of a sweeping beam. It brakes to a stop over the last `warn`
 * seconds before a reversal (`nextReverse` counts down), then ramps back to full over `ramp` seconds.
 */
export function reverseFactor(nextReverse: number, sinceReverse: number, warn: number, ramp: number): number {
  let f = ramp > 0 ? Math.min(1, sinceReverse / ramp) : 1
  if (nextReverse <= warn) f = Math.min(f, Math.max(0, warn > 0 ? nextReverse / warn : 0))
  return f
}

const COMPASS = ['E', 'NE', 'N', 'NW', 'W', 'SW', 'S', 'SE']

/**
 * Gust bearing k (0..7, 45° steps, 0 = pushes east, CCW towards +Z = north). Returns the unit push direction
 * and the compass name of where the wind comes FROM (the opposite point).
 */
export function gustBearing(k: number): { x: number; z: number; from: string } {
  const i = ((Math.floor(k) % 8) + 8) % 8
  const a = rad(i * 45)
  return { x: Math.cos(a), z: Math.sin(a), from: COMPASS[(i + 4) % 8] }
}

/**
 * A phase's first bag with a fixed opening: the `opening` moves first, in order, then the rest of `bag` (one copy of
 * each opening move removed, if present) shuffled with `rnd`.
 */
export function openingBag<K>(bag: K[][], opening: K[][], rnd: () => number): K[][] {
  const key = (m: K[]) => m.join('+')
  const rest = bag.slice()
  for (const o of opening) {
    const i = rest.findIndex((m) => key(m) === key(o))
    if (i >= 0) rest.splice(i, 1)
  }
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[rest[i], rest[j]] = [rest[j], rest[i]]
  }
  return [...opening.map((m) => m.slice()), ...rest]
}

/**
 * A cast: the bar runs `len` seconds and attack i starts `startAt[i]` seconds in, so its own telegraph (`tele[i]`)
 * ends, and it fires, the moment the bar is full. `len` is the longest of base × mul and the telegraphs (and at
 * least `min`), so no telegraph is ever cut short.
 */
export function castPlan(base: number[], tele: number[], mul: number, min: number): { len: number; startAt: number[] } {
  let len = min
  base.forEach((b, i) => (len = Math.max(len, b * mul, tele[i] ?? 0)))
  return { len, startAt: tele.map((t) => Math.max(0, len - t)) }
}
