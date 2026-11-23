// The Stormglass Sentinel: throwaway boss-fight prototype on Decentraland's built-in movement.
// See README.md. Every tuning number is in tuning.ts.
import { AvatarLocomotionSettings, engine } from '@dcl/sdk/ecs'
import { setupStatic, setupVents } from './arena'
import { setupFight } from './fight'
import { T } from './tuning'
import { setupUi } from './ui'

export function main() {
  AvatarLocomotionSettings.createOrReplace(engine.PlayerEntity, T.GLIDE)
  setupStatic()
  setupVents()
  setupFight()
  setupUi()
}
