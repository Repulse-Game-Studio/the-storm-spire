import { test } from 'node:test'
import assert from 'node:assert/strict'
import { T } from '../src/spire/tuning.ts'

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

test('only phase 4 trails; the eye never orbits, repositions or dives', () => {
  assert.deepEqual(T.STORM_PHASES.map(p => p.trailing), [false, false, false, true])
  for (const p of T.STORM_PHASES) assert.ok(!('orbit' in p))
  for (const k of ['EYE_BEARING_R', 'EYE_REPOSITION_CHANCE', 'EYE_REPOSITION_SECONDS', 'EYE_ORBIT_R', 'EYE_ORBIT_SECONDS', 'EYE_DIVE_SECONDS', 'CLAP_DIVE_ABOVE'])
    assert.ok(!(k in T), k)
})

test('wisp tuning', () => {
  assert.ok(T.COMPANION_OFFSET.right > 0 && T.COMPANION_OFFSET.up > 0 && T.COMPANION_OFFSET.back >= 0)
  assert.ok(T.COMPANION_FOLLOW > 0 && T.COMPANION_BOB.amp >= 0 && T.COMPANION_BOB.hz > 0)
  assert.ok(T.COMPANION_ADD_RANGE > 0 && T.COMPANION_ADD_RANGE < T.SPARK_RANGE)
  assert.ok(T.COMPANION_SNAP > 2)
})

test('ability display names', () => {
  const names = Object.fromEntries(Object.entries(T.ABILITIES).map(([k, v]) => [k, v.name]))
  assert.deepEqual(names, { ward: 'Grounding Ward', lance: 'Beacon Lance', dash: 'Gale Dash', sunflare: 'Dawnbreak', tonic: 'Storm Tonic' })
  assert.deepEqual([...T.ABILITY_ORDER].sort(), Object.keys(T.ABILITIES).sort())
})

test('no mirrors or reflections; climb and telegraph constants', () => {
  for (const k of ['REFLECT_DAMAGE', 'REFLECT_XP', 'REFLECT_STAGGER', 'MIRROR_GRACE']) assert.ok(!(k in T), k)
  assert.ok(T.DODGE_XP > 0)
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
  assert.ok(!ids.includes('kindled')) // folded into Wisp Edge (change set 3)
  assert.ok(!ids.includes('wildfire')) // Flare Nova is gone
  assert.ok(!('PHASES' in T))
  assert.ok(!('CANDLES' in T))
})

test('tier vents are boosted for the 14 m lifts; the base-camp vent keeps the old strength', () => {
  assert.equal(T.VENT_IMPULSE, 18)
  assert.equal(T.VENT_FORCE, 45)
  assert.equal(T.APPROACH_VENT_IMPULSE, 12)
  assert.equal(T.APPROACH_VENT_FORCE, 30)
})

test('the player can\'t shoot and Flare Nova is gone (change set 3)', () => {
  assert.ok(!('spark' in T.ABILITIES) && !('nova' in T.ABILITIES))
  for (const k of ['SPARK_DAMAGE', 'NOVA_DAMAGE', 'NOVA_RADIUS', 'NOVA_PUSH', 'WILDFIRE_RADIUS', 'WILDFIRE_DMG', 'KINDLED_DMG', 'SHARD_YAW_ONLY_RANGE', 'SHARD_PRIORITY_DEG'])
    assert.ok(!(k in T), k)
})

test('wisp talents: the seven, with the briefed caps', () => {
  const wisp = Object.entries(T.TALENTS).filter(([, d]) => d.wisp).map(([id, d]) => [id, d.max])
  assert.deepEqual(Object.fromEntries(wisp), { wisphaste: 3, wispedge: 3, splitspark: 2, keen: 3, piercing: 1, twinwisp: 1, siphon: 2 })
  assert.equal(T.WISP_DAMAGE, 4)
  assert.equal(T.WISP_INTERVAL, 1)
})

test('lightning is a common attack: in every phase\'s bag, a third or more of phase 1', () => {
  for (const p of T.STORM_PHASES) assert.ok(p.bag.filter((m) => m.includes('bolts')).length >= 2, p.name)
  const p1 = T.STORM_PHASES[0].bag
  assert.ok(p1.filter((m) => m.includes('bolts')).length * 3 >= p1.length)
})

test('first-minute pacing: a 5 s breather, phase 1 opens with bolts then orb (both in its bag)', () => {
  assert.equal(T.FIRST_ATTACK_DELAY, 5)
  assert.deepEqual(T.OPENING_MOVES, [['bolts'], ['orb']])
  const p1 = T.STORM_PHASES[0].bag.map((m) => m.join('+'))
  for (const m of T.OPENING_MOVES) assert.ok(p1.includes(m.join('+')))
})

test('cast bar: every attack casts at least 0.5 s longer than its own telegraph; gaps are slower than before', () => {
  const kinds = ['bolts', 'orb', 'clap', 'sweep', 'shards', 'skyfall'] as const
  const tele = { bolts: T.CHARGE_START, orb: T.ORB_WINDUP, clap: T.CLAP_WARN, sweep: T.SWEEP_WARN, shards: 0, skyfall: T.SKYFALL_WARN }
  // At least 0.5 s of cast before even the slowest telegraph starts (time to read the bar and move). Both scale
  // with the phase's chargeMul, so this holds in every phase.
  for (const k of kinds) assert.ok(T.CAST_SECONDS[k] - tele[k] >= 0.5, k)
  assert.deepEqual(T.STORM_PHASES.map((p) => p.gap), [3.6, 3.2, 2.8, 2.4])
  assert.ok(T.CAST_LIVE_MIN > 0)
})
