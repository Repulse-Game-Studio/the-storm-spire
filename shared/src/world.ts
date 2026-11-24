import worldJson from '../world.json'
import type { EnvironmentSpec, Vec3 } from './types'

/**
 * World settings, the single source of truth for both platforms.
 * The Decentraland scene.json (title, parcels, spawn) is generated from
 * shared/world.json by tools/sync-dcl.mjs, so edit world.json, not scene.json.
 */
export const PARCEL_SIZE = 16 // metres, fixed by Decentraland

export const World = {
  title: worldJson.title,
  description: worldJson.description,
  parcels: worldJson.parcels,
  base: worldJson.base,
  spawn: worldJson.spawn as { position: Vec3; cameraTarget: Vec3 },
  /** Decentraland World deployment (the NAME/ENS the deploying wallet holds). */
  /** Optional: add `worldConfiguration: { name }` to world.json before deploying to a World. */
  worldConfiguration: (worldJson as { worldConfiguration?: { name: string } }).worldConfiguration,
  environment: worldJson.environment as EnvironmentSpec,
  debug: worldJson.debug
}

export type Bounds = { min: Vec3; max: Vec3 }

/**
 * Playable area in world space. The origin (0,0,0) is the south-west corner of
 * the base parcel, as in Decentraland. Height grows with parcel count like
 * Decentraland's limit: log2(parcels + 1) × 20 m.
 */
export function worldBounds(): Bounds {
  const [bx, bz] = parse(World.base)
  let minX = Infinity
  let minZ = Infinity
  let maxX = -Infinity
  let maxZ = -Infinity
  for (const p of World.parcels) {
    const [px, pz] = parse(p)
    minX = Math.min(minX, (px - bx) * PARCEL_SIZE)
    minZ = Math.min(minZ, (pz - bz) * PARCEL_SIZE)
    maxX = Math.max(maxX, (px - bx + 1) * PARCEL_SIZE)
    maxZ = Math.max(maxZ, (pz - bz + 1) * PARCEL_SIZE)
  }
  const height = Math.log2(World.parcels.length + 1) * 20
  return { min: { x: minX, y: 0, z: minZ }, max: { x: maxX, y: height, z: maxZ } }
}

/** South-west corner (world space, y = 0) of every parcel in world.json. */
export function parcelOrigins(): Vec3[] {
  const [bx, bz] = parse(World.base)
  return World.parcels.map((p) => {
    const [px, pz] = parse(p)
    return { x: (px - bx) * PARCEL_SIZE, y: 0, z: (pz - bz) * PARCEL_SIZE }
  })
}

/** Centre of the playable area at floor height. */
export function worldCentre(): Vec3 {
  const b = worldBounds()
  return { x: (b.min.x + b.max.x) / 2, y: 0, z: (b.min.z + b.max.z) / 2 }
}

function parse(coord: string): [number, number] {
  const [x, z] = coord.split(',').map(Number)
  return [x, z]
}
