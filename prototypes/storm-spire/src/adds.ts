// Adds and loot: Shardlings (little storm-glass crystals that rise out of the fight tier, chase you and burst)
// and the storm tonic vials some of them drop. Everything is pooled at startup and moved by our own code (fight
// time), so the talent picker's time freeze stops them too. Shardlings walk on the pads of the tier they spawned
// on and can't cross a gap: a step that would leave the pads is cancelled.
import { Entity, Transform } from '@dcl/sdk/ecs'
import { Quaternion } from '@dcl/sdk/math'
import { climb } from './climb'
import { floatText, glassBurst, glintBurst, NUM, pulse, rise } from './fx'
import { PADS } from './layout'
import { surfaceAt } from './level'
import { box, cylinder, dist2d, hide, paint, playerFeet, rgb, v3, V3 } from './lib'
import { grantXp, tonicCap, tonicDrop } from './progression'
import { randomPointOnTier } from './rules'
import { run } from './state'
import { sfx } from './sfx'
import { stormHooks } from './stormkit'
import { T } from './tuning'

const COL = {
  body: rgb(0.5, 0.88, 1, 0.85),
  bodyHit: rgb(1, 1, 1),
  core: rgb(0.85, 1, 1),
  fuse: rgb(1, 0.25, 0.3),
  fuseDisc: rgb(1, 0.25, 0.3, 0.35),
  vial: rgb(0.3, 1, 0.45)
}
const SPAWN_TRIES = 6

export type ShardState = 'off' | 'emerge' | 'walk' | 'fuse'
export type Shardling = {
  body: Entity
  core: Entity
  disc: Entity
  state: ShardState
  x: number
  y: number // surface it stands on
  z: number
  hp: number
  maxHp: number
  speed: number
  t: number
  flashT: number
}
export const shardlings: Shardling[] = []

type Vial = { e: Entity; active: boolean; x: number; z: number; y: number; left: number }
const vials: Vial[] = []

/** Hook: the player takes damage (set by player.ts to avoid an import cycle at load). */
export const addHooks = {
  hurt: (_amount: number, _from: V3, _knock: number, _reason: string) => {}
}

export function setupAdds() {
  for (let i = 0; i < T.SHARD_POOL; i++) {
    shardlings.push({
      body: box(v3(0, -20, 0), v3(0, 0, 0), COL.body, { glow: true, intensity: 1.4 }),
      core: box(v3(0, -20, 0), v3(0, 0, 0), COL.core, { glow: true, intensity: 3 }),
      disc: cylinder(v3(0, -20, 0), v3(0, 0, 0), COL.fuseDisc),
      state: 'off',
      x: 0,
      y: 0,
      z: 0,
      hp: 0,
      maxHp: 1,
      speed: 3,
      t: 0,
      flashT: 0
    })
  }
  for (let i = 0; i < T.TONIC_POOL; i++) {
    vials.push({ e: box(v3(0, -20, 0), v3(0, 0, 0), COL.vial, { glow: true, intensity: 2 }), active: false, x: 0, z: 0, y: 0, left: 0 })
  }
  stormHooks.spawnShards = spawnShardlings
}

export const aliveShards = () => shardlings.filter((s) => s.state !== 'off')
export const shardCenter = (s: Shardling): V3 => v3(s.x, s.y + 0.7, s.z)

/** `n` Shardlings rise at random points on the fight tier's pads. */
export function spawnShardlings(n: number, hp: number, speed: number) {
  const f = playerFeet()
  let made = 0
  for (let i = 0; i < n; i++) {
    let p = randomPointOnTier(PADS, climb.fightTier, Math.random)
    for (let k = 0; k < SPAWN_TRIES && Math.hypot(p.x - f.x, p.z - f.z) < T.SHARD_SPAWN_CLEAR; k++) p = randomPointOnTier(PADS, climb.fightTier, Math.random)
    if (spawnShard(p.x, p.y, p.z, hp, speed)) made++
  }
  if (made > 0) sfx('chime')
}

/** Raise a Shardling out of the stone at (x, y, z). Returns false if the pool is full. */
export function spawnShard(x: number, y: number, z: number, hp: number, speed: number) {
  const s = shardlings.find((k) => k.state === 'off')
  if (!s) return false
  Object.assign(s, { state: 'emerge', x, y, z, hp, maxHp: hp, speed, t: 0, flashT: 0 })
  paint(s.core, COL.core, true, 3)
  paint(s.body, COL.body, true, 1.4)
  hide(s.disc)
  glintBurst(v3(x, y + 0.2, z), 5, 1.2)
  return true
}

function remove(s: Shardling) {
  s.state = 'off'
  hide(s.body)
  hide(s.core)
  hide(s.disc)
}

/** Damage a Shardling. Returns true if it died. */
export function damageShard(s: Shardling, amount: number, crit: boolean): boolean {
  if (s.state === 'off') return false
  s.hp -= amount
  s.flashT = 0.08
  paint(s.body, COL.bodyHit, true, 2)
  floatText(v3(s.x, s.y + 1.6, s.z), `${Math.round(amount)}${crit ? '!' : ''}`, crit ? NUM.crit : NUM.normal, crit ? 3.5 : 2.8)
  if (s.hp > 0) return false
  // Shattered.
  const at = shardCenter(s)
  glassBurst(at, 8, 2)
  glintBurst(at, 4, 1.6)
  sfx('pop')
  run.stats.shardlings++
  grantXp(T.SHARD_XP, v3(s.x, s.y + 1.8, s.z))
  if (Math.random() < tonicDrop()) dropVial(s.x, s.y, s.z)
  remove(s)
  return true
}

/** Move to (nx, nz) unless that step would leave the pads (a gap, an edge, another tier). */
function tryMove(s: Shardling, nx: number, nz: number): boolean {
  const ny = surfaceAt(nx, nz, s.y + 1)
  if (Math.abs(ny - s.y) > T.SHARD_STEP_EPS) return false
  s.x = nx
  s.z = nz
  s.y = ny
  return true
}

/** Shove a Shardling `d` metres away from `from` (Flare Nova); stops at the pad edge. */
export function shoveShard(s: Shardling, from: V3, d: number) {
  const dx = s.x - from.x
  const dz = s.z - from.z
  const l = Math.hypot(dx, dz) || 1
  const steps = Math.max(1, Math.ceil(d / 0.5))
  for (let k = 0; k < steps; k++) if (!tryMove(s, s.x + (dx / l) * (d / steps), s.z + (dz / l) * (d / steps))) break
  if (s.state === 'fuse') {
    s.state = 'walk' // knocked out of its fuse
    hide(s.disc)
    paint(s.core, COL.core, true, 3)
  }
}

function explode(s: Shardling) {
  const at = shardCenter(s)
  glassBurst(at, 10, 3)
  pulse(v3(s.x, s.y + 0.1, s.z), T.SHARD_BLAST_RADIUS * 2, 0.35)
  sfx('pop')
  const f = playerFeet()
  const above = f.y - s.y
  if (dist2d(f, at) <= T.SHARD_BLAST_RADIUS && above <= T.SHARD_BLAST_MAX_FEET && above >= -1) {
    addHooks.hurt(T.SHARD_DAMAGE, at, T.SHARD_KNOCK, 'A Shardling burst in your face.')
  }
  remove(s)
}

const SPIN = 90 // deg/s, visual

/** Per frame (fight time). */
export function updateAdds(dt: number, clock: number) {
  const f = playerFeet()
  for (const s of shardlings) {
    if (s.state === 'off') continue
    s.t += dt
    if (s.flashT > 0) {
      s.flashT -= dt
      if (s.flashT <= 0) paint(s.body, COL.body, true, 1.4)
    }
    let up = 1
    if (s.state === 'emerge') {
      up = Math.min(1, s.t / T.SHARD_EMERGE)
      if (s.t >= T.SHARD_EMERGE) {
        s.state = 'walk'
        s.t = 0
      }
    } else if (s.state === 'walk') {
      const dx = f.x - s.x
      const dz = f.z - s.z
      const d = Math.hypot(dx, dz)
      if (d <= T.SHARD_FUSE_RANGE && Math.abs(f.y - s.y) < T.SHARD_FUSE_HEIGHT) {
        s.state = 'fuse'
        s.t = 0
        sfx('chime')
        paint(s.core, COL.fuse, true, 4)
      } else if (d > 0.01) {
        const step = Math.min(d, s.speed * dt)
        tryMove(s, s.x + (dx / d) * step, s.z + (dz / d) * step)
        // Keep a little apart from each other.
        for (const o of shardlings) {
          if (o === s || o.state === 'off') continue
          const ox = s.x - o.x
          const oz = s.z - o.z
          const od = Math.hypot(ox, oz)
          if (od > 0.01 && od < 1.1) tryMove(s, s.x + (ox / od) * (1.1 - od) * 0.5, s.z + (oz / od) * (1.1 - od) * 0.5)
        }
      }
    } else if (s.state === 'fuse') {
      const k = Math.min(1, s.t / T.SHARD_FUSE)
      const D = T.SHARD_BLAST_RADIUS * 2 * k
      const dt2 = Transform.getMutable(s.disc)
      dt2.position = v3(s.x, s.y + 0.05, s.z)
      dt2.scale = v3(D, 0.04, D)
      if (s.t >= T.SHARD_FUSE) {
        explode(s)
        continue
      }
    }
    // Hover-bob, spin and place: a tall diamond with a bright core.
    const bob = s.state === 'walk' ? Math.abs(Math.sin(clock * 7 + s.x)) * 0.12 : 0
    const shake = s.state === 'fuse' ? Math.sin(clock * 60) * 0.06 : 0
    const h = 1.1 * up
    const spin = Quaternion.fromEulerDegrees(0, (clock * SPIN + s.z * 40) % 360, 45)
    const b = Transform.getMutable(s.body)
    b.position = v3(s.x + shake, s.y + h / 2 + bob, s.z)
    b.scale = v3(0.55 * up, 0.55 * up, 0.55 * up)
    b.rotation = Quaternion.multiply(spin, Quaternion.fromEulerDegrees(45, 0, 0))
    const c = Transform.getMutable(s.core)
    const cs = s.state === 'fuse' ? 0.3 + 0.12 * Math.sin(clock * 40) : 0.2
    c.position = v3(s.x + shake, s.y + h / 2 + bob, s.z)
    c.scale = v3(cs, cs * 1.6, cs)
    c.rotation = spin
  }
  updateVials(dt, clock, f)
}

// ---------------- Tonic vials (loot) ----------------

function dropVial(x: number, y: number, z: number) {
  const v = vials.find((k) => !k.active)
  if (!v) return
  v.active = true
  v.x = x
  v.z = z
  v.y = y
  v.left = T.TONIC_LIFETIME
  sfx('loot')
}

function updateVials(dt: number, clock: number, f: V3) {
  for (const v of vials) {
    if (!v.active) continue
    v.left -= dt
    if (v.left <= 0) {
      v.active = false
      hide(v.e)
      continue
    }
    const blink = v.left < 3 && Math.floor(clock * 6) % 2 === 0 ? 0 : 1
    const t = Transform.getMutable(v.e)
    t.position = v3(v.x, v.y + 0.6 + Math.sin(clock * 3) * 0.15, v.z)
    t.scale = v3(0.35 * blink, 0.5 * blink, 0.35 * blink)
    if (dist2d(f, v3(v.x, 0, v.z)) <= T.TONIC_PICKUP_RADIUS && f.y - v.y < 1.6 && f.y - v.y > -1) {
      v.active = false
      hide(v.e)
      sfx('tonic')
      rise(v3(f.x, f.y + 0.5, f.z), 'heal', 6, 2)
      if (run.tonics < tonicCap()) {
        run.tonics++
        floatText(v3(f.x, f.y + 2.2, f.z), '+1 TONIC', NUM.heal, 3.5)
      } else {
        const heal = Math.min(T.TONIC_OVERFLOW_HEAL, run.maxHp - run.hp)
        run.hp += heal
        floatText(v3(f.x, f.y + 2.2, f.z), `+${heal}`, NUM.heal, 3.5)
      }
    }
  }
}

/** Shatter every Shardling at once (the fight moves on: an Overload, or a debug phase jump). No XP, no loot. */
export function clearShardlings() {
  for (const s of shardlings) {
    if (s.state === 'off') continue
    glassBurst(shardCenter(s), 6, 1.6)
    remove(s)
  }
}

export function resetAdds() {
  for (const s of shardlings) remove(s)
  for (const v of vials) {
    v.active = false
    hide(v.e)
  }
}
