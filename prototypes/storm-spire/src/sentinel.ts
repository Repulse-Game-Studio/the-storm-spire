// The Sentinel: a crystal eye that hovers beside the spire. Iris and pupil turn to face you, a crown of
// shards orbits it and breaks off as its HP falls (75 / 50 / 25 %), it swells while an attack charges,
// pops and flashes on a hit, recolours per phase, dims and sinks during Overload and shatters when beaten.
//
// Movement (spec): phases 1-3 hover at one bearing at EYE_BEARING_R, TIER_Y[tier] + EYE_ABOVE;
// maybeReposition() sometimes glides to a new bearing; phase 4 orbits at EYE_ORBIT_R. While `hold` is true
// NOTHING moves (bearing, radius, height and the glide timers all pause); it still turns to face the target.
//
// Crown shards read HP from `run.bossHp / T.BOSS_HP` (state.ts) each frame, so no call order matters.
import { EasingFunction, engine, Entity, Transform, Tween } from '@dcl/sdk/ecs'
import { Color4, Quaternion } from '@dcl/sdk/math'
import { CENTER, TIER_Y } from './layout'
import { box, lerp, lookAt, paint, place, rgb, sphere, v3, V3 } from './lib'
import { crownWant, eyeCoreOffset, eyeHit, eyeStep, orbitPoint } from './rules'
import { bossFrac } from './state'
import { T } from './tuning'

const STAGE_COLORS = [rgb(0.45, 0.75, 1, 0.85), rgb(0.35, 0.55, 1, 0.85), rgb(0.6, 0.4, 1, 0.85), rgb(1, 0.35, 0.45, 0.85)]
const IRIS = rgb(0.1, 0.15, 0.4)
const PUPIL = rgb(0.02, 0.02, 0.08)
const HIT = rgb(1, 1, 1)
const DIM = rgb(0.25, 0.3, 0.4, 0.9)

const CROWN_N = 6
const SHARDS_PER_STEP = 2 // shards lost at each of 75 / 50 / 25 % HP (all six gone by 25 %)
const CROWN_SCALE = v3(0.4, 1.6, 0.4)
const CROWN_SPIN = 40 // deg/s
const POP_SECONDS = 0.35
const POP_SCALE = 1.25
const SWELL = 0.15 // body swell while an attack charges
const SWELL_RATE = 4 // per second
const FLASH_SMALL = T.BOSS_FLASH_SECONDS * 2.5
const FLASH_BIG = 0.3

export const eye = {
  pos: v3(0, 0, 0) as V3,
  bearing: 90, // degrees, 0 = +X east, CCW towards +Z (north side = 90)
  stage: 0,
  tier: 0,
  dead: false,
  scale: 1, // body scale factor (swell * pop)
  hold: false,
  overload: false,
  flash: 0 // seconds of white flash left
}

let root: Entity
let body: Entity
let crownRoot: Entity
const crown: Entity[] = []
const crownPos: V3[] = []
const gone: boolean[] = []

let facing: V3 = v3(0, 0, 1)
let swell = 0
let popT = 0
let radius = T.EYE_BEARING_R // eased between BEARING_R and ORBIT_R
let yCur = TIER_Y[0] + T.EYE_ABOVE
let yFrom = yCur
let yTo = yCur
let yT = 1
let repoFrom = 90
let repoDelta = 0
let repoT = 1
let spin = 0
let colourKey = ''
let reflectBroken = 0 // crown shards knocked off by mirror reflections
// Thunderclap dive (Task 6): while set the eye glides to `diveAt`, released it glides back to its bearing.
let diveAt: V3 | null = null
let diveLast: V3 = v3(0, 0, 0)
let diveK = 0

const orbiting = () => T.STORM_PHASES[Math.min(eye.stage, T.STORM_PHASES.length - 1)].orbit
const targetY = () => TIER_Y[eye.tier] + (eye.overload ? T.OVERLOAD_HOVER : T.EYE_ABOVE)
const smooth = (k: number) => k * k * (3 - 2 * k)

export function setupSentinel() {
  root = engine.addEntity()
  place(root, v3(0, 0, 0), v3(1, 1, 1))
  const d = T.EYE_RADIUS * 2
  body = sphere(v3(0, 0, 0), v3(d, d, d), STAGE_COLORS[0], { parent: root, glow: true })
  sphere(v3(0, 0, d * 0.42), v3(d * 0.45, d * 0.45, d * 0.2), IRIS, { parent: root })
  sphere(v3(0, 0, d * 0.5), v3(T.EYE_CORE_RADIUS * 1.2, T.EYE_CORE_RADIUS * 1.2, d * 0.1), PUPIL, { parent: root })
  crownRoot = engine.addEntity()
  place(crownRoot, v3(0, 0, 0), v3(1, 1, 1), root)
  for (let i = 0; i < CROWN_N; i++) {
    const a = (i / CROWN_N) * Math.PI * 2
    crownPos.push(v3(Math.cos(a) * d * 0.75, Math.sin(a) * d * 0.75, -d * 0.1))
    gone.push(false)
    crown.push(
      box(crownPos[i], CROWN_SCALE, STAGE_COLORS[0], {
        parent: crownRoot,
        glow: true,
        rotation: Quaternion.fromEulerDegrees(0, 0, (a * 180) / Math.PI - 90)
      })
    )
  }
  resetSentinel()
}

export function resetSentinel() {
  Tween.deleteFrom(root)
  for (const c of crown) Tween.deleteFrom(c)
  Object.assign(eye, { bearing: 90, stage: 0, tier: 0, dead: false, scale: 1, hold: false, overload: false, flash: 0 })
  swell = 0
  popT = 0
  radius = T.EYE_BEARING_R
  yCur = yFrom = yTo = TIER_Y[0] + T.EYE_ABOVE
  yT = 1
  repoT = 1
  repoDelta = 0
  spin = 0
  facing = v3(0, 0, 1)
  colourKey = ''
  reflectBroken = 0
  diveAt = null
  diveK = 0
  crown.forEach((c, i) => {
    gone[i] = false
    const t = Transform.getMutable(c)
    t.position = v3(crownPos[i].x, crownPos[i].y, crownPos[i].z)
    t.scale = v3(CROWN_SCALE.x, CROWN_SCALE.y, CROWN_SCALE.z)
  })
  const p = orbitPoint(eye.bearing, radius, yCur)
  eye.pos = v3(p.x, p.y, p.z)
  const t = Transform.getMutable(root)
  t.position = v3(p.x, p.y, p.z)
  t.scale = v3(1, 1, 1)
  t.rotation = lookAt(eye.pos, v3(CENTER.x, p.y, CENTER.z))
  // Face the spire like the root does, so corePos() / sentinelHit() are right before the first update.
  const fx = CENTER.x - p.x, fz = CENTER.z - p.z
  const fl = Math.hypot(fx, fz) || 1
  facing = v3(fx / fl, 0, fz / fl)
  applyColour()
}

/** Recolour per phase; the orbit flag follows T.STORM_PHASES[i].orbit. */
export function setSentinelStage(i: number) {
  eye.stage = i
  if (orbiting()) repoT = 1 // an orbit replaces any glide
  applyColour()
}

/** Glide up to the fight height of tier `t` over EYE_RISE_SECONDS. */
export function riseToTier(t: number) {
  eye.tier = t
  retarget()
}

/** Set by every attack while it charges: the eye freezes (and swells) until released. */
export function holdStill(on: boolean) {
  eye.hold = on
}

/** Thunderclap telegraph: glide to `at` (a point above the clap centre); null glides back. */
export function diveEye(at: V3 | null) {
  diveAt = at ? v3(at.x, at.y, at.z) : null
  if (at) diveLast = v3(at.x, at.y, at.z)
}

/** Overload: dim, sink to TIER_Y + OVERLOAD_HOVER; rise back when off. */
export function setOverload(on: boolean) {
  if (eye.overload === on) return
  eye.overload = on
  retarget()
  applyColour()
}

function retarget() {
  yFrom = yCur
  yTo = targetY()
  yT = 0
}

/** White flash and a scale pop; crown shards break off in updateSentinel as HP crosses 75 / 50 / 25 %. */
export function sentinelHitFx(big: boolean) {
  eye.flash = big ? FLASH_BIG : FLASH_SMALL
  popT = big ? POP_SECONDS : POP_SECONDS * 0.5
  applyColour()
}

/**
 * A mirror reflection knocks a crown shard off now (one shared count with the HP losses, so none is removed twice).
 * With no shard left the eye just flashes.
 */
export function breakCrownShard() {
  if (eye.dead) return
  if (crownWant(bossFrac(), CROWN_N, SHARDS_PER_STEP, reflectBroken) > 0) {
    reflectBroken++
    syncCrown()
  } else sentinelHitFx(true)
}

/** Win animation: the shards fly off and the eye swells, then collapses to nothing. */
export function shatterSentinel() {
  eye.dead = true
  eye.hold = false
  eye.flash = 0
  eye.overload = false
  colourKey = ''
  paint(body, HIT, true, 4)
  for (let i = 0; i < CROWN_N; i++) breakShard(i, 1.8)
  Tween.setScale(root, v3(1, 1, 1), v3(0.01, 0.01, 0.01), 1400, EasingFunction.EF_EASEINQUAD)
}

export const eyePos = (): V3 => v3(eye.pos.x, eye.pos.y, eye.pos.z)

/** The pupil is the weak spot only while the eye charges an attack or is overloaded (Ruling L). */
export const coreActive = () => !eye.dead && (eye.hold || eye.overload)

/** Centre of the pupil zone: inside the glass, on the side facing the player, scaled with the eye. */
export function corePos(): V3 {
  const k = eyeCoreOffset(T.EYE_RADIUS * eye.scale, T.EYE_CORE_RADIUS * eye.scale)
  return v3(eye.pos.x + facing.x * k, eye.pos.y + facing.y * k, eye.pos.z + facing.z * k)
}

/**
 * Did a projectile step `from` -> `to` hit the eye? 'core' = through the pupil while it is exposed (always crits),
 * 'body' = the glass. See rules.eyeHit.
 */
export function sentinelHit(from: V3, to: V3): 'none' | 'body' | 'core' {
  if (eye.dead) return 'none'
  return eyeHit(from, to, eye.pos, facing, T.EYE_RADIUS * eye.scale, T.EYE_CORE_RADIUS * eye.scale, coreActive())
}

/** Between moves: EYE_REPOSITION_CHANCE to glide to bearing +/- 60-120 deg. Never while held, dead or orbiting. */
export function maybeReposition() {
  if (eye.hold || eye.dead || orbiting() || repoT < 1) return
  if (Math.random() >= T.EYE_REPOSITION_CHANCE) return
  repoFrom = eye.bearing
  repoDelta = (Math.random() < 0.5 ? -1 : 1) * (60 + Math.random() * 60)
  repoT = 0
}

export const sentinelColor = (): Color4 => STAGE_COLORS[Math.min(eye.stage, STAGE_COLORS.length - 1)]

function applyColour() {
  const base = sentinelColor()
  const key = eye.flash > 0 ? 'hit' : eye.overload ? 'dim' : `s${eye.stage}`
  if (key === colourKey) return
  colourKey = key
  if (key === 'hit') paint(body, HIT, true, 4)
  else if (key === 'dim') paint(body, DIM, false)
  else paint(body, base, true)
  const shard = key === 'dim' ? DIM : base
  crown.forEach((c, i) => {
    if (!gone[i]) paint(c, shard, key !== 'dim')
  })
}

function breakShard(i: number, dist = 1) {
  if (gone[i]) return
  gone[i] = true
  const p = crownPos[i]
  const l = Math.hypot(p.x, p.y) || 1
  Tween.setMove(crown[i], v3(p.x, p.y, p.z), v3(p.x + (p.x / l) * 4 * dist, p.y + (p.y / l) * 4 * dist - 2, p.z - 2), 700)
  Tween.setScale(crown[i], v3(CROWN_SCALE.x, CROWN_SCALE.y, CROWN_SCALE.z), v3(0, 0, 0), 700, EasingFunction.EF_EASEINQUAD)
}

/** Shards that should still be on: 6 above 75 %, 4 below, 2 below 50 %, 0 below 25 %, minus one per reflection. */
function syncCrown() {
  const want = crownWant(bossFrac(), CROWN_N, SHARDS_PER_STEP, reflectBroken)
  let have = gone.filter((g) => !g).length
  for (let i = CROWN_N - 1; i >= 0 && have > want; i--) {
    if (!gone[i]) {
      breakShard(i)
      have--
    }
  }
}

/** Per frame (fight dt: frozen while the talent picker is open). `target` is the player's chest, or null to keep the last facing. */
export function updateSentinel(dt: number, target: V3 | null) {
  if (eye.dead || !root) return

  if (!eye.hold) {
    // Phase 4 orbit (eyeStep is frozen while held anyway).
    const orb = orbiting()
    if (orb) eye.bearing = eyeStep(eye.bearing, dt, true, false)
    else if (repoT < 1) {
      repoT = Math.min(1, repoT + dt / T.EYE_REPOSITION_SECONDS)
      eye.bearing = (((repoFrom + repoDelta * smooth(repoT)) % 360) + 360) % 360
    }
    const wantR = orb ? T.EYE_ORBIT_R : T.EYE_BEARING_R
    radius = lerp(radius, wantR, 1 - Math.exp(-dt * 1.5))
    if (yT < 1) {
      yT = Math.min(1, yT + dt / T.EYE_RISE_SECONDS)
      yCur = lerp(yFrom, yTo, smooth(yT))
    }
  }
  const p = orbitPoint(eye.bearing, radius, yCur)
  diveK = Math.min(1, Math.max(0, diveK + (diveAt ? dt : -dt) / T.EYE_DIVE_SECONDS))
  if (diveK > 0) {
    const k = smooth(diveK)
    p.x = lerp(p.x, diveLast.x, k)
    p.y = lerp(p.y, diveLast.y, k)
    p.z = lerp(p.z, diveLast.z, k)
  }
  eye.pos = v3(p.x, p.y, p.z)

  const t = Transform.getMutable(root)
  t.position = v3(p.x, p.y, p.z)
  if (target) {
    t.rotation = lookAt(eye.pos, target)
    const dx = target.x - p.x, dy = target.y - p.y, dz = target.z - p.z
    const l = Math.hypot(dx, dy, dz) || 1
    facing = v3(dx / l, dy / l, dz / l)
  }

  // Swell while an attack charges, pop on a hit.
  swell = lerp(swell, eye.hold ? 1 : 0, Math.min(1, dt * SWELL_RATE))
  if (popT > 0) popT = Math.max(0, popT - dt)
  eye.scale = (1 + SWELL * swell) * (1 + (POP_SCALE - 1) * (popT / POP_SECONDS))
  const d = T.EYE_RADIUS * 2 * eye.scale
  Transform.getMutable(body).scale = v3(d, d, d)

  if (eye.flash > 0) {
    eye.flash = Math.max(0, eye.flash - dt)
    if (eye.flash === 0) applyColour()
  }

  spin = (spin + CROWN_SPIN * dt) % 360
  Transform.getMutable(crownRoot).rotation = Quaternion.fromEulerDegrees(0, 0, spin)
  syncCrown()
}
