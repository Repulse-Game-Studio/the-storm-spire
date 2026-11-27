// The Creator Hub hand edits (src/spire/placements.ts): ids, and how edits apply to the generated decoration.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Deco } from '../src/spire/decor.ts'
import { applyPlacements, decoIds } from '../src/spire/placements.ts'
import { HAND_PLACED } from '../src/spire/handplaced.ts'
import { LOOK_KEYS } from '../src/spire/looks.ts'

const deco = (m: string, role: Deco['role'], x: number): Deco => ({ m, role, x, y: 0, z: 0, sx: 1, sy: 1, sz: 1, yaw: 0 })
const decor = [deco('fantasy/rock', 'crag', 1), deco('fantasy/rock', 'crag', 2), deco('fantasy/tree', 'ruin', 3), deco('fantasy/rock', 'ruin', 4)]

test('ids count per role and model, so other roles and models do not shift them', () => {
  assert.deepEqual(decoIds(decor), ['crag.rock.0', 'crag.rock.1', 'ruin.tree.0', 'ruin.rock.0'])
})

test('no edits: the decoration is unchanged', () => {
  assert.deepEqual(applyPlacements(decor, undefined), decor)
  assert.deepEqual(applyPlacements(decor, {}), decor)
})

test('moved, removed and added edits apply; a moved edit for another model is dropped', () => {
  const out = applyPlacements(decor, {
    moved: {
      'crag.rock.1': { m: 'fantasy/rock', p: [9, 8, 7], q: [0, 1, 0, 0], s: [2, 2, 2] },
      'ruin.tree.0': { m: 'fantasy/bush', p: [0, 0, 0], q: [0, 0, 0, 1], s: [1, 1, 1] }
    },
    removed: ['crag.rock.0'],
    added: [{ m: 'fantasy/tree', p: [5, 5, 5], q: [0, 0, 0, 1], s: [1, 1, 1] }]
  })
  assert.equal(out.length, 4)
  assert.deepEqual([out[0].x, out[0].y, out[0].z, out[0].sx], [9, 8, 7, 2])
  assert.deepEqual(out[0].q, { x: 0, y: 1, z: 0, w: 0 })
  assert.equal(out[1], decor[2], 'stale edit (model changed) ignored')
  assert.equal(out[3].role, 'placed')
  assert.equal(out[3].m, 'fantasy/tree')
})

test('handplaced.ts only edits looks that exist', () => {
  for (const key of Object.keys(HAND_PLACED)) assert.ok((LOOK_KEYS as readonly string[]).includes(key), `unknown look ${key}`)
})
