// Seconds between wisp shots at the current level and talents (progression.ts wispGap), for the badge ring.
import { wispInterval } from '../../shared/src/spire/balance'
import { T } from '../../shared/src/spire/tuning'
import { run } from '../../platforms/dcl/src/state'
export const wispGapFor = () => wispInterval(run.level, run.talents, T)
