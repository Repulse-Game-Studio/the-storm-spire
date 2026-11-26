import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CENTER, PADS } from '../src/spire/layout.ts'
import type { Pad, Blocker } from '../src/spire/layout.ts'
import * as R from '../src/spire/rules.ts'

const pol = (r: number, deg: number) => ({ x: CENTER.x + r * Math.cos((deg * Math.PI) / 180), z: CENTER.z + r * Math.sin((deg * Math.PI) / 180) })

test('rules CENTER matches layout CENTER', () => {
  assert.deepEqual(R.RULES_CENTER, CENTER)
})

test('padContains: arc, wrap and margin', () => {
  const arc: Pad = { tier: 0, kind: 'arc', y: 4, rIn: 10, rOut: 20, a0: 340, a1: 380 }
  const e = pol(15, 0), n = pol(15, 355), s = pol(15, 30), out = pol(15, 90), far = pol(25, 0)
  assert.ok(R.padContains(arc, e.x, e.z))
  assert.ok(R.padContains(arc, n.x, n.z))
  assert.ok(!R.padContains(arc, s.x, s.z))
  assert.ok(!R.padContains(arc, out.x, out.z))
  assert.ok(!R.padContains(arc, far.x, far.z))
  const edge = pol(21, 0)
  assert.ok(!R.padContains(arc, edge.x, edge.z))
  assert.ok(R.padContains(arc, edge.x, edge.z, 1.5))
  const full: Pad = { tier: 3, kind: 'arc', y: 28, rIn: 3, rOut: 7, a0: 0, a1: 360 }
  const q = pol(5, 200)
  assert.ok(R.padContains(full, q.x, q.z))
})

test('padContains: box yaw convention (local +X -> (cos,sin) in x,z)', () => {
  const b: Pad = { tier: 0, kind: 'box', y: 4, x: 10, z: 10, w: 6, d: 2, yawDeg: 90 }
  assert.ok(R.padContains(b, 10, 12.5)) // long side now runs along z
  assert.ok(!R.padContains(b, 12.5, 10))
  assert.ok(R.padContains(b, 10.8, 10))
  assert.ok(R.padContains(b, 12.5, 10, 2))
})

test('surfaceAt', () => {
  const p = pol(21, 45)
  assert.equal(R.surfaceAt(PADS, p.x, p.z, 5), 4)
  assert.equal(R.surfaceAt(PADS, p.x, p.z, 17), 16)
  assert.equal(R.surfaceAt(PADS, p.x, p.z, 13), 4) // 12 m apart: 13 is still above the Terrace
  assert.equal(R.surfaceAt(PADS, 0.5, 0.5, 50), -30)
})

test('padUnder', () => {
  const p = pol(21, 45)
  assert.equal(R.padUnder(PADS, { x: p.x, y: 16, z: p.z }, 0.3)?.tier, 1)
  assert.equal(R.padUnder(PADS, { x: p.x, y: 12, z: p.z }, 0.3)?.tier, 0)
  assert.equal(R.padUnder(PADS, { x: 0.5, y: 8, z: 0.5 }, 0.3), null)
})

test('solidAt', () => {
  const p = pol(21, 45)
  assert.ok(R.solidAt(PADS, { x: p.x, y: 15.7, z: p.z }, 1))
  assert.ok(!R.solidAt(PADS, { x: p.x, y: 14.5, z: p.z }, 1))
  assert.ok(!R.solidAt(PADS, { x: p.x, y: 16.2, z: p.z }, 1))
})

test('segmentBlocked: cylinder blocker', () => {
  const pillar: Blocker = { kind: 'cyl', x: 32, z: 32, r: 3, y0: 0, y1: 34 }
  assert.ok(R.segmentBlocked({ x: 32, y: 24, z: 44 }, { x: 32, y: 5, z: 20 }, [pillar]))
  assert.ok(!R.segmentBlocked({ x: 32, y: 24, z: 44 }, { x: 44, y: 5, z: 44 }, [pillar]))
  assert.ok(!R.segmentBlocked({ x: 32, y: 40, z: 44 }, { x: 32, y: 36, z: 20 }, [pillar])) // above the top
  // exact: grazing sideways pass is blocked even with no sample inside
  assert.ok(R.segmentBlocked({ x: 20, y: 10, z: 32 }, { x: 44, y: 10, z: 32 }, [pillar]))
})

test('segmentBlocked: box roof', () => {
  const roof: Blocker = { kind: 'box', x: 30, z: 30, w: 4, d: 4, yawDeg: 0, y0: 7, y1: 7.5 }
  assert.ok(R.segmentBlocked({ x: 30, y: 40, z: 30 }, { x: 30, y: 4.2, z: 30 }, [roof]))
  assert.ok(!R.segmentBlocked({ x: 34, y: 40, z: 30 }, { x: 34, y: 4.2, z: 30 }, [roof]))
  assert.ok(!R.segmentBlocked({ x: 10, y: 20, z: 10 }, { x: 50, y: 20, z: 50 }, [roof]))
  // yaw 90: 6 x 1 box lies along z
  const wall: Blocker = { kind: 'box', x: 20, z: 20, w: 6, d: 1, yawDeg: 90, y0: 0, y1: 3 }
  assert.ok(R.segmentBlocked({ x: 18, y: 1, z: 22 }, { x: 22, y: 1, z: 22 }, [wall]))
  assert.ok(!R.segmentBlocked({ x: 18, y: 1, z: 26 }, { x: 22, y: 1, z: 26 }, [wall]))
  // same wall at yaw 0 lies along x, so the first ray (z=22, x 18..22) misses it
  assert.ok(!R.segmentBlocked({ x: 18, y: 1, z: 22 }, { x: 22, y: 1, z: 22 }, [{ ...wall, yawDeg: 0 } as Blocker]))
})

test('ringPass', () => {
  const g = { x: 5, y: 0, z: 0 }
  assert.equal(R.ringPass(4.9, 5.1, 0, 0, g, 0, 0.5, 0.8), 'hit')
  assert.equal(R.ringPass(4.9, 5.1, 0, 0, { ...g, y: 1 }, 0, 0.5, 0.8), 'clear')
  assert.equal(R.ringPass(2, 3, 0, 0, g, 0, 0.5, 0.8), 'none')
  assert.equal(R.ringPass(6, 7, 0, 0, g, 0, 0.5, 0.8), 'none')
  // A ring on its way back (radius shrinking) crosses you too.
  assert.equal(R.ringPass(5.1, 4.9, 0, 0, g, 0, 0.5, 0.8), 'hit')
  assert.equal(R.ringPass(5.1, 4.9, 0, 0, { ...g, y: 1 }, 0, 0.5, 0.8), 'clear')
  assert.equal(R.ringPass(7, 6, 0, 0, g, 0, 0.5, 0.8), 'none')
})

test('tierCharge', () => {
  assert.equal(R.tierCharge(0, 1, 3, 8), 'crackle')
  assert.equal(R.tierCharge(0, 1, 9, 8), 'charged')
  assert.equal(R.tierCharge(0, 2, 0, 8), 'charged')
  assert.equal(R.tierCharge(1, 1, 99, 8), 'safe')
  assert.equal(R.tierCharge(2, 1, 99, 8), 'safe')
  assert.equal(R.tierCharge(1, 2, 0, 8), 'crackle')
  assert.equal(R.tierCharge(-1, 0, 99, 8), 'safe')
  assert.equal(R.tierCharge(-1, 2, 0, 8), 'safe')
})

test('leadPoint caps speed', () => {
  const a = R.leadPoint({ x: 0, y: 0, z: 0 }, { x: 3, y: 0, z: 0 }, 1, 6)
  assert.deepEqual(a, { x: 3, z: 0 })
  const b = R.leadPoint({ x: 0, y: 0, z: 0 }, { x: 30, y: 0, z: 40 }, 2, 5)
  assert.ok(Math.abs(Math.hypot(b.x, b.z) - 10) < 1e-9)
})

test('randomPointOnTier stays on tier pads', () => {
  let s = 12345
  const rnd = () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296)
  for (let t = 0; t < 4; t++) {
    for (let i = 0; i < 200; i++) {
      const q = R.randomPointOnTier(PADS, t, rnd)
      assert.ok(PADS.some((p) => p.tier === t && R.padContains(p, q.x, q.z)), `tier ${t} ${q.x},${q.z}`)
    }
  }
  assert.throws(() => R.randomPointOnTier(PADS, 9, rnd))
})

test('tierCharge over a climb sequence', () => {
  const D = 8
  // advance to tier 1: tier 0 crackles then charges, tier 1 (fight tier) and above stay safe
  for (let s = 0; s <= 9; s += 1) {
    assert.equal(R.tierCharge(0, 1, s, D), s < D ? 'crackle' : 'charged', `t0 at ${s}`)
    assert.equal(R.tierCharge(1, 1, s, D), 'safe')
    assert.equal(R.tierCharge(2, 1, s, D), 'safe')
    assert.equal(R.tierCharge(-1, 1, s, D), 'safe')
  }
  // advance to tier 2: tier 0 stays charged, tier 1 crackles
  assert.equal(R.tierCharge(0, 2, 0, D), 'charged')
  assert.equal(R.tierCharge(1, 2, 0, D), 'crackle')
  assert.equal(R.tierCharge(1, 2, 9, D), 'charged')
  assert.equal(R.tierCharge(2, 2, 0, D), 'safe')
})

// ---- Task 8 fix round 1: the eye's hit test (Ruling L) and the crown shard count ----
test('eyeHit: glass first, the pupil only while charging, pulled inside the body', () => {
  const c = { x: 0, y: 10, z: 0 }
  const facing = { x: 0, y: 0, z: -1 } // the pupil faces a player at -z
  const R0 = 2, CORE = 0.7
  const from = { x: 0, y: 10, z: -10 }
  // Straight at the pupil: core while charging, body otherwise.
  assert.equal(R.eyeHit(from, { x: 0, y: 10, z: -1.9 }, c, facing, R0, CORE, true), 'core')
  assert.equal(R.eyeHit(from, { x: 0, y: 10, z: -1.9 }, c, facing, R0, CORE, false), 'body')
  // Clipping the rim: body even while charging.
  assert.equal(R.eyeHit({ x: 1.8, y: 10, z: -10 }, { x: 1.8, y: 10, z: 1 }, c, facing, R0, CORE, true), 'body')
  // A miss, and a fast step that tunnels through the whole sphere still counts.
  assert.equal(R.eyeHit({ x: 3, y: 10, z: -10 }, { x: 3, y: 10, z: 10 }, c, facing, R0, CORE, true), 'none')
  assert.equal(R.eyeHit({ x: 0, y: 10, z: -3 }, { x: 0, y: 10, z: 3 }, c, facing, R0, CORE, false), 'body')
  // Outside the glass is never core, even right in front of the pupil.
  assert.equal(R.eyeHit(from, { x: 0, y: 10, z: -2.2 }, c, facing, R0, CORE, true), 'none')
  // The core zone sits inside the body at any scale.
  for (const s of [1, 1.15, 1.4]) assert.ok(R.eyeCoreOffset(R0 * s, CORE * s) + CORE * s <= R0 * s)
})

test('crownWant: two shards lost at each HP step, never below 0', () => {
  assert.equal(R.crownWant(1, 6, 2), 6)
  assert.equal(R.crownWant(0.75, 6, 2), 4)
  assert.equal(R.crownWant(0.5, 6, 2), 2)
  assert.equal(R.crownWant(0.25, 6, 2), 0)
  assert.equal(R.crownWant(0.2, 8, 2), 2)
  // In game the steps are the phase thresholds (sentinel.ts CROWN_STEPS).
  assert.equal(R.crownWant(0.89, 6, 2, [0.9, 0.64, 0.34]), 4)
  assert.equal(R.crownWant(0.34, 6, 2, [0.9, 0.64, 0.34]), 0)
})

// ---- The wisp (companion turret) ----
test('wispAnchor: right, up and behind relative to the facing (left-handed: facing +Z, right is +X)', () => {
  const off = { right: 0.9, up: 1.5, back: 0.3 }
  const feet = { x: 10, y: 4, z: 10 }
  const n = (a: number, b: number) => Math.abs(a - b) < 1e-9
  const a = R.wispAnchor(feet, { x: 0, z: 1 }, off)
  assert.ok(n(a.x, 10.9) && n(a.y, 5.5) && n(a.z, 9.7))
  const b = R.wispAnchor(feet, { x: 5, z: 0 }, off) // facing +X (any length): right is -Z
  assert.ok(n(b.x, 9.7) && n(b.y, 5.5) && n(b.z, 9.1))
  const c = R.wispAnchor(feet, { x: 0, z: 0 }, off) // no facing: falls back to +Z
  assert.deepEqual(c, a)
})

test('pickWispTarget: nearest reachable Shardling in range of you, else the eye, else nothing', () => {
  const player = { x: 0, y: 1, z: 0 }
  const wisp = { x: 0.9, y: 1.5, z: -0.3 }
  const eye = { x: 0, y: 20, z: 30 }
  const open = () => true
  const shards = [{ x: 8, y: 0.7, z: 0 }, { x: 3, y: 0.7, z: 0 }, { x: 15, y: 0.7, z: 0 }]
  assert.equal(R.pickWispTarget(player, wisp, shards, eye, 10, 60, open), 1) // nearest within 10 m
  assert.equal(R.pickWispTarget(player, wisp, [shards[2]], eye, 10, 60, open), 'eye') // the add is too far from you
  assert.equal(R.pickWispTarget(player, wisp, [], null, 10, 60, open), null) // no eye (dead)
  assert.equal(R.pickWispTarget(player, wisp, [], eye, 10, 30, open), null) // the eye is out of SPARK_RANGE
  // The nearest Shardling is behind cover: the next one in range is shot instead.
  const blocked = (_a: unknown, b: { x: number }) => b.x !== 3
  assert.equal(R.pickWispTarget(player, wisp, shards, eye, 10, 60, blocked), 0)
  // Nothing in the clear at all.
  assert.equal(R.pickWispTarget(player, wisp, shards, eye, 10, 60, () => false), null)
})

test('lineClear: blockers and pad slabs both stop the line', () => {
  const wall: Blocker = { kind: 'box', x: 20, z: 20, w: 6, d: 1, yawDeg: 0, y0: 0, y1: 3 }
  const pad: Pad = { tier: 0, kind: 'box', y: 10, x: 0, z: 0, w: 10, d: 10, yawDeg: 0 }
  assert.ok(R.lineClear({ x: 20, y: 1, z: 15 }, { x: 20, y: 1, z: 18 }, [wall], [pad], 1))
  assert.ok(!R.lineClear({ x: 20, y: 1, z: 15 }, { x: 20, y: 1, z: 25 }, [wall], [pad], 1))
  // Straight up through the pad's slab (y 9..10) is blocked; beside the pad it's clear.
  assert.ok(!R.lineClear({ x: 0, y: 5, z: 0 }, { x: 0, y: 15, z: 0 }, [], [pad], 1))
  assert.ok(R.lineClear({ x: 8, y: 5, z: 0 }, { x: 8, y: 15, z: 0 }, [], [pad], 1))
})

test('feetOffsetFrom: chest height above the highest pad under you, within the range', () => {
  const t0 = PADS.find((p) => p.tier === 0)!
  const pt = R.randomPointOnTier(PADS, 0, () => 0.5)
  // Standing on the Terrace with the transform 0.88 m (or 0, or 1.6 m) above the feet.
  for (const off of [0, 0.88, 1.6]) assert.ok(Math.abs(R.feetOffsetFrom(PADS, { x: pt.x, y: t0.y + off, z: pt.z }, -0.2, 1.9)! - off) < 1e-9)
  // On a shelter roof (3 m above the Terrace): no pad fits the range, so no reading.
  assert.equal(R.feetOffsetFrom(PADS, { x: pt.x, y: t0.y + 3 + 0.88, z: pt.z }, -0.2, 1.9), null)
  // Off every pad (over the open centre).
  assert.equal(R.feetOffsetFrom(PADS, { x: CENTER.x, y: 40, z: CENTER.z }, -0.2, 1.9), null)
})
