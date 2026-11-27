// The swamp's edges (looks.ts `water`): a collider on every edge stone (lookdecor.ts role 'edge', along layout.ts
// SWAMP_EDGES), read from the decoration as placed, so a stone moved in the Creator Hub takes its collider with it. Each
// is a little longer than its stone, so neighbours overlap and close the gaps; it goes on up above the stone so nobody
// jumps the edge into the water.
//
// Two bands per stretch, because of the third-person camera: a box blocks the camera only when it carries both the
// physics and the pointer layer (the default), and in the desktop client a physics-only box didn't stop a walking
// avatar. So the low band (to LOW m over the walking height) has the default layers and stops walking; the high band
// above it is physics only, so a camera swinging out over the water passes through it. The walking band is tall
// enough (LOW) that a jump doesn't clear it either, and, should anyone still end up in the water in the lobby, they're
// put straight back on the nearest dry spot (in the fight, dropping below 1 m already washes you back).
import { ColliderLayer, engine, MeshCollider } from '@dcl/sdk/ecs'
import { movePlayerTo } from '~system/RestrictedActions'
import { Quaternion } from '@dcl/sdk/math'
import { CAMP_PATH_W, CAMP_ROUTE, SCENE_MIN_Z, SCENE_SIZE, shoreZ } from '@shared/spire/layout'
import { decoYaw } from '@shared/spire/campfire'
import { DEFAULT_LOOK, FLOOR_Y, LOOKS } from '@shared/spire/looks'
import { place, playerFeet, v3 } from './lib'
import { run } from './state'
import { placedDecor } from './looks'

const LOW = 1.7 // the walking band's top over the walking height: above a jump, below the camera (~2.5 m up)
const H = 6 // the jump band's top: more than any jump
const T = 0.55 // about a stone's width

/** One band of a stone's collider: a box `len` along layout yaw `yaw`, `wid` across, from y0 to y1, at (x, z). */
function band(x: number, z: number, yaw: number, len: number, wid: number, y0: number, y1: number, layers?: ColliderLayer) {
  const e = engine.addEntity()
  place(e, v3(x, (y0 + y1) / 2, z), v3(len, y1 - y0, wid), undefined, Quaternion.fromEulerDegrees(0, -yaw, 0))
  if (layers === undefined) MeshCollider.setBox(e)
  else MeshCollider.setBox(e, layers)
}

/** A stone's collider: 0.5 m longer than the stone (closing the gap to its neighbours), at least T across. */
function stoneWall(d: { x: number; y: number; z: number; sx: number; sz: number }, yaw: number) {
  const len = d.sx + 0.5, wid = Math.max(T, d.sz)
  const walk = d.y + 0.15 // the walking height beside it (the bed at the shore, the step on the stair)
  band(d.x, d.z, yaw, len, wid, d.y - 0.1, walk + LOW)
  band(d.x, d.z, yaw, len, wid, walk + LOW, d.y + H, ColliderLayer.CL_PHYSICS)
}

/** The nearest point on the path's centre line to (x, z), and how far it is. */
function nearestOnRoute(x: number, z: number) {
  let best = { x: CAMP_ROUTE[0].x, z: CAMP_ROUTE[0].z, d: Infinity }
  for (let i = 0; i + 1 < CAMP_ROUTE.length; i++) {
    const a = CAMP_ROUTE[i], b = CAMP_ROUTE[i + 1], dx = b.x - a.x, dz = b.z - a.z
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)))
    const px = a.x + dx * t, pz = a.z + dz * t, d = Math.hypot(x - px, z - pz)
    if (d < best.d) best = { x: px, z: pz, d }
  }
  return best
}

let checkT = 0
/** Lobby only: feet in the water (past the shore, off the path, near the water's level) -> back on the nearest dry spot. */
function keepOutOfWater(dt: number) {
  checkT += dt
  if (checkT < 0.25) return
  checkT = 0
  if (run.flow !== 'lobby') return
  const f = playerFeet()
  if (f.y > 1 || f.z < shoreZ(f.x) + 0.6) return
  const r = nearestOnRoute(f.x, f.z)
  if (r.d < CAMP_PATH_W / 2 + 0.3) return // on the path
  // Back to whichever is nearer: the path's centre line, or the camp a little inland of the shore.
  const shore = { x: f.x, z: shoreZ(f.x) - 1.2 }
  const to = r.d < f.z - shore.z ? { x: r.x, z: r.z } : shore
  void movePlayerTo({ newRelativePosition: v3(to.x, 0.3, to.z) })
}

/**
 * The camp's land floor: an invisible box whose top is the grass (looks.ts FLOOR_Y), from the crags to past the shore
 * (the edge stones keep you out of the water beyond). Without it you stood on the parcel's own floor at y 0 and your
 * feet sank 8 cm into the grass. Default layers: the walls showed a physics-only box doesn't hold the avatar.
 */
function landFloor() {
  let far = 0
  for (let x = 0; x <= SCENE_SIZE; x += 0.5) far = Math.max(far, shoreZ(x))
  const z0 = SCENE_MIN_Z, z1 = far + 0.5
  const e = engine.addEntity()
  place(e, v3(SCENE_SIZE / 2, FLOOR_Y - 0.25, (z0 + z1) / 2), v3(SCENE_SIZE, 0.5, z1 - z0))
  MeshCollider.setBox(e)
}

export function setupSwampWalls() {
  if (!LOOKS[DEFAULT_LOOK].water) return
  landFloor()
  // Every edge stone as placed (generated, moved or added by hand in the Creator Hub).
  for (const d of placedDecor()) if (d.m.startsWith('fantasy/edge_stone_')) stoneWall(d, decoYaw(d))
  engine.addSystem(keepOutOfWater)
}
