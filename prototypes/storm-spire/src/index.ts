// The Storm Spire: throwaway boss-fight prototype. Tallow's spell combat and in-run RPG progression against the
// Stormglass Sentinel on a four-tier spire. See README.md. Every tuning number is in tuning.ts, positions in layout.ts.
import { engine } from '@dcl/sdk/ecs'
import { setupAdds } from './adds'
import { setupFight } from './fight'
import { setupFx } from './fx'
import { setupLevel } from './level'
import { setupPlayer } from './player'
import { setupSentinel } from './sentinel'
import { setupSfx } from './sfx'
import { setupStorm } from './storm'
import { setupUi, uiTick } from './ui'

export function main() {
  setupSfx()
  setupFx()
  setupLevel()
  setupSentinel()
  setupStorm()
  setupAdds()
  setupPlayer()
  setupFight()
  setupUi()
  engine.addSystem(uiTick)
}
