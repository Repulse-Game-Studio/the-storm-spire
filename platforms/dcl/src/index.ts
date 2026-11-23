// Empty imports so editor auto-complete picks up the SDK types.
import {} from '@dcl/sdk/math'
import {} from '@dcl/sdk/ecs'

import { startGame } from '@shared'
import { dclPlatform } from './adapter'
import { setupUi } from './ui'

// Decentraland entry point. Everything game-related lives in shared/.
export function main() {
  startGame(dclPlatform)
  setupUi()
}
