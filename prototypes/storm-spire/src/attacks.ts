// The Matriarch's attacks. Every one is telegraphed three ways: a ground marker, a sound and a HUD
// warning line with a countdown. All are driven by fight time (`dt` is 0 while the talent picker
// freezes time) and every entity is pooled at startup.
//
//  drip   wax drops fall on red discs around you            → keep moving
//  glob   a homing wax glob thrown from her hand             → parry with F as it reaches you, or sidestep
//  sweep  a flame beam sweeps around her at ankle height     → jump it, or stand on a candle / the dais
//  brood  wicklings climb out of marked spots                → burn them (they run at you and burst)
//  tide   molten wax floods the floor                        → get onto a candle or the dais
//  slam   both arms come down, shockwave rings roll outward  → jump each ring as it passes
import { Entity, Transform } from '@dcl/sdk/ecs'
import { Quaternion } from '@dcl/sdk/math'
import { spawnWick } from './adds'
import { onCandle, paintTide, surfaceAt } from './arena'
import { boss, handPos, headPos, setHandHot, setPose } from './boss'
import { emberBurst, floatText, glintBurst, NUM, pulse, waxBurst } from './fx'
import {
  box,
  clamp,
  cylinder,
  dist2d,
  dist3,
  hide,
  norm,
  paint,
  playerChest,
  playerFeet,
  polar,
  rand,
  rgb,
  ringPoint,
  sphere,
  v3,
  V3,
  wrapDeg,
  yaw
} from './lib'
import { applyLocomotion } from './progression'
import { phaseDef, run, setWarning } from './state'
import { sfx } from './sfx'
import { AttackKind, T } from './tuning'

const COL = {
  outer: rgb(1, 0.2, 0.1, 0.32),
  hot: rgb(1, 0.95, 0.85, 0.6),
  inner: rgb(1, 0.75, 0.2, 0.6),
  drop: rgb(0.98, 0.9, 0.72),
  glob: rgb(1, 0.55, 0.12),
  globBack: rgb(0.45, 0.95, 1),
  target: rgb(1, 0.25, 0.1, 0.4),
  beamWarn: rgb(1, 0.2, 0.1, 0.35),
  beam: rgb(1, 0.55, 0.1),
  arrow: rgb(1, 0.35, 0.15, 0.6),
  ring: rgb(1, 0.6, 0.2),
  brood: rgb(0.9, 0.85, 0.7, 0.45)
}

/** Callbacks into fight.ts / player.ts (set at startup, avoids import cycles at load). */
export const atkHooks = {
  hurt: (_amount: number, _from: V3 | null, _knock: number, _reason: string, _dot = false) => {},
  damageBoss: (_amount: number, _kind: 'parry', _at: V3) => {},
  onParry: () => {},
  slamSeals: () => {}
}

const tele = (base: number) => Math.max(T.TELEGRAPH_MIN, base * phaseDef().chargeMul)

// ---------------- Ground marks (drips + brood spots) ----------------

type Mark = {
  outer: Entity
  inner: Entity
  drop: Entity
  active: boolean
  kind: 'drip' | 'brood'
  t: number
  len: number
  x: number
  y: number
  z: number
  r: number
  hot: boolean
}
const marks: Mark[] = []
const MAX_MARKS = 12

// ---------------- Globs ----------------

type Glob = {
  e: Entity
  state: 'off' | 'wait' | 'windup' | 'fly' | 'back'
  t: number
  wait: number
  windup: number
  pos: V3
  dir: V3
  travel: number
}
const globs: Glob[] = []
let targetRing: Entity

// ---------------- Sweep ----------------

type Beam = { e: Entity; arrow: Entity; deg: number }
const beams: Beam[] = []
const sweep = { state: 'off' as 'off' | 'warn' | 'on', t: 0, len: 0, dir: 1, speed: 80, traveled: 0, count: 1, soundT: 0, hitThis: false, clearedThis: false }

// ---------------- Tide ----------------

const tide = { state: 'off' as 'off' | 'warn' | 'on', t: 0, len: 0, tick: 0, flick: 0, warm: false }

// ---------------- Slam ----------------

type Ring = { segs: Entity[]; active: boolean; r: number; delay: number; passed: boolean }
const rings: Ring[] = []
const slam = { state: 'off' as 'off' | 'warn' | 'on', t: 0, len: 0, pulseT: 0 }

export function setupAttacks() {
  for (let i = 0; i < MAX_MARKS; i++) {
    marks.push({
      outer: cylinder(v3(0, -20, 0), v3(0, 0, 0), COL.outer),
      inner: cylinder(v3(0, -20, 0), v3(0, 0, 0), COL.inner, { glow: true }),
      drop: box(v3(0, -20, 0), v3(0, 0, 0), COL.drop, { glow: true, intensity: 0.6 }),
      active: false,
      kind: 'drip',
      t: 0,
      len: 1,
      x: 0,
      y: 0,
      z: 0,
      r: 1,
      hot: false
    })
  }
  for (let i = 0; i < 4; i++) {
    globs.push({
      e: sphere(v3(0, -20, 0), v3(0, 0, 0), COL.glob, { glow: true, intensity: 2 }),
      state: 'off',
      t: 0,
      wait: 0,
      windup: 0,
      pos: v3(0, 0, 0),
      dir: v3(0, 0, 1),
      travel: 0
    })
  }
  targetRing = cylinder(v3(0, -20, 0), v3(0, 0, 0), COL.target, { glow: true, intensity: 0.8 })
  for (let i = 0; i < 2; i++) {
    beams.push({
      e: box(v3(0, -20, 0), v3(0, 0, 0), COL.beamWarn, { glow: true }),
      arrow: box(v3(0, -20, 0), v3(0, 0, 0), COL.arrow, { glow: true }),
      deg: 0
    })
  }
  for (let i = 0; i < 2; i++) {
    const segs: Entity[] = []
    for (let k = 0; k < T.RING_SEGMENTS; k++) segs.push(box(v3(0, -20, 0), v3(0, 0, 0), COL.ring, { glow: true, intensity: 2.5 }))
    rings.push({ segs, active: false, r: 0, delay: 0, passed: false })
  }
}

// ---------------- Public API ----------------

export function startAttack(kind: AttackKind) {
  if (kind === 'drip') startDrips()
  else if (kind === 'glob') startGlobs()
  else if (kind === 'sweep') startSweep()
  else if (kind === 'brood') startBrood()
  else if (kind === 'tide') startTide()
  else if (kind === 'slam') startSlam()
}

/** True while any attack is still telegraphing or resolving (the scheduler waits for this). */
export function attackBusy() {
  return (
    marks.some((m) => m.active) || globs.some((g) => g.state !== 'off') || sweep.state !== 'off' || tide.state !== 'off' || slam.state !== 'off'
  )
}

/** Names of attacks in progress (debug readout). */
export function attackNames(): string {
  const n: string[] = []
  if (marks.some((m) => m.active && m.kind === 'drip')) n.push('drip')
  if (marks.some((m) => m.active && m.kind === 'brood')) n.push('brood')
  if (globs.some((g) => g.state !== 'off')) n.push('glob')
  if (sweep.state !== 'off') n.push(`sweep:${sweep.state}`)
  if (tide.state !== 'off') n.push(`tide:${tide.state}`)
  if (slam.state !== 'off') n.push(`slam:${slam.state}`)
  return n.join(' ') || '-'
}

/** Cancel everything in flight (gutter, death, win, restart). Leaves no telegraph behind. */
export function resetAttacks() {
  for (const m of marks) {
    m.active = false
    hide(m.outer)
    hide(m.inner)
    hide(m.drop)
  }
  for (const g of globs) {
    g.state = 'off'
    hide(g.e)
  }
  hide(targetRing)
  setHandHot(false)
  sweep.state = 'off'
  for (const b of beams) {
    hide(b.e)
    hide(b.arrow)
  }
  if (tide.state !== 'off') paintTide('off')
  tide.state = 'off'
  setInTide(false)
  slam.state = 'off'
  for (const r of rings) hideRing(r)
  if (!boss.dead) setPose('idle')
}

export function updateAttacks(dt: number, clock: number) {
  if (dt <= 0) return
  updateMarks(dt)
  updateGlobs(dt, clock)
  updateSweep(dt)
  updateTide(dt, clock)
  updateSlam(dt)
}

// ---------------- Drips ----------------

function armMark(kind: 'drip' | 'brood', x: number, z: number, r: number, len: number) {
  const m = marks.find((k) => !k.active)
  if (!m) return null
  const c = clampToChapel(x, z)
  m.active = true
  m.kind = kind
  m.t = 0
  m.len = len
  m.x = c.x
  m.z = c.z
  m.y = kind === 'drip' ? surfaceAt(c.x, c.z) : 0
  m.r = r
  m.hot = false
  paint(m.outer, kind === 'brood' ? COL.brood : COL.outer)
  const D = r * 2
  const o = Transform.getMutable(m.outer)
  o.position = v3(m.x, m.y + 0.04, m.z)
  o.scale = v3(D, 0.04, D)
  hide(m.inner)
  if (kind === 'drip') {
    const d = Transform.getMutable(m.drop)
    d.position = v3(m.x, T.DRIP_FALL_FROM, m.z)
    d.scale = v3(0.9, 1.3, 0.9)
    d.rotation = Quaternion.Identity()
  }
  return m
}

function clampToChapel(x: number, z: number) {
  const p = polar(v3(x, 0, z))
  const r = clamp(p.r, T.DAIS_RADIUS + 0.5, T.CHAPEL_RADIUS - 1)
  return ringPoint(p.deg, r)
}

function startDrips() {
  const P = phaseDef()
  const f = playerFeet()
  const len = tele(T.DRIP_WARN)
  for (let i = 0; i < P.drips; i++) {
    let x = f.x
    let z = f.z
    if (i > 0) {
      const a = rand(0, Math.PI * 2)
      const d = rand(1.5, T.DRIP_SPREAD)
      x += Math.cos(a) * d
      z += Math.sin(a) * d
    }
    armMark('drip', x, z, T.DRIP_RADIUS, len + i * T.DRIP_STAGGER)
  }
  setPose('summon')
  sfx('warn')
  setWarning(`WAX DRIPS x${P.drips}`, 'Red discs: get out before they fill!', len)
}

function updateMarks(dt: number) {
  for (const m of marks) {
    if (!m.active) continue
    m.t += dt
    const k = Math.min(1, m.t / m.len)
    const D = m.r * 2 * k
    const i = Transform.getMutable(m.inner)
    i.position = v3(m.x, m.y + 0.07, m.z)
    i.scale = v3(D, 0.06, D)
    if (!m.hot && m.len - m.t <= 0.35) {
      m.hot = true
      paint(m.outer, COL.hot, true, 2)
    }
    if (m.kind === 'drip') {
      const d = Transform.getMutable(m.drop)
      d.position = v3(m.x, m.y + (T.DRIP_FALL_FROM - m.y) * (1 - k * k), m.z)
    }
    if (m.t >= m.len) landMark(m)
  }
  if (boss.pose === 'summon' && !marks.some((m) => m.active) && tide.state === 'off') setPose('idle')
}

function landMark(m: Mark) {
  m.active = false
  hide(m.outer)
  hide(m.inner)
  hide(m.drop)
  if (m.kind === 'brood') {
    const P = phaseDef()
    if (spawnWick(m.x, m.z, P.wickHp, P.wickSpeed)) sfx('brood')
    return
  }
  const at = v3(m.x, m.y + 0.2, m.z)
  waxBurst(at, 6, 2)
  sfx('drip')
  const f = playerFeet()
  const above = f.y - m.y
  if (dist2d(f, at) <= m.r && above < 2.5 && above > -1) atkHooks.hurt(T.DRIP_DAMAGE, v3(m.x, m.y - 0.5, m.z), T.DRIP_KNOCK, 'A wax drip buried you.')
}

// ---------------- Brood ----------------

function startBrood() {
  const P = phaseDef()
  const len = tele(T.BROOD_WARN)
  const f = polar(playerFeet())
  const n = P.brood > 0 ? P.brood : 3 // phase 1 has no broods; the debug button still spawns 3
  for (let i = 0; i < n; i++) {
    // Spread around the player's side of the chapel, never right on top of you.
    const deg = f.deg + rand(-80, 80)
    const r = rand(T.BROOD_RING[0], T.BROOD_RING[1])
    let p = ringPoint(deg, r)
    if (surfaceAt(p.x, p.z) > 0) p = ringPoint(deg + 12, r)
    armMark('brood', p.x, p.z, 0.9, len + i * 0.12)
  }
  setPose('summon')
  sfx('brood')
  setWarning(`WICKLINGS x${n}`, 'Burn them before they reach you (E = Kindle Nova)', len, 'orange')
}

// ---------------- Globs ----------------

function startGlobs() {
  const P = phaseDef()
  let k = 0
  for (const g of globs) {
    if (k >= P.globs) break
    if (g.state !== 'off') continue
    g.state = 'wait'
    g.t = 0
    g.wait = k * T.GLOB_STAGGER
    g.windup = k === 0 ? tele(T.GLOB_WINDUP) : 0.35
    k++
  }
  setPose('throw')
  sfx('warn')
  const parry = run.level >= T.ABILITIES.ward.unlock
  setWarning(
    P.globs > 1 ? `WAX GLOBS x${P.globs}` : 'WAX GLOB',
    parry ? 'Press F (Snuff Ward) just as it reaches you to parry, or sidestep' : 'Sidestep it! (Snuff Ward unlocks at level 2)',
    tele(T.GLOB_WINDUP) + 0.6,
    'orange'
  )
}

function updateGlobs(dt: number, clock: number) {
  const chest = playerChest()
  let targeted = false
  for (const g of globs) {
    if (g.state === 'off') continue
    g.t += dt
    if (g.state === 'wait') {
      targeted = true
      if (g.t >= g.wait) {
        g.state = 'windup'
        g.t = 0
        setHandHot(true)
        setPose('throw')
      }
    } else if (g.state === 'windup') {
      targeted = true
      const k = Math.min(1, g.t / g.windup)
      g.pos = handPos()
      const s = T.GLOB_SIZE * (0.3 + 0.7 * k)
      const t = Transform.getMutable(g.e)
      t.position = g.pos
      t.scale = v3(s, s, s)
      if (g.t >= g.windup) {
        g.state = 'fly'
        g.t = 0
        g.travel = 0
        g.dir = norm(chest.x - g.pos.x, chest.y - g.pos.y, chest.z - g.pos.z)
        paint(g.e, COL.glob, true, 2)
        sfx('glob')
        if (!globs.some((o) => o.state === 'wait' || o.state === 'windup')) {
          setHandHot(false)
          setPose('idle')
        }
      }
    } else if (g.state === 'fly') {
      targeted = true
      // Limited homing towards your chest.
      const want = norm(chest.x - g.pos.x, chest.y - g.pos.y, chest.z - g.pos.z)
      g.dir = turnTowards(g.dir, want, (T.GLOB_TURN_DEG * Math.PI * dt) / 180)
      const step = T.GLOB_SPEED * dt
      g.pos = v3(g.pos.x + g.dir.x * step, g.pos.y + g.dir.y * step, g.pos.z + g.dir.z * step)
      g.travel += step
      Transform.getMutable(g.e).position = g.pos
      const d = dist3(g.pos, chest)
      if (run.wardLeft > 0 && d <= T.PARRY_RADIUS) {
        // PARRY: send it back at her head.
        g.state = 'back'
        g.t = 0
        paint(g.e, COL.globBack, true, 3)
        glintBurst(g.pos, 8, 2.5)
        sfx('parry')
        floatText(v3(chest.x, chest.y + 1.2, chest.z), 'PARRY!', NUM.parry, 5)
        atkHooks.onParry()
        continue
      }
      if (d <= T.GLOB_HIT_RADIUS) {
        splash(g, true)
        continue
      }
      const floor = surfaceAt(g.pos.x, g.pos.z)
      if (g.pos.y <= floor + 0.25 || g.travel >= T.GLOB_MAX_TRAVEL) splash(g, false)
    } else if (g.state === 'back') {
      const h = headPos()
      const dir = norm(h.x - g.pos.x, h.y - g.pos.y, h.z - g.pos.z)
      const step = T.PARRY_SPEED * dt
      g.pos = v3(g.pos.x + dir.x * step, g.pos.y + dir.y * step, g.pos.z + dir.z * step)
      Transform.getMutable(g.e).position = g.pos
      if (dist3(g.pos, h) <= 1.6) {
        g.state = 'off'
        hide(g.e)
        glintBurst(h, 10, 3)
        atkHooks.damageBoss(T.PARRY_DAMAGE, 'parry', h)
      }
    }
  }
  // Target ring under you while a glob is coming.
  if (targeted) {
    const f = playerFeet()
    const y = surfaceAt(f.x, f.z)
    const s = 1.6 + 0.25 * Math.sin(clock * 12)
    const t = Transform.getMutable(targetRing)
    t.position = v3(f.x, y + 0.05, f.z)
    t.scale = v3(s, 0.03, s)
  } else hide(targetRing)
}

function splash(g: Glob, direct: boolean) {
  g.state = 'off'
  hide(g.e)
  waxBurst(g.pos, 8, 2)
  emberBurst(g.pos, 4, 1.5)
  sfx('drip')
  const f = playerFeet()
  const chest = playerChest()
  if (direct || dist3(g.pos, chest) <= T.GLOB_SPLASH_RADIUS || dist2d(g.pos, f) <= T.GLOB_SPLASH_RADIUS * 0.7)
    atkHooks.hurt(T.GLOB_DAMAGE, g.pos, T.GLOB_KNOCK, 'A wax glob knocked you flat.')
  if (!globs.some((o) => o.state !== 'off')) {
    setHandHot(false)
    if (boss.pose === 'throw') setPose('idle')
  }
}

/** Rotate unit vector `a` towards unit vector `b` by at most `maxRad`. */
function turnTowards(a: V3, b: V3, maxRad: number): V3 {
  const dot = clamp(a.x * b.x + a.y * b.y + a.z * b.z, -1, 1)
  const ang = Math.acos(dot)
  if (ang <= maxRad || ang < 1e-4) return b
  const k = maxRad / ang
  return norm(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k)
}

// ---------------- Sweep ----------------

function startSweep() {
  const P = phaseDef()
  sweep.state = 'warn'
  sweep.t = 0
  sweep.len = tele(T.SWEEP_WARN)
  sweep.dir = Math.random() < 0.5 ? 1 : -1 // +1 = counter-clockwise seen from above (east → north)
  sweep.speed = P.sweepSpeed
  sweep.traveled = 0
  sweep.count = P.sweepBeams
  sweep.soundT = 0
  // Start well behind you so you see it coming: ~1.3 s of travel away.
  const p = polar(playerFeet())
  const lead = clamp(sweep.speed * 1.3, 70, 150)
  for (let i = 0; i < 2; i++) {
    const b = beams[i]
    b.deg = p.deg - sweep.dir * lead + i * 180
    paint(b.e, COL.beamWarn, true, 1)
    if (i < sweep.count) placeBeam(b, true)
    else {
      hide(b.e)
      hide(b.arrow)
    }
  }
  setPose('sweep')
  sfx('warn')
  const way = sweep.dir > 0 ? 'counter-clockwise' : 'clockwise'
  setWarning(sweep.count > 1 ? 'TWIN FLAME SWEEP' : 'FLAME SWEEP', `Coming ${way}: JUMP the beam, or stand on a candle`, sweep.len)
}

function placeBeam(b: Beam, warn: boolean) {
  const mid = (T.SWEEP_INNER + T.SWEEP_OUTER) / 2
  const len = T.SWEEP_OUTER - T.SWEEP_INNER
  const p = ringPoint(b.deg, mid, T.SWEEP_HEIGHT)
  const t = Transform.getMutable(b.e)
  t.position = p
  t.rotation = yaw(90 - b.deg) // local +Z along the radius
  t.scale = warn ? v3(T.SWEEP_THICK * 1.4, 0.08, len) : v3(T.SWEEP_THICK, T.SWEEP_THICK, len)
  if (warn) {
    t.position = v3(p.x, 0.06, p.z)
    // Arrow: a short bar ahead of the beam in its travel direction.
    const ahead = ringPoint(b.deg + sweep.dir * 6, mid, 0.08)
    const a = Transform.getMutable(b.arrow)
    a.position = ahead
    a.rotation = yaw(90 - (b.deg + sweep.dir * 6))
    a.scale = v3(0.6, 0.06, len * 0.6)
  }
}

function updateSweep(dt: number) {
  if (sweep.state === 'off') return
  sweep.t += dt
  if (sweep.state === 'warn') {
    const blink = Math.floor(sweep.t * 6) % 2 === 0
    for (let i = 0; i < sweep.count; i++) Transform.getMutable(beams[i].arrow).scale = blink ? v3(0.6, 0.06, 9) : v3(0, 0, 0)
    if (sweep.t >= sweep.len) {
      sweep.state = 'on'
      sweep.t = 0
      for (let i = 0; i < sweep.count; i++) {
        paint(beams[i].e, COL.beam, true, 3)
        hide(beams[i].arrow)
      }
      sfx('sweep')
    }
    return
  }
  sweep.soundT += dt
  if (sweep.soundT >= 2) {
    sweep.soundT = 0
    sfx('sweep')
  }
  const step = sweep.speed * dt * sweep.dir
  const f = playerFeet()
  const p = polar(f)
  for (let i = 0; i < sweep.count; i++) {
    const b = beams[i]
    const a0 = b.deg
    b.deg += step
    placeBeam(b, false)
    if (i % 2 === 0 && Math.random() < 0.5) emberBurst(ringPoint(b.deg, rand(T.SWEEP_INNER, T.SWEEP_OUTER), 0.5), 1, 1)
    // Did the beam pass over you this frame?
    const d0 = wrapDeg(p.deg - a0) * sweep.dir
    const d1 = wrapDeg(p.deg - b.deg) * sweep.dir
    if (d0 >= 0 && d1 <= 0 && d0 < 90 && p.r >= T.SWEEP_INNER - 0.3 && p.r <= T.SWEEP_OUTER + 0.3) {
      if (f.y < T.SWEEP_CLEAR && !onCandle(f)) {
        atkHooks.hurt(T.SWEEP_DAMAGE, ringPoint(b.deg - sweep.dir * 8, p.r, 0), T.SWEEP_KNOCK, 'The flame sweep scorched you.')
      } else {
        run.stats.sweepsJumped++
        floatText(v3(f.x, f.y + 2.4, f.z), 'JUMPED!', NUM.heal, 3.5)
      }
    }
  }
  sweep.traveled += Math.abs(step)
  if (sweep.traveled >= T.SWEEP_ARC) {
    sweep.state = 'off'
    for (const b of beams) hide(b.e)
    setPose('idle')
  }
}

// ---------------- Tide ----------------

function setInTide(on: boolean) {
  if (run.inTide === on) return
  run.inTide = on
  applyLocomotion()
}

function startTide() {
  tide.state = 'warn'
  tide.t = 0
  tide.len = tele(T.TIDE_WARN)
  tide.flick = 0
  tide.tick = 0
  setPose('summon')
  sfx('tide')
  setWarning('TALLOW TIDE', 'Molten wax floods the floor: get onto a candle or the dais!', tide.len)
}

function updateTide(dt: number, clock: number) {
  if (tide.state === 'off') return
  tide.t += dt
  if (tide.state === 'warn') {
    const k = tide.t / tide.len
    tide.flick -= dt
    if (tide.flick <= 0) {
      tide.flick = 0.3 - 0.2 * k
      tide.warm = !tide.warm
      paintTide(tide.warm ? 'warm' : 'calm')
      // Bubbles across the floor.
      const p = ringPoint(rand(0, 360), rand(T.DAIS_RADIUS + 1, T.CHAPEL_RADIUS - 1), 0.15)
      waxBurst(p, 3, 1)
    }
    if (tide.t >= tide.len) {
      tide.state = 'on'
      tide.t = 0
      tide.tick = 0
      paintTide('flood')
      sfx('drip')
      setWarning('TALLOW TIDE', 'Stay off the floor!', T.TIDE_SECONDS, 'orange')
    }
    return
  }
  // Flooded: wading hurts and slows you.
  const f = playerFeet()
  const p = polar(f)
  const wading = f.y < T.TIDE_SAFE_FEET && p.r > T.DAIS_RADIUS && p.r < T.CHAPEL_RADIUS + 0.5 && !onCandle(f)
  setInTide(wading)
  if (wading) {
    tide.tick -= dt
    if (tide.tick <= 0) {
      tide.tick = T.TIDE_TICK
      atkHooks.hurt(T.TIDE_TICK_DAMAGE, null, 0, 'You drowned in the tallow tide.', true)
      waxBurst(v3(f.x, 0.3, f.z), 2, 0.8)
    }
  } else tide.tick = 0
  if (Math.floor(clock * 4) % 3 === 0 && Math.random() < 0.3) waxBurst(ringPoint(rand(0, 360), rand(5, 20), 0.2), 2, 0.8)
  if (tide.t >= T.TIDE_SECONDS) {
    tide.state = 'off'
    paintTide('off')
    setInTide(false)
    if (boss.pose === 'summon') setPose('idle')
  }
}

// ---------------- Slam ----------------

function startSlam() {
  slam.state = 'warn'
  slam.t = 0
  slam.len = tele(T.SLAM_WARN)
  slam.pulseT = 0
  setPose('raise')
  sfx('warn')
  const n = phaseDef().slamRings
  setWarning(n > 1 ? 'DOUBLE SLAM' : 'SLAM', n > 1 ? 'Two rings: jump each one as it reaches you' : 'Jump the ring as it reaches you', slam.len)
}

function hideRing(r: Ring) {
  r.active = false
  for (const s of r.segs) hide(s)
}

function placeRing(r: Ring) {
  const N = T.RING_SEGMENTS
  const segLen = ((2 * Math.PI * r.r) / N) * 1.05
  for (let k = 0; k < N; k++) {
    const deg = (k / N) * 360
    const p = ringPoint(deg, r.r, 0.3)
    const t = Transform.getMutable(r.segs[k])
    t.position = p
    t.rotation = yaw(-deg) // local +Z tangent
    t.scale = v3(0.35, 0.6, segLen)
  }
}

function updateSlam(dt: number) {
  if (slam.state === 'off') return
  slam.t += dt
  if (slam.state === 'warn') {
    slam.pulseT -= dt
    if (slam.pulseT <= 0) {
      slam.pulseT = 0.4
      pulse(v3(T.BOSS_POS.x, T.DAIS_HEIGHT + 0.05, T.BOSS_POS.z), T.DAIS_RADIUS * 2.6, 0.35)
    }
    if (slam.t >= slam.len) {
      slam.state = 'on'
      slam.t = 0
      setPose('slam')
      sfx('slam')
      const n = phaseDef().slamRings
      rings.forEach((r, i) => {
        r.active = i < n
        r.r = T.SLAM_FROM
        r.delay = i * T.SLAM_RING_GAP
        r.passed = false
      })
      emberBurst(v3(T.BOSS_POS.x, 1.2, T.BOSS_POS.z), 12, 6)
    }
    return
  }
  const f = playerFeet()
  const pr = polar(f).r
  let any = false
  for (const r of rings) {
    if (!r.active) continue
    if (r.delay > 0) {
      r.delay -= dt
      if (r.delay <= 0) sfx('slam')
      any = true
      continue
    }
    const r0 = r.r
    r.r += T.SLAM_SPEED * dt
    if (r.r >= T.SLAM_TO) {
      hideRing(r)
      continue
    }
    any = true
    placeRing(r)
    if (!r.passed && pr >= r0 - T.SLAM_HALF_WIDTH && pr <= r.r + T.SLAM_HALF_WIDTH && pr > T.SLAM_FROM) {
      r.passed = true
      if (f.y < T.SLAM_CLEAR && !onCandle(f)) {
        atkHooks.hurt(T.SLAM_DAMAGE, v3(T.BOSS_POS.x, 0, T.BOSS_POS.z), T.SLAM_KNOCK, 'A slam ring bowled you over.')
      } else {
        run.stats.ringsJumped++
        floatText(v3(f.x, f.y + 2.4, f.z), 'JUMPED!', NUM.heal, 3.5)
      }
    }
  }
  if (!any) {
    slam.state = 'off'
    setPose('idle')
    atkHooks.slamSeals()
  }
}
