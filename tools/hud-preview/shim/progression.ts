// What the HUD reads from platforms/dcl/src/progression.ts, with the same formulas (it pulls in the ECS otherwise).
import { wispDps } from '../../../shared/src/spire/balance'
import { AbilityId, T } from '../../../shared/src/spire/tuning'
import { run } from '../../../platforms/dcl/src/state'
const cdMul = () => Math.max(0.35, (1 - T.CD_PER_LEVEL * (run.level - 1)) * (1 - T.QUICKWICK_CD * run.talents.quickwick))
export const wispDpsNow = () => wispDps(run.level, run.talents, T, 0)
export const unlocked = (id: AbilityId) => run.level >= T.ABILITIES[id].unlock
export const cdTotal = (id: AbilityId) => T.ABILITIES[id].cd * cdMul()
/** Clicking a card in the preview only moves the highlight. */
export function pickTalent(i: number) {
  run.pickHighlight = i
}
