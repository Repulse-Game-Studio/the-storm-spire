// The Hearth Ring as placed (campfire.ts): the fire and the sit spots follow the models when the Creator Hub moves them.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as L from '../src/spire/layout.ts'
import { buildDecor } from '../src/spire/decor.ts'
import { buildLookDecor } from '../src/spire/lookdecor.ts'
import { FANTASY_GLB } from '../src/spire/fantasyglb.ts'
import { LOOKS, undersideDepth } from '../src/spire/looks.ts'
import { applyPlacements, decoIds } from '../src/spire/placements.ts'
import type { Placed } from '../src/spire/placements.ts'
import { decoYaw, placedHearth } from '../src/spire/campfire.ts'
import { quatFromEulerDeg } from '../src/math.ts'

const garden = buildLookDecor(L, 'garden', FANTASY_GLB, undersideDepth(LOOKS.garden, 1), LOOKS.garden).decor
const ids = decoIds(garden)
const byId = (id: string) => garden[ids.indexOf(id)]
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6
/** A hand edit of `id`: moved to (x, z) and turned to layout yaw `yaw` (the rotation the runtime and the Hub use). */
const moved = (id: string, x: number, z: number, yaw: number): Placed => {
  const d = byId(id), q = quatFromEulerDeg(0, -yaw, 0)
  return { m: d.m, p: [x, d.y, z], q: [q.x, q.y, q.z, q.w], s: [d.sx, d.sy, d.sz] }
}

test('campfire: untouched, the placed ring is exactly CAMPFIRE', () => {
  const h = placedHearth(L, garden)
  assert.deepEqual(h.fire, L.CAMPFIRE.fire)
  assert.equal(h.seats.length, L.CAMPFIRE.seats.length)
  h.seats.forEach((s, i) => {
    const c = L.CAMPFIRE.seats[i]
    assert.ok(near(s.x, c.x) && near(s.z, c.z) && s.kind === c.kind && s.base === c.base, `seat ${i}`)
  })
})

test('campfire: a hand rotation reads back as the same layout yaw', () => {
  for (const yaw of [0, 37, 90, 180, -120]) {
    const q = quatFromEulerDeg(0, -yaw, 0)
    const got = decoYaw({ m: 'x', role: 'camp', x: 0, y: 0, z: 0, sx: 1, sy: 1, sz: 1, yaw: 999, q })
    assert.ok(Math.abs((((got - yaw) % 360) + 540) % 360 - 180) < 1e-6, `yaw ${yaw} read as ${got}`)
  }
})

test('campfire: a moved and turned log takes its two seats with it', () => {
  const decor = applyPlacements(garden, { moved: { 'camp.medium_log.0': moved('camp.medium_log.0', 34, -2, 30) } })
  const logSeats = placedHearth(L, decor).seats.filter((s) => s.kind === 'log' && s.base === 0)
  assert.equal(logSeats.length, 2)
  const c = Math.cos((30 * Math.PI) / 180), s = Math.sin((30 * Math.PI) / 180)
  assert.ok(near(logSeats[0].x, 34 - 0.75 * c) && near(logSeats[0].z, -2 - 0.75 * s))
  assert.ok(near(logSeats[1].x, 34 + 0.75 * c) && near(logSeats[1].z, -2 + 0.75 * s))
})

test('campfire: moving the fire ring moves the fire; a removed stump loses its seat; a duplicated stump gets one', () => {
  const stump = byId('camp.tree_stump.0')
  const extra = moved('camp.tree_stump.0', L.CAMPFIRE.fire.x + 3.2, L.CAMPFIRE.fire.z, 0)
  const decor = applyPlacements(garden, {
    moved: { 'camp.fire_ring.0': moved('camp.fire_ring.0', 37.5, -4, 0) },
    removed: ['camp.tree_stump.1'],
    added: [extra]
  })
  const h = placedHearth(L, decor)
  assert.deepEqual(h.fire, { x: 37.5, z: -4 })
  assert.equal(h.stumps.length, 4) // 4 - 1 removed + 1 added
  assert.ok(h.stumps.some((p) => near(p.x, stump.x) && near(p.z, stump.z)))
  assert.ok(h.seats.some((s) => s.kind === 'stump' && near(s.x, extra.p[0]) && near(s.z, extra.p[2])))
})

test('campfire: a look without the fire ring model keeps CAMPFIRE', () => {
  const h = placedHearth(L, buildDecor(L).decor)
  assert.equal(h.seats, L.CAMPFIRE.seats)
})
