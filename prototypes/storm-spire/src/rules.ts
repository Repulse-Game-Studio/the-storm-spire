// Pure rules for The Storm Spire. Type-only import so `node --test` can load this file directly.
import type { Pad, Blocker, Mirror } from './layout'

export type P = { x: number; y: number; z: number }
export const ABYSS_Y = -30
/** Duplicate of layout.CENTER (no runtime import allowed); a test keeps them equal. */
export const RULES_CENTER = { x: 32, z: 32 }

const rad = (d: number) => (d * Math.PI) / 180
const norm360 = (d: number) => ((d % 360) + 360) % 360

/**
 * Yaw convention (same as layout.ts): box local +X is world (cos yaw, sin yaw), local +Z is (-sin yaw, cos yaw).
 * World offset (dx,dz) -> local: lx = dx*cos + dz*sin ; lz = -dx*sin + dz*cos.
 */
function toLocal(dx: number, dz: number, yawDeg: number) {
  const c = Math.cos(rad(yawDeg)), s = Math.sin(rad(yawDeg))
  return { lx: dx * c + dz * s, lz: -dx * s + dz * c }
}

export function padContains(p: Pad, x: number, z: number, margin = 0): boolean {
  if (p.kind === 'box') {
    const { lx, lz } = toLocal(x - p.x, z - p.z, p.yawDeg)
    return Math.abs(lx) <= p.w / 2 + margin && Math.abs(lz) <= p.d / 2 + margin
  }
  const dx = x - RULES_CENTER.x, dz = z - RULES_CENTER.z
  const d = Math.hypot(dx, dz)
  if (d < p.rIn - margin || d > p.rOut + margin) return false
  const span = p.a1 - p.a0
  if (span >= 360) return true
  const slack = margin > 0 ? (margin / Math.max(d, 0.5)) * (180 / Math.PI) : 0 // angular margin
  const t = norm360(Math.atan2(dz, dx) * (180 / Math.PI) - p.a0) // 0..360 from a0, CCW
  return t <= span + slack || t >= 360 - slack
}

/** Highest pad surface y <= fromY + 0.5 containing (x,z); ABYSS_Y if none. */
export function surfaceAt(pads: Pad[], x: number, z: number, fromY = Infinity): number {
  let best = ABYSS_Y
  for (const p of pads) if (p.y <= fromY + 0.5 && p.y > best && padContains(p, x, z)) best = p.y
  return best
}

/** Highest pad whose surface is at or below feet.y + eps and that contains the feet's x,z. */
export function padUnder(pads: Pad[], feet: P, eps: number): Pad | null {
  let best: Pad | null = null
  for (const p of pads) if (p.y <= feet.y + eps && (!best || p.y > best.y) && padContains(p, feet.x, feet.z)) best = p
  return best
}

/** p lies inside some pad's slab [y - thick, y]. */
export function solidAt(pads: Pad[], p: P, thick: number): boolean {
  for (const pad of pads) if (p.y <= pad.y && p.y >= pad.y - thick && padContains(pad, p.x, p.z)) return true
  return false
}

/** Parameter range [t0,t1] of segment a->b whose y lies in [y0,y1], or null. */
function yRange(a: P, b: P, y0: number, y1: number): [number, number] | null {
  const dy = b.y - a.y
  if (Math.abs(dy) < 1e-9) return a.y >= y0 && a.y <= y1 ? [0, 1] : null
  let ta = (y0 - a.y) / dy, tb = (y1 - a.y) / dy
  if (ta > tb) [ta, tb] = [tb, ta]
  const t0 = Math.max(0, ta), t1 = Math.min(1, tb)
  return t1 < t0 ? null : [t0, t1]
}

function cylBlocks(a: P, b: P, c: Extract<Blocker, { kind: 'cyl' }>): boolean {
  const rng = yRange(a, b, c.y0, c.y1)
  if (!rng) return false
  // Ported from lighthouse-warden underShelter (vertical-cylinder slab), but exact: distance from the
  // clipped 2D segment to the axis instead of three samples.
  const ax = a.x + (b.x - a.x) * rng[0], az = a.z + (b.z - a.z) * rng[0]
  const bx = a.x + (b.x - a.x) * rng[1], bz = a.z + (b.z - a.z) * rng[1]
  const sx = bx - ax, sz = bz - az
  const len2 = sx * sx + sz * sz
  const u = len2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((c.x - ax) * sx + (c.z - az) * sz) / len2))
  return (ax + sx * u - c.x) ** 2 + (az + sz * u - c.z) ** 2 <= c.r * c.r
}

function boxBlocks(a: P, b: P, k: Extract<Blocker, { kind: 'box' }>): boolean {
  const la = toLocal(a.x - k.x, a.z - k.z, k.yawDeg), lb = toLocal(b.x - k.x, b.z - k.z, k.yawDeg)
  const o = [la.lx, a.y, la.lz], dir = [lb.lx - la.lx, b.y - a.y, lb.lz - la.lz]
  const lo = [-k.w / 2, k.y0, -k.d / 2], hi = [k.w / 2, k.y1, k.d / 2]
  let t0 = 0, t1 = 1
  for (let i = 0; i < 3; i++) {
    if (Math.abs(dir[i]) < 1e-9) {
      if (o[i] < lo[i] || o[i] > hi[i]) return false
    } else {
      let ta = (lo[i] - o[i]) / dir[i], tb = (hi[i] - o[i]) / dir[i]
      if (ta > tb) [ta, tb] = [tb, ta]
      t0 = Math.max(t0, ta)
      t1 = Math.min(t1, tb)
      if (t1 < t0) return false
    }
  }
  return true
}

/** True if the segment a->b passes through any blocker. */
export function segmentBlocked(a: P, b: P, blockers: Blocker[]): boolean {
  for (const k of blockers) if (k.kind === 'cyl' ? cylBlocks(a, b, k) : boxBlocks(a, b, k)) return true
  return false
}

/**
 * Swept ring test (from bellroot updateWaves): did the band edge sweep over the player this frame?
 * 'hit' = swept over a grounded player, 'clear' = swept over but they were jumping, 'none' = not reached.
 */
export function ringPass(prevR: number, r: number, cx: number, cz: number, feet: P, groundY: number, halfWidth: number, clearH: number): 'hit' | 'clear' | 'none' {
  const d = Math.hypot(feet.x - cx, feet.z - cz)
  if (d < prevR - halfWidth || d > r + halfWidth) return 'none'
  return feet.y - groundY < clearH ? 'hit' : 'clear'
}

export type TierCharge = 'safe' | 'crackle' | 'charged'
/** Fight tier and above are never charged; the tier just left crackles for `delay`; lower ones are charged. */
export function tierCharge(tier: number, fightTier: number, sinceAdvance: number, delay: number): TierCharge {
  if (tier < 0 || tier >= fightTier) return 'safe' // approach (tier -1) is never charged
  if (tier < fightTier - 1) return 'charged'
  return sinceAdvance < delay ? 'crackle' : 'charged'
}

/** Where the player will be in `lead` seconds, with horizontal speed capped at maxSpeed. */
export function leadPoint(feet: P, vel: P, lead: number, maxSpeed: number): { x: number; z: number } {
  const sp = Math.hypot(vel.x, vel.z)
  const k = sp > maxSpeed && sp > 0 ? maxSpeed / sp : 1
  return { x: feet.x + vel.x * k * lead, z: feet.z + vel.z * k * lead }
}

export function orbitPoint(deg: number, r: number, y: number): P {
  return { x: RULES_CENTER.x + r * Math.cos(rad(deg)), y, z: RULES_CENTER.z + r * Math.sin(rad(deg)) }
}

/** Duplicate of T.EYE_ORBIT_SECONDS (no runtime import allowed); a test keeps them equal. */
export const EYE_ORBIT_SECONDS = 26

/**
 * One step of the eye's bearing (degrees, kept in [0,360)). Frozen while `hold` (an attack is charging);
 * otherwise advances 360 / EYE_ORBIT_SECONDS degrees per second when `orbit` (phase 4) is on.
 */
export function eyeStep(bearing: number, dt: number, orbit: boolean, hold: boolean): number {
  if (hold || !orbit) return bearing
  return norm360(bearing + (360 / EYE_ORBIT_SECONDS) * dt)
}

/** Random standing point on a pad of the tier (area-weighted), kept `margin` inside the edges. */
export function randomPointOnTier(pads: Pad[], tier: number, rnd: () => number, margin = 0.5): P {
  const ps = pads.filter((p) => p.tier === tier)
  if (!ps.length) throw new Error(`no pads on tier ${tier}`)
  const area = (p: Pad) =>
    p.kind === 'box' ? p.w * p.d : (Math.min(p.a1 - p.a0, 360) * Math.PI / 180) * (p.rOut ** 2 - p.rIn ** 2) / 2
  let pick = rnd() * ps.reduce((s, p) => s + area(p), 0)
  let pad = ps[ps.length - 1]
  for (const p of ps) {
    pick -= area(p)
    if (pick <= 0) { pad = p; break }
  }
  if (pad.kind === 'box') {
    const m = Math.min(margin, pad.w / 2 - 0.01, pad.d / 2 - 0.01)
    const lx = (rnd() * 2 - 1) * (pad.w / 2 - m), lz = (rnd() * 2 - 1) * (pad.d / 2 - m)
    const c = Math.cos(rad(pad.yawDeg)), s = Math.sin(rad(pad.yawDeg))
    return { x: pad.x + lx * c - lz * s, y: pad.y, z: pad.z + lx * s + lz * c }
  }
  const m = Math.min(margin, (pad.rOut - pad.rIn) / 2 - 0.01)
  const rr = pad.rIn + m + rnd() * (pad.rOut - pad.rIn - 2 * m)
  const full = pad.a1 - pad.a0 >= 360
  const am = full ? 0 : Math.min((m / rr) * (180 / Math.PI), (pad.a1 - pad.a0) / 2 - 0.01)
  const a = pad.a0 + am + rnd() * (pad.a1 - pad.a0 - 2 * am)
  return { x: RULES_CENTER.x + rr * Math.cos(rad(a)), y: pad.y, z: RULES_CENTER.z + rr * Math.sin(rad(a)) }
}

/** Nearest unused mirror whose disc contains feet (x,z) and whose y is within eps; -1 if none. */
export function mirrorAt(mirrors: Mirror[], feet: P, eps: number, used: ReadonlySet<number>): number {
  let best = -1, bd = Infinity
  mirrors.forEach((m, i) => {
    if (used.has(i) || Math.abs(feet.y - m.y) > eps) return
    const d = Math.hypot(feet.x - m.x, feet.z - m.z)
    if (d <= m.r && d < bd) { bd = d; best = i }
  })
  return best
}

/** Distance from the eye centre to the pupil zone's centre: the zone ends 0.2 R inside the glass (Ruling L). */
export const eyeCoreOffset = (r: number, coreR: number) => Math.max(0, 0.8 * r - coreR)

/**
 * The Sentinel's hit test for one projectile step a -> b (catches fast steps that cross the whole sphere).
 * 'none' if the step misses the glass sphere (centre c, radius r). Otherwise 'core' when `coreActive` (the eye is
 * charging or overloaded) and the shot's line runs through the pupil zone (radius coreR, inside the body along
 * `facing`, a unit vector); else 'body'. The glass is always hit first: the pupil zone lies wholly inside it.
 */
export function eyeHit(a: P, b: P, c: P, facing: P, r: number, coreR: number, coreActive: boolean): 'none' | 'body' | 'core' {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z
  const len2 = dx * dx + dy * dy + dz * dz
  const u = len2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.y - a.y) * dy + (c.z - a.z) * dz) / len2))
  if (Math.hypot(a.x + dx * u - c.x, a.y + dy * u - c.y, a.z + dz * u - c.z) > r) return 'none'
  if (!coreActive) return 'body'
  const off = eyeCoreOffset(r, coreR)
  const k = { x: c.x + facing.x * off, y: c.y + facing.y * off, z: c.z + facing.z * off }
  // Closest approach of the shot's ray (from a, along a -> b) to the pupil zone's centre.
  const t = len2 < 1e-12 ? 0 : Math.max(0, ((k.x - a.x) * dx + (k.y - a.y) * dy + (k.z - a.z) * dz) / len2)
  return Math.hypot(a.x + dx * t - k.x, a.y + dy * t - k.y, a.z + dz * t - k.z) <= coreR ? 'core' : 'body'
}

/**
 * Crown shards that should still orbit the eye: `n`, minus `perStep` at each of 75 / 50 / 25 % HP, minus one per
 * mirror reflection (`broken`), never below 0. Using one count for both means no shard is removed twice.
 */
export function crownWant(hpFrac: number, n: number, perStep: number, broken: number): number {
  const lost = (hpFrac <= 0.75 ? 1 : 0) + (hpFrac <= 0.5 ? 1 : 0) + (hpFrac <= 0.25 ? 1 : 0)
  return Math.max(0, n - lost * perStep - broken)
}
