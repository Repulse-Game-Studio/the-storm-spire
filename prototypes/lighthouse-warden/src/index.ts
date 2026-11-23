// The Lighthouse Warden: throwaway boss-fight prototype on Decentraland's built-in movement.
// See README.md. All tuning numbers are in tuning.ts.
import { setupFight } from './fight'
import { setupUi } from './ui'

export function main() {
  setupFight()
  setupUi()
}
