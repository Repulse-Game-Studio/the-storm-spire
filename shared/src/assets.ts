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
   * RECIPES in tools/models.recipes.mjs, and src/spire/decor.ts names the ones it places). The boss is
   * `tempest_titan` (src/spire/look.ts TITAN.model), copied unchanged from docs/concepts/boss/tempest-titan/model/.
   */
  model: (name: string) => `models/${name}.glb`,
  /**
   * A sound effect by name (assets/sfx/<name>.mp3, built by tools/make-audio.mjs from tools/audio.recipes.mjs; the
   * names and clip lengths are SFX_SECONDS in src/spire/audioclips.ts).
   */
  sfx: (name: string) => `sfx/${name}.mp3`,
  /** A music loop by name (assets/music/<name>.ogg, tools/make-audio.mjs; names in MUSIC_SECONDS). */
  music: (name: string) => `music/${name}.ogg`,
  /**
   * An effect texture by set and name (assets/textures/fx/<set>/<name>.png, built by tools/make-fx.mjs; the names and
   * sets are FX_TEXTURES and FX_SETS in src/spire/fx.ts).
   */
  fx: (set: string, name: string) => `textures/fx/${set}/${name}.png`,
  /** A Creator Hub ground texture (assets/textures/fantasy/<key>.jpg, tools/fetch-fantasy.mjs; keys in src/spire/fantasy.ts). */
  floor: (key: string) => `textures/fantasy/${key}.jpg`,
  /** A HUD image by name (assets/ui, drawn by tools/make-hud.mjs). */
  ui: (name: string) => `ui/${name}.png`,
  fonts: {
    /** Archivo Black Italic (SIL OFL): names, numbers, slabs. */
    archivo: 'fonts/Archivo-BlackItalic.ttf',
    /** Anton (SIL OFL): the lobby title, the level-up heading, the tape. */
    anton: 'fonts/Anton-Regular.ttf'
  },
  textures: {
    floor: 'textures/floor.png',
    /** The swamp water's colour and ripple normal map (tools/make-water.mjs; both tile seamlessly). */
    waterMud: 'textures/water/mud.png',
    waterRipples: 'textures/water/ripples.png'
  },
  sky: {
    default: 'sky/sky.png'
  },
  /**
   * The cinematics (assets/videos, the team's own; 1280x720 H.264 + AAC, 5 s each). The intro plays when you first
   * step through the Terrace gate, the outro when the Titan falls (platforms/dcl/src/cinema.ts).
   */
  videos: {
    intro: 'videos/TempestTitan_intro.mp4',
    outro: 'videos/TempestTitan_outro.mp4'
  }
} as const
