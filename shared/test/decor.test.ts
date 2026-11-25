// The art placement rules from src/decor.ts: decoration stays inside the scene, never sits on a gameplay spot,
// never hangs into a lower tier's play space, and every model it names exists in assets/models.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import * as L from '../src/spire/layout.ts'
import { buildDecor, HANG, MAX_Y, SLAB } from '../src/spire/decor.ts'
import type { Deco } from '../src/spire/decor.ts'
import { padContains } from '../src/spire/rules.ts'
// @ts-ignore: plain JS tool module
import { bounds, readGlb } from '../../tools/glb.mjs'

const { decor, clouds, cloudLimit } = buildDecor(L)
const modelPath = (m: string) => new URL(`../../assets/models/${m}.glb`, import.meta.url)
const size = new Map<string, number[]>()
const sizeOf = (m: string) => {
  if (!size.has(m)) size.set(m, bounds(readGlb(new Uint8Array(readFileSync(modelPath(m)))).json).size)
  return size.get(m)!
}
/** Half the footprint diagonal (m): a safe radius for "how far does this reach sideways". */
const reach = (d: Deco) => {
  const [x, , z] = sizeOf(d.m)
  return Math.hypot(x * d.sx, z * d.sz) / 2
}
const height = (d: Deco) => sizeOf(d.m)[1] * d.sy

test('every model exists and is built', () => {
  for (const m of new Set([...decor, ...clouds].map((d) => d.m))) assert.ok(existsSync(modelPath(m)), `missing ${m}.glb (npm run models)`)
})

test('decoration stays inside the scene and under the height cap', () => {
  for (const d of decor) {
    const r = reach(d)
    assert.ok(d.x - r >= 0 && d.x + r <= L.SCENE_SIZE && d.z - r >= L.SCENE_MIN_Z && d.z + r <= L.SCENE_SIZE, `${d.m} at (${d.x.toFixed(1)}, ${d.z.toFixed(1)}) leaves the scene`)
    assert.ok(d.y + height(d) <= MAX_Y, `${d.m} is too tall`)
  }
})

test('the cloud ring stays inside the scene while it turns', () => {
  for (const c of clouds) {
    assert.ok(Math.hypot(c.x, c.z) + reach(c) <= cloudLimit, `cloud at r ${Math.hypot(c.x, c.z).toFixed(1)} reaches past ${cloudLimit}`)
    assert.ok(c.y + height(c) / 2 <= MAX_Y)
    assert.ok(c.y - height(c) / 2 > L.TIER_Y[3] + 12, 'clouds stay above the eye at the Crown')
  }
})

test('nothing stands on a vent, rune spot, entry pad or the gate', () => {
  // Free-standing ruins on the tiers (shelter dressing sits on the shelters' own colliders, so it is exempt).
  const tierDecor = decor.filter((d) => d.role === 'ruin')
  assert.ok(tierDecor.length > 20)
  for (const d of tierDecor) {
    const r = reach(d)
    for (const v of L.VENTS) {
      for (const y of [v.y, L.TIER_Y[v.to]]) {
        if (Math.abs(d.y - y) > 2) continue
        assert.ok(Math.hypot(d.x - v.x, d.z - v.z) > v.r + r, `${d.m} on a vent at (${v.x.toFixed(1)}, ${v.z.toFixed(1)})`)
      }
    }
    for (const s of L.RUNE_SPOTS) {
      if (Math.abs(d.y - L.TIER_Y[s.tier]) > 2) continue
      assert.ok(Math.hypot(d.x - s.x, d.z - s.z) > 1.5 + r, `${d.m} on a rune spot`)
    }
    for (const e of L.ENTRIES.flat()) {
      if (Math.abs(d.y - e.y) > 2) continue
      assert.ok(Math.hypot(d.x - e.x, d.z - e.z) > 1.5 + r, `${d.m} on an entry pad`)
    }
  }
})

test('rock undersides stay inside their tier and hang no lower than HANG', () => {
  const under = decor.filter((d) => d.role === 'under')
  assert.ok(under.length > 30)
  for (const d of under) {
    const tier = L.TIER_Y.findIndex((y) => Math.abs(y - SLAB + 0.3 - d.y) < 0.01)
    assert.ok(tier > 0, `rock under nothing at y ${d.y}`)
    assert.ok(L.PADS.some((p) => p.tier === tier && padContains(p, d.x, d.z)), `rock under tier ${tier} sits outside its pads`)
    const hangs = height(d) - 0.3
    assert.ok(hangs <= Math.max(HANG[tier], 1.2) + 0.05, `rock hangs ${hangs.toFixed(2)} m under tier ${tier}`)
    // It must not reach down into the play space of the tier below (2.5 m of head room above that floor).
    assert.ok(d.y - height(d) > L.TIER_Y[tier - 1] + 2.5 + 5, 'rock reaches down into the tier below')
  }
})

test('the peak under the Terrace stays under its slab', () => {
  for (const d of decor.filter((k) => k.role === 'peak')) {
    assert.equal(d.y, 0)
    assert.ok(height(d) <= L.TIER_Y[0] - SLAB + 0.35, `peak rock pokes ${height(d).toFixed(2)} m up through the Terrace`)
  }
})

test('the cliff rim leaves the base camp and its path clear', () => {
  const pads = L.PADS.filter((p) => p.tier === -1 && p.kind === 'box' && p.y < 0.5)
  assert.ok(pads.length >= 2)
  for (const d of decor.filter((d) => d.role === 'crag')) {
    const r = reach(d)
    for (const p of pads) {
      if (p.kind !== 'box') continue
      const gx = Math.max(0, Math.abs(d.x - p.x) - p.w / 2)
      const gz = Math.max(0, Math.abs(d.z - p.z) - p.d / 2)
      assert.ok(Math.hypot(gx, gz) >= r, `${d.m} at (${d.x.toFixed(1)}, ${d.z.toFixed(1)}) covers the camp or path`)
    }
  }
})
