// Small helpers (started from the Mechanics Lab's lib.ts). Throwaway prototype code.
import {
  Billboard,
  BillboardMode,
  ColliderLayer,
  engine,
  Entity,
  Material,
  MaterialTransparencyMode,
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
export const yaw = (deg: number) => Quaternion.fromEulerDegrees(0, deg, 0)

type Opts = { collider?: boolean; glow?: boolean; parent?: Entity; rotation?: Quaternion }

export function box(pos: V3, scale: V3, color: Color4, opts: Opts = {}) {
  const e = engine.addEntity()
  Transform.create(e, { position: pos, scale, parent: opts.parent, rotation: opts.rotation ?? Quaternion.Identity() })
  MeshRenderer.setBox(e)
  if (opts.collider !== false) MeshCollider.setBox(e)
  paint(e, color, opts.glow)
  return e
}

export function cylinder(pos: V3, scale: V3, color: Color4, opts: Opts & { top?: number; bottom?: number } = {}) {
  const e = engine.addEntity()
  Transform.create(e, { position: pos, scale, parent: opts.parent, rotation: opts.rotation ?? Quaternion.Identity() })
  MeshRenderer.setCylinder(e, opts.bottom, opts.top)
  if (opts.collider) MeshCollider.setCylinder(e, opts.bottom, opts.top)
  paint(e, color, opts.glow)
  return e
}

export function sphere(pos: V3, scale: V3, color: Color4, opts: Opts = {}) {
  const e = engine.addEntity()
  Transform.create(e, { position: pos, scale, parent: opts.parent })
  MeshRenderer.setSphere(e)
  if (opts.collider) MeshCollider.setSphere(e)
  paint(e, color, opts.glow)
  return e
}

export function paint(e: Entity, color: Color4, glow = false, glowStrength = 1.5) {
  Material.setPbrMaterial(e, {
    albedoColor: color,
    emissiveColor: glow ? Color3.create(color.r, color.g, color.b) : undefined,
    emissiveIntensity: glow ? glowStrength : 0,
    roughness: 0.8,
    transparencyMode: color.a < 1 ? MaterialTransparencyMode.MTM_ALPHA_BLEND : undefined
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

export function playerPos(): V3 {
  return Transform.getOrNull(engine.PlayerEntity)?.position ?? v3(0, 0, 0)
}

export const rgb = (r: number, g: number, b: number, a = 1) => Color4.create(r, g, b, a)
export const COLORS = {
  ground: rgb(0.28, 0.33, 0.22),
  arena: rgb(0.36, 0.3, 0.22),
  bark: rgb(0.32, 0.22, 0.14),
  branch: rgb(0.45, 0.32, 0.18),
  leaves: rgb(0.2, 0.45, 0.2),
  bronze: rgb(0.8, 0.5, 0.2),
  wave: rgb(1, 0.45, 0.1),
  telegraph: rgb(1, 0.15, 0.1),
  seed: rgb(0.6, 1, 0.3),
  start: rgb(0.3, 0.6, 1),
  perch: rgb(1, 0.85, 0.3),
  pulse: rgb(1, 0.8, 0.3, 0.25)
}
