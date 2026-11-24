// shared/src/spire/arena.ts: the box cut both builds use for pads and shelters.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CENTER, PADS, SHELTERS, TIER_Y } from '../src/spire/layout.ts'
import { ARC_STEP, padBoxes, shelterParts, SLAB } from '../src/spire/arena.ts'
import { SLAB as DECOR_SLAB } from '../src/spire/decor.ts'
import { padContains } from '../src/spire/rules.ts'

test('decor.ts uses the same slab thickness', () => {
  assert.equal(DECOR_SLAB, SLAB)
})

test('every pad box sits with its top on the pad surface and its centre on the pad', () => {
  for (const p of PADS) {
    const boxes = padBoxes(p, CENTER)
    assert.ok(boxes.length >= 1)
    if (p.kind === 'arc') assert.equal(boxes.length, Math.max(1, Math.ceil(Math.min(360, p.a1 - p.a0) / ARC_STEP)))
    for (const b of boxes) {
      assert.ok(Math.abs(b.y + b.h / 2 - p.y) < 1e-9, 'top at the pad surface')
      assert.ok(padContains(p, b.x, b.z), 'centre on the pad')
    }
  }
})

test('shelters: roofs get two pillars and the trim sits on top', () => {
  for (const s of SHELTERS) {
    const parts = shelterParts(s, TIER_Y)
    const roofed = s.look === 'arch' || s.look === 'slab'
    assert.equal(parts.filter((b) => b.part === 'roof').length, roofed ? 1 : 0)
    assert.equal(parts.filter((b) => b.part === 'pillar').length, roofed ? 2 : 0)
    assert.equal(parts.filter((b) => b.part === 'back').length, s.back ? 1 : 0)
    const top = parts.find((b) => b.part === 'roof' || b.part === 'wall')!
    const trim = parts.find((b) => b.part === 'trim')!
    assert.ok(Math.abs(trim.y - (top.y + top.h / 2 + 0.03)) < 1e-9)
    for (const b of parts.filter((k) => k.part === 'pillar')) assert.ok(Math.abs(b.y - b.h / 2 - TIER_Y[s.tier]) < 1e-9, 'pillars stand on the tier')
  }
})
