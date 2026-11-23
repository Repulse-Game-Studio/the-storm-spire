// The colossus: a torso buried to the waist in the pit, a head, two swaying arms,
// chest plates hiding a core, and the two rim anchors whose chains lash the arms down.
import { EasingFunction, engine, Entity, Transform, Tween } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'
import { ANCHOR_R, CENTER, CFG, RIM } from './config'
import { box, paint, rgb, sphere, V3, v3 } from './lib'

export type Side = 'east' | 'west'
export const SIDES: Side[] = ['east', 'west']
const SIGN: Record<Side, 1 | -1> = { east: 1, west: -1 }

const STONE = rgb(0.3, 0.28, 0.33)
const ARM = rgb(0.38, 0.34, 0.4)
const ANCHOR_IDLE = rgb(1, 0.8, 0.2)
const ANCHOR_DONE = rgb(0.2, 0.95, 0.4)
const CHAIN = rgb(0.75, 0.75, 0.8)
const CORE = rgb(0.3, 0.9, 1)

const ARM_LEN = 10
const SHOULDER_Y = 12.5
const CHEST_Y = 9.5
const FRONT_Z = CENTER.z - 3 // torso front face (faces south, toward the spawn)
export const CORE_POS = v3(CENTER.x, CHEST_Y, FRONT_Z - 0.2)
const CORE_SIZE = 2.8
const CHAINED_ROLL = -38 // arm pinned down toward its anchor

type Arm = {
  side: Side
  pivot: Entity
  shoulder: V3
  state: 'sway' | 'lashing' | 'chained'
  lashT: number
  lashFrom: Quaternion.MutableQuaternion
  chain: Entity | null
  pad: Entity
  postTop: V3
}

const arms = new Map<Side, Arm>()
const plates: { e: Entity; closed: V3; open: V3 }[] = []
let core: Entity
let t = 0

export const anchorPos = (side: Side) => v3(CENTER.x + SIGN[side] * ANCHOR_R, RIM.top, CENTER.z)

export function buildColossus() {
  // Torso from the pit floor up (the "buried" half is below the tiers' sightline).
  box(v3(CENTER.x, 7, CENTER.z), v3(8, 14, 6), STONE)
  box(v3(CENTER.x, 16.5, CENTER.z), v3(4.5, 4.5, 4.5), STONE)
  box(v3(CENTER.x - 1.1, 17, FRONT_Z - 0.75), v3(0.9, 0.5, 0.2), rgb(1, 0.2, 0.1), { glow: true, collider: false })
  box(v3(CENTER.x + 1.1, 17, FRONT_Z - 0.75), v3(0.9, 0.5, 0.2), rgb(1, 0.2, 0.1), { glow: true, collider: false })

  // Chest plates covering the core.
  for (const s of [-1, 1]) {
    const closed = v3(CENTER.x + s * 1.3, CHEST_Y, FRONT_Z - 0.3)
    const open = v3(CENTER.x + s * 4.6, CHEST_Y, FRONT_Z - 0.3)
    plates.push({ e: box(closed, v3(2.6, 4.6, 0.6), rgb(0.22, 0.2, 0.25)), closed, open })
  }
  core = sphere(CORE_POS, v3(0, 0, 0), CORE, { glow: true })

  for (const side of SIDES) {
    const sg = SIGN[side]
    const shoulder = v3(CENTER.x + sg * 4, SHOULDER_Y, CENTER.z)
    const pivot = engine.addEntity()
    Transform.create(pivot, { position: shoulder })
    box(v3((sg * ARM_LEN) / 2, 0, 0), v3(ARM_LEN, 1.8, 1.8), ARM, { collider: false, parent: pivot })
    box(v3(sg * ARM_LEN, 0, 0), v3(2.6, 2.6, 2.6), ARM, { collider: false, parent: pivot })

    // Anchor on the rim: a pad to stand on and a post the chain hangs from.
    const a = anchorPos(side)
    const pad = box(v3(a.x, a.y + 0.1, a.z), v3(3, 0.2, 3), ANCHOR_IDLE, { glow: true })
    const postX = a.x + sg * 2
    box(v3(postX, a.y + 1.5, a.z), v3(0.8, 3, 0.8), STONE)
    arms.set(side, {
      side,
      pivot,
      shoulder,
      state: 'sway',
      lashT: 0,
      lashFrom: Quaternion.Identity(),
      chain: null,
      pad,
      postTop: v3(postX, a.y + 3, a.z)
    })
  }
}

function swayRotation(side: Side) {
  const ph = side === 'east' ? 0 : 1.7
  const roll = -18 + 16 * Math.sin(t * 0.9 + ph)
  const yaw = 25 * Math.sin(t * 0.55 + ph)
  return Quaternion.fromEulerDegrees(0, yaw, SIGN[side] * roll)
}
const chainedRotation = (side: Side) => Quaternion.fromEulerDegrees(0, 0, SIGN[side] * CHAINED_ROLL)

export function handPos(side: Side): V3 {
  const arm = arms.get(side)!
  const q = Transform.get(arm.pivot).rotation
  return Vector3.add(arm.shoulder, Vector3.rotate(v3(SIGN[side] * ARM_LEN, 0, 0), q))
}

function placeChain(e: Entity, from: V3, to: V3) {
  const d = Vector3.subtract(to, from)
  const len = Vector3.length(d)
  const tr = Transform.getMutable(e)
  tr.position = Vector3.lerp(from, to, 0.5)
  tr.scale = v3(0.35, 0.35, len)
  tr.rotation = Quaternion.fromToRotation(Vector3.Forward(), d)
}

export function updateColossus(dt: number) {
  t += dt
  for (const arm of arms.values()) {
    const tr = Transform.getMutable(arm.pivot)
    if (arm.state === 'sway') tr.rotation = swayRotation(arm.side)
    else if (arm.state === 'lashing') {
      arm.lashT = Math.min(1, arm.lashT + dt / CFG.ARM_LASH_SECONDS)
      tr.rotation = Quaternion.slerp(arm.lashFrom, chainedRotation(arm.side), arm.lashT * arm.lashT)
      if (arm.lashT >= 1) arm.state = 'chained'
    }
    if (arm.chain) placeChain(arm.chain, arm.postTop, handPos(arm.side))
  }
}

export function isChained(side: Side) {
  return arms.get(side)!.state !== 'sway'
}

export function chainArm(side: Side) {
  const arm = arms.get(side)!
  if (arm.state !== 'sway') return
  arm.state = 'lashing'
  arm.lashT = 0
  const q = Transform.get(arm.pivot).rotation
  arm.lashFrom = Quaternion.create(q.x, q.y, q.z, q.w)
  arm.chain = box(arm.postTop, v3(0.35, 0.35, 1), CHAIN, { collider: false, glow: true })
  paint(arm.pad, ANCHOR_DONE, true)
}

export function openChest() {
  for (const p of plates) Tween.setMove(p.e, p.closed, p.open, 1500, EasingFunction.EF_EASEOUTBACK)
  Tween.setScale(core, v3(0, 0, 0), v3(CORE_SIZE, CORE_SIZE, CORE_SIZE), 1500, EasingFunction.EF_EASEOUTELASTIC)
}

export function resetColossus() {
  t = 0
  for (const p of plates) {
    Tween.deleteFrom(p.e)
    Transform.getMutable(p.e).position = { ...p.closed }
  }
  Tween.deleteFrom(core)
  Transform.getMutable(core).scale = v3(0, 0, 0)
  for (const arm of arms.values()) {
    arm.state = 'sway'
    if (arm.chain) engine.removeEntity(arm.chain)
    arm.chain = null
    paint(arm.pad, ANCHOR_IDLE, true)
  }
}
