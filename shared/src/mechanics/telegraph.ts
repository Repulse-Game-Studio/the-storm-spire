import { Assets } from '../assets'
import { quatFromYawDeg, vec3 } from '../math'
import type { Platform } from '../platform'
import type { EntityId, Vec3 } from '../types'
import type { ArcShape, CircleShape } from './shapes'

/** Shapes that have a marker model so far. Rect and ring markers come with the M3 attacks. */
export type TelegraphShape = CircleShape | (ArcShape & { angleDeg: 120 })

const FLASH_SEC = 0.25
// Stacked just above the floor (top at y = 0) so they don't z-fight.
const Y = { base: 0.02, fill: 0.03, flash: 0.04 }
const HIDDEN = { position: vec3(0, -50, 0), scale: vec3(0, 0, 0) }

type Look = keyof typeof Y
type Active = { shape: TelegraphShape; duration: number; t: number; flashT: number | null; ids: Partial<Record<Look, EntityId>> }

/**
 * Ground markers for boss attacks: the danger area shows dim, a brighter
 * fill grows from the centre over the wind-up, then it flashes on impact.
 * Marker entities are pooled (hidden, not removed) to keep Decentraland's
 * entity churn down and the web build from re-cloning models.
 */
export class Telegraphs {
  private active: Active[] = []
  /** Hidden marker entities by model path, ready for reuse. */
  private pool = new Map<string, EntityId[]>()
  private pathOf = new Map<EntityId, string>()

  constructor(private readonly p: Platform) {}

  show(shape: TelegraphShape, duration: number) {
    const a: Active = { shape, duration, t: 0, flashT: null, ids: {} }
    a.ids.base = this.place(this.path(shape, 'base'), shape, 'base', 1)
    a.ids.fill = this.place(this.path(shape, 'fill'), shape, 'fill', 0)
    this.active.push(a)
  }

  /** The current wind-up landed: flash every marker that's still filling. */
  impact() {
    for (const a of this.active) {
      if (a.flashT !== null) continue
      this.release(a, 'base')
      this.release(a, 'fill')
      a.ids.flash = this.place(this.path(a.shape, 'flash'), a.shape, 'flash', 1)
      a.flashT = 0
    }
  }

  /** Remove everything at once (cancel, death, retry). */
  clear() {
    for (const a of this.active) for (const look of Object.keys(a.ids) as Look[]) this.release(a, look)
    this.active = []
  }

  update(dt: number) {
    for (const a of this.active) {
      if (a.flashT === null) {
        a.t = Math.min(a.duration, a.t + dt)
        if (a.ids.fill !== undefined) this.p.setTransform(a.ids.fill, { scale: this.scale(a.shape, a.t / a.duration) })
      } else {
        a.flashT += dt
        if (a.flashT >= FLASH_SEC) this.release(a, 'flash')
      }
    }
    this.active = this.active.filter((a) => a.flashT === null || a.flashT < FLASH_SEC)
  }

  private path(shape: TelegraphShape, look: Look) {
    return shape.kind === 'circle' ? Assets.telegraph.disc[look] : Assets.telegraph.arc120[look]
  }

  private place(path: string, shape: TelegraphShape, look: Look, size: number): EntityId {
    const centre: Vec3 = shape.kind === 'circle' ? shape.center : shape.origin
    const t = {
      position: vec3(centre.x, Y[look], centre.z),
      rotation: quatFromYawDeg(shape.kind === 'arc' ? shape.yawDeg : 0),
      scale: this.scale(shape, size)
    }
    const free = this.pool.get(path)?.pop()
    if (free !== undefined) {
      this.p.setTransform(free, t)
      return free
    }
    const id = this.p.spawnModel(path, t, { collider: false })
    this.pathOf.set(id, path)
    return id
  }

  private release(a: Active, look: Look) {
    const id = a.ids[look]
    if (id === undefined) return
    delete a.ids[look]
    this.p.setTransform(id, HIDDEN)
    const path = this.pathOf.get(id)!
    const list = this.pool.get(path) ?? []
    list.push(id)
    this.pool.set(path, list)
  }

  private scale(shape: TelegraphShape, k: number): Vec3 {
    const r = Math.max(0.001, shape.radius * k)
    return vec3(r, 1, r)
  }
}
