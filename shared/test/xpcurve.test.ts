// The per-run XP curve (balance.rollXpCurve): every step of XP_TO_NEXT jittered by up to ±XP_JITTER, so runs don't
// level up on the same second.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { T } from '../src/spire/tuning.ts'
import { PRACTICE_CRYSTALS } from '../src/spire/layout.ts'
import { rollXpCurve } from '../src/spire/balance.ts'

/** A small seeded LCG returning [0, 1). */
function lcg(seed: number) {
  let s = seed
  return () => {
    s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff
    return s / 0x80000000
  }
}

const lo = (n: number) => Math.round(n * (1 - T.XP_JITTER))
const hi = (n: number) => Math.round(n * (1 + T.XP_JITTER))

test('every step stays within ±XP_JITTER of XP_TO_NEXT', () => {
  const rnd = lcg(7)
  for (let i = 0; i < 2000; i++) {
    const c = rollXpCurve(T.XP_TO_NEXT, T.XP_JITTER, rnd)
    assert.equal(c.length, T.XP_TO_NEXT.length)
    c.forEach((n, k) => {
      assert.ok(Number.isInteger(n))
      assert.ok(n >= lo(T.XP_TO_NEXT[k]) && n <= hi(T.XP_TO_NEXT[k]), `step ${k}: ${n}`)
    })
  }
})

test('the extremes of rnd give the ends of the range', () => {
  assert.deepEqual(rollXpCurve(T.XP_TO_NEXT, T.XP_JITTER, () => 0), T.XP_TO_NEXT.map(lo))
  assert.deepEqual(rollXpCurve(T.XP_TO_NEXT, T.XP_JITTER, () => 0.5), T.XP_TO_NEXT)
  assert.deepEqual(rollXpCurve(T.XP_TO_NEXT, T.XP_JITTER, () => 1 - 1e-9), T.XP_TO_NEXT.map(hi))
})

test('runs actually differ, and the average stays XP_TO_NEXT', () => {
  const rnd = lcg(42)
  const N = 4000
  const sum = T.XP_TO_NEXT.map(() => 0)
  const firsts = new Set<number>()
  for (let i = 0; i < N; i++) {
    const c = rollXpCurve(T.XP_TO_NEXT, T.XP_JITTER, rnd)
    c.forEach((n, k) => (sum[k] += n))
    firsts.add(c[0])
  }
  assert.ok(firsts.size >= 10, `only ${firsts.size} different level-2 targets`)
  sum.forEach((s, k) => {
    const mean = s / N
    assert.ok(Math.abs(mean - T.XP_TO_NEXT[k]) / T.XP_TO_NEXT[k] < 0.01, `step ${k}: mean ${mean}`)
  })
})

test('the practice crystals never level you up before the gate, even on the lowest roll', () => {
  const walkIn = PRACTICE_CRYSTALS.length * T.PRACTICE_XP
  assert.ok(walkIn < lo(T.XP_TO_NEXT[0]), `${walkIn} XP from the crystals vs a level-2 target as low as ${lo(T.XP_TO_NEXT[0])}`)
})
