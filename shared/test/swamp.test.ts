// The swamp (looks.ts `water`, layout.ts shoreZ / SWAMP_EDGES): the camp stays on dry land, the edges close round the
// path's mouth with no gap to slip through, and they run beside the path, never across it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CAMP_PATH_W, CAMP_ROUTE, CAMPFIRE, SCENE_SIZE, shoreZ, SPAWN, SWAMP_EDGES } from '../src/spire/layout.ts'

const toRoute = (x: number, z: number) => {
  let best = Infinity
  for (let i = 0; i + 1 < CAMP_ROUTE.length; i++) {
    const a = CAMP_ROUTE[i], b = CAMP_ROUTE[i + 1]
    const dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)))
    best = Math.min(best, Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t)))
  }
  return best
}

test('swamp: the plaza, the ring, its seats and the torches are on dry land, a metre or more from the water', () => {
  const things = [
    ...[-6, 6].flatMap((dx) => [-4, 4].map((dz) => ({ x: SPAWN.x + dx, z: SPAWN.z + dz }))), // the plaza's corners
    CAMPFIRE.fire, ...CAMPFIRE.seats, ...CAMPFIRE.logs, ...CAMPFIRE.stumps, CAMPFIRE.fountain, CAMPFIRE.barrel, ...CAMPFIRE.torches
  ]
  for (const p of things) assert.ok(shoreZ(p.x) - p.z >= 1, `(${p.x.toFixed(1)}, ${p.z.toFixed(1)}) is ${(shoreZ(p.x) - p.z).toFixed(2)} m from the water`)
})

test('swamp: the shore runs the scene\'s width and meets each side of the path; the edges are unbroken', () => {
  const [west, east, left, right] = SWAMP_EDGES
  assert.equal(west[0].x, 0)
  assert.equal(east[east.length - 1].x, SCENE_SIZE)
  const meet = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z) < 1e-6
  assert.ok(meet(west[west.length - 1], left[0]), 'the west shore ends where the path\'s left side starts')
  assert.ok(meet(east[0], right[0]), 'the east shore starts where the path\'s right side starts')
  for (const line of SWAMP_EDGES)
    for (let i = 1; i < line.length; i++) {
      const gap = Math.hypot(line[i].x - line[i - 1].x, line[i].z - line[i - 1].z)
      assert.ok(gap < 2.2, `an edge segment ${gap.toFixed(2)} m long`)
    }
})

test('swamp: the path\'s edges run beside it, never on it', () => {
  for (const line of SWAMP_EDGES.slice(2))
    for (const p of line) assert.ok(toRoute(p.x, p.z) > CAMP_PATH_W / 2 - 0.35, `edge point (${p.x.toFixed(1)}, ${p.z.toFixed(1)}) on the path`)
})

test('swamp: the edge stones, one decoration each, leave no gap an avatar fits through', async () => {
  const L = await import('../src/spire/layout.ts')
  const { buildLookDecor } = await import('../src/spire/lookdecor.ts')
  const { FANTASY_GLB } = await import('../src/spire/fantasyglb.ts')
  const { LOOKS, undersideDepth } = await import('../src/spire/looks.ts')
  const stones = buildLookDecor(L, 'garden', FANTASY_GLB, undersideDepth(LOOKS.garden, 1), LOOKS.garden).decor.filter((d) => d.m.startsWith('fantasy/edge_stone_'))
  assert.ok(stones.length > 80, `${stones.length} edge stones`)
  assert.ok(stones.every((d) => d.role === 'edge'))
  // Each collider is the stone's length + 0.5 m (platforms/dcl/src/swampwalls.ts): along every edge line, neighbours'
  // colliders must overlap or leave under 0.4 m (an avatar is ~0.7 m wide).
  for (const line of SWAMP_EDGES) {
    const near = stones
      .map((d) => {
        let best = { s: 0, d: Infinity }, acc = 0
        for (let i = 1; i < line.length; i++) {
          const a = line[i - 1], b = line[i], len = Math.hypot(b.x - a.x, b.z - a.z)
          const t = Math.max(0, Math.min(1, ((d.x - a.x) * (b.x - a.x) + (d.z - a.z) * (b.z - a.z)) / (len * len)))
          const dd = Math.hypot(d.x - a.x - (b.x - a.x) * t, d.z - a.z - (b.z - a.z) * t)
          if (dd < best.d) best = { s: acc + t * len, d: dd }
          acc += len
        }
        return { s: best.s, d: best.d, half: (d.sx + 0.5) / 2 }
      })
      .filter((q) => q.d < 0.3)
      .sort((a, b) => a.s - b.s)
    for (let i = 1; i < near.length; i++) {
      const gap = near[i].s - near[i].half - (near[i - 1].s + near[i - 1].half)
      assert.ok(gap < 0.4, `a ${gap.toFixed(2)} m gap between edge stones at ${near[i - 1].s.toFixed(1)} m along a line`)
    }
  }
})
