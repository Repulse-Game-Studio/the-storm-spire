// The Storm Spire for Decentraland: the full fight runtime (direct ECS). The game's rules, numbers and level data
// are shared (shared/src/spire/: tuning.ts, layout.ts, …) and so are its models and sounds (assets/). See
// docs/GAME.md for the design and AGENTS.md for where code goes.
import { engine, Entity, Name } from '@dcl/sdk/ecs'
import { buildOrientationMarkers, World } from '@shared'
import { dclPlatform } from './adapter'
import { setupAdds } from './adds'
import { setupCinema } from './cinema'
import { setupCompanion } from './companion'
import { setupFight } from './fight'
import { setupFx } from './fx'
import { setupVfx } from './vfx'
import { setupGuide } from './guide'
import { setupHearth } from './hearth'
import { setupSwampWalls } from './swampwalls'
import { setupCampSolids } from './campsolids'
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

/**
 * Drop the editing copies `npm run hub:export` put in the Creator Hub scene (every entity named `hub/…`): the code
 * builds the real decoration, with the edits `npm run hub:import` read back, so a copy left in main.composite would
 * show twice in a preview or a publish.
 */
function dropHubCopies() {
  const copies: Entity[] = []
  for (const [e, n] of engine.getEntitiesWith(Name)) if (n.value.startsWith('hub/')) copies.push(e)
  for (const e of copies) engine.removeEntity(e)
}

export function main() {
  setupPreload() // first: the client starts downloading every file before the systems below ask for them
  setupSfx()
  setupMusic()
  setupFx()
  setupVfx()
  setupLevel()
  setupSwampWalls() // the swamp's edges: you walk the camp and the path, not the water
  setupCampSolids() // the camp's props (pillars, fountain, fire ring, seats, torches) are solid
  setupGuide() // after the level: it marks its vents and runes
  setupSentinel()
  setupStorm()
  setupAdds()
  setupPotions()
  setupPlayer()
  setupPractice() // after the player: its crystals are spark targets
  setupHearth() // the campfire at base camp: sit spots, flames, light (lobby only)
  setupCompanion()
  setupFight()
  setupCinema()
  setupUi()
  engine.addSystem(uiTick)
  // Axis/rotation check against the web build (AGENTS.md, Coordinates), through the shared Platform adapter.
  if (World.debug.orientationMarkers) buildOrientationMarkers(dclPlatform)
  // Last: the Creator Hub's copies (hub/...) go only after everything above has its entities. Removing them first
  // freed their ids for the level's own entities created in the same tick, and the desktop client then dropped
  // those (the path's, the stair's and the plaza's floors and the scene's outer walls went missing).
  dropHubCopies()
}
