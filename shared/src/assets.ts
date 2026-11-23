/**
 * Every asset the game uses, as a path relative to the repo's assets/ folder.
 * Reference assets through this object, never as string literals elsewhere,
 * so it's easy to see what ships and so renames happen in one place.
 *
 * Platforms add their own prefix:
 *   Decentraland: 'assets/shared/' + path  (tools/sync-dcl.mjs copies assets/ there)
 *   Web:          '/' + path               (Vite serves assets/ as its public dir)
 */
import { PlayerEmotes } from './generated/emotes'

export const Assets = {
  models: {
    marker: 'models/marker.glb',
    /** Built by tools/build-harbinger.mjs. Clip names: HarbingerClips in shared/src/generated/harbinger.ts. */
    harbinger: 'models/harbinger.glb'
  },
  /** Player scene emotes (built by tools/build-emotes.mjs): Assets.emotes.attack1.path, .duration, .loop… */
  emotes: PlayerEmotes,
  textures: {
    floor: 'textures/floor.png'
  },
  sky: {
    default: 'sky/sky.png'
  }
} as const
