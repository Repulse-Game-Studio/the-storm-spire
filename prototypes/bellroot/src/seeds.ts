// Seed pods: one at a time drops from the canopy into the arena. Touch it to carry it; the
// carried seed floats over your head until you drop it into the bell (fight.ts).
import { engine, Entity, Transform } from '@dcl/sdk/ecs'
import { around } from './arena'
import { COLORS, sphere, v3, V3 } from './lib'
import { TUNING as T } from './tuning'

let pod: { e: Entity; pos: V3 } | null = null
let carried: Entity | null = null
let timer = T.POD_INTERVAL

export const carrying = () => carried !== null
export const podOut = () => pod !== null

function removePod() {
  if (pod) engine.removeEntity(pod.e)
  pod = null
}

export function giveSeed() {
  removePod()
  if (carried) return
  carried = sphere(v3(0, 1.3, 0), v3(0.6, 0.6, 0.6), COLORS.seed, { glow: true, parent: engine.PlayerEntity })
}

/** Hand the carried seed in. Returns false if you weren't carrying one. */
export function consumeSeed(): boolean {
  if (!carried) return false
  engine.removeEntity(carried)
  carried = null
  timer = T.POD_INTERVAL
  return true
}

export function clearSeeds() {
  removePod()
  if (carried) engine.removeEntity(carried)
  carried = null
  timer = T.POD_INTERVAL
}

/** Returns true on the frame the player picks a pod up. */
export function updateSeeds(dt: number, feet: V3, running: boolean): boolean {
  if (!running) return false
  if (!pod && !carried) {
    timer -= dt
    if (timer <= 0) {
      const deg = Math.random() * 360
      const r = T.POD_MIN_RADIUS + Math.random() * (T.POD_MAX_RADIUS - T.POD_MIN_RADIUS)
      const pos = around(deg, r, T.POD_DROP_HEIGHT)
      pod = { e: sphere(pos, v3(0.9, 1.1, 0.9), COLORS.seed, { glow: true }), pos }
    }
  }
  if (!pod) return false
  if (pod.pos.y > 0.5) {
    pod.pos = v3(pod.pos.x, Math.max(0.5, pod.pos.y - T.POD_FALL_SPEED * dt), pod.pos.z)
    Transform.getMutable(pod.e).position = pod.pos
  }
  const near = Math.hypot(feet.x - pod.pos.x, feet.z - pod.pos.z) < T.POD_PICKUP_RADIUS
  if (near && Math.abs(feet.y + 0.5 - pod.pos.y) < 2) {
    giveSeed()
    return true
  }
  return false
}
