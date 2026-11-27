// What the end screen reads from platforms/dcl/src/fight.ts. runStyle is copied verbatim (the file pulls in the
// whole fight otherwise); the buttons do nothing in the preview.
import { RANKS, rankIndex, scoreRows, scoreTotal } from '../../../shared/src/spire/score'
import { run } from '../../../platforms/dcl/src/state'
/** The preview's Rank menu: force the total into this rank (index into RANKS), or -1 for the run's own. */
export const preview = { rank: -1 }
export function runStyle(won: boolean) {
  const rows = scoreRows(run.stats, won, run.timeLeft)
  const total = preview.rank >= 0 ? RANKS[preview.rank].min + 420 : scoreTotal(rows)
  return { rows, total, rank: rankIndex(total) }
}
export const retry = () => {}
export const restart = () => {}
