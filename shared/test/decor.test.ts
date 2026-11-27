// The art placement rules from src/decor.ts (the classic look) and src/lookdecor.ts (the Fantasy looks), for every
// look: decoration stays inside the scene, never sits on a gameplay spot, never hangs into a lower tier's play space,
// never stands up into a floating tier, and every model it names exists in assets/models.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import * as L from '../src/spire/layout.ts'
import { buildDecor, HANG, MAX_Y, SLAB } from '../src/spire/decor.ts'
import type { Deco } from '../src/spire/decor.ts'
import { buildLookDecor } from '../src/spire/lookdecor.ts'
import { FANTASY_GLB } from '../src/spire/fantasyglb.ts'
import { LOOK_KEYS, LOOKS, undersideDepth } from '../src/spire/looks.ts'
import type { LookKey } from '../src/spire/looks.ts'
import { padContains } from '../src/spire/rules.ts'
// @ts-ignore: plain JS tool module
import { bounds, readGlb } from '../../tools/glb.mjs'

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
/** A placement's lowest and highest points: upside-down (flip) and top-pivot models hang below y. */
const span = (d: Deco) => {
  const h = height(d)
  const hangs = d.role === 'hang' || !!d.flip
  return hangs ? [d.y - h, d.y] : [d.y, d.y + h]
}
/** How deep a floating tier's underside reaches below its surface in a look. */
const depth = (key: LookKey, tier: number) => (key === 'classic' ? SLAB + HANG[tier] : undersideDepth(LOOKS[key], SLAB))

const build = (key: LookKey) => (key === 'classic' ? buildDecor(L) : buildLookDecor(L, key, FANTASY_GLB, undersideDepth(LOOKS[key], SLAB), LOOKS[key]))

for (const key of LOOK_KEYS) {
  const { decor, clouds, cloudLimit } = build(key)

  test(`${key}: every model exists and is built`, () => {
    for (const m of new Set([...decor, ...clouds].map((d) => d.m))) assert.ok(existsSync(modelPath(m)), `missing ${m}.glb (npm run models / npm run fantasy)`)
  })

  test(`${key}: decoration stays inside the scene and under the height cap`, () => {
    for (const d of decor) {
      const r = reach(d)
      assert.ok(d.x - r >= 0 && d.x + r <= L.SCENE_SIZE && d.z - r >= L.SCENE_MIN_Z && d.z + r <= L.SCENE_SIZE, `${d.m} at (${d.x.toFixed(1)}, ${d.z.toFixed(1)}) leaves the scene`)
      const [lo, hi] = span(d)
      assert.ok(hi <= MAX_Y, `${d.m} is too tall`)
      assert.ok(lo >= -0.05, `${d.m} at (${d.x.toFixed(1)}, ${d.z.toFixed(1)}) goes ${(-lo).toFixed(2)} m into the ground`)
    }
  })

  test(`${key}: the cloud ring stays inside the scene while it turns`, () => {
    for (const c of clouds) {
      assert.ok(Math.hypot(c.x, c.z) + reach(c) <= cloudLimit, `cloud at r ${Math.hypot(c.x, c.z).toFixed(1)} reaches past ${cloudLimit}`)
      assert.ok(c.y + height(c) / 2 <= MAX_Y)
      assert.ok(c.y - height(c) / 2 > L.TIER_Y[3] + 12, 'clouds stay above the eye at the Crown')
    }
  })

  test(`${key}: nothing stands on a vent, rune spot, entry pad or the gate`, () => {
    // Free-standing decoration on the tiers (shelter dressing sits on the shelters' own colliders, so it is exempt).
    const tierDecor = decor.filter((d) => d.role === 'ruin')
    assert.ok(tierDecor.length > 20)
    for (const d of tierDecor) {
      const r = Math.min(reach(d), 2.5) // a tree's crown may spread over a spot; its trunk may not stand on it
      for (const v of L.VENTS) {
        for (const y of [v.y, L.TIER_Y[v.to]]) {
          if (Math.abs(d.y - y) > 2) continue
          assert.ok(Math.hypot(d.x - v.x, d.z - v.z) > v.r + Math.min(r, 1.2), `${d.m} on a vent at (${v.x.toFixed(1)}, ${v.z.toFixed(1)})`)
        }
      }
      for (const s of L.RUNE_SPOTS) {
        if (Math.abs(d.y - L.TIER_Y[s.tier]) > 2) continue
        assert.ok(Math.hypot(d.x - s.x, d.z - s.z) > 1.5 + Math.min(r, 0.8), `${d.m} on a rune spot`)
      }
      for (const e of L.ENTRIES.flat()) {
        if (Math.abs(d.y - e.y) > 2) continue
        assert.ok(Math.hypot(d.x - e.x, d.z - e.z) > 1.5 + Math.min(r, 0.8), `${d.m} on an entry pad`)
      }
    }
  })

  test(`${key}: crags and mountains never stand up into a floating tier`, () => {
    for (const d of decor.filter((k) => k.role === 'crag')) {
      const r = reach(d), dist = Math.hypot(d.x - L.CENTER.x, d.z - L.CENTER.z)
      for (const p of L.PADS) {
        if (p.tier < 1 || p.kind !== 'arc' || dist - r > p.rOut || dist + r < p.rIn) continue
        const under = p.y - depth(key, p.tier)
        assert.ok(d.y + height(d) <= under + 0.01, `${d.m} at r ${dist.toFixed(1)} reaches ${(d.y + height(d)).toFixed(1)} m, under tier ${p.tier} (${under} m)`)
      }
    }
  })

  test(`${key}: the cliff rim leaves the base camp and its path clear`, () => {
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

  if (key === 'classic') {
    test('classic: rock undersides stay inside their tier and hang no lower than HANG', () => {
      const under = decor.filter((d) => d.role === 'under')
      assert.ok(under.length > 30)
      for (const d of under) {
        const tier = L.TIER_Y.findIndex((y) => Math.abs(y - SLAB + 0.3 - d.y) < 0.01)
        assert.ok(tier > 0, `rock under nothing at y ${d.y}`)
        assert.ok(L.PADS.some((p) => p.tier === tier && padContains(p, d.x, d.z)), `rock under tier ${tier} sits outside its pads`)
        const hangs = height(d) - 0.3
        assert.ok(hangs <= Math.max(HANG[tier], 1.2) + 0.05, `rock hangs ${hangs.toFixed(2)} m under tier ${tier}`)
        assert.ok(d.y - height(d) > L.TIER_Y[tier - 1] + 2.5 + 5, 'rock reaches down into the tier below')
      }
    })
    test('classic: the peak under the Terrace stays under its slab', () => {
      for (const d of decor.filter((k) => k.role === 'peak')) {
        assert.equal(d.y, 0)
        assert.ok(height(d) <= L.TIER_Y[0] - SLAB + 0.35, `peak rock pokes ${height(d).toFixed(2)} m up through the Terrace`)
      }
    })
  } else {
    test(`${key}: the tiers float: no rock under them, and what hangs stays at its tier's edge, above the ground`, () => {
      assert.ok(!decor.some((d) => d.role === 'under' || d.role === 'peak'), 'no rock under the tiers')
      const hang = decor.filter((d) => d.role === 'hang')
      assert.ok(hang.length > 20, `${hang.length} hanging pieces`)
      for (const d of hang) {
        const tier = L.TIER_Y.findIndex((y) => d.y <= y + 0.1 && d.y >= y - depth(key, 0) - 0.1)
        assert.ok(tier >= 0, `${d.m} at y ${d.y.toFixed(2)} hangs from no tier`)
        const r = Math.hypot(d.x - L.CENTER.x, d.z - L.CENTER.z)
        const near = L.PADS.some((p) => p.tier === tier && padContains(p, d.x, d.z, 1.2))
        assert.ok(near, `${d.m} at r ${r.toFixed(1)} isn't at tier ${tier}'s edge`)
        const [lo] = span(d)
        assert.ok(lo > 0.3, `${d.m} at r ${r.toFixed(1)} hangs to ${lo.toFixed(2)} m`)
        // Nothing of a lower tier (with 2.5 m of head room) under it.
        for (const p of L.PADS) if (p.tier >= 0 && p.tier < tier && padContains(p, d.x, d.z)) assert.ok(lo > p.y + 2.5, `${d.m} hangs into tier ${p.tier}`)
      }
    })
  }
}
