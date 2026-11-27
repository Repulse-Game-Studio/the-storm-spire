import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hitsShare, RANKS, rankIndex, scoreRows, scoreTotal, type ScoreStats } from '../src/spire/score.ts'

/** The flawless playtest win of 2026-11-27 (2:07 left), weak spots now counted from the Lance only. */
const strong: ScoreStats = { dodges: 22, parries: 3, weakSpots: 2, lanceHits: 9, stomps: 4, shardlings: 3, damageDealt: 5000, hitsTaken: 0, washBacks: 0 }
const win = (s: ScoreStats, timeLeft: number) => {
  const rows = scoreRows(s, true, timeLeft)
  const total = scoreTotal(rows)
  return { rows, total, rank: RANKS[rankIndex(total)].letter }
}

test('a fast flawless win is SSS; each hit drops it: 1 hit SS, 2 hits S, 3 or more A', () => {
  assert.equal(win(strong, 127).rank, 'SSS')
  assert.equal(win({ ...strong, hitsTaken: 1 }, 127).rank, 'SS')
  assert.equal(win({ ...strong, hitsTaken: 2 }, 127).rank, 'S')
  assert.equal(win({ ...strong, hitsTaken: 3 }, 127).rank, 'A')
  assert.equal(win({ ...strong, hitsTaken: 6 }, 127).rank, 'A')
})

test('weak-spot Lances lift the rank but cannot buy back a third hit', () => {
  assert.equal(win({ ...strong, weakSpots: 0 }, 127).rank, 'SS', 'flawless without a weak spot is SS')
  assert.equal(win({ ...strong, weakSpots: 0, hitsTaken: 2 }, 127).rank, 'A')
  assert.equal(win({ ...strong, weakSpots: 4, lanceHits: 9, hitsTaken: 3 }, 127).rank, 'A')
  const one = win({ ...strong, weakSpots: 1 }, 127).total - win({ ...strong, weakSpots: 0 }, 127).total
  assert.equal(one, 1000)
})

test('each hit takes 10 % of the rest, compounding, in the last row', () => {
  const { rows, total } = win({ ...strong, hitsTaken: 3 }, 127)
  const hurt = rows[rows.length - 1]
  assert.equal(hurt.id, 'hurt')
  assert.equal(hurt.count, 3)
  const rest = rows.slice(0, -1).reduce((a, r) => a + r.points, 0)
  assert.equal(total, rest + hurt.points)
  assert.equal(total, Math.round(rest * 0.9 ** 3))
  assert.equal(win(strong, 127).rows.at(-1)?.points, 0)
})

test('a messy win still scores: 10 hits and a wash-back is a low rank, not zero', () => {
  const messy: ScoreStats = { dodges: 12, parries: 1, weakSpots: 0, lanceHits: 4, stomps: 3, shardlings: 3, damageDealt: 5000, hitsTaken: 10, washBacks: 1 }
  const { total, rank } = win(messy, 30)
  assert.ok(total > 0)
  assert.equal(rank, 'C', `${rank} ${total}`)
})

test('ranks rise in total', () => {
  for (let i = 1; i < RANKS.length; i++) assert.ok(RANKS[i].min > RANKS[i - 1].min)
})

test('the hits row takes their compounded share, which is what the screen shows: 5 hits are 41 %, not 50 %', () => {
  assert.equal(Math.round(hitsShare(1) * 100), 10)
  assert.equal(Math.round(hitsShare(5) * 100), 41)
  assert.equal(Math.round(hitsShare(10) * 100), 65)
  assert.equal(hitsShare(0), 0)
  const { rows } = win({ ...strong, hitsTaken: 5 }, 127)
  const rest = rows.slice(0, -1).reduce((a, r) => a + r.points, 0)
  assert.equal(rows.at(-1)?.points, -Math.round(rest * hitsShare(5)))
})
