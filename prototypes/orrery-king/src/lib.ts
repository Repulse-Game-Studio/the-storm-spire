// Small ECS helpers (started from the mechanics lab's lib.ts). Throwaway prototype code.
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

type PrimOpts = { collider?: boolean; glow?: number; parent?: Entity; rotation?: Quaternion }

function prim(kind: 'box' | 'cylinder' | 'sphere', pos: V3, scale: V3, color: Color4, opts: PrimOpts) {
  const e = engine.addEntity()
  // Don't pass `rotation: undefined`: it overrides the default quaternion and crashes serialization.
  Transform.create(e, { position: pos, scale, parent: opts.parent, rotation: opts.rotation ?? Quaternion.Identity() })
  if (kind === 'box') MeshRenderer.setBox(e)
  if (kind === 'cylinder') MeshRenderer.setCylinder(e)
  if (kind === 'sphere') MeshRenderer.setSphere(e)
  if (opts.collider) {
    if (kind === 'box') MeshCollider.setBox(e)
    if (kind === 'cylinder') MeshCollider.setCylinder(e)
    if (kind === 'sphere') MeshCollider.setSphere(e)
  }
  paint(e, color, opts.glow ?? 0)
  return e
}

/** Boxes collide by default; pass `collider: false` for decoration. */
export const box = (pos: V3, scale: V3, color: Color4, opts: PrimOpts = {}) =>
  prim('box', pos, scale, color, { collider: true, ...opts })
export const cylinder = (pos: V3, scale: V3, color: Color4, opts: PrimOpts = {}) => prim('cylinder', pos, scale, color, opts)
export const sphere = (pos: V3, scale: V3, color: Color4, opts: PrimOpts = {}) => prim('sphere', pos, scale, color, opts)

/** glow = emissive intensity (0 = none). */
export function paint(e: Entity, color: Color4, glow = 0) {
  Material.setPbrMaterial(e, {
    albedoColor: color,
    emissiveColor: glow > 0 ? Color3.create(color.r, color.g, color.b) : undefined,
    emissiveIntensity: glow,
    roughness: 0.7
  })
}

export function label(text: string, pos: V3, size = 3, color = Color4.White(), parent?: Entity) {
  const e = engine.addEntity()
  Transform.create(e, { position: pos, parent })
  TextShape.create(e, { text, fontSize: size, textColor: color, outlineWidth: 0.15, outlineColor: Color3.Black() })
  Billboard.create(e, { billboardMode: BillboardMode.BM_Y })
  return e
}

/** A box trigger zone for the local player. Callbacks only fire for this client's own avatar. */
export function zone(
  pos: V3,
  scale: V3,
  on: { enter?: () => void; exit?: () => void },
  parent?: Entity
) {
  const e = engine.addEntity()
  Transform.create(e, { position: pos, scale, parent })
  TriggerArea.setBox(e, ColliderLayer.CL_PLAYER)
  if (on.enter) triggerAreaEventsSystem.onTriggerEnter(e, (r) => isMe(r.trigger?.entity ?? 0) && on.enter!())
  if (on.exit) triggerAreaEventsSystem.onTriggerExit(e, (r) => isMe(r.trigger?.entity ?? 0) && on.exit!())
  return e
}

export const isMe = (who: number) => who === (engine.PlayerEntity as number)

export const yawDeg = (from: V3, to: V3) => (Math.atan2(to.x - from.x, to.z - from.z) * 180) / Math.PI
export const yaw = (deg: number) => Quaternion.fromEulerDegrees(0, deg, 0)

/** Rotation that points a unit box's local +Z from `a` to `b` (for ramps and beams). */
export function lookRotation(a: V3, b: V3) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const dz = b.z - a.z
  const pitch = (-Math.atan2(dy, Math.hypot(dx, dz)) * 180) / Math.PI
  return Quaternion.fromEulerDegrees(pitch, yawDeg(a, b), 0)
}

export function playerPos(): V3 {
  return Transform.getOrNull(engine.PlayerEntity)?.position ?? v3(0, 0, 0)
}

export const rgb = (r: number, g: number, b: number, a = 1) => Color4.create(r, g, b, a)

/** Shortest signed difference b - a in degrees, in (-180, 180]. */
export function angleDelta(a: number, b: number) {
  let d = (b - a) % 360
  if (d > 180) d -= 360
  if (d <= -180) d += 360
  return d
}
