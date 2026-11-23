// Small helpers (started as a copy of mechanics-lab/src/lib.ts). Throwaway prototype code.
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
import { Color3, Color4, Vector3 } from '@dcl/sdk/math'
import { T } from './tuning'

export type V3 = { x: number; y: number; z: number }
export const v3 = (x: number, y: number, z: number) => Vector3.create(x, y, z)

/** Global multiplier for every impulse and force, tuned live from the HUD (units are unknown until tested). */
export const tuning = { push: 1 }

type Opts = { collider?: boolean; glow?: boolean; parent?: Entity }

export function box(pos: V3, scale: V3, color: Color4, opts: Opts = {}) {
  const e = engine.addEntity()
  Transform.create(e, { position: pos, scale, parent: opts.parent })
  MeshRenderer.setBox(e)
  if (opts.collider !== false) MeshCollider.setBox(e)
  paint(e, color, opts.glow)
  return e
}

export function cylinder(pos: V3, scale: V3, color: Color4, opts: Opts = {}) {
  const e = engine.addEntity()
  Transform.create(e, { position: pos, scale, parent: opts.parent })
  MeshRenderer.setCylinder(e)
  if (opts.collider) MeshCollider.setCylinder(e)
  paint(e, color, opts.glow)
  return e
}

export function sphere(pos: V3, scale: V3, color: Color4, opts: Opts = {}) {
  const e = engine.addEntity()
  Transform.create(e, { position: pos, scale, parent: opts.parent })
  MeshRenderer.setSphere(e)
  paint(e, color, opts.glow)
  return e
}

export function paint(e: Entity, color: Color4, glow = false, intensity = 1.5) {
  Material.setPbrMaterial(e, {
    albedoColor: color,
    emissiveColor: glow ? Color3.create(color.r, color.g, color.b) : undefined,
    emissiveIntensity: glow ? intensity : 0,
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
export function zone(pos: V3, scale: V3, on: { enter?: (who: number) => void; exit?: (who: number) => void }) {
  const e = engine.addEntity()
  Transform.create(e, { position: pos, scale })
  TriggerArea.setBox(e, ColliderLayer.CL_PLAYER)
  if (on.enter) triggerAreaEventsSystem.onTriggerEnter(e, (r) => on.enter!(r.trigger?.entity ?? 0))
  if (on.exit) triggerAreaEventsSystem.onTriggerExit(e, (r) => on.exit!(r.trigger?.entity ?? 0))
  return e
}

export const isMe = (who: number) => who === (engine.PlayerEntity as number)

/** Player chest position (raw PlayerEntity transform). */
export function playerChest(): V3 {
  return Transform.getOrNull(engine.PlayerEntity)?.position ?? v3(0, 0, 0)
}

/** Player feet, using the repo adapter's chest→feet offset (a guess until checked in the client). */
export function playerFeet(): V3 {
  const p = playerChest()
  return v3(p.x, p.y - T.FEET_OFFSET, p.z)
}

export const rgb = (r: number, g: number, b: number, a = 1) => Color4.create(r, g, b, a)
export const lerp = (a: number, b: number, t: number) => a + (b - a) * Math.min(1, Math.max(0, t))
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

// ---- Tiny frame-based timer (no setTimeout guarantees in the scene runtime) ----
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
