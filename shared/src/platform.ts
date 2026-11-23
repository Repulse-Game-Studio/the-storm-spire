import type {
  AnimationOptions,
  ClickOptions,
  EntityId,
  EnvironmentSpec,
  MaterialSpec,
  PrimitiveShape,
  ResolvedTransform,
  SpawnOptions,
  TransformSpec,
  Vec3
} from './types'

/**
 * The ONLY contract between shared game code and an engine.
 *
 * Shared code (level, mechanics, rules) calls these methods and never touches
 * Decentraland ECS or three.js directly. Each platform implements this once:
 *   - platforms/dcl/src/adapter.ts  (Decentraland SDK7)
 *   - platforms/web/src/adapter.ts  (three.js)
 *
 * When you need a new engine feature (sound, animation, tweens…), add a
 * method here, implement it in BOTH adapters, and document it in AGENTS.md.
 */
export interface Platform {
  readonly kind: 'decentraland' | 'web'

  /** Spawn a unit primitive (see PrimitiveShape for sizes). */
  spawnPrimitive(shape: PrimitiveShape, transform: TransformSpec, material: MaterialSpec, opts?: SpawnOptions): EntityId

  /** Spawn a glTF/GLB model. `path` is relative to assets/, e.g. 'models/marker.glb'. */
  spawnModel(path: string, transform: TransformSpec, opts?: SpawnOptions): EntityId

  /** Change any part of an entity's transform; omitted fields stay as they are. */
  setTransform(entity: EntityId, transform: TransformSpec): void
  getTransform(entity: EntityId): ResolvedTransform

  remove(entity: EntityId): void

  /**
   * Play a clip by name on a model from spawnModel, always from its first frame, blending out
   * whatever was playing. Models don't animate until this is called. Safe to call before the model
   * has loaded. Clip names for each model are listed in shared/src/generated/ (see assets.ts).
   */
  playAnimation(entity: EntityId, clip: string, opts?: AnimationOptions): void

  /** Stop every clip on the model. Play an idle clip instead if you need a defined pose. */
  stopAnimation(entity: EntityId): void

  /** Run `cb` when the player clicks the entity (it needs a collider). */
  onClick(entity: EntityId, opts: ClickOptions, cb: () => void): void
  offClick(entity: EntityId): void

  /** Sky, sun, ambient light and fog. */
  setEnvironment(env: EnvironmentSpec): void

  /** Call `fn(dtSeconds)` every frame. */
  addSystem(fn: (dt: number) => void): void

  /** The player's feet position in world space, or null before the player has loaded. */
  getPlayerPosition(): Vec3 | null
}

/** Defaults for AnimationOptions. Both adapters resolve options through this so they agree. */
export function resolveAnimationOptions(opts?: AnimationOptions): Required<AnimationOptions> {
  return {
    loop: opts?.loop ?? true,
    speed: opts?.speed ?? 1,
    fadeSeconds: Math.max(0, opts?.fadeSeconds ?? 0.2)
  }
}
