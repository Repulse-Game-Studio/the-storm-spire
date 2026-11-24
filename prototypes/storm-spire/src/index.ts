// The Tallow Matriarch: throwaway boss-fight prototype with spell combat and in-run RPG progression.
// See README.md. Every tuning number is in tuning.ts.
import { engine } from '@dcl/sdk/ecs'
import { setupAdds } from './adds'
import { setupArena } from './arena'
import { setupAttacks } from './attacks'
import { setupBoss } from './boss'
import { setupFight } from './fight'
import { setupFx } from './fx'
import { setupPlayer } from './player'
import { setupSfx } from './sfx'
import { setupUi, uiTick } from './ui'

export function main() {
  setupSfx()
  setupFx()
  setupArena()
  setupBoss()
  setupAttacks()
  setupAdds()
  setupPlayer()
  setupFight()
  setupUi()
  engine.addSystem(uiTick)
}
