// Small helpers (started as a copy of stormglass-sentinel/src/lib.ts). Throwaway prototype code.
//
// Crash note: `Transform.create` with `rotation: undefined` (or any optional field spread in as
// `undefined`) crashed the client in sibling prototypes. Every helper here passes a real quaternion
// and only adds optional fields (parent, emissive, transparency) when they have a value.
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
import { T } from './tuning'

export type V3 = { x: number; y: number; z: number }
export const v3 = (x: number, y: number, z: number) => Vector3.create(x, y, z)
export const ZERO = () => v3(0, 0, 0)

/** Live knobs from the debug panel. `push` scales every impulse; `feet` is the chest → feet offset. */
export const tuning = { push: 1, feet: T.FEET_OFFSET }

type Opts = {
  collider?: boolean
  glow?: boolean
  parent?: Entity
  rotation?: Quaternion
  intensity?: number
  /** Cylinder only: radii (0.5 = the default unit cylinder, so `scale` stays the diameter). */
  radiusBottom?: number
  radiusTop?: number
}

/** Transform.create without ever passing `undefined` for rotation or parent. */
export function place(e: Entity, pos: V3, scale: V3, parent?: Entity, rotation?: Quaternion) {
  const base = {
    position: v3(pos.x, pos.y, pos.z),
    scale: v3(scale.x, scale.y, scale.z),
    rotation: rotation ?? Quaternion.Identity()
  }
  if (parent !== undefined) Transform.create(e, { ...base, parent })
  else Transform.create(e, base)
}

export function box(pos: V3, scale: V3, color: Color4, opts: Opts = {}) {
  const e = engine.addEntity()
  place(e, pos, scale, opts.parent, opts.rotation)
  MeshRenderer.setBox(e)
  if (opts.collider) MeshCollider.setBox(e)
  paint(e, color, opts.glow, opts.intensity)
  return e
}

export function cylinder(pos: V3, scale: V3, color: Color4, opts: Opts = {}) {
  const e = engine.addEntity()
  place(e, pos, scale, opts.parent, opts.rotation)
  const rb = opts.radiusBottom ?? 0.5
  const rt = opts.radiusTop ?? 0.5
  MeshRenderer.setCylinder(e, rb, rt)
  if (opts.collider) MeshCollider.setCylinder(e, rb, rt)
  paint(e, color, opts.glow, opts.intensity)
  return e
}

export function sphere(pos: V3, scale: V3, color: Color4, opts: Opts = {}) {
  const e = engine.addEntity()
  place(e, pos, scale, opts.parent, opts.rotation)
  MeshRenderer.setSphere(e)
  if (opts.collider) MeshCollider.setSphere(e)
  paint(e, color, opts.glow, opts.intensity)
  return e
}

type Pbr = Parameters<typeof Material.setPbrMaterial>[1]

/** PBR material with no undefined fields; translucent colours get alpha blending. */
export function paint(e: Entity, color: Color4, glow = false, intensity = 1.5) {
  const mat: Pbr = { albedoColor: color, emissiveIntensity: glow ? intensity : 0, roughness: 0.8 }
  if (glow) mat.emissiveColor = Color3.create(color.r, color.g, color.b)
  if (color.a < 1) mat.transparencyMode = MaterialTransparencyMode.MTM_ALPHA_BLEND
  Material.setPbrMaterial(e, mat)
}

export function label(text: string, pos: V3, size = 3, color = Color4.White()) {
  const e = engine.addEntity()
  place(e, pos, v3(1, 1, 1))
  TextShape.create(e, { text, fontSize: size, textColor: color, outlineWidth: 0.15, outlineColor: Color3.Black() })
  Billboard.create(e, { billboardMode: BillboardMode.BM_Y })
  return e
}

/** A box trigger zone. Callbacks get the entity number of whoever triggered it. */
export function zone(pos: V3, scale: V3, on: { enter?: (who: number) => void; exit?: (who: number) => void }) {
  const e = engine.addEntity()
  place(e, pos, scale)
  TriggerArea.setBox(e, ColliderLayer.CL_PLAYER)
  if (on.enter) triggerAreaEventsSystem.onTriggerEnter(e, (r) => on.enter!(r.trigger?.entity ?? 0))
  if (on.exit) triggerAreaEventsSystem.onTriggerExit(e, (r) => on.exit!(r.trigger?.entity ?? 0))
  return e
}

export const isMe = (who: number) => who === (engine.PlayerEntity as number)

/** Player chest position (raw PlayerEntity transform). */
export function playerChest(): V3 {
  return Transform.getOrNull(engine.PlayerEntity)?.position ?? v3(T.START_POS.x, 1, T.START_POS.z)
}

/** Player feet, using the live chest → feet offset (a guess until checked in the client). */
export function playerFeet(): V3 {
  const p = playerChest()
  return v3(p.x, p.y - tuning.feet, p.z)
}

/** Move an entity far below the floor at zero scale (pooled entities "off"). */
export function hide(e: Entity) {
  const t = Transform.getMutable(e)
  t.scale = v3(0, 0, 0)
  t.position = v3(T.ARENA_SIZE / 2, -20, T.ARENA_SIZE / 2)
}

/** fromLookAt (+Z towards the target), nudged so a straight up/down look isn't degenerate. */
export function lookAt(from: V3, to: V3) {
  const nudge = Math.hypot(to.x - from.x, to.z - from.z) < 0.01 ? 0.01 : 0
  return Quaternion.fromLookAt(v3(from.x, from.y, from.z), v3(to.x + nudge, to.y, to.z))
}

/** Yaw-only rotation (degrees around +Y, 0 = facing +Z). */
export const yaw = (deg: number) => Quaternion.fromEulerDegrees(0, deg, 0)
/** Degrees of yaw that faces from `from` towards `to` (0 = +Z, 90 = +X). */
export const yawTo = (from: V3, to: V3) => (Math.atan2(to.x - from.x, to.z - from.z) * 180) / Math.PI

export const rgb = (r: number, g: number, b: number, a = 1) => Color4.create(r, g, b, a)
export const lerp = (a: number, b: number, t: number) => a + (b - a) * Math.min(1, Math.max(0, t))
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))
export const rand = (lo: number, hi: number) => lo + Math.random() * (hi - lo)
export const dist2d = (a: V3, b: V3) => Math.hypot(a.x - b.x, a.z - b.z)
export const dist3 = (a: V3, b: V3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
export function norm(x: number, y: number, z: number): V3 {
  const l = Math.hypot(x, y, z) || 1
  return v3(x / l, y / l, z / l)
}
/** Wrap degrees into (-180, 180]. */
export function wrapDeg(d: number) {
  let a = d % 360
  if (a > 180) a -= 360
  if (a <= -180) a += 360
  return a
}

/** Point on a circle around the Matriarch: angle in degrees (0 = east, 90 = north). */
export function ringPoint(deg: number, r: number, y = 0): V3 {
  const a = (deg * Math.PI) / 180
  return v3(T.BOSS_POS.x + Math.cos(a) * r, y, T.BOSS_POS.z + Math.sin(a) * r)
}
/** Angle (degrees, 0 = east, 90 = north) and radius of a point around the Matriarch. */
export function polar(p: V3) {
  const dx = p.x - T.BOSS_POS.x
  const dz = p.z - T.BOSS_POS.z
  return { deg: (Math.atan2(dz, dx) * 180) / Math.PI, r: Math.hypot(dx, dz) }
}

export function shuffle<X>(list: X[]): X[] {
  const a = list.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const t = a[i]
    a[i] = a[j]
    a[j] = t
  }
  return a
}

// ---- Tiny frame-based timer (real time; no setTimeout guarantees in the scene runtime) ----
const timers: { left: number; fn: () => void }[] = []
export function after(seconds: number, fn: () => void) {
  timers.push({ left: seconds, fn })
}
export function clearTimers() {
  timers.length = 0
}
engine.addSystem((dt) => {
  for (let i = timers.length - 1; i >= 0; i--) {
    if (i >= timers.length) continue // a callback called clearTimers()
    timers[i].left -= dt
    if (timers[i].left <= 0) {
      const t = timers.splice(i, 1)[0]
      t.fn()
    }
  }
})
