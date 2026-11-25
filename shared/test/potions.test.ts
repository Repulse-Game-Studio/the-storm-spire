// One potion per tier at a random spot (rules.potionSpot / potionKeepOut).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as L from '../src/spire/layout.ts'
import { clearOf, padContains, potionKeepOut, potionSpot } from '../src/spire/rules.ts'
import { T } from '../src/spire/tuning.ts'

const seeded = (s: number) => () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296)

test('a potion lands on its own tier, clear of vents, runes, entry pads, shelters and the gate', () => {
  for (let tier = 0; tier < L.TIER_Y.length; tier++) {
    const keep = potionKeepOut(L, tier)
    assert.ok(keep.length > 0)
    for (let seed = 1; seed <= 300; seed++) {
      const p = potionSpot(L.PADS, tier, seeded(seed), keep, T.POTION_MARGIN)
      assert.equal(p.y, L.TIER_Y[tier], 'on the tier surface')
      assert.ok(L.PADS.some((pad) => pad.tier === tier && padContains(pad, p.x, p.z)), `tier ${tier} seed ${seed}: off the pads`)
      assert.ok(clearOf(p, keep), `tier ${tier} seed ${seed}: in a keep-out circle at (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`)
    }
  }
})

test('the keep-out covers every vent that boards or lands on the tier, and the Terrace gate', () => {
  for (let tier = 0; tier < L.TIER_Y.length; tier++) {
    const keep = potionKeepOut(L, tier)
    for (const v of L.VENTS.filter((k) => k.tier === tier || k.to === tier)) assert.ok(!clearOf(v, keep), `vent at (${v.x.toFixed(1)}, ${v.z.toFixed(1)})`)
    for (const e of L.ENTRIES[tier]) assert.ok(!clearOf(e, keep))
  }
  assert.ok(!clearOf(L.GATE, potionKeepOut(L, 0)))
})

test('the spots differ run to run (it is random)', () => {
  const keep = potionKeepOut(L, 1)
  const a = potionSpot(L.PADS, 1, seeded(1), keep), b = potionSpot(L.PADS, 1, seeded(99), keep)
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 0.5)
})
