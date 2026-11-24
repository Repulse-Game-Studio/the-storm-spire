import { buildLevel } from './level'
import type { Platform } from './platform'
import type { HudModel } from './types'
import { World } from './world'

/**
 * Entry point for game logic written against Platform. The web build calls it today and gets the Storm Spire's
 * arena (level.ts). The Decentraland build runs the full fight from platforms/dcl/src/ (direct ECS) instead; as
 * the three.js port goes on, mechanics move here (shared/src/mechanics/, against Platform only) so both builds
 * run them. Pure rules and data they need are already shared in shared/src/spire/.
 */
export function startGame(p: Platform) {
  p.setEnvironment(World.environment)
  buildLevel(p)

  // Example per-frame logic: keep the HUD's player position up to date.
  p.addSystem(() => {
    const pos = p.getPlayerPosition()
    hud.lines[0] = pos ? `Position: ${pos.x.toFixed(1)}, ${pos.y.toFixed(1)}, ${pos.z.toFixed(1)}` : 'Position: …'
  })
}

/** HUD data. Shared game code writes it; each platform's UI reads it every frame. */
export const hud: HudModel = {
  title: World.title,
  lines: ['Position: …'],
  hint: 'Web build: the arena only so far. The fight runs in Decentraland (npm run dcl).'
}
