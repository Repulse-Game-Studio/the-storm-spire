/**
 * Every asset the game uses, as a path relative to the repo's assets/ folder.
 * Reference assets through this object, never as string literals elsewhere,
 * so it's easy to see what ships and so renames happen in one place.
 *
 * Platforms add their own prefix:
 *   Decentraland: 'assets/shared/' + path  (tools/sync-dcl.mjs copies assets/ there)
 *   Web:          '/' + path               (Vite serves assets/ as its public dir)
 */
export const Assets = {
  models: {
    marker: 'models/marker.glb'
  },
  /**
   * A Storm Spire model by name (built into assets/models by tools/make-models.mjs; the names are the keys of
   * RECIPES in tools/models.recipes.mjs, and src/spire/decor.ts names the ones it places).
   */
  model: (name: string) => `models/${name}.glb`,
  /** A sound effect by name (assets/sfx, synthesised by tools/make-sfx.mjs). */
  sfx: (name: string) => `sfx/${name}.wav`,
  textures: {
    floor: 'textures/floor.png'
  },
  sky: {
    default: 'sky/sky.png'
  }
} as const
