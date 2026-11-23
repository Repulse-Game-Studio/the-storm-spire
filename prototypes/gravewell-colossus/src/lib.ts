// Small scene helpers (copied from the mechanics lab). Throwaway prototype code.
import {
  Billboard,
  BillboardMode,
  ColliderLayer,
  engine,
  Entity,
  Material,
  MeshCollider,
  MeshRenderer,
  TextShape,
  Transform,
  TriggerArea,
  triggerAreaEventsSystem
} from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'

export type V3 = { x: number; y: number; z: number }
export const v3 = (x: number, y: number, z: number) => Vector3.create(x, y, z)

/** Global multiplier for every impulse and force, tuned live from the HUD (units are unknown until tested). */
export const tuning = { push: 1 }

export function box(pos: V3, scale: V3, color: Color4, opts: { collider?: boolean; glow?: boolean; parent?: Entity } = {}) {
  const e = engine.addEntity()
  Transform.create(e, { position: pos, scale, parent: opts.parent })
  MeshRenderer.setBox(e)
  if (opts.collider !== false) MeshCollider.setBox(e)
  paint(e, color, opts.glow)
  return e
}

export function cylinder(pos: V3, scale: V3, color: Color4, opts: { collider?: boolean; glow?: boolean } = {}) {
  const e = engine.addEntity()
  Transform.create(e, { position: pos, scale })
  MeshRenderer.setCylinder(e)
  if (opts.collider) MeshCollider.setCylinder(e)
  paint(e, color, opts.glow)
  return e
}

export function sphere(pos: V3, scale: V3, color: Color4, opts: { glow?: boolean } = {}) {
  const e = engine.addEntity()
  Transform.create(e, { position: pos, scale })
  MeshRenderer.setSphere(e)
  paint(e, color, opts.glow)
  return e
}

export function paint(e: Entity, color: Color4, glow = false) {
  Material.setPbrMaterial(e, {
    albedoColor: color,
    emissiveColor: glow ? Color3.create(color.r, color.g, color.b) : undefined,
    emissiveIntensity: glow ? 1.5 : 0,
    roughness: 0.8
  })
}

export function label(text: string, pos: V3, size = 3, color = Color4.White()) {
  const e = engine.addEntity()
  Transform.create(e, { position: pos })
  TextShape.create(e, { text, fontSize: size, textColor: color, outlineWidth: 0.15, outlineColor: Color3.Black() })
  Billboard.create(e, { billboardMode: BillboardMode.BM_Y })
  return e
}

/** A box trigger zone. Callbacks get the entity number of whoever triggered it. */
export function zone(
  pos: V3,
  scale: V3,
  on: { enter?: (who: number) => void; exit?: (who: number) => void; stay?: (who: number) => void }
) {
  const e = engine.addEntity()
  Transform.create(e, { position: pos, scale })
  TriggerArea.setBox(e, ColliderLayer.CL_PLAYER)
  if (on.enter) triggerAreaEventsSystem.onTriggerEnter(e, (r) => on.enter!(r.trigger?.entity ?? 0))
  if (on.exit) triggerAreaEventsSystem.onTriggerExit(e, (r) => on.exit!(r.trigger?.entity ?? 0))
  if (on.stay) triggerAreaEventsSystem.onTriggerStay(e, (r) => on.stay!(r.trigger?.entity ?? 0))
  return e
}

export const isMe = (who: number) => who === (engine.PlayerEntity as number)

export function yawTowards(from: V3, to: V3) {
  const deg = (Math.atan2(to.x - from.x, to.z - from.z) * 180) / Math.PI
  return Quaternion.fromEulerDegrees(0, deg, 0)
}

export function playerPos(): V3 {
  return Transform.getOrNull(engine.PlayerEntity)?.position ?? v3(0, 0, 0)
}

export const rgb = (r: number, g: number, b: number, a = 1) => Color4.create(r, g, b, a)
export const COLORS = {
  launch: rgb(0.2, 0.9, 0.3),
  teleport: rgb(0.2, 0.5, 1),
  finish: rgb(1, 0.3, 0.3),
  air: rgb(0.6, 0.85, 1, 0.25),
  stone: rgb(0.55, 0.55, 0.6),
  gold: rgb(1, 0.8, 0.2),
  purple: rgb(0.6, 0.3, 0.9)
}
