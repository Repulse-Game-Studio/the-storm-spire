// The Hearth Ring (layout.ts CAMPFIRE): ten sit spots round the fire, beside the plaza and the path, never on them.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CAMPFIRE, CAMP_ROUTE, CAMP_PATH_W, PRACTICE_CRYSTALS, SPAWN } from '../src/spire/layout.ts'
import { HEARTH } from '../src/spire/tuning.ts'

const F = CAMPFIRE.fire
const toRoute = (x: number, z: number) => {
  let best = Infinity
  for (let i = 0; i + 1 < CAMP_ROUTE.length; i++) {
    const a = CAMP_ROUTE[i], b = CAMP_ROUTE[i + 1]
    const dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)))
    best = Math.min(best, Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t)))
  }
  return best
}

test('hearth: ten sit spots, two per log and one per stump, on the ring at seat height', () => {
  assert.equal(CAMPFIRE.seats.length, 10)
  assert.equal(CAMPFIRE.seats.filter((s) => s.kind === 'log').length, 6)
  for (const s of CAMPFIRE.seats) {
    const r = Math.hypot(s.x - F.x, s.z - F.z)
    assert.ok(r > CAMPFIRE.r - 0.3 && r < CAMPFIRE.r + 0.3, `seat at r ${r.toFixed(2)}`)
    assert.ok(s.y >= 0.4 && s.y <= 0.55, 'chair height')
    // Where the avatar stands to sit stays outside the fire pit (r ~1.04 m) with room for its knees.
    assert.ok(r - HEARTH.hipBack > 2, 'stands clear of the pit')
  }
  for (let i = 0; i < CAMPFIRE.seats.length; i++)
    for (let j = i + 1; j < CAMPFIRE.seats.length; j++) {
      const a = CAMPFIRE.seats[i], b = CAMPFIRE.seats[j]
      assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= 1.2, `spots ${i} and ${j} too close for two avatars`)
    }
})

test('hearth: the ring is open to the east and stays off the plaza, the path and the practice crystals', () => {
  assert.ok(!CAMPFIRE.seats.some((s) => s.x > F.x + 2.5 && Math.abs(s.z - F.z) < 1.5), 'nothing blocks the east mouth')
  const things = [...CAMPFIRE.logs, ...CAMPFIRE.stumps, F, CAMPFIRE.fountain, CAMPFIRE.woodpile, CAMPFIRE.barrel]
  for (const p of things) {
    assert.ok(!(Math.abs(p.x - SPAWN.x) < 6 + 1.6 && Math.abs(p.z - SPAWN.z) < 4 + 1.6), `(${p.x}, ${p.z}) on the plaza`)
    assert.ok(toRoute(p.x, p.z) > CAMP_PATH_W / 2 + 1.6, `(${p.x}, ${p.z}) on the path`)
    assert.ok(PRACTICE_CRYSTALS.every((c) => Math.hypot(c.x - p.x, c.z - p.z) > 3), 'by a crystal')
  }
  for (const t of CAMPFIRE.torches) assert.ok(toRoute(t.x, t.z) > CAMP_PATH_W / 2, 'torches flank the path, off it')
})
