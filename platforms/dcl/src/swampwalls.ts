// The swamp's edges (looks.ts `water`): a collider along every edge line (layout.ts SWAMP_EDGES), the shore either
// side of the path's mouth and both sides of the path, exactly where the edge stones stand (tools/make-camp.mjs). You
// walk into the stones you see; the collider only goes on up above them so nobody jumps the edge into the water.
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
import { CAMP_PATH_W, CAMP_ROUTE, shoreZ, SWAMP_EDGES } from '@shared/spire/layout'
import { DEFAULT_LOOK, LOOKS } from '@shared/spire/looks'
import { place, playerFeet, v3 } from './lib'
import { run } from './state'

const LOW = 1.7 // the walking band's top over the walking height: above a jump, below the camera (~2.5 m up)
const H = 6 // the jump band's top: more than any jump
const T = 0.55 // about a stone's width

function band(a: { x: number; z: number }, b: { x: number; z: number }, y0: number, y1: number, layers?: ColliderLayer) {
  const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz)
  const e = engine.addEntity()
  const yaw = (Math.atan2(dz, dx) * 180) / Math.PI // layout yaw: local +X along the wall
  place(e, v3((a.x + b.x) / 2, (y0 + y1) / 2, (a.z + b.z) / 2), v3(len + T * 0.5, y1 - y0, T), undefined, Quaternion.fromEulerDegrees(0, -yaw, 0))
  if (layers === undefined) MeshCollider.setBox(e)
  else MeshCollider.setBox(e, layers)
}

function wall(a: { x: number; z: number; y: number }, b: { x: number; z: number; y: number }) {
  if (Math.hypot(b.x - a.x, b.z - a.z) < 0.05) return
  const y = Math.min(a.y, b.y), top = Math.max(a.y, b.y)
  band(a, b, y - 0.1, top + LOW)
  band(a, b, top + LOW, y + H, ColliderLayer.CL_PHYSICS)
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

export function setupSwampWalls() {
  if (!LOOKS[DEFAULT_LOOK].water) return
  for (const line of SWAMP_EDGES) for (let i = 0; i + 1 < line.length; i++) wall(line[i], line[i + 1])
  engine.addSystem(keepOutOfWater)
}
