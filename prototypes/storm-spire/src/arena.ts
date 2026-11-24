// The Sunken Chandlery: ground, chapel floor, ring wall + door, candle pillars, the dais,
// the tallow-tide overlay and the wax seals (stomp weak points).
import { EasingFunction, Entity, Transform, Tween } from '@dcl/sdk/ecs'
import { Color4, Quaternion } from '@dcl/sdk/math'
import { shardBurst, waxBurst } from './fx'
import { box, cylinder, dist2d, hide, label, paint, rand, rgb, ringPoint, v3, V3 } from './lib'
import { sfx } from './sfx'
import { T } from './tuning'

export const COLORS = {
  ground: rgb(0.12, 0.1, 0.1),
  floor: rgb(0.24, 0.2, 0.19),
  floorWarm: rgb(0.45, 0.28, 0.14), // tide warning flicker
  wall: rgb(0.2, 0.17, 0.17),
  wallTrim: rgb(0.32, 0.26, 0.22),
  candle: rgb(0.93, 0.88, 0.74),
  candleDim: rgb(0.8, 0.74, 0.6),
  wick: rgb(0.1, 0.08, 0.06),
  flame: rgb(1, 0.7, 0.2),
  dais: rgb(0.36, 0.3, 0.26),
  tide: rgb(1, 0.55, 0.15, 0.78),
  seal: rgb(1, 0.78, 0.3),
  sealCore: rgb(0.75, 0.25, 0.1),
  beacon: rgb(1, 0.85, 0.4, 0.3),
  start: rgb(1, 0.65, 0.25),
  door: rgb(0.28, 0.22, 0.2)
}

const C = T.BOSS_POS

// ---------------- Static scenery ----------------

let floor: Entity
let tide: Entity
let door: Entity
const doorPos = ringPoint((T.DOOR_SEGMENT / T.WALL_SEGMENTS) * 360, T.WALL_RADIUS, T.WALL_HEIGHT / 2)

export type Candle = { x: number; z: number; h: number; flame: Entity }
export const candles: Candle[] = []

export function setupArena() {
  const S = T.ARENA_SIZE
  box(v3(S / 2, -0.1, S / 2), v3(S, 0.2, S), COLORS.ground, { collider: true })
  floor = cylinder(v3(C.x, 0.01, C.z), v3(T.CHAPEL_RADIUS * 2, 0.02, T.CHAPEL_RADIUS * 2), COLORS.floor)
  tide = cylinder(v3(C.x, -20, C.z), v3(0, 0, 0), COLORS.tide, { glow: true, intensity: 0.8 })

  // Ring wall (one segment is the door: it rises when the fight starts).
  const N = T.WALL_SEGMENTS
  const segLen = ((2 * Math.PI * T.WALL_RADIUS) / N) * 1.08
  for (let i = 0; i < N; i++) {
    const deg = (i / N) * 360
    const p = ringPoint(deg, T.WALL_RADIUS, T.WALL_HEIGHT / 2)
    // Box local +Z runs along the wall (tangent): yaw θ maps +Z to (sin θ, cos θ), tangent is (−sin a, cos a).
    const rot = Quaternion.fromEulerDegrees(0, -deg, 0)
    if (i === T.DOOR_SEGMENT) {
      door = box(v3(p.x, -T.WALL_HEIGHT / 2 - 0.1, p.z), v3(0.8, T.WALL_HEIGHT, segLen), COLORS.door, { collider: true, rotation: rot })
      continue
    }
    box(p, v3(0.8, T.WALL_HEIGHT, segLen), COLORS.wall, { collider: true, rotation: rot })
    box(v3(p.x, T.WALL_HEIGHT + 0.1, p.z), v3(1.0, 0.2, segLen), COLORS.wallTrim, { rotation: rot })
    if (i % 2 === 0) {
      // Little wall-top candles (decor).
      cylinder(v3(p.x, T.WALL_HEIGHT + 0.6, p.z), v3(0.35, 0.8, 0.35), COLORS.candle)
      box(v3(p.x, T.WALL_HEIGHT + 1.15, p.z), v3(0.16, 0.3, 0.16), COLORS.flame, { glow: true, intensity: 2.5 })
    }
  }

  // The dais she stands on (safe from the tide).
  cylinder(v3(C.x, T.DAIS_HEIGHT / 2, C.z), v3(T.DAIS_RADIUS * 2, T.DAIS_HEIGHT, T.DAIS_RADIUS * 2), COLORS.dais, { collider: true })

  // Candle pillars.
  for (const d of T.CANDLES) {
    const p = ringPoint(d.a, T.CANDLE_RING)
    const D = T.CANDLE_RADIUS * 2
    cylinder(v3(p.x, d.h / 2, p.z), v3(D, d.h, D), COLORS.candle, { collider: true })
    // A drip collar and the wick + flame on top (the flame is off to the side so you can stand there).
    cylinder(v3(p.x, d.h - 0.15, p.z), v3(D * 1.08, 0.3, D * 1.08), COLORS.candleDim)
    box(v3(p.x, d.h + 0.25, p.z), v3(0.12, 0.5, 0.12), COLORS.wick)
    const flame = box(v3(p.x, d.h + 0.65, p.z), v3(0.3, 0.5, 0.3), COLORS.flame, { glow: true, intensity: 3 })
    candles.push({ x: p.x, z: p.z, h: d.h, flame })
  }

  // Start pad + sign.
  box(v3(T.START_POS.x, 0.06, T.START_POS.z), v3(4, 0.12, 3), COLORS.start, { glow: true, intensity: 0.8, collider: true })
  label('THE TALLOW MATRIARCH\nwalk through the door to begin', v3(T.START_POS.x, 3, T.START_POS.z + 1.5), 2, Color4.White())
  label('LMB spark · E nova · F ward · 1 lance · 2 dash · 3 sunflare · 4 tonic', v3(T.START_POS.x, 2.2, T.START_POS.z + 1.5), 1.2, Color4.create(1, 0.85, 0.5, 1))

  setupSeals()
}

let doorUp = false
export function openDoor() {
  if (!doorUp) return
  doorUp = false
  Tween.setMove(door, v3(doorPos.x, doorPos.y + 0.01, doorPos.z), v3(doorPos.x, -T.WALL_HEIGHT / 2 - 0.1, doorPos.z), 900, EasingFunction.EF_EASEINQUAD)
}
export function closeDoor() {
  if (doorUp) return
  doorUp = true
  Tween.setMove(door, v3(doorPos.x, -T.WALL_HEIGHT / 2 - 0.1, doorPos.z), v3(doorPos.x, doorPos.y, doorPos.z), 900, EasingFunction.EF_EASEOUTQUAD)
}

/** Floor look for the tide: 'calm' | 'warm' (warning flicker) | 'flood' (molten wax visible). */
export function paintTide(mode: 'calm' | 'warm' | 'flood' | 'off') {
  if (mode === 'warm') paint(floor, COLORS.floorWarm, true, 0.5)
  else paint(floor, COLORS.floor)
  const t = Transform.getMutable(tide)
  if (mode === 'flood') {
    t.position = v3(C.x, 0.07, C.z)
    t.scale = v3(T.CHAPEL_RADIUS * 2, 0.08, T.CHAPEL_RADIUS * 2)
  } else hide(tide)
}

/** The Last Candle: the tide rises over everything. k = 0..1 */
export function finaleTide(k: number) {
  const t = Transform.getMutable(tide)
  t.position = v3(C.x, 0.07 + k * 4, C.z)
  t.scale = v3(T.CHAPEL_RADIUS * 2, 0.1 + k * 8, T.CHAPEL_RADIUS * 2)
}

/** Flicker the candle flames off (gutter / finale) or back on. */
export function setCandleFlames(on: boolean) {
  for (const c of candles) {
    Transform.getMutable(c.flame).scale = on ? v3(0.3, 0.5, 0.3) : v3(0.12, 0.12, 0.12)
  }
}

// ---------------- Surfaces ----------------

/** Height of whatever stands at (x, z): a candle top, the dais or the floor. */
export function surfaceAt(x: number, z: number): number {
  const p = v3(x, 0, z)
  for (const c of candles) if (dist2d(p, v3(c.x, 0, c.z)) <= T.CANDLE_RADIUS + 0.15) return c.h
  if (dist2d(p, v3(C.x, 0, C.z)) <= T.DAIS_RADIUS + 0.1) return T.DAIS_HEIGHT
  return 0
}

export const onCandle = (p: V3) => candles.some((c) => dist2d(p, v3(c.x, 0, c.z)) <= T.CANDLE_RADIUS + 0.3 && p.y >= c.h - 0.4)

// ---------------- Wax seals (stomp weak points) ----------------

export type Seal = { pad: Entity; core: Entity; beacon: Entity; active: boolean; x: number; z: number; left: number }
export const seals: Seal[] = []

function setupSeals() {
  for (let i = 0; i < 4; i++) {
    seals.push({
      pad: cylinder(v3(0, -20, 0), v3(0, 0, 0), COLORS.seal, { glow: true, intensity: 1.6 }),
      core: cylinder(v3(0, -20, 0), v3(0, 0, 0), COLORS.sealCore, { glow: true, intensity: 1 }),
      beacon: box(v3(0, -20, 0), v3(0, 0, 0), COLORS.beacon, { glow: true, intensity: 1 }),
      active: false,
      x: 0,
      z: 0,
      left: 0
    })
  }
}

/** Show `n` seals in free spots around the Matriarch for `seconds`. */
export function spawnSeals(n: number, seconds: number) {
  const placed: V3[] = seals.filter((s) => s.active).map((s) => v3(s.x, 0, s.z))
  let made = 0
  for (const s of seals) {
    if (made >= n) break
    if (s.active) continue
    let p = ringPoint(rand(0, 360), rand(T.SEAL_RING[0], T.SEAL_RING[1]))
    for (let tries = 0; tries < 20; tries++) {
      const free = surfaceAt(p.x, p.z) === 0 && placed.every((q) => dist2d(q, p) > T.SEAL_RADIUS * 3)
      if (free) break
      p = ringPoint(rand(0, 360), rand(T.SEAL_RING[0], T.SEAL_RING[1]))
    }
    placed.push(p)
    s.active = true
    s.x = p.x
    s.z = p.z
    s.left = seconds
    const D = T.SEAL_RADIUS * 2
    const pad = Transform.getMutable(s.pad)
    pad.position = v3(p.x, 0.06, p.z)
    pad.scale = v3(D, 0.1, D)
    const core = Transform.getMutable(s.core)
    core.position = v3(p.x, 0.12, p.z)
    core.scale = v3(D * 0.45, 0.06, D * 0.45)
    const b = Transform.getMutable(s.beacon)
    b.position = v3(p.x, 4, p.z)
    b.scale = v3(0.25, 8, 0.25)
    waxBurst(v3(p.x, 0.3, p.z), 5)
    made++
  }
}

export function clearSeal(s: Seal, cracked: boolean) {
  if (!s.active) return
  s.active = false
  if (cracked) {
    shardBurst(v3(s.x, 0.4, s.z), 12, 4)
    sfx('stomp')
  } else waxBurst(v3(s.x, 0.2, s.z), 3, 1)
  hide(s.pad)
  hide(s.core)
  hide(s.beacon)
}

export function clearSeals() {
  for (const s of seals) clearSeal(s, false)
}

/** Count down seal lifetimes (fight time). Seals pulse while they last. */
export function updateSeals(dt: number, clock: number) {
  for (const s of seals) {
    if (!s.active) continue
    s.left -= dt
    if (s.left <= 0) {
      clearSeal(s, false)
      continue
    }
    const D = T.SEAL_RADIUS * 2
    const k = 0.45 + 0.12 * Math.sin(clock * 8)
    const blink = s.left < 1.5 && Math.floor(clock * 6) % 2 === 0 ? 0.2 : 1
    Transform.getMutable(s.core).scale = v3(D * k * blink, 0.06, D * k * blink)
  }
}
