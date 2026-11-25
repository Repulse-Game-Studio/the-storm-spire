// Small helpers for the Decentraland runtime: primitives, models, materials, trigger zones, timers.
//
// Crash note: `Transform.create` with `rotation: undefined` (or any optional field spread in as
// `undefined`) crashed the client in earlier prototypes. Every helper here passes a real quaternion
// and only adds optional fields (parent, emissive, transparency) when they have a value.
import {
  Billboard,
  BillboardMode,
  ColliderLayer,
  engine,
  Entity,
  GltfContainer,
  Material,
  MaterialTransparencyMode,
  MeshCollider,
  MeshRenderer,
  Transform,
  TriggerArea,
  triggerAreaEventsSystem
} from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { Assets } from '@shared'
import { CENTER, SPAWN } from '@shared/spire/layout'
import { ASSET_ROOT } from './paths'
import { T } from '@shared/spire/tuning'

export type V3 = { x: number; y: number; z: number }
export const v3 = (x: number, y: number, z: number) => Vector3.create(x, y, z)
export const ZERO = () => v3(0, 0, 0)

/** Live knobs from the debug panel. `push` scales every impulse; `feet` is the chest → feet offset. */
/** Live knobs. `feet` is measured in play (level.ts updateFeetCalibration) unless `feetManual` (debug Feet −/+). */
export const tuning = { push: 1, feet: T.FEET_OFFSET, feetManual: false, feetMeasured: false }

type Opts = {
  collider?: boolean
  glow?: boolean
  parent?: Entity
  rotation?: Quaternion
  intensity?: number
  /** Collider only: no mesh, no material (the art on top is a model). Needs `collider`. */
  hidden?: boolean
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
  if (opts.collider) MeshCollider.setBox(e)
  if (opts.hidden) return e
  MeshRenderer.setBox(e)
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

/** A GLB from the shared assets/models (built by tools/make-models.mjs). Decoration only: it never collides or takes clicks. */
export function model(name: string, pos: V3, scale: V3, opts: { parent?: Entity; rotation?: Quaternion } = {}) {
  const e = engine.addEntity()
  place(e, pos, scale, opts.parent, opts.rotation)
  GltfContainer.create(e, { src: ASSET_ROOT + Assets.model(name), visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
  return e
}

/**
 * A model that can switch colour: one child GLB per key (`${prefix}_${key}`), all loaded up front, only the shown
 * one at scale 1. Swapping is instant (no reload). Move and scale the `root`.
 */
export type Look = { root: Entity; parts: Record<string, Entity>; shown: string }
export function look(prefix: string, keys: string[], pos: V3, scale: V3, opts: { parent?: Entity; rotation?: Quaternion } = {}): Look {
  const root = engine.addEntity()
  place(root, pos, scale, opts.parent, opts.rotation)
  const parts: Record<string, Entity> = {}
  keys.forEach((k, i) => (parts[k] = model(k === '' ? prefix : `${prefix}_${k}`, ZERO(), i === 0 ? v3(1, 1, 1) : ZERO(), { parent: root })))
  return { root, parts, shown: keys[0] }
}
export function showLook(l: Look, key: string) {
  if (l.shown === key || !l.parts[key]) return
  Transform.getMutable(l.parts[l.shown]).scale = ZERO()
  Transform.getMutable(l.parts[key]).scale = v3(1, 1, 1)
  l.shown = key
}

type Pbr = Parameters<typeof Material.setPbrMaterial>[1]

/** PBR material with no undefined fields; translucent colours get alpha blending. */
export function paint(e: Entity, color: Color4, glow = false, intensity = 1.5) {
  const mat: Pbr = { albedoColor: color, emissiveIntensity: glow ? intensity : 0, roughness: 0.8 }
  if (glow) mat.emissiveColor = Color3.create(color.r, color.g, color.b)
  if (color.a < 1) mat.transparencyMode = MaterialTransparencyMode.MTM_ALPHA_BLEND
  Material.setPbrMaterial(e, mat)
}

/**
 * A world marker: a flat billboard plane (Y axis) with an unlit alpha-tested texture. The texture is set later with
 * `markerTexture` (the art may not be in the scene yet). Starts hidden.
 */
export function marker(size: number) {
  const e = engine.addEntity()
  place(e, v3(CENTER.x, -20, CENTER.z), ZERO())
  MeshRenderer.setPlane(e)
  Billboard.create(e, { billboardMode: BillboardMode.BM_Y })
  return { e, size }
}
export function markerTexture(e: Entity, src: string) {
  // Unlit, alpha-tested cut-out: the client only cuts the alpha out when it has an alphaTexture (the same image).
  const tex = Material.Texture.Common({ src })
  Material.setBasicMaterial(e, { texture: tex, alphaTexture: tex, alphaTest: 0.5, castShadows: false })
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
  return Transform.getOrNull(engine.PlayerEntity)?.position ?? v3(SPAWN.x, SPAWN.y + 1, SPAWN.z)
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
  t.position = v3(CENTER.x, -20, CENTER.z)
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

/** Angle (degrees, 0 = east, 90 = north) and radius of a point around the arena centre. */
export function polar(p: V3) {
  const dx = p.x - CENTER.x
  const dz = p.z - CENTER.z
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
