// The style score on the end screen (Devil May Cry style): every move worth something adds points, mistakes take
// some away, and the total (in the thousands) earns a rank from D to SSS. Pure data and maths, so the web build and
// the tests can use it too. Tuned against real runs (2026-11-27): a fast flawless win (2:07 left, 9 Lances, 22 dodges)
// is about 23.2k before weak spots: SS. Two weak-spot Lances (+1,000 each) make it SSS; each hit takes 10 % of the
// total, so with those two, 1 hit is SS, 2 are S and 3 are A.

/** The fight stats the score reads (a subset of the client's run.stats). */
export type ScoreStats = {
  dodges: number
  parries: number
  weakSpots: number
  lanceHits: number
  stomps: number
  shardlings: number
  damageDealt: number
  hitsTaken: number
  washBacks: number
}

export type ScoreRowId = 'dodges' | 'parries' | 'weakSpots' | 'lanceHits' | 'stomps' | 'shardlings' | 'damage' | 'time' | 'hurt' | 'washBacks'

/**
 * Points per unit, and the icon (glyph atlas id) for each row. Negative rows are penalties. `hurt` is the exception:
 * its `each` is a PERCENT, and each hit takes that much of everything else, compounding (3 hits keep 0.9³ = 73 %).
 */
export const SCORE: Record<ScoreRowId, { each: number; icon: string }> = {
  dodges: { each: 150, icon: 'dash' }, // a move that came through without hitting you
  parries: { each: 400, icon: 'ward' }, // a Storm Orb sent back into the eye
  weakSpots: { each: 1000, icon: 'keen' }, // a Beacon Lance on the core while it casts (on top of its Lance hit; the wisp's core hits don't count)
  lanceHits: { each: 500, icon: 'lance' }, // a Beacon Lance that reached the eye
  stomps: { each: 300, icon: 'thunderstep' }, // a rune stomped in an Overload
  shardlings: { each: 100, icon: 'splitspark' }, // a Shardling shattered
  damage: { each: 1, icon: 'wisp' }, // per point of damage dealt (only when the run was lost)
  time: { each: 100, icon: 'quickwick' }, // per second left on the clock (only on a win)
  hurt: { each: -10, icon: 'tallowskin' }, // % of the rest per hit taken (charged-stone ticks and wash-backs aren't hits)
  washBacks: { each: -500, icon: 'secondwind' } // per fall off the edge
}

/** The ranks, lowest first, with the total each needs. Our own storm names. */
export const RANKS: { letter: string; name: string; min: number }[] = [
  { letter: 'D', name: 'DRIZZLE', min: 0 },
  { letter: 'C', name: 'CLOUDBURST', min: 2500 },
  { letter: 'B', name: 'BARRAGE', min: 7000 },
  { letter: 'A', name: 'ASCENDANT', min: 11000 },
  { letter: 'S', name: 'STORMBORN', min: 20000 },
  { letter: 'SS', name: 'SUPERCELL', min: 22000 },
  { letter: 'SSS', name: 'SKY SHATTERER', min: 24500 }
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
    won ? row('time', Math.max(0, timeLeft)) : row('damage', s.damageDealt)
  ]
  if (s.washBacks > 0) rows.push(row('washBacks', s.washBacks))
  // The hits come last and take their share of everything above them.
  const hits = Math.max(0, Math.round(s.hitsTaken))
  const rest = Math.max(0, rows.reduce((a, r) => a + r.points, 0))
  rows.push({ id: 'hurt', count: hits, points: -Math.round(rest * hitsShare(hits)) || 0 })
  return rows
}

/** The share of the score `hits` hits take, compounding: 1 hit 10 %, 5 hits 41 %, 10 hits 65 %. */
export const hitsShare = (hits: number) => 1 - (1 + SCORE.hurt.each / 100) ** Math.max(0, hits)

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
