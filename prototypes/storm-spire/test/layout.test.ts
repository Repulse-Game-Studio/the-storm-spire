import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  PADS, SHELTERS, BLOCKERS, MIRRORS, VENTS, RUNE_SPOTS, ENTRIES, SPAWN, GATE, TERRACE_START,
  TIER_Y, TIER_NAMES, SPIRE, CENTER,
} from '../src/layout.ts'
import { padContains, padUnder } from '../src/rules.ts'

const onTier = (tier: number, x: number, z: number) => PADS.some((p) => p.tier === tier && padContains(p, x, z))

test('constants', () => {
  assert.deepEqual(TIER_Y, [4, 12, 20, 28])
  assert.equal(TIER_NAMES.length, 4)
  assert.deepEqual(CENTER, { x: 32, z: 32 })
  assert.equal(SPIRE.r, 3)
})

test('everything fits the 64 m scene and under 81 m', (t) => {
  for (const p of PADS) {
    if (p.kind === 'arc') {
      assert.ok(CENTER.x - p.rOut >= 0 && CENTER.x + p.rOut <= 64, 'arc in scene')
      assert.ok(p.y < 81)
    } else {
      const ext = (Math.abs(p.w * Math.cos((p.yawDeg * Math.PI) / 180)) + Math.abs(p.d * Math.sin((p.yawDeg * Math.PI) / 180))) / 2
      const extz = (Math.abs(p.w * Math.sin((p.yawDeg * Math.PI) / 180)) + Math.abs(p.d * Math.cos((p.yawDeg * Math.PI) / 180))) / 2
      assert.ok(p.x - ext >= 0 && p.x + ext <= 64 && p.z - extz >= 0 && p.z + extz <= 64, 'box in scene')
      assert.ok(p.y < 81)
    }
  }
  assert.ok(SPIRE.top + 12 < 81)
})

test('tier 0 outer radius <= 24', () => {
  for (const p of PADS) if (p.tier === 0 && p.kind === 'arc') assert.ok(p.rOut <= 24)
})

test('mirrors per tier', () => {
  const n = [0, 1, 2, 3].map((t) => MIRRORS.filter((m) => m.tier === t).length)
  assert.deepEqual(n, [3, 2, 2, 1])
})

test('shelters per tier', () => {
  const n = [0, 1, 2, 3].map((t) => SHELTERS.filter((s) => s.tier === t).length)
  const min = [3, 3, 2, 2]
  n.forEach((c, i) => assert.ok(c >= min[i], `tier ${i} has ${c}`))
  assert.equal(BLOCKERS.length, SHELTERS.length + 1)
})

test('vents sit on their tier', () => {
  for (let i = 0; i <= 2; i++) {
    const v = VENTS.filter((x) => x.tier === i && x.to === i + 1)
    assert.ok(v.length >= 2, `tier ${i} vents`)
    for (const e of v) assert.ok(onTier(i, e.x, e.z), `vent ${i} at ${e.x},${e.z}`)
  }
  const a = VENTS.filter((x) => x.tier === -1 && x.to === 0)
  assert.ok(a.length >= 1)
  for (const e of a) assert.ok(onTier(-1, e.x, e.z))
})

test('entries, runes and mirrors are on pads of their tier', () => {
  for (let t = 0; t < 4; t++) {
    assert.ok(ENTRIES[t].length >= 2)
    for (const e of ENTRIES[t]) assert.equal(padUnder(PADS, e, 0.3)?.tier, t)
    assert.ok(RUNE_SPOTS.filter((r) => r.tier === t).length >= 4)
  }
  for (const r of RUNE_SPOTS) assert.ok(onTier(r.tier, r.x, r.z), 'rune')
  for (const m of MIRRORS) assert.ok(onTier(m.tier, m.x, m.z), 'mirror')
  assert.ok(onTier(0, TERRACE_START.x, TERRACE_START.z))
})

test('approach leads from SPAWN to GATE', () => {
  assert.ok(onTier(-1, SPAWN.x, SPAWN.z))
  assert.ok(onTier(0, GATE.x, GATE.z))
  const ap = PADS.filter((p) => p.tier === -1)
  assert.ok(ap.every((p) => p.kind === 'box'))
  const boxes = ap.filter((p): p is Extract<typeof p, { kind: 'box' }> => p.kind === 'box').sort((a, b) => a.y - b.y)
  assert.ok(boxes.length >= 3)
  const gap = (a: (typeof boxes)[0], b: (typeof boxes)[0]) => {
    const gx = Math.max(0, Math.abs(a.x - b.x) - (a.w + b.w) / 2)
    const gz = Math.max(0, Math.abs(a.z - b.z) - (a.d + b.d) / 2)
    return Math.hypot(gx, gz)
  }
  for (let i = 1; i < boxes.length; i++) {
    const g = gap(boxes[i - 1], boxes[i])
    assert.ok(g === 0 || (g <= 3 && boxes[i].y - boxes[i - 1].y <= 1.5), `step ${i}: gap ${g}`)
  }
  // spawn pad is the lowest; last step reaches the terrace
  assert.equal(padUnder(PADS, SPAWN, 0.3)?.tier, -1)
  const last = boxes[boxes.length - 1]
  assert.ok(TIER_Y[0] - last.y <= 1.5, 'last step to terrace is a jump')
  const edge = { x: last.x, z: last.z + last.d / 2 - 0.2 }
  assert.ok(onTier(0, edge.x, edge.z), 'last approach pad overlaps terrace')
})
