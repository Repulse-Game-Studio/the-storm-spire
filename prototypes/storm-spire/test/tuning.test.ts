import { test } from 'node:test'
import assert from 'node:assert/strict'
import { T } from '../src/tuning.ts'

test('fight constants', () => {
  assert.equal(T.FIGHT_SECONDS, 300)
  assert.equal(T.BOSS_HP, 3400)
  assert.equal(T.PLAYER_HP, 100)
})

test('storm phases: thresholds and tiers', () => {
  assert.deepEqual(T.STORM_PHASES.map(p => p.hpFrom), [1, 0.75, 0.5, 0.25])
  assert.deepEqual(T.STORM_PHASES.map(p => p.tier), [0, 1, 2, 3])
})

test('skyfall never shares a move with bolts; attacks unlock on schedule', () => {
  for (const p of T.STORM_PHASES) for (const m of p.bag) assert.ok(!(m.includes('skyfall') && m.includes('bolts')))
  const first = (k: string) => T.STORM_PHASES.findIndex(p => p.bag.some(m => m.includes(k as never)))
  assert.equal(first('skyfall'), 2)
  assert.equal(first('sweep'), 1)
  assert.equal(first('shards'), 1)
})

test('only phase 3 orbits and trails', () => {
  assert.deepEqual(T.STORM_PHASES.map(p => p.orbit), [false, false, false, true])
  assert.deepEqual(T.STORM_PHASES.map(p => p.trailing), [false, false, false, true])
})

test('ability display names', () => {
  const names = Object.fromEntries(Object.entries(T.ABILITIES).map(([k, v]) => [k, v.name]))
  assert.deepEqual(names, { spark: 'Sunspark', nova: 'Flare Nova', ward: 'Grounding Ward', lance: 'Beacon Lance', dash: 'Gale Dash', sunflare: 'Dawnbreak', tonic: 'Storm Tonic' })
})

test('reflection, climb and telegraph constants', () => {
  assert.equal(T.REFLECT_DAMAGE, 250)
  assert.equal(T.REFLECT_XP, 30)
  assert.equal(T.CHARGE_DELAY, 8)
  assert.equal(T.WASH_DAMAGE, 15)
  assert.equal(T.TELEGRAPH_MIN, 0.8)
})

test('storm talents replace the Tallow ones; legacy phase and candle keys are gone', () => {
  const ids = Object.keys(T.TALENTS)
  assert.ok(ids.includes('thunderstep'))
  assert.ok(ids.includes('prismheart'))
  assert.ok(!ids.includes('heavyheel'))
  assert.ok(!ids.includes('leech'))
  assert.ok(!('PHASES' in T))
  assert.ok(!('CANDLES' in T))
})
