import { Assets } from './assets'
import { quatFromEulerDeg, vec3 } from './math'
import type { Platform } from './platform'
import { PARCEL_SIZE, parcelOrigins, World } from './world'

/**
 * Static level geometry. Built from shared assets so it looks the same on
 * both platforms. In Decentraland this floor sits on top of the client's own
 * terrain; on web it is the only ground there is.
 *
 * Placeholder: the real arena (T1.7) is built separately.
 */
export function buildLevel(p: Platform) {
  // Floor: one thin box per parcel (the texture covers exactly one parcel,
  // and primitives can't tile UVs). Top surface is at y = 0.
  for (const o of parcelOrigins()) {
    p.spawnPrimitive(
      'box',
      {
        position: vec3(o.x + PARCEL_SIZE / 2, -0.05, o.z + PARCEL_SIZE / 2),
        scale: vec3(PARCEL_SIZE, 0.1, PARCEL_SIZE)
      },
      { texture: Assets.textures.floor, roughness: 0.9, metallic: 0 }
    )
  }

  if (World.debug.orientationMarkers) buildOrientationMarkers(p)
}

/**
 * Debug markers to check both platforms agree on axes and rotation.
 * Turn off with world.json → debug.orientationMarkers = false.
 *
 *   red cube   at +X (east)
 *   blue cube  at +Z (north)
 *   white cube at the origin (south-west corner)
 *   marker.glb at the centre, unrotated: its yellow nose points along the
 *              model's own +Z, so it should point at the blue cube on both.
 *   a box rotated 30° around Y, so rotation direction can be compared.
 */
function buildOrientationMarkers(p: Platform) {
  const cube = vec3(0.5, 0.5, 0.5)
  p.spawnPrimitive('box', { position: vec3(0.25, 0.25, 0.25), scale: cube }, { color: '#ffffff' }, { collider: false })
  p.spawnPrimitive('box', { position: vec3(14, 0.25, 8), scale: cube }, { color: '#e53935' }, { collider: false })
  p.spawnPrimitive('box', { position: vec3(8, 0.25, 14), scale: cube }, { color: '#1e88e5' }, { collider: false })

  p.spawnModel(Assets.models.marker, { position: vec3(8, 0, 8) })

  p.spawnPrimitive(
    'box',
    { position: vec3(11, 0.5, 8), rotation: quatFromEulerDeg(0, 30, 0), scale: vec3(0.2, 1, 2) },
    { color: '#43a047' }
  )
}
