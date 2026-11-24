// The Sentinel: a crystal eye that hovers over the open centre of the arena. Iris and pupil turn to face you, a
// crown of shards orbits it and breaks off as its HP falls (75 / 50 / 25 %), it swells while an attack charges,
// pops and flashes on a hit, recolours per phase, dims and sinks during Overload and shatters when beaten.
//
// Movement: it never leaves CENTER horizontally. It hovers at TIER_Y[tier] + EYE_ABOVE and only moves up and
// down: riseToTier() when a new phase starts, setOverload() sinks it to TIER_Y[tier] + OVERLOAD_HOVER and back.
// While `hold` is true (an attack charging) the height glide pauses; it always turns to face the target.
//
// Crown shards read HP from `run.bossHp / T.BOSS_HP` (state.ts) each frame, so no call order matters.
//
// Art: the body is a faceted storm-crystal diamond with smaller crystals growing out of its underside, and the crown
// is six crystal prisms (CC0 Quaternius, built into assets/models by tools/make-models.mjs). GLB colours can't be changed at runtime, so each piece carries one
// pre-coloured copy per look (phase s0-s3, hit, dim) and shows one (lib.look). The iris and pupil stay primitives so
// the cast glow (any attack colour) still works.
import { EasingFunction, engine, Entity, Transform, Tween } from '@dcl/sdk/ecs'
import { Color4, Quaternion } from '@dcl/sdk/math'
import { CENTER, TIER_Y } from '@shared/spire/layout'
import { lerp, Look, look, lookAt, paint, place, rgb, showLook, sphere, v3, V3 } from './lib'
import { crownWant, eyeCoreOffset, eyeHit } from '@shared/spire/rules'
import { bossFrac } from './state'
import { SENTINEL, SENTINEL_LOOKS } from '@shared/spire/look'
import { T } from '@shared/spire/tuning'

// Per-phase colours: the GLB copies are built in the same colours (tools/models.recipes.mjs STAGES); the HUD uses these.
const STAGE_COLORS = [rgb(0.45, 0.75, 1, 0.85), rgb(0.35, 0.55, 1, 0.85), rgb(0.6, 0.4, 1, 0.85), rgb(1, 0.35, 0.45, 0.85)]
const IRIS = rgb(0.1, 0.15, 0.4)
const PUPIL = rgb(0.02, 0.02, 0.08)
// How the pieces fit together is shared (shared/src/spire/look.ts) so the web build assembles it the same way.
const LOOKS = [...SENTINEL_LOOKS]
const BODY_SIZE = SENTINEL.bodySize
const CROWN_N = SENTINEL.crownN
const SHARDS_PER_STEP = 2 // shards lost at each of 75 / 50 / 25 % HP (all six gone by 25 %)
const CROWN_SCALE = v3(SENTINEL.crownScale, SENTINEL.crownScale, SENTINEL.crownScale)
const CROWN_SPIN = 40 // deg/s
const POP_SECONDS = 0.35
const POP_SCALE = 1.25
const SWELL = 0.15 // body swell while an attack charges
const SWELL_RATE = 4 // per second
const FLASH_SMALL = T.BOSS_FLASH_SECONDS * 2.5
const FLASH_BIG = 0.3

export const eye = {
  pos: v3(0, 0, 0) as V3,
  stage: 0,
  tier: 0,
  dead: false,
  scale: 1, // body scale factor (swell * pop)
  hold: false,
  overload: false,
  flash: 0 // seconds of white flash left
}

let root: Entity
let body: Look
const roots: Look[] = []
let iris: Entity
let crownRoot: Entity
const crown: Look[] = []
const crownPos: V3[] = []
const gone: boolean[] = []

let facing: V3 = v3(0, 0, 1)
let swell = 0
let popT = 0
let yCur = TIER_Y[0] + T.EYE_ABOVE
let yFrom = yCur
let yTo = yCur
let yT = 1
let spin = 0
let colourKey = ''
const targetY = () => TIER_Y[eye.tier] + (eye.overload ? T.OVERLOAD_HOVER : T.EYE_ABOVE)
const smooth = (k: number) => k * k * (3 - 2 * k)

export function setupSentinel() {
  root = engine.addEntity()
  place(root, v3(0, 0, 0), v3(1, 1, 1))
  const d = T.EYE_RADIUS * 2
  const b = d * BODY_SIZE
  body = look('sentinel', LOOKS, v3(0, 0, 0), v3(b, b, b), { parent: root })
  for (const [x, y, z, k, roll] of SENTINEL.cluster) {
    roots.push(look('sentinel_cluster', LOOKS, v3(x, y, z), v3(k, k, k), { parent: body.root, rotation: Quaternion.fromEulerDegrees(0, 0, roll) }))
  }
  const [ix, iy, iz] = SENTINEL.iris
  iris = sphere(v3(0, 0, d * SENTINEL.irisZ), v3(d * ix, d * iy, d * iz), IRIS, { parent: root })
  sphere(v3(0, 0, d * SENTINEL.pupilZ), v3(T.EYE_CORE_RADIUS * 1.2, T.EYE_CORE_RADIUS * 1.2, d * 0.1), PUPIL, { parent: root })
  crownRoot = engine.addEntity()
  place(crownRoot, v3(0, 0, 0), v3(1, 1, 1), root)
  for (let i = 0; i < CROWN_N; i++) {
    const a = (i / CROWN_N) * Math.PI * 2
    crownPos.push(v3(Math.cos(a) * d * SENTINEL.crownRadius, Math.sin(a) * d * SENTINEL.crownRadius, -d * SENTINEL.crownBack))
    gone.push(false)
    crown.push(look('crown', LOOKS, crownPos[i], CROWN_SCALE, { parent: crownRoot, rotation: Quaternion.fromEulerDegrees(0, 0, (a * 180) / Math.PI - 90) }))
  }
  resetSentinel()
}

export function resetSentinel() {
  Tween.deleteFrom(root)
  for (const c of crown) Tween.deleteFrom(c.root)
  Object.assign(eye, { stage: 0, tier: 0, dead: false, scale: 1, hold: false, overload: false, flash: 0 })
  swell = 0
  popT = 0
  yCur = yFrom = yTo = TIER_Y[0] + T.EYE_ABOVE
  yT = 1
  spin = 0
  facing = v3(0, 0, 1)
  colourKey = ''
  crown.forEach((c, i) => {
    gone[i] = false
    const t = Transform.getMutable(c.root)
    t.position = v3(crownPos[i].x, crownPos[i].y, crownPos[i].z)
    t.scale = v3(CROWN_SCALE.x, CROWN_SCALE.y, CROWN_SCALE.z)
  })
  eye.pos = v3(CENTER.x, yCur, CENTER.z)
  const t = Transform.getMutable(root)
  t.position = v3(eye.pos.x, eye.pos.y, eye.pos.z)
  t.scale = v3(1, 1, 1)
  // Face south (the base camp and the gate) until it first sees you, so corePos() / sentinelHit() are right.
  facing = v3(0, 0, -1)
  t.rotation = lookAt(eye.pos, v3(eye.pos.x, eye.pos.y, eye.pos.z - 1))
  applyColour()
}

/** Recolour per phase. */
export function setSentinelStage(i: number) {
  eye.stage = i
  applyColour()
}

/** Glide straight up (over CENTER) to the fight height of tier `t` over EYE_RISE_SECONDS. */
export function riseToTier(t: number) {
  eye.tier = t
  retarget()
}

/** While the eye casts, its iris glows in the attack's colour (palette.ts castHue); null = back to dark. */
export function setCastGlow(c: Color4 | null) {
  if (!iris) return
  if (c) paint(iris, c, true, 3)
  else paint(iris, IRIS)
}

/** Set by every attack while it charges: the eye stops any height glide (and swells) until released. */
export function holdStill(on: boolean) {
  eye.hold = on
}

/** Overload: dim, sink (over CENTER) to TIER_Y + OVERLOAD_HOVER; rise back when off. */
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

/** Win animation: the shards fly off and the eye swells, then collapses to nothing. */
export function shatterSentinel() {
  eye.dead = true
  eye.hold = false
  eye.flash = 0
  eye.overload = false
  colourKey = ''
  showBody('hit')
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

export const sentinelColor = (): Color4 => STAGE_COLORS[Math.min(eye.stage, STAGE_COLORS.length - 1)]

function applyColour() {
  const stage = `s${Math.min(eye.stage, STAGE_COLORS.length - 1)}`
  const key = eye.flash > 0 ? 'hit' : eye.overload ? 'dim' : stage
  if (key === colourKey) return
  colourKey = key
  showBody(key)
  // The crown keeps the phase colour through a hit flash (as before); it dims with the body.
  const shard = key === 'dim' ? 'dim' : stage
  crown.forEach((c, i) => {
    if (!gone[i]) showLook(c, shard)
  })
}

function showBody(key: string) {
  showLook(body, key)
  for (const r of roots) showLook(r, key)
}

function breakShard(i: number, dist = 1) {
  if (gone[i]) return
  gone[i] = true
  const p = crownPos[i]
  const l = Math.hypot(p.x, p.y) || 1
  Tween.setMove(crown[i].root, v3(p.x, p.y, p.z), v3(p.x + (p.x / l) * 4 * dist, p.y + (p.y / l) * 4 * dist - 2, p.z - 2), 700)
  Tween.setScale(crown[i].root, v3(CROWN_SCALE.x, CROWN_SCALE.y, CROWN_SCALE.z), v3(0, 0, 0), 700, EasingFunction.EF_EASEINQUAD)
}

/** Shards that should still be on: 6 above 75 %, 4 below, 2 below 50 %, 0 below 25 %. */
function syncCrown() {
  const want = crownWant(bossFrac(), CROWN_N, SHARDS_PER_STEP)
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

  // Up and down only: the eye never leaves CENTER.
  if (!eye.hold && yT < 1) {
    yT = Math.min(1, yT + dt / T.EYE_RISE_SECONDS)
    yCur = lerp(yFrom, yTo, smooth(yT))
  }
  const p = v3(CENTER.x, yCur, CENTER.z)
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
  const d = T.EYE_RADIUS * 2 * eye.scale * BODY_SIZE
  Transform.getMutable(body.root).scale = v3(d, d, d)

  if (eye.flash > 0) {
    eye.flash = Math.max(0, eye.flash - dt)
    if (eye.flash === 0) applyColour()
  }

  spin = (spin + CROWN_SPIN * dt) % 360
  Transform.getMutable(crownRoot).rotation = Quaternion.fromEulerDegrees(0, 0, spin)
  syncCrown()
}
