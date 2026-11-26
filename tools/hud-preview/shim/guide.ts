// The urgent objective (platforms/dcl/src/guide.ts) runs the real onboarding rule on state the scenario sets.
import { objective, ObjectiveState } from '../../../shared/src/spire/onboarding'
import { run } from '../../../platforms/dcl/src/state'
export const objectiveState = { onCharged: false, belowFightTier: false, fightTierName: 'Crown', crackleLeft: 0 }
export const currentObjective = () => objective({ ...objectiveState, flow: run.flow, overload: run.overload > 0 } as ObjectiveState)
