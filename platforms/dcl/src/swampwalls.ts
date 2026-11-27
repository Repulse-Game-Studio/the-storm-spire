// The swamp's edges (looks.ts `water`): a collider along every edge line (layout.ts SWAMP_EDGES), the shore either
// side of the path's mouth and both sides of the path, exactly where the edge stones stand (tools/make-camp.mjs). You
// walk into the stones you see; the collider only goes on up above them so nobody jumps the edge into the water.
import { engine, MeshCollider } from '@dcl/sdk/ecs'
import { Quaternion } from '@dcl/sdk/math'
import { SWAMP_EDGES } from '@shared/spire/layout'
import { DEFAULT_LOOK, LOOKS } from '@shared/spire/looks'
import { place, v3 } from './lib'

const H = 6 // above the walking height: more than any jump
const T = 0.55 // about a stone's width

function wall(a: { x: number; z: number; y: number }, b: { x: number; z: number; y: number }) {
  const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz)
  if (len < 0.05) return
  const e = engine.addEntity()
  const yaw = (Math.atan2(dz, dx) * 180) / Math.PI // layout yaw: local +X along the wall
  const y0 = Math.min(a.y, b.y)
  place(e, v3((a.x + b.x) / 2, y0 + H / 2, (a.z + b.z) / 2), v3(len + T * 0.5, H, T), undefined, Quaternion.fromEulerDegrees(0, -yaw, 0))
  // The default layers: a physics-only box (CL_PHYSICS alone) did not stop the avatar in the desktop client.
  MeshCollider.setBox(e)
}

export function setupSwampWalls() {
  if (!LOOKS[DEFAULT_LOOK].water) return
  for (const line of SWAMP_EDGES) for (let i = 0; i + 1 < line.length; i++) wall(line[i], line[i + 1])
}
