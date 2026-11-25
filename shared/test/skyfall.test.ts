// Skyfall as a lightning storm of red circles (rules.skyfallPoints).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ENTRIES, PADS, TIER_Y } from '../src/spire/layout.ts'
import { padContains, skyfallPoints } from '../src/spire/rules.ts'
import { T } from '../src/spire/tuning.ts'

const seeded = (s: number) => () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296)
const opts = { count: T.SKYFALL_STRIKES, near: T.SKYFALL_NEAR, nearR: T.SKYFALL_NEAR_R, gap: T.SKYFALL_GAP }
const dist = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z)

test('circles never overlap, always leave ground between them, and all lie on the fight tier', () => {
  assert.ok(T.SKYFALL_GAP > 2 * T.STRIKE_RADIUS, 'a gap wider than one circle: ground to stand on between them')
  for (let tier = 0; tier < TIER_Y.length; tier++) {
    for (let seed = 1; seed <= 60; seed++) {
      const feet = ENTRIES[tier][seed % ENTRIES[tier].length]
      const pts = skyfallPoints(PADS, tier, feet, seeded(seed), opts)
      assert.ok(pts.length >= 6, `tier ${tier}: only ${pts.length} circles`)
      assert.ok(pts.length <= T.SKYFALL_STRIKES)
      for (const [i, p] of pts.entries()) {
        assert.equal(p.y, TIER_Y[tier])
        assert.ok(PADS.some((pad) => pad.tier === tier && padContains(pad, p.x, p.z)), `tier ${tier} circle ${i} off the pads`)
        for (const q of pts.slice(i + 1)) assert.ok(dist(p, q) >= T.SKYFALL_GAP - 1e-9, `tier ${tier}: two circles ${dist(p, q).toFixed(2)} m apart`)
      }
    }
  }
})

test('the first circle is under your feet and the next few are close by; then they ripple outward', () => {
  const feet = ENTRIES[0][0]
  const pts = skyfallPoints(PADS, 0, feet, seeded(7), opts)
  assert.ok(dist(pts[0], feet) < 1e-9, 'first circle under your feet')
  const near = pts.slice(1, T.SKYFALL_NEAR)
  assert.ok(near.length >= 2)
  for (const p of near) assert.ok(dist(p, feet) <= T.SKYFALL_NEAR_R + 1e-9)
  const far = pts.slice(T.SKYFALL_NEAR).map((p) => dist(p, feet))
  for (let i = 1; i < far.length; i++) assert.ok(far[i] >= far[i - 1] - 1e-9, 'far circles sorted nearest first')
})

test('not on the fight tier: no circle at your feet, the storm still covers the tier', () => {
  const pts = skyfallPoints(PADS, 2, null, seeded(3), opts)
  assert.ok(pts.length >= 6)
  for (const p of pts) assert.equal(p.y, TIER_Y[2])
})
