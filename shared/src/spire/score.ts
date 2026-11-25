// The style score on the end screen (Devil May Cry style): every move worth something adds points, mistakes take
// some away, and the total (in the thousands) earns a rank from D to SSS. Pure data and maths, so the web build and
// the tests can use it too. The point values are a first pass, to be tuned with real runs.

/** The fight stats the score reads (a subset of the client's run.stats). */
export type ScoreStats = {
  dodges: number
  parries: number
  weakSpots: number
  lanceHits: number
  stomps: number
  shardlings: number
  damageDealt: number
  damageTaken: number
  washBacks: number
}

export type ScoreRowId = 'dodges' | 'parries' | 'weakSpots' | 'lanceHits' | 'stomps' | 'shardlings' | 'damage' | 'time' | 'hurt' | 'washBacks'

/** Points per unit, and the icon (glyph atlas id) for each row. Negative rows are penalties. */
export const SCORE: Record<ScoreRowId, { each: number; icon: string }> = {
  dodges: { each: 150, icon: 'dash' }, // a move that came through without hitting you
  parries: { each: 400, icon: 'ward' }, // a Storm Orb sent back into the eye
  weakSpots: { each: 50, icon: 'keen' }, // a hit on the eye while it casts
  lanceHits: { each: 500, icon: 'lance' }, // a Beacon Lance that reached the eye
  stomps: { each: 300, icon: 'thunderstep' }, // a rune stomped in an Overload
  shardlings: { each: 100, icon: 'splitspark' }, // a Shardling shattered
  damage: { each: 1, icon: 'wisp' }, // per point of damage dealt (only when the run was lost)
  time: { each: 100, icon: 'quickwick' }, // per second left on the clock (only on a win)
  hurt: { each: -10, icon: 'tallowskin' }, // per HP lost
  washBacks: { each: -500, icon: 'secondwind' } // per fall off the edge
}

/** The ranks, lowest first, with the total each needs. Our own storm names. */
export const RANKS: { letter: string; name: string; min: number }[] = [
  { letter: 'D', name: 'DRIZZLE', min: 0 },
  { letter: 'C', name: 'CLOUDBURST', min: 6000 },
  { letter: 'B', name: 'BARRAGE', min: 10000 },
  { letter: 'A', name: 'ASCENDANT', min: 15000 },
  { letter: 'S', name: 'STORMBORN', min: 20000 },
  { letter: 'SS', name: 'SUPERCELL', min: 26000 },
  { letter: 'SSS', name: 'SKY SHATTERER', min: 33000 }
]

export type ScoreRow = { id: ScoreRowId; count: number; points: number }

/** The rows of a finished run, in display order. Rows that are always zero for this outcome are left out. */
export function scoreRows(s: ScoreStats, won: boolean, timeLeft: number): ScoreRow[] {
  const row = (id: ScoreRowId, count: number): ScoreRow => ({ id, count: Math.round(count), points: Math.round(count) * SCORE[id].each })
  const rows = [
    row('dodges', s.dodges),
    row('parries', s.parries),
    row('weakSpots', s.weakSpots),
    row('lanceHits', s.lanceHits),
    row('stomps', s.stomps),
    row('shardlings', s.shardlings),
    won ? row('time', Math.max(0, timeLeft)) : row('damage', s.damageDealt),
    row('hurt', s.damageTaken)
  ]
  if (s.washBacks > 0) rows.push(row('washBacks', s.washBacks))
  return rows
}

/** The run's total: never below zero. */
export const scoreTotal = (rows: ScoreRow[]) => Math.max(0, rows.reduce((a, r) => a + r.points, 0))

/** The index in RANKS of the rank a total earns. */
export function rankIndex(total: number): number {
  let i = 0
  RANKS.forEach((r, k) => {
    if (total >= r.min) i = k
  })
  return i
}
