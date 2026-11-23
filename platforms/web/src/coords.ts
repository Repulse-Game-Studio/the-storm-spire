import { Object3D, Quaternion, Vector3 } from 'three'
import type { Quat, Vec3 } from '@shared'

/**
 * WORLD SPACE (shared code) == Decentraland space: left-handed, +Y up,
 * +X east, +Z north, origin at the base parcel's south-west corner.
 *
 * three.js is right-handed. Using the same numbers would show the level
 * mirrored, so we mirror the Z axis on the way in and out:
 *   position  (x, y, z)    -> (x, y, -z)
 *   rotation  (x, y, z, w) -> (-x, -y, z, w)   (the same rotation seen through the mirror)
 *   scale     unchanged
 * Every conversion between shared code and three.js goes through this file.
 */
export const toThreeVec = (v: Vec3, out = new Vector3()) => out.set(v.x, v.y, -v.z)
export const fromThreeVec = (v: Vector3): Vec3 => ({ x: v.x, y: v.y, z: -v.z })

export const toThreeQuat = (q: Quat, out = new Quaternion()) => out.set(-q.x, -q.y, q.z, q.w)
export const fromThreeQuat = (q: Quaternion): Quat => ({ x: -q.x, y: -q.y, z: q.z, w: q.w })

/**
 * glTF models: Decentraland's importer converts glTF (right-handed) to its
 * left-handed space by flipping X. Combined with our Z mirror, a model must be
 * turned 180° around Y inside three.js to face the same way it does in
 * Decentraland. Check with the orientation markers (see AGENTS.md) and set to
 * 0 if models ever face the wrong way.
 */
export const GLTF_YAW_FIX_RAD = Math.PI

export function applyYawFix(model: Object3D) {
  model.rotation.y += GLTF_YAW_FIX_RAD
}

/**
 * Equirectangular sky: Decentraland puts the image centre at +Z (north).
 * three.js puts it at +X, so rotate the background to put it at three's
 * -Z (= world +Z).
 */
export const SKY_ROTATION_Y_RAD = -Math.PI / 2
