import { startClipViewer } from './debug/clip-viewer'
import { buildLevel } from './level'
import type { Platform } from './platform'
import type { HudModel } from './types'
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

  // Example per-frame logic: keep the HUD's player position up to date.
  p.addSystem(() => {
    const pos = p.getPlayerPosition()
    hud.lines[0] = pos ? `Position: ${pos.x.toFixed(1)}, ${pos.y.toFixed(1)}, ${pos.z.toFixed(1)}` : 'Position: …'
  })
}

/** HUD data. Shared game code writes it; each platform's UI reads it every frame. */
export const hud: HudModel = {
  title: World.title,
  lines: ['Position: …']
}
