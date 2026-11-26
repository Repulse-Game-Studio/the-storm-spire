// Pure rules for The Storm Spire. Type-only import so `node --test` can load this file directly.
import type { Pad, Blocker } from './layout'

export type P = { x: number; y: number; z: number }
export const ABYSS_Y = -30
/** Duplicate of layout.CENTER (no runtime import allowed); a test keeps them equal. */
export const RULES_CENTER = { x: 48, z: 48 }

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

/**
 * The chest → feet offset, measured while the player stands still: how far the chest is above the highest pad under
 * (x, z) that lies between `min` and `max` below it. null if no pad fits (in the air, or on a shelter roof, which is
 * not a pad and sits more than `max` above the pad under it).
 */
export function feetOffsetFrom(pads: Pad[], chest: P, min: number, max: number): number | null {
  let best: number | null = null
  for (const p of pads) {
    if (!padContains(p, chest.x, chest.z)) continue
    const d = chest.y - p.y
    if (d >= min && d <= max && (best === null || d < best)) best = d
  }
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
  // Either way: an expanding ring (prevR < r) or one coming back (prevR > r).
  if (d < Math.min(prevR, r) - halfWidth || d > Math.max(prevR, r) + halfWidth) return 'none'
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

// ---------------- Skyfall (a lightning storm of red circles) ----------------

/**
 * Where Skyfall's strikes land on `tier`, in the order they strike. If you stand on the tier, the first is under
 * your feet and the next `near - 1` are within `nearR` of you; the rest are anywhere on the tier, at least
 * `margin` from a pad's edge. No two centres are closer than `gap`, so there's always ground between the circles.
 * Points that find no room after `tries` re-rolls are skipped (a small tier gets fewer). The near ones come first,
 * the far ones sorted by distance from you, so the strikes ripple outward.
 */
export function skyfallPoints(
  pads: Pad[],
  tier: number,
  feet: { x: number; z: number } | null,
  rnd: () => number,
  o: { count: number; near: number; nearR: number; gap: number; margin?: number; tries?: number }
): P[] {
  const margin = o.margin ?? 0.8
  const tries = o.tries ?? 30
  const own = pads.filter((p) => p.tier === tier)
  const out: P[] = []
  const roomy = (x: number, z: number) => out.every((q) => Math.hypot(q.x - x, q.z - z) >= o.gap)
  const onTier = (x: number, z: number) => own.find((p) => padContains(p, x, z, -margin)) ?? null
  const add = (x: number, z: number, pad: Pad) => out.push({ x, y: pad.y, z })
  const here = feet ? own.find((p) => padContains(p, feet.x, feet.z)) : undefined
  if (feet && here) {
    add(feet.x, feet.z, here)
    for (let i = 1; i < o.near; i++) {
      for (let k = 0; k < tries; k++) {
        const a = rnd() * Math.PI * 2, r = o.gap + rnd() * Math.max(0, o.nearR - o.gap)
        const x = feet.x + Math.cos(a) * r, z = feet.z + Math.sin(a) * r
        const pad = onTier(x, z)
        if (pad && roomy(x, z)) { add(x, z, pad); break }
      }
    }
  }
  const far: P[] = []
  for (let i = out.length; i < o.count; i++) {
    for (let k = 0; k < tries; k++) {
      const q = randomPointOnTier(pads, tier, rnd, margin)
      if (roomy(q.x, q.z) && far.every((f) => Math.hypot(f.x - q.x, f.z - q.z) >= o.gap)) { far.push(q); break }
    }
  }
  if (feet) far.sort((a, b) => Math.hypot(a.x - feet.x, a.z - feet.z) - Math.hypot(b.x - feet.x, b.z - feet.z))
  return [...out, ...far]
}

// ---------------- Potions (one per tier, placed at fight start) ----------------

/** A circle on a tier that a potion must keep out of. */
export type KeepOut = { x: number; z: number; r: number }

/** The layout fields potionKeepOut reads (pass the layout module itself). */
export type PotionLayout = {
  TIER_Y: number[]
  VENTS: { tier: number; to: number; x: number; z: number; r: number }[]
  RUNE_SPOTS: { tier: number; x: number; z: number }[]
  ENTRIES: { x: number; y: number; z: number }[][]
  SHELTERS: { tier: number; shape: Blocker; back?: Blocker }[]
  GATE: { x: number; z: number; w: number; y: number }
}

/**
 * Where a potion on `tier` must not lie: vents you board there and vents that drop you off there (their lift
 * column), rune spots (you'd drink it by accident while stomping), entry pads (where a wash-back lands you),
 * shelters (it could sit inside a wall) and, on the Terrace, the gate.
 */
export function potionKeepOut(L: PotionLayout, tier: number): KeepOut[] {
  const out: KeepOut[] = []
  for (const v of L.VENTS) if (v.tier === tier || v.to === tier) out.push({ x: v.x, z: v.z, r: v.r + 1.5 })
  for (const s of L.RUNE_SPOTS) if (s.tier === tier) out.push({ x: s.x, z: s.z, r: 2 })
  for (const e of L.ENTRIES[tier] ?? []) out.push({ x: e.x, z: e.z, r: 2 })
  for (const s of L.SHELTERS) {
    if (s.tier !== tier) continue
    for (const b of s.back ? [s.shape, s.back] : [s.shape]) {
      out.push({ x: b.x, z: b.z, r: (b.kind === 'cyl' ? b.r : Math.hypot(b.w, b.d) / 2) + 0.8 })
    }
  }
  if (tier === 0) out.push({ x: L.GATE.x, z: L.GATE.z, r: L.GATE.w / 2 + 2 })
  return out
}

/** True if (x, z) is outside every keep-out circle, with `pad` of extra room. */
export const clearOf = (p: { x: number; z: number }, keep: KeepOut[], pad = 0) => keep.every((k) => Math.hypot(p.x - k.x, p.z - k.z) > k.r + pad)

/**
 * A random spot for a tier's potion: on its pads, at least `margin` from an edge, outside every keep-out circle.
 * Re-rolls up to `tries` times; if nothing clear turns up (it never does for this layout), the last roll stands.
 */
export function potionSpot(pads: Pad[], tier: number, rnd: () => number, keep: KeepOut[], margin = 1.5, tries = 60): P {
  let p = randomPointOnTier(pads, tier, rnd, margin)
  for (let i = 0; i < tries && !clearOf(p, keep); i++) p = randomPointOnTier(pads, tier, rnd, margin)
  return p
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

/** Crown shards that should still orbit the eye: `n`, minus `perStep` at each HP step it is at or below (`steps`, the phase thresholds in game), never below 0. */
export function crownWant(hpFrac: number, n: number, perStep: number, steps: number[] = [0.75, 0.5, 0.25]): number {
  const lost = steps.filter((s) => hpFrac <= s).length
  return Math.max(0, n - lost * perStep)
}

// ---------------- The wisp (companion turret) ----------------

/**
 * True if a shot from a to b is unobstructed: no blocker on the segment and no pad slab ([y - thick, y]) at any
 * sample point `step` m apart (the same two things that stop a Sunspark bolt in flight).
 */
export function lineClear(a: P, b: P, blockers: Blocker[], pads: Pad[], thick: number, step = 0.5): boolean {
  if (segmentBlocked(a, b, blockers)) return false
  const len = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)
  const n = Math.max(1, Math.ceil(len / step))
  for (let i = 1; i < n; i++) {
    const k = i / n
    if (solidAt(pads, { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k }, thick)) return false
  }
  return true
}

export type WispOffset = { right: number; up: number; back: number }

/**
 * Where the wisp wants to float: `off.right` m to the avatar's right, `off.up` m above its feet and `off.back` m
 * behind it. `fwd` is the avatar's horizontal facing (any length; zero falls back to +Z). Left-handed like the SDK:
 * facing +Z, right is +X.
 */
export function wispAnchor(feet: P, fwd: { x: number; z: number }, off: WispOffset): P {
  const l = Math.hypot(fwd.x, fwd.z)
  const fx = l > 1e-6 ? fwd.x / l : 0, fz = l > 1e-6 ? fwd.z / l : 1
  const rx = fz, rz = -fx
  return { x: feet.x + rx * off.right - fx * off.back, y: feet.y + off.up, z: feet.z + rz * off.right - fz * off.back }
}

/**
 * The wisp's target: the nearest Shardling within `addRange` (horizontal) of the player that the wisp can hit
 * (within `range` of it and `clear` from it), else the eye if it can hit that, else none. `shards` are their centres;
 * `eye` is null when there is no eye to shoot. Returns the shard index, 'eye' or null.
 */
export function pickWispTarget(
  player: P,
  wisp: P,
  shards: P[],
  eye: P | null,
  addRange: number,
  range: number,
  clear: (a: P, b: P) => boolean
): number | 'eye' | null {
  const d3 = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
  const order = shards
    .map((s, i) => ({ i, d: Math.hypot(s.x - player.x, s.z - player.z) }))
    .filter((o) => o.d <= addRange)
    .sort((a, b) => a.d - b.d)
  for (const o of order) if (d3(shards[o.i], wisp) <= range && clear(wisp, shards[o.i])) return o.i
  if (eye && d3(eye, wisp) <= range && clear(wisp, eye)) return 'eye'
  return null
}
