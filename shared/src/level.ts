import { Assets } from './assets'
import { quatFromEulerDeg, vec3 } from './math'
import type { Platform } from './platform'
import type { EntityId, HexColor } from './types'
import { World } from './world'
import * as Layout from './spire/layout'
import { CENTER, PADS, SCENE_MIN_Z, SCENE_SIZE, SHELTERS, TIER_Y, VENTS } from './spire/layout'
import type { ArenaBox } from './spire/arena'
import { padBoxes, shelterParts } from './spire/arena'
import { buildDecor } from './spire/decor'
import { HAND_PLACED } from './spire/handplaced'
import { applyPlacements } from './spire/placements'
import { TITAN, titanHover, titanScale } from './spire/look'
import { T } from './spire/tuning'

/**
 * The Storm Spire's static arena, built through Platform from the shared layout and models: the first slice of
 * the three.js port. The web build runs it today; the Decentraland runtime (platforms/dcl/src/level.ts) builds the
 * same arena from the same data with its own code, because the fight there needs direct ECS access.
 *
 * What's here: ground, every pad, the shelters (roof + trim visible, pillars and walls as hidden colliders under
 * their models), the vents (unlit), every decoration, the turning cloud ring and the
 * Sentinel (the Tempest Titan, playing its idle clip) over the Terrace. Not here yet: the fight (attacks, adds, climbing, HUD).
 */

const COLORS: Record<string, HexColor> = {
  ground: '#1a1f29',
  stone: '#45526a',
  stoneDark: '#2b3342',
  trim: '#5a7399',
}
const CLOUD_SPIN = 1.2 // deg/s, the same as the Decentraland build

/** Layout yaw (local +X = world (cos, sin)) to a quaternion: the same conversion the Decentraland runtime uses. */
const yawQ = (yawDeg: number) => quatFromEulerDeg(0, -yawDeg, 0)

function slab(p: Platform, b: ArenaBox, color: HexColor, opts: { collider?: boolean; visible?: boolean; glow?: boolean } = {}) {
  return p.spawnPrimitive(
    'box',
    { position: vec3(b.x, b.y, b.z), rotation: yawQ(b.yaw), scale: vec3(b.w, b.h, b.d) },
    opts.glow ? { color, emissive: color, emissiveIntensity: 0.5, roughness: 0.8 } : { color, roughness: 0.8 },
    { collider: opts.collider ?? true, visible: opts.visible ?? true }
  )
}

export function buildLevel(p: Platform) {
  // Ground: dark stone over the whole scene (the only ground there is on web).
  p.spawnPrimitive('box', { position: vec3(CENTER.x, -0.05, (SCENE_MIN_Z + SCENE_SIZE) / 2), scale: vec3(SCENE_SIZE, 0.1, SCENE_SIZE - SCENE_MIN_Z) }, { color: COLORS.ground, roughness: 1 })

  for (const pad of PADS) for (const b of padBoxes(pad, CENTER)) slab(p, b, COLORS.stone)
  for (const s of SHELTERS) {
    for (const b of shelterParts(s, TIER_Y)) {
      if (b.part === 'roof') slab(p, b, s.look === 'slab' ? COLORS.stone : COLORS.stoneDark)
      else if (b.part === 'trim') slab(p, b, COLORS.trim, { collider: false, glow: true })
      else slab(p, b, COLORS.stoneDark, { visible: false })
    }
  }
  // The vent model is unit radius; same turn per vent as the Decentraland build (platforms/dcl/src/level.ts).
  VENTS.forEach((v, i) => {
    const vent = p.spawnModel(Assets.model('vent'), { position: vec3(v.x, v.y + T.VENT_WIND.LIFT, v.z), rotation: yawQ((i * 47) % 360), scale: vec3(v.r, v.r, v.r) }, { collider: false })
    p.playAnimation(vent, 'spin', { loop: true })
  })

  const generated = buildDecor(Layout)
  const { clouds } = generated
  const decor = applyPlacements(generated.decor, HAND_PLACED.classic) // the Creator Hub edits (npm run hub:import)
  for (const d of decor) {
    p.spawnModel(Assets.model(d.m), { position: vec3(d.x, d.y, d.z), rotation: d.q ?? yawQ(d.yaw), scale: vec3(d.sx, d.sy, d.sz) }, { collider: false })
  }
  const ring = p.spawnEmpty({ position: vec3(CENTER.x, 0, CENTER.z) })
  for (const d of clouds) {
    p.spawnModel(Assets.model(d.m), { position: vec3(d.x, d.y, d.z), rotation: yawQ(d.yaw), scale: vec3(d.sx, d.sy, d.sz), parent: ring }, { collider: false })
  }
  let a = 0
  p.addSystem((dt) => {
    a = (a + CLOUD_SPIN * dt) % 360
    p.setTransform(ring, { rotation: quatFromEulerDeg(0, a, 0) })
  })

  buildSentinel(p)
  if (World.debug.orientationMarkers) buildOrientationMarkers(p)
}

/**
 * The Sentinel: the Tempest Titan with its core where the eye hovers over the Terrace, facing the base camp (south), in
 * its baked phase-1 look (the web build has no glow recolouring yet), playing its idle loop.
 */
function buildSentinel(p: Platform): EntityId {
  const s = titanScale(0)
  const titan = p.spawnModel(
    Assets.model(TITAN.model),
    { position: vec3(CENTER.x, TIER_Y[0] + titanHover(s), CENTER.z), rotation: quatFromEulerDeg(0, 180, 0), scale: vec3(s, s, s) },
    { collider: false }
  )
  p.playAnimation(titan, 'idle', { loop: true })
  return titan
}

/**
 * Debug markers to check both platforms agree on axes and rotation (world.json → debug.orientationMarkers).
 * They sit just west of the base camp spawn pad.
 *
 *   red cube   east (+X) of the white cube
 *   blue cube  north (+Z) of it
 *   marker.glb unrotated: its yellow nose points along the model's own +Z, so at the blue cube on both builds
 *   a box rotated 30° around Y, so rotation direction can be compared
 */
export function buildOrientationMarkers(p: Platform) {
  const o = { x: World.spawn.position.x - 12, z: World.spawn.position.z - 4 }
  const cube = vec3(0.5, 0.5, 0.5)
  p.spawnPrimitive('box', { position: vec3(o.x + 0.25, 0.25, o.z + 0.25), scale: cube }, { color: '#ffffff' }, { collider: false })
  p.spawnPrimitive('box', { position: vec3(o.x + 6, 0.25, o.z + 3), scale: cube }, { color: '#e53935' }, { collider: false })
  p.spawnPrimitive('box', { position: vec3(o.x + 3, 0.25, o.z + 6), scale: cube }, { color: '#1e88e5' }, { collider: false })
  p.spawnModel(Assets.models.marker, { position: vec3(o.x + 3, 0, o.z + 3) })
  p.spawnPrimitive('box', { position: vec3(o.x + 4.5, 0.5, o.z + 3), rotation: quatFromEulerDeg(0, 30, 0), scale: vec3(0.2, 1, 2) }, { color: '#43a047' })
}
