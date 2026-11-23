import { startClipViewer } from './debug/clip-viewer'
import { buildLevel } from './level'
import { startEncounter } from './mechanics/encounter'
import type { Platform } from './platform'
import type { HudActions, HudModel } from './types'
import { World } from './world'

/**
 * Entry point for ALL game logic. Each platform's main file builds its
 * adapter and calls `startGame(adapter)`. Nothing else is platform-specific.
 *
 * Add mechanics under shared/src/mechanics/ and call them from here.
 */
export function startGame(p: Platform) {
  p.setEnvironment(World.environment)
  buildLevel(p)
  if (World.debug.clipViewer) startClipViewer(p, hud)
  else startEncounter(p, hud, hudActions)
}

/** HUD data. Shared game code writes it; each platform's UI reads it every frame. */
export const hud: HudModel = {
  title: World.title,
  lines: ['Position: …'],
  hint: null,
  boss: null,
  clock: null,
  player: null,
  banner: null,
  results: null
}

/** Buttons on the HUD call these. The encounter fills them in. */
export const hudActions: HudActions = {
  retry() {}
}
