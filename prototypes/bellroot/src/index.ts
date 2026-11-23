// The Bellroot: throwaway boss-fight prototype on Decentraland's built-in movement. See README.md.
import { AvatarLocomotionSettings, engine } from '@dcl/sdk/ecs'
import { buildArena } from './arena'
import { setupFight } from './fight'
import { TUNING as T } from './tuning'
import { setupUi } from './ui'
import { setupWaves } from './waves'

export function main() {
  const arena = buildArena()
  setupWaves(arena.rootTips, arena.rootKnobs)
  setupFight(arena)
  AvatarLocomotionSettings.createOrReplace(engine.PlayerEntity, {
    glidingSpeed: T.GLIDE_SPEED,
    glidingFallingSpeed: T.GLIDE_FALL_SPEED
  })
  setupUi()
}
