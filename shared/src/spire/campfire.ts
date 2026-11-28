// The Hearth Ring as it is actually placed. layout.ts CAMPFIRE is where the code puts the fire, the logs and the
// stumps; the Creator Hub round trip (npm run hub:export / hub:import, placements.ts) can move, turn, delete or
// duplicate those models. The runtime (platforms/dcl/src/hearth.ts) puts the flames, the light and the sit spots on
// what this returns, so they follow the models instead of staying at the code's numbers.
// No runtime imports (node --test loads this): layout values come in as `L`.
import type * as Layout from './layout'
import type { RingProp, Seat } from './layout'
import type { Deco } from './decor'

export type PlacedHearth = { fire: { x: number; z: number }; logs: RingProp[]; stumps: RingProp[]; seats: Seat[] }

/** Logs and stumps this close to the fire (m) are the ring's seats; anything further is just decoration. */
export const RING_REACH = 6

/** A decoration's layout yaw (its local +X = world (cos yaw, sin yaw)): its own, or read from a hand rotation. */
export function decoYaw(d: Deco): number {
  if (!d.q) return d.yaw
  const { x, y, z, w } = d.q
  // Local +X rotated by q: (1 - 2(y² + z²), 2(xy + wz), 2(xz - wy)); its heading on the ground is the yaw.
  return (Math.atan2(2 * (x * z - w * y), 1 - 2 * (y * y + z * z)) * 180) / Math.PI
}

/**
 * The fire and the seats from the placed decoration (after applyPlacements). The fire is the camp's fire ring nearest
 * the code's fire; the seats are the camp's logs and stumps (generated or added by hand) within RING_REACH of it.
 * A look without a fire ring model (classic) gets CAMPFIRE unchanged.
 */
export function placedHearth(L: Pick<typeof Layout, 'CAMPFIRE' | 'ringSeats'>, decor: readonly Deco[]): PlacedHearth {
  const C = L.CAMPFIRE
  const ours = (d: Deco, model: string) => d.m === `fantasy/${model}` && (d.role === 'camp' || d.role === 'placed')
  const dist = (d: { x: number; z: number }, p: { x: number; z: number }) => Math.hypot(d.x - p.x, d.z - p.z)
  const rings = decor.filter((d) => ours(d, 'fire_ring')).sort((a, b) => dist(a, C.fire) - dist(b, C.fire))
  if (!rings.length) return { fire: C.fire, logs: C.logs, stumps: C.stumps, seats: C.seats }
  const fire = { x: rings[0].x, z: rings[0].z }
  const props = (model: string): RingProp[] =>
    decor.filter((d) => ours(d, model) && dist(d, fire) < RING_REACH).map((d) => ({ x: d.x, z: d.z, yaw: decoYaw(d) }))
  const logs = props('medium_log'), stumps = props('tree_stump')
  return { fire, logs, stumps, seats: L.ringSeats(logs, stumps) }
}
