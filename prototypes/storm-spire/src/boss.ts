// The Tallow Matriarch: a towering candle-queen built from primitives. A wax skirt and bodice, a
// head with a crown of little candles, and a great flame on her wick (the WEAK SPOT). Two arms on
// shoulder pivots strike poses for each attack. She turns to face you, flashes and pops when hit,
// recolours her flame per phase, gutters (slumps, flame out) at phase breaks and melts when beaten.
import { EasingFunction, engine, Entity, Transform, Tween } from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { box, cylinder, lerp, paint, place, rgb, sphere, v3, V3, wrapDeg, yaw, yawTo } from './lib'
import { T } from './tuning'

const WAX = rgb(0.95, 0.9, 0.78)
const WAX_DIM = rgb(0.84, 0.77, 0.62)
const WAX_DARK = rgb(0.55, 0.42, 0.32)
const HOT = rgb(1, 0.95, 0.85)
const WICK = rgb(0.1, 0.08, 0.06)
const SMOKE = rgb(0.32, 0.3, 0.3)
const HAND_HOT = rgb(1, 0.55, 0.15)

// Flame outer / inner / eyes per phase.
const FLAME = [
  { outer: rgb(1, 0.75, 0.2), inner: rgb(1, 0.95, 0.6) },
  { outer: rgb(1, 0.5, 0.1), inner: rgb(1, 0.82, 0.35) },
  { outer: rgb(1, 0.25, 0.08), inner: rgb(1, 0.6, 0.2) },
  { outer: rgb(0.45, 0.7, 1), inner: rgb(0.9, 0.97, 1) }
]

export type Pose = 'idle' | 'throw' | 'raise' | 'slam' | 'sweep' | 'summon' | 'gutter'
// Shoulder pivot Euler angles (degrees) per pose: [right, left]. Right arm is +X.
const POSES: Record<Pose, [V3, V3]> = {
  idle: [v3(-10, 0, 28), v3(-10, 0, -28)],
  throw: [v3(-125, 0, 10), v3(-10, 0, -35)],
  raise: [v3(-20, 0, 160), v3(-20, 0, -160)],
  slam: [v3(-70, 0, 15), v3(-70, 0, -15)],
  sweep: [v3(-35, 0, 80), v3(-10, 0, -30)],
  summon: [v3(-60, 0, 60), v3(-60, 0, -60)],
  gutter: [v3(5, 0, 8), v3(5, 0, -8)]
}

const C = T.BOSS_POS
const ROOT_POS = v3(C.x, T.DAIS_HEIGHT, C.z)
const SHOULDER_Y = 8.2
const ARM_LEN = 3.6
const HAND_LOCAL = v3(0, -ARM_LEN - 0.2, 0)

let root: Entity
let skirt: Entity
let bodice: Entity
let head: Entity
let flameOuter: Entity
let flameInner: Entity
const eyes: Entity[] = []
const crown: Entity[] = []
const shoulders: Entity[] = []
const hands: Entity[] = []
const shoulderPos = [v3(1.8, SHOULDER_Y, 0), v3(-1.8, SHOULDER_Y, 0)]

export const boss = {
  yawDeg: 180, // facing south (towards the door) at rest
  pose: 'idle' as Pose,
  arm: [v3(-10, 0, 28), v3(-10, 0, -28)] as V3[], // current pivot angles (eased towards the pose)
  stage: 0,
  flashT: 0,
  popT: 0,
  slump: 0, // 0..1 (gutter)
  dead: false,
  handHot: false,
  scale: 1
}

export function setupBoss() {
  root = engine.addEntity()
  place(root, ROOT_POS, v3(1, 1, 1), undefined, yaw(boss.yawDeg))
  const P = { parent: root }
  skirt = cylinder(v3(0, 2.75, 0), v3(5.2, 5.5, 5.2), WAX, { ...P, radiusBottom: 0.5, radiusTop: 0.3, collider: true })
  // Wax drips running down the skirt (decor).
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3
    const r = 2.0 - (i % 3) * 0.15
    cylinder(v3(Math.cos(a) * r, 2.2 + (i % 3) * 0.8, Math.sin(a) * r), v3(0.4, 1.4, 0.4), WAX_DIM, P)
  }
  bodice = cylinder(v3(0, 7, 0), v3(3.1, 3, 3.1), WAX, { ...P, radiusBottom: 0.5, radiusTop: 0.42, collider: true })
  cylinder(v3(0, 8.6, 0), v3(3.9, 0.3, 3.9), WAX_DARK, P)
  cylinder(v3(0, 9.05, 0), v3(1, 0.6, 1), WAX_DIM, P)
  head = sphere(v3(0, 10.4, 0), v3(2.4, 2.6, 2.4), WAX, P)
  for (const sx of [0.45, -0.45]) eyes.push(box(v3(sx, 10.6, 1.12), v3(0.38, 0.22, 0.12), FLAME[0].outer, { ...P, glow: true, intensity: 3 }))
  box(v3(0, 9.9, 1.14), v3(0.5, 0.1, 0.1), WICK, P)
  // Crown of little candles around the head.
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + Math.PI / 2
    const cx = Math.cos(a) * 1.15
    const cz = Math.sin(a) * 1.15
    cylinder(v3(cx, 11.55, cz), v3(0.3, 0.6, 0.3), WAX_DIM, P)
    crown.push(box(v3(cx, 12.0, cz), v3(0.14, 0.25, 0.14), FLAME[0].outer, { ...P, glow: true, intensity: 3 }))
  }
  // The great wick and flame: her weak spot.
  box(v3(0, 12.1, 0), v3(0.2, 0.9, 0.2), WICK, P)
  flameOuter = cylinder(v3(0, 13.3, 0), v3(1.5, 2.3, 1.5), FLAME[0].outer, { ...P, radiusBottom: 0.5, radiusTop: 0.02, glow: true, intensity: 2.5 })
  flameInner = cylinder(v3(0, 13.0, 0), v3(0.85, 1.4, 0.85), FLAME[0].inner, { ...P, radiusBottom: 0.5, radiusTop: 0.02, glow: true, intensity: 3.5 })
  // Arms on shoulder pivots.
  for (let s = 0; s < 2; s++) {
    const pivot = engine.addEntity()
    place(pivot, shoulderPos[s], v3(1, 1, 1), root, Quaternion.fromEulerDegrees(boss.arm[s].x, boss.arm[s].y, boss.arm[s].z))
    box(v3(0, -ARM_LEN / 2, 0), v3(0.6, ARM_LEN, 0.6), WAX_DIM, { parent: pivot })
    hands.push(box(HAND_LOCAL, v3(0.95, 0.95, 0.95), WAX, { parent: pivot }))
    shoulders.push(pivot)
  }
}

export function resetBoss() {
  Tween.deleteFrom(root)
  Object.assign(boss, { yawDeg: 180, pose: 'idle', stage: 0, flashT: 0, popT: 0, slump: 0, dead: false, handHot: false, scale: 1 })
  boss.arm = [v3(-10, 0, 28), v3(-10, 0, -28)]
  const t = Transform.getMutable(root)
  t.position = v3(ROOT_POS.x, ROOT_POS.y, ROOT_POS.z)
  t.scale = v3(1, 1, 1)
  t.rotation = yaw(boss.yawDeg)
  setBossStage(0)
  setHandHot(false)
  unflash()
}

export function setBossStage(i: number) {
  boss.stage = i
  const f = FLAME[Math.min(i, FLAME.length - 1)]
  paint(flameOuter, f.outer, true, 2.5)
  paint(flameInner, f.inner, true, 3.5)
  for (const e of eyes) paint(e, f.outer, true, 3)
  for (const e of crown) paint(e, f.outer, true, 3)
  boss.scale = i === T.PHASES.length - 1 ? T.BOSS_FINAL_SCALE : 1
}

export function setPose(p: Pose) {
  boss.pose = p
}

export function setHandHot(on: boolean) {
  if (boss.handHot === on) return
  boss.handHot = on
  paint(hands[0], on ? HAND_HOT : WAX, on, 2.5)
}

/** White-hot flash + scale pop on a hit. */
export function bossHitFx(big = false) {
  if (boss.flashT <= 0) {
    paint(skirt, HOT, true, big ? 2 : 1)
    paint(bodice, HOT, true, big ? 2 : 1)
    paint(head, HOT, true, big ? 2 : 1)
  }
  boss.flashT = T.BOSS_FLASH_SECONDS * (big ? 2.5 : 1)
  boss.popT = big ? 0.3 : 0.12
}

function unflash() {
  paint(skirt, WAX)
  paint(bodice, WAX)
  paint(head, WAX)
}

/** Flame out (gutter) or back to the phase colour. */
export function setGutter(on: boolean) {
  if (on) {
    paint(flameOuter, SMOKE, false)
    paint(flameInner, SMOKE, false)
    for (const e of eyes) paint(e, SMOKE, false)
    for (const e of crown) paint(e, SMOKE, false)
  } else setBossStage(boss.stage)
}

/** Melt away (win). */
export function meltBoss() {
  boss.dead = true
  setGutter(true)
  const s = boss.scale
  Tween.setScale(root, v3(s, s, s), v3(s * 1.35, 0.05, s * 1.35), 2600, EasingFunction.EF_EASEINQUAD)
}

const rootQ = () => yaw(boss.yawDeg)

/** World position of a point given in the root's local space. */
function toWorld(local: V3): V3 {
  const s = boss.scale
  const r = Vector3.rotate(v3(local.x * s, local.y * s, local.z * s), rootQ())
  return v3(ROOT_POS.x + r.x, ROOT_POS.y + r.y - boss.slump * 0.6, ROOT_POS.z + r.z)
}

/** World position of the right hand (where globs come from). */
export function handPos(): V3 {
  const a = boss.arm[0]
  const q = Quaternion.fromEulerDegrees(a.x, a.y, a.z)
  const h = Vector3.rotate(HAND_LOCAL, q)
  return toWorld(v3(shoulderPos[0].x + h.x, shoulderPos[0].y + h.y, shoulderPos[0].z + h.z))
}

/** World position of the head / flame (reflected globs fly here). */
export const headPos = (): V3 => toWorld(v3(0, 11, 0))
export const flamePos = (): V3 => toWorld(v3(0, 13.2, 0))

/** Per frame (real dt: she keeps breathing while time is frozen, but doesn't turn). */
export function updateBoss(dt: number, frozen: boolean, clock: number, target: V3 | null) {
  if (boss.dead) return
  // Turn to face the player.
  if (target && !frozen && boss.pose !== 'gutter') {
    const want = yawTo(ROOT_POS, target)
    const diff = wrapDeg(want - boss.yawDeg)
    const step = T.BOSS_TURN_DEG * dt
    boss.yawDeg += Math.abs(diff) <= step ? diff : Math.sign(diff) * step
  }
  // Slump while guttering.
  boss.slump = lerp(boss.slump, boss.pose === 'gutter' ? 1 : 0, dt * 4)
  // Ease arms towards the pose.
  const want = POSES[boss.pose]
  const k = Math.min(1, dt * (boss.pose === 'slam' ? 14 : 7))
  for (let s = 0; s < 2; s++) {
    const a = boss.arm[s]
    boss.arm[s] = v3(lerp(a.x, want[s].x, k), lerp(a.y, want[s].y, k), lerp(a.z, want[s].z, k))
    Transform.getMutable(shoulders[s]).rotation = Quaternion.fromEulerDegrees(boss.arm[s].x, boss.arm[s].y, boss.arm[s].z)
  }
  // Pop and breathe.
  if (boss.popT > 0) boss.popT = Math.max(0, boss.popT - dt)
  const pop = 1 + (T.BOSS_POP - 1) * (boss.popT / 0.12)
  const breathe = 1 + 0.015 * Math.sin(clock * 1.7)
  const s = boss.scale * pop
  const t = Transform.getMutable(root)
  t.rotation = rootQ()
  t.position = v3(ROOT_POS.x, ROOT_POS.y - boss.slump * 0.6, ROOT_POS.z)
  t.scale = v3(s, s * breathe, s)
  // Flame flicker (smaller while guttering).
  const g = boss.pose === 'gutter' ? 0.3 : 1
  const fl = 1 + 0.08 * Math.sin(clock * 13) + 0.05 * Math.sin(clock * 29)
  Transform.getMutable(flameOuter).scale = v3(1.5 * g * fl, 2.3 * g * (2 - fl), 1.5 * g * fl)
  Transform.getMutable(flameInner).scale = v3(0.85 * g, 1.4 * g * fl, 0.85 * g)
  // Hit flash.
  if (boss.flashT > 0) {
    boss.flashT -= dt
    if (boss.flashT <= 0) unflash()
  }
}

/** Colour used by the HUD boss bar for the current phase. */
export const bossColor = (): Color4 => FLAME[Math.min(boss.stage, FLAME.length - 1)].outer
