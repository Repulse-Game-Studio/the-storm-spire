import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CENTER, SPREAD, tierInnerR, tierOuterR } from '../src/spire/layout.ts'
import * as S from '../src/spire/stormrules.ts'

const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps

test('tierOuterR: arc rOut or farthest box corner', () => {
  assert.equal(tierOuterR(0), 24 * SPREAD)
  assert.equal(tierOuterR(1), 17 * SPREAD)
  assert.ok(near(tierOuterR(2), Math.hypot(12, 3.5) * SPREAD, 1e-9)) // rampart box at r9, 6 m radial, 7 m tangent (all x SPREAD)
  assert.equal(tierOuterR(3), 7 * SPREAD)
  assert.equal(tierOuterR(9), 0)
})

test('tierInnerR: arc rIn or nearest box face (the sweep starts here)', () => {
  assert.equal(tierInnerR(0), 13 * SPREAD)
  assert.equal(tierInnerR(1), 9 * SPREAD) // the arcs (the bridges sit further out, r 18.5-20.5)
  assert.ok(near(tierInnerR(2), 6 * SPREAD, 1e-9)) // rampart boxes: r9 centre, 6 m radial depth (x SPREAD)
  assert.equal(tierInnerR(3), 3.5 * SPREAD)
  assert.equal(tierInnerR(9), Infinity)
})

test('tele: chargeMul scales, never below the minimum', () => {
  assert.equal(S.tele(2, 0.85, 0.8), 1.7)
  assert.equal(S.tele(0.5, 1, 0.8), 0.8)
  assert.equal(S.tele(1, 0.5, 0.8), 0.8)
})

test('boltCharge: lerps start → end over the fight, floored', () => {
  assert.equal(S.boltCharge(0, 2.6, 1.1, 1, 0.9, 0.8), 2.6)
  assert.ok(near(S.boltCharge(1, 2.6, 1.1, 1, 0.9, 0.8), 1.1))
  assert.equal(S.boltCharge(1, 2.6, 1.1, 0.5, 0.9, 0.8), 0.9) // 0.55 → floored to CHARGE_MIN
  assert.equal(S.boltCharge(2, 2.6, 1.1, 1, 0.9, 0.8), S.boltCharge(1, 2.6, 1.1, 1, 0.9, 0.8)) // progress clamped
  assert.equal(S.boltCharge(1, 2.6, 0.5, 1, 0.2, 0.8), 0.8) // TELEGRAPH_MIN wins over a lower CHARGE_MIN
})

test('forkPoints: perpendicular to velocity, one side or both', () => {
  const vel = { x: 4, y: 0, z: 0 }
  const one = S.forkPoints(10, 10, vel, 1, 5, () => 0.9) // rnd >= 0.5 → side -1
  assert.equal(one.length, 1)
  assert.ok(near(one[0].x, 10) && near(Math.abs(one[0].z - 10), 5))
  const two = S.forkPoints(10, 10, vel, 2, 5, () => 0.1)
  assert.equal(two.length, 2)
  assert.ok(near(two[0].z, 15) && near(two[1].z, 5))
  assert.equal(S.forkPoints(10, 10, vel, 0, 5, Math.random).length, 0)
  // Standing still: a random axis, still FORK_SPREAD away.
  const still = S.forkPoints(10, 10, { x: 0, y: 0, z: 0 }, 2, 5, () => 0.25)
  for (const p of still) assert.ok(near(Math.hypot(p.x - 10, p.z - 10), 5))
})

test('orbBlast: a direct hit or a near burst is full, a landing within the blast radius splashes', () => {
  const chest = { x: 0, y: 1.3, z: 0 }, feet = { x: 0, y: 0, z: 0 }
  const b = (x: number, y: number, direct = false) => S.orbBlast({ x, y, z: 0 }, chest, feet, direct, 1.6, 3.2, 1.5)
  assert.equal(b(9, 0, true), 'full')
  assert.equal(b(1, 0.5), 'full')
  assert.equal(b(2.5, 0.1), 'splash')
  assert.equal(b(3.5, 0.1), 'none')
  assert.equal(b(2.5, 3), 'none', 'not through the pad above you')
})

test('clapRing: out to its widest, a rest, then back to where it started', () => {
  const ring = (t: number) => S.clapRing(t, 0.3, 16.3, 8, 0.5, 8)
  assert.deepEqual(ring(0), { r: 0.3, leg: 'out' })
  assert.deepEqual(ring(1), { r: 8.3, leg: 'out' })
  assert.deepEqual(ring(2.2), { r: 16.3, leg: 'hold' })
  assert.deepEqual(ring(3.5), { r: 8.3, leg: 'back' })
  assert.deepEqual(ring(4.6), { r: 0.3, leg: 'done' })
  // Every ring crosses a point twice: once out, once back.
  let prev = ring(0).r, crossings = 0
  for (let t = 0.05; t < 5; t += 0.05) {
    const r = ring(t).r
    if ((prev - 10) * (r - 10) < 0) crossings++
    prev = r
  }
  assert.equal(crossings, 2)
})

test('clapCentre: 3 m from the player towards the arena centre', () => {
  const c = S.clapCentre({ x: CENTER.x + 15, z: CENTER.z }, CENTER, 3)
  assert.ok(near(c.x, CENTER.x + 12) && near(c.z, CENTER.z))
  const d = S.clapCentre({ x: CENTER.x, z: CENTER.z - 10 }, CENTER, 3)
  assert.ok(near(d.x, CENTER.x) && near(d.z, CENTER.z - 7))
  const inside = S.clapCentre({ x: CENTER.x + 1, z: CENTER.z }, CENTER, 3)
  assert.deepEqual(inside, { x: CENTER.x, z: CENTER.z })
})

test('wrapDeg into (-180, 180]', () => {
  assert.equal(S.wrapDeg(190), -170)
  assert.equal(S.wrapDeg(-180), 180)
  assert.equal(S.wrapDeg(720 + 30), 30)
})

test('beamCrossed: the beam passed the player angle this frame, either direction, across 0/360', () => {
  assert.ok(S.beamCrossed(10, 20, 15, 1))
  assert.ok(!S.beamCrossed(10, 20, 25, 1))
  assert.ok(!S.beamCrossed(10, 20, 5, 1))
  assert.ok(S.beamCrossed(20, 10, 15, -1)) // clockwise
  assert.ok(!S.beamCrossed(20, 10, 15, 1)) // wrong way for the travel direction
  assert.ok(S.beamCrossed(355, 365, 2, 1)) // wraps
  assert.ok(S.beamCrossed(-5, 3, 358, 1))
  assert.ok(!S.beamCrossed(10, 20, 195, 1)) // the opposite side
})

test('reverseFactor: brakes to 0 before a reversal, ramps back after', () => {
  assert.equal(S.reverseFactor(5, 10, 0.9, 0.6), 1)
  assert.ok(near(S.reverseFactor(0.45, 10, 0.9, 0.6), 0.5))
  assert.equal(S.reverseFactor(0, 10, 0.9, 0.6), 0)
  assert.ok(near(S.reverseFactor(5, 0.3, 0.9, 0.6), 0.5))
  assert.equal(S.reverseFactor(5, 0, 0.9, 0.6), 0)
})

test('gustBearing: 8 compass points, named for where the wind comes FROM', () => {
  const e = S.gustBearing(0) // pushes east → comes from the west
  assert.ok(near(e.x, 1) && near(e.z, 0))
  assert.equal(e.from, 'W')
  const n = S.gustBearing(2) // pushes north (+Z) → from the south
  assert.ok(near(n.x, 0) && near(n.z, 1))
  assert.equal(n.from, 'S')
  assert.equal(S.gustBearing(5).from, 'NE') // pushes south-west
  assert.equal(S.gustBearing(8).from, 'W') // wraps
})

test('openingBag: the opening first, in order, then the rest of the bag (one copy of each removed)', () => {
  const bag = [['bolts'], ['orb'], ['clap'], ['bolts'], ['orb']]
  const rnd = (() => { let x = 7; return () => ((x = (x * 1664525 + 1013904223) % 4294967296) / 4294967296) })()
  for (let i = 0; i < 20; i++) {
    const b = S.openingBag(bag, [['bolts'], ['orb']], rnd)
    assert.equal(b.length, bag.length)
    assert.deepEqual(b.slice(0, 2), [['bolts'], ['orb']])
    assert.deepEqual(b.slice(2).map((m) => m.join()).sort(), ['bolts', 'clap', 'orb'])
  }
  assert.deepEqual(S.openingBag([['clap']], [['bolts']], Math.random), [['bolts'], ['clap']]) // opening not in the bag
})

test('castPlan: every attack fires as the bar fills, and no telegraph is cut short', () => {
  // One attack: the cast is base × mul; the attack starts its telegraph so it ends with the bar.
  let p = S.castPlan([3.4], [2.6], 1, 0.8)
  assert.equal(p.len, 3.4)
  assert.ok(Math.abs(p.startAt[0] - 0.8) < 1e-9)
  // A telegraph longer than the cast stretches the cast instead.
  p = S.castPlan([2], [3], 1, 0.8)
  assert.equal(p.len, 3)
  assert.equal(p.startAt[0], 0)
  // A combo casts as long as the longer one; both fire together.
  p = S.castPlan([2.8, 2.8], [0.9, 1.5], 0.9, 0.8)
  assert.ok(Math.abs(p.len - 2.52) < 1e-9)
  p.startAt.forEach((s, i) => assert.ok(Math.abs(s + [0.9, 1.5][i] - p.len) < 1e-9))
  // No telegraph (Shardlings): it fires at the end of the bar.
  p = S.castPlan([2.4], [0], 1, 0.8)
  assert.equal(p.startAt[0], 2.4)
})
