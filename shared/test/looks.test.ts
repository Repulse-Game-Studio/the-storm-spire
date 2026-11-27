// The level looks (src/spire/looks.ts): every look's visual-only parts sit where they should, textured parts tile at
// real size, the Creator Hub textures exist, and every look fits the scene's triangle budget with room for the fight.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import * as L from '../src/spire/layout.ts'
import { ARC_STEP, SLAB } from '../src/spire/arena.ts'
import { buildDecor } from '../src/spire/decor.ts'
import { buildLookDecor } from '../src/spire/lookdecor.ts'
import { FANTASY_GLB } from '../src/spire/fantasyglb.ts'
import { FANTASY, FANTASY_FLOORS } from '../src/spire/fantasy.ts'
import { buildLookParts, DEFAULT_LOOK, LOOK_KEYS, LOOKS, padMeshes, pathMesh, skyAt, undersideDepth } from '../src/spire/looks.ts'
import type { LookKey } from '../src/spire/looks.ts'
// @ts-ignore: plain JS tool module
import { readGlb } from '../../tools/glb.mjs'

const asset = (p: string) => new URL(`../../assets/${p}`, import.meta.url)

test('every look is listed, the default is one of them', () => {
  assert.deepEqual([...LOOK_KEYS].sort(), Object.keys(LOOKS).sort())
  assert.ok(LOOK_KEYS.includes(DEFAULT_LOOK))
})

test('the Creator Hub models and ground textures are in assets (npm run fantasy)', () => {
  for (const slug of Object.keys(FANTASY)) {
    assert.ok(existsSync(asset(`models/fantasy/${slug}.glb`)), `missing fantasy/${slug}.glb`)
    assert.ok(FANTASY_GLB[slug], `fantasyglb.ts lacks ${slug}`)
  }
  assert.ok(existsSync(asset('models/fantasy/FanstasyPack_TX.png')), 'the shared atlas')
  for (const k of Object.keys(FANTASY_FLOORS)) assert.ok(existsSync(asset(`textures/fantasy/${k}.jpg`)), `missing floor ${k}`)
})

for (const key of LOOK_KEYS) {
  const look = LOOKS[key]
  const parts = buildLookParts(L, look, SLAB, ARC_STEP)

  test(`${key}: parts cover every pad, tile at real size and stay off the ground`, () => {
    if (!look.top) return assert.equal(parts.length, 0)
    // Meshed pads (the Terrace ring) are one model, not parts: see the next test.
    const parted = L.PADS.filter((p) => !(p.mesh && look.top))
    const segs = parted.reduce((a, p) => a + (p.kind === 'box' ? 1 : Math.max(1, Math.ceil(Math.min(360, p.a1 - p.a0) / ARC_STEP))), 0)
    const tops = parts.filter((p) => p.role === 'top')
    assert.equal(tops.length, segs, 'a top for every pad segment')
    // No two overlapping tops share a plane (they'd flicker): neighbouring segments are staggered in height.
    for (const p of parted) if (p.kind === 'arc' && p.tier >= 0) assert.ok(tops.some((t) => Math.abs(t.y - p.y - 0.02) < 1e-6) && tops.some((t) => Math.abs(t.y - p.y - 0.045) < 1e-6), 'two heights per ring')
    for (const p of parts) {
      if (p.s.floor) {
        assert.ok(p.uv, `${p.role} part with a texture has UVs`)
        const tile = p.s.tile ?? 4
        assert.ok(Math.abs(p.uv![0] * tile - p.w) < 1e-6 && Math.abs(p.uv![1] * tile - p.h) < 1e-6, 'one repeat every `tile` m')
      }
      if (p.kind === 'box') assert.ok(p.y - p.h / 2 > 0.2, `an under layer at y ${p.y.toFixed(2)} touches the ground`)
      assert.ok(p.tier >= -2 && p.tier <= 3)
    }
    // The stepped underside is under floating tiers only.
    assert.ok(parts.filter((p) => p.role === 'under').every((p) => p.tier >= 0))
    assert.ok(undersideDepth(look, SLAB) < L.TIER_Y[0], 'the Terrace still floats over the ground')
  })
  test(`${key}: every platform model is built (npm run pads), the size of its arc, with a node per surface`, () => {
    // One model per platform: every arc of every tier is meshed (none left to the parts).
    if (look.top) assert.equal(padMeshes(L, look).length, L.PADS.filter((p) => p.tier >= 0).length, 'a model per platform')
    for (const spec of padMeshes(L, look)) {
      const p = spec.arc
      const file = asset(`models/${spec.model}.glb`)
      assert.ok(existsSync(file), `missing ${spec.model}.glb: run npm run pads`)
      const { json, bin } = readGlb(new Uint8Array(readFileSync(file)))
      const root = json.nodes[json.scenes[0].nodes[0]]
      assert.equal(root.name, spec.root)
      const kids = (root.children ?? []).map((i: number) => json.nodes[i].name)
      for (const n of spec.nodes) assert.ok(kids.includes(n.path.split('/')[1]), `${spec.model} has no ${n.path}`)
      // The top runs from the arcs' inner to their outer radius round CENTER (the model's origin) at y 0; the stepped
      // underside stops at undersideDepth (npm run pads after a change).
      const pos = (name: string) => json.accessors[json.meshes[json.nodes.find((x: any) => x.name === name).mesh].primitives[0].attributes.POSITION]
      const top = pos('top'), view = json.bufferViews[top.bufferView]
      const xyz = new Float32Array(bin.buffer.slice(bin.byteOffset + (view.byteOffset ?? 0) + (top.byteOffset ?? 0), bin.byteOffset + (view.byteOffset ?? 0) + (top.byteOffset ?? 0) + top.count * 12))
      const radii = Array.from({ length: top.count }, (_, k) => Math.hypot(xyz[k * 3], xyz[k * 3 + 2]))
      assert.ok(Math.abs(Math.max(...radii) - p.rOut) < 1e-3 && Math.abs(Math.min(...radii) - p.rIn) < 1e-3 && Math.abs(top.max[1]) < 1e-6, `${spec.model}: top spans r ${Math.min(...radii)}-${Math.max(...radii)}, not ${p.rIn}-${p.rOut}`)
      const deepest = Math.min(...spec.nodes.map((n) => pos(n.path.split('/')[1]).min[1]))
      // undersideDepth allows for the parts' 2.5 cm stagger, which one mesh doesn't need: within 3 cm, never deeper.
      const depth = undersideDepth(look, SLAB)
      assert.ok(-deepest <= depth + 1e-3 && depth + deepest < 0.03, `${spec.model}: ${-deepest} m deep, the look says ${depth}: run npm run pads`)
    }
  })

  test(`${key}: the level fits the scene's triangle budget with room for the fight`, () => {
    const { decor, clouds } = key === 'classic' ? buildDecor(L) : buildLookDecor(L, key as Exclude<LookKey, 'classic'>, FANTASY_GLB, undersideDepth(look, SLAB), look)
    const tris = new Map<string, number>()
    const trisOf = (m: string) => {
      if (!tris.has(m)) {
        const { json } = readGlb(new Uint8Array(readFileSync(asset(`models/${m}.glb`))))
        const per = json.meshes.map((x: any) => x.primitives.reduce((s: number, p: any) => s + (p.indices !== undefined ? json.accessors[p.indices].count : json.accessors[p.attributes.POSITION].count) / 3, 0))
        let n = 0
        const walk = (i: number) => { const nd = json.nodes[i]; if (nd.mesh !== undefined) n += per[nd.mesh]; (nd.children ?? []).forEach(walk) }
        json.scenes[json.scene ?? 0].nodes.forEach(walk)
        tris.set(m, n)
      }
      return tris.get(m)!
    }
    const meshes = [...padMeshes(L, look).map((m) => m.model), pathMesh(L, look)?.model, ...(look.swamp ?? [])].filter((m): m is string => !!m)
    const models = [...decor, ...clouds].reduce((a, d) => a + trisOf(d.m), 0) + meshes.reduce((a, m) => a + trisOf(m), 0)
    const prims = parts.reduce((a, p) => a + (p.kind === 'box' ? 12 : 4), 0)
    // The fight's own models and primitives (the Titan, 8 Shardlings, potions, discs, rings, the wisp): ~35k.
    const total = models + prims + 35_000
    const budget = 10_000 * L.SCENE_SIZE / 16 * ((L.SCENE_SIZE - L.SCENE_MIN_Z) / 16)
    assert.ok(total <= 0.8 * budget, `${key}: ${Math.round(total)} triangles of ${budget} (keep 20 % spare)`)
  })
}

test('the default look runs from day into night as the fight climbs', () => {
  const look = LOOKS[DEFAULT_LOOK]
  const skies = [0, 1, 2, 3].map((t) => skyAt(look, t))
  for (let t = 1; t < 4; t++) assert.ok(skies[t].time > skies[t - 1].time, `tier ${t} is later in the day`)
  assert.equal(skies[0].time, look.sky.time, 'the Terrace has the look\'s own sky')
  assert.ok(skies[0].time <= 17 * 3600 && skies[3].time >= 21 * 3600, 'afternoon on the Terrace, night on the Crown')
  const lum = (c: number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
  assert.ok(lum(skies[3].fog) < lum(skies[0].fog), 'the haze darkens')
  // A look without a dusk keeps one sky.
  assert.deepEqual(skyAt(LOOKS.classic, 3).time, LOOKS.classic.sky.time)
})
