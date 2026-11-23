// The Gravewell Colossus: throwaway boss-fight prototype on Decentraland's built-in movement.
// See README.md. All tuning numbers are in config.ts.
import { buildArena } from './arena'
import { buildColossus } from './colossus'
import { setupFight } from './fight'
import { setupUi } from './ui'

export function main() {
  buildArena()
  buildColossus()
  setupFight()
  setupUi()
}
