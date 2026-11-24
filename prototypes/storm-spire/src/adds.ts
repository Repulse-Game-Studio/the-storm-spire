// Adds and loot: wicklings (little candle creatures that run at you and burst) and the wick tonic
// vials some of them drop. Everything is pooled at startup and moved by our own code (fight time),
// so the talent picker's time freeze stops them too.
import { Entity, Transform } from '@dcl/sdk/ecs'
import { candles, surfaceAt } from './arena'
import { emberBurst, floatText, NUM, pulse, rise, waxBurst } from './fx'
import { box, cylinder, dist2d, hide, paint, playerFeet, rgb, v3, V3 } from './lib'
import { grantXp, tonicCap, tonicDrop } from './progression'
import { run } from './state'
import { sfx } from './sfx'
import { T } from './tuning'

const COL = {
  body: rgb(0.92, 0.85, 0.7),
  bodyHit: rgb(1, 1, 1),
  flame: rgb(1, 0.6, 0.15),
  fuse: rgb(1, 0.15, 0.1),
  fuseDisc: rgb(1, 0.2, 0.1, 0.35),
  vial: rgb(0.3, 1, 0.45)
}

export type WickState = 'off' | 'emerge' | 'walk' | 'fuse'
export type Wick = {
  body: Entity
  flame: Entity
  disc: Entity
  state: WickState
  x: number
  z: number
  hp: number
  maxHp: number
  speed: number
  t: number
  flashT: number
}
export const wicks: Wick[] = []

type Vial = { e: Entity; active: boolean; x: number; z: number; y: number; left: number }
const vials: Vial[] = []

/** Hook: the player takes damage (set by player.ts to avoid an import cycle at load). */
export const addHooks = {
  hurt: (_amount: number, _from: V3, _knock: number, _reason: string) => {}
}

export function setupAdds() {
  for (let i = 0; i < T.WICK_POOL; i++) {
    wicks.push({
      body: cylinder(v3(0, -20, 0), v3(0, 0, 0), COL.body, { radiusBottom: 0.5, radiusTop: 0.42 }),
      flame: box(v3(0, -20, 0), v3(0, 0, 0), COL.flame, { glow: true, intensity: 3 }),
      disc: cylinder(v3(0, -20, 0), v3(0, 0, 0), COL.fuseDisc),
      state: 'off',
      x: 0,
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
}

export const aliveWicks = () => wicks.filter((w) => w.state !== 'off')
export const wickCenter = (w: Wick): V3 => v3(w.x, 0.7, w.z)

/** Climb a wickling out of the floor at (x, z). Returns false if the pool is full. */
export function spawnWick(x: number, z: number, hp: number, speed: number) {
  const w = wicks.find((k) => k.state === 'off')
  if (!w) return false
  Object.assign(w, { state: 'emerge', x, z, hp, maxHp: hp, speed, t: 0, flashT: 0 })
  paint(w.flame, COL.flame, true, 3)
  paint(w.body, COL.body)
  hide(w.disc)
  waxBurst(v3(x, 0.2, z), 4, 1.2)
  return true
}

function remove(w: Wick) {
  w.state = 'off'
  hide(w.body)
  hide(w.flame)
  hide(w.disc)
}

/** Damage a wickling. Returns true if it died. */
export function damageWick(w: Wick, amount: number, crit: boolean): boolean {
  if (w.state === 'off') return false
  w.hp -= amount
  w.flashT = 0.08
  paint(w.body, COL.bodyHit, true, 1.5)
  floatText(v3(w.x, 1.6, w.z), `${Math.round(amount)}${crit ? '!' : ''}`, crit ? NUM.crit : NUM.normal, crit ? 3.5 : 2.8)
  if (w.hp > 0) return false
  // Slain.
  const at = v3(w.x, 0.8, w.z)
  emberBurst(at, 6, 2)
  waxBurst(at, 5, 1.6)
  sfx('pop')
  run.stats.wicklings++
  grantXp(T.WICK_XP, v3(w.x, 1.8, w.z))
  if (Math.random() < tonicDrop()) dropVial(w.x, w.z)
  remove(w)
  return true
}

/** Shove a wickling `d` metres away from `from` (Kindle Nova). */
export function shoveWick(w: Wick, from: V3, d: number) {
  const dx = w.x - from.x
  const dz = w.z - from.z
  const l = Math.hypot(dx, dz) || 1
  w.x += (dx / l) * d
  w.z += (dz / l) * d
  keepInside(w)
  if (w.state === 'fuse') {
    w.state = 'walk' // knocked out of its fuse
    hide(w.disc)
    paint(w.flame, COL.flame, true, 3)
  }
}

function keepInside(w: Wick) {
  const C = T.BOSS_POS
  const dx = w.x - C.x
  const dz = w.z - C.z
  const r = Math.hypot(dx, dz) || 1
  const minR = T.DAIS_RADIUS + 0.6
  const maxR = T.CHAPEL_RADIUS - 0.8
  if (r < minR || r > maxR) {
    const k = r < minR ? minR / r : maxR / r
    w.x = C.x + dx * k
    w.z = C.z + dz * k
  }
  for (const c of candles) {
    const cx = w.x - c.x
    const cz = w.z - c.z
    const cr = Math.hypot(cx, cz) || 1
    const m = T.CANDLE_RADIUS + 0.45
    if (cr < m) {
      w.x = c.x + (cx / cr) * m
      w.z = c.z + (cz / cr) * m
    }
  }
}

function explode(w: Wick) {
  const at = v3(w.x, 0.6, w.z)
  emberBurst(at, 10, 3)
  pulse(v3(w.x, 0.1, w.z), T.WICK_BLAST_RADIUS * 2, 0.35)
  sfx('pop')
  const f = playerFeet()
  if (dist2d(f, at) <= T.WICK_BLAST_RADIUS && f.y <= T.WICK_BLAST_MAX_FEET) addHooks.hurt(T.WICK_DAMAGE, at, T.WICK_KNOCK, 'A wickling burst in your face.')
  remove(w)
}

/** Per frame (fight time). */
export function updateAdds(dt: number, clock: number) {
  const f = playerFeet()
  for (const w of wicks) {
    if (w.state === 'off') continue
    w.t += dt
    if (w.flashT > 0) {
      w.flashT -= dt
      if (w.flashT <= 0) paint(w.body, COL.body)
    }
    let up = 1
    if (w.state === 'emerge') {
      up = Math.min(1, w.t / T.WICK_EMERGE)
      if (w.t >= T.WICK_EMERGE) {
        w.state = 'walk'
        w.t = 0
      }
    } else if (w.state === 'walk') {
      const dx = f.x - w.x
      const dz = f.z - w.z
      const d = Math.hypot(dx, dz)
      if (d <= T.WICK_FUSE_RANGE) {
        w.state = 'fuse'
        w.t = 0
        sfx('hiss')
        paint(w.flame, COL.fuse, true, 4)
      } else {
        const step = Math.min(d, w.speed * dt)
        w.x += (dx / d) * step
        w.z += (dz / d) * step
        // Keep a little apart from each other.
        for (const o of wicks) {
          if (o === w || o.state === 'off') continue
          const ox = w.x - o.x
          const oz = w.z - o.z
          const od = Math.hypot(ox, oz)
          if (od > 0.01 && od < 1.1) {
            w.x += (ox / od) * (1.1 - od) * 0.5
            w.z += (oz / od) * (1.1 - od) * 0.5
          }
        }
        keepInside(w)
      }
    } else if (w.state === 'fuse') {
      const k = Math.min(1, w.t / T.WICK_FUSE)
      const D = T.WICK_BLAST_RADIUS * 2 * k
      const dt2 = Transform.getMutable(w.disc)
      dt2.position = v3(w.x, 0.05, w.z)
      dt2.scale = v3(D, 0.04, D)
      if (w.t >= T.WICK_FUSE) {
        explode(w)
        continue
      }
    }
    // Waddle (bob + sway) and place.
    const bob = w.state === 'walk' ? Math.abs(Math.sin(clock * 9 + w.x)) * 0.12 : 0
    const shake = w.state === 'fuse' ? Math.sin(clock * 60) * 0.06 : 0
    const h = 1.1 * up
    const b = Transform.getMutable(w.body)
    b.position = v3(w.x + shake, h / 2 + bob, w.z)
    b.scale = v3(0.7, h, 0.7)
    const fl = Transform.getMutable(w.flame)
    const fs = w.state === 'fuse' ? 0.3 + 0.15 * Math.sin(clock * 40) : 0.22
    fl.position = v3(w.x + shake, h + 0.2 + bob, w.z)
    fl.scale = v3(fs, fs * 1.6, fs)
  }
  updateVials(dt, clock, f)
}

// ---------------- Tonic vials (loot) ----------------

function dropVial(x: number, z: number) {
  const v = vials.find((k) => !k.active)
  if (!v) return
  v.active = true
  v.x = x
  v.z = z
  v.y = surfaceAt(x, z)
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
    if (dist2d(f, v3(v.x, 0, v.z)) <= T.TONIC_PICKUP_RADIUS && f.y - v.y < 1.6) {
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

export function resetAdds() {
  for (const w of wicks) remove(w)
  for (const v of vials) {
    v.active = false
    hide(v.e)
  }
}
