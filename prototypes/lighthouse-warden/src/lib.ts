// Small primitive/trigger helpers (adapted from the mechanics-lab prototype). Throwaway code.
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
export const rgb = (r: number, g: number, b: number, a = 1) => Color4.create(r, g, b, a)

type Opts = { collider?: boolean; glow?: number; parent?: Entity; rotation?: Quaternion }

export function box(pos: V3, scale: V3, color: Color4, opts: Opts = {}) {
  const e = engine.addEntity()
  Transform.create(e, { position: pos, scale, parent: opts.parent, rotation: opts.rotation ?? Quaternion.Identity() })
  MeshRenderer.setBox(e)
  if (opts.collider !== false) MeshCollider.setBox(e)
  paint(e, color, opts.glow)
  return e
}

/** Cylinder of diameter scale.x/z and height scale.y. `top`/`bottom` are unit radii (0.5 = straight). */
export function cylinder(pos: V3, scale: V3, color: Color4, opts: Opts & { top?: number; bottom?: number } = {}) {
  const e = engine.addEntity()
  Transform.create(e, { position: pos, scale, parent: opts.parent, rotation: opts.rotation ?? Quaternion.Identity() })
  MeshRenderer.setCylinder(e, opts.bottom ?? 0.5, opts.top ?? 0.5)
  if (opts.collider !== false) MeshCollider.setCylinder(e, opts.bottom ?? 0.5, opts.top ?? 0.5)
  paint(e, color, opts.glow)
  return e
}

export function sphere(pos: V3, scale: V3, color: Color4, opts: Opts = {}) {
  const e = engine.addEntity()
  Transform.create(e, { position: pos, scale, parent: opts.parent, rotation: opts.rotation ?? Quaternion.Identity() })
  MeshRenderer.setSphere(e)
  if (opts.collider) MeshCollider.setSphere(e)
  paint(e, color, opts.glow)
  return e
}

/** PBR material. `glow` > 0 makes it emissive at that intensity. Alpha < 1 blends. */
export function paint(e: Entity, color: Color4, glow = 0) {
  Material.setPbrMaterial(e, {
    albedoColor: color,
    emissiveColor: glow > 0 ? Color3.create(color.r, color.g, color.b) : undefined,
    emissiveIntensity: glow,
    roughness: 0.85,
    transparencyMode: color.a < 1 ? MaterialTransparencyMode.MTM_ALPHA_BLEND : MaterialTransparencyMode.MTM_AUTO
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
export function zone(pos: V3, scale: V3, on: { enter?: (who: number) => void; exit?: (who: number) => void }) {
  const e = engine.addEntity()
  Transform.create(e, { position: pos, scale })
  TriggerArea.setBox(e, ColliderLayer.CL_PLAYER)
  if (on.enter) triggerAreaEventsSystem.onTriggerEnter(e, (r) => on.enter!(r.trigger?.entity ?? 0))
  if (on.exit) triggerAreaEventsSystem.onTriggerExit(e, (r) => on.exit!(r.trigger?.entity ?? 0))
  return e
}

export const isMe = (who: number) => who === (engine.PlayerEntity as number)

/** The local player's transform position (chest height, see T.FEET_BELOW_PLAYER_TRANSFORM). */
export function playerPos(): V3 {
  return Transform.getOrNull(engine.PlayerEntity)?.position ?? v3(0, 0, 0)
}

/** Point on a circle around the tower. Yaw in degrees: 0 = +Z (north), 90 = +X (east). */
export function polar(cx: number, cz: number, radius: number, yawDeg: number, y: number): V3 {
  const a = (yawDeg * Math.PI) / 180
  return v3(cx + Math.sin(a) * radius, y, cz + Math.cos(a) * radius)
}

/** Smallest signed difference a - b in degrees, in [-180, 180). */
export function angleDiff(a: number, b: number) {
  return ((((a - b) % 360) + 540) % 360) - 180
}

export const COLORS = {
  sea: rgb(0.08, 0.3, 0.45, 0.72),
  seaFloor: rgb(0.12, 0.14, 0.16),
  rock: rgb(0.38, 0.36, 0.34),
  darkRock: rgb(0.24, 0.23, 0.24),
  wood: rgb(0.45, 0.32, 0.2),
  canopy: rgb(0.2, 0.22, 0.28),
  coal: rgb(0.25, 0.12, 0.08),
  ember: rgb(1, 0.45, 0.1),
  fire: rgb(1, 0.65, 0.15),
  beam: rgb(1, 0.95, 0.6, 0.22),
  lantern: rgb(1, 0.92, 0.55),
  warden: rgb(0.16, 0.2, 0.24),
  brass: rgb(0.75, 0.58, 0.25),
  vent: rgb(0.4, 0.9, 1),
  step: rgb(0.55, 0.5, 0.42)
}
