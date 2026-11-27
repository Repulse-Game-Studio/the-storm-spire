// The Storm Spire for Decentraland: the full fight runtime (direct ECS). The game's rules, numbers and level data
// are shared (shared/src/spire/: tuning.ts, layout.ts, …) and so are its models and sounds (assets/). See
// docs/GAME.md for the design and AGENTS.md for where code goes.
import { engine } from '@dcl/sdk/ecs'
import { buildOrientationMarkers, World } from '@shared'
import { dclPlatform } from './adapter'
import { setupAdds } from './adds'
import { setupCinema } from './cinema'
import { setupCompanion } from './companion'
import { setupFight } from './fight'
import { setupFx } from './fx'
import { setupVfx } from './vfx'
import { setupGuide } from './guide'
import { setupLevel } from './level'
import { setupPlayer } from './player'
import { setupPotions } from './potions'
import { setupPractice } from './practice'
import { setupPreload } from './preload'
import { setupSentinel } from './sentinel'
import { setupMusic } from './music'
import { setupSfx } from './sfx'
import { setupStorm } from './storm'
import { setupUi, uiTick } from './ui'

export function main() {
  setupPreload() // first: the client starts downloading every file before the systems below ask for them
  setupSfx()
  setupMusic()
  setupFx()
  setupVfx()
  setupLevel()
  setupGuide() // after the level: it marks its vents and runes
  setupSentinel()
  setupStorm()
  setupAdds()
  setupPotions()
  setupPlayer()
  setupPractice() // after the player: its crystals are spark targets
  setupCompanion()
  setupFight()
  setupCinema()
  setupUi()
  engine.addSystem(uiTick)
  // Axis/rotation check against the web build (AGENTS.md, Coordinates), through the shared Platform adapter.
  if (World.debug.orientationMarkers) buildOrientationMarkers(dclPlatform)
}
