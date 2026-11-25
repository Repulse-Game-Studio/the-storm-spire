import { test } from 'node:test'
import assert from 'node:assert/strict'
import { T } from '../src/spire/tuning.ts'
import { cycleTint, WISP_COLOURS, WISP_LOOK, wispEvolutions, wispPath, wispTier } from '../src/spire/wisplook.ts'

test('the wisp follows the path chosen at level 2 (gold before it)', () => {
  assert.equal(wispPath({}), 'base')
  assert.equal(wispPath({ sunfire: 1 }), 'sunfire')
  assert.equal(wispPath({ prism: 1, refract: 2 }), 'prism')
  assert.equal(wispPath({ swarm: 1 }), 'swarm')
  assert.deepEqual(Object.fromEntries(Object.entries(WISP_COLOURS).map(([k, c]) => [k, c.look])), { base: 'comet', sunfire: 'comet', prism: 'shard', swarm: 'mote' })
})

test('power tiers: one per two wisp-talent ranks (the aspect itself is the colour, not a tier), capped', () => {
  assert.equal(wispTier({}, T.TALENTS), 0)
  assert.equal(wispTier({ sunfire: 1, wispedge: 1 }, T.TALENTS), 0)
  assert.equal(wispTier({ sunfire: 1, wispedge: 2 }, T.TALENTS), 1)
  assert.equal(wispTier({ wispedge: 3, wisphaste: 3, keen: 3 }, T.TALENTS), WISP_LOOK.TIER_MAX)
  assert.equal(wispTier({ quickwick: 3, tallowskin: 3 }, T.TALENTS), 0, 'non-wisp cards never count')
  assert.equal(wispEvolutions({ chainspark: 1, constellation: 1 }, T.TALENTS), 2)
  assert.equal(wispEvolutions({ splitspark: 2 }, T.TALENTS), 0)
})

test('wisp colours stay out of the danger hues (red lightning, orange sweep): every channel of green >= 0.6', () => {
  for (const [path, c] of Object.entries(WISP_COLOURS))
    for (const [k, rgb] of [['core', c.core], ['halo', c.halo], ['bolt', c.bolt], ['trail', c.trail], ...(c.cycle ?? []).map((x, i) => [`cycle${i}`, x])] as [string, number[]][])
      assert.ok(rgb[1] >= 0.6 && rgb.every((v) => v >= 0 && v <= 1), `${path}.${k} = ${rgb}`)
})

test("Prism's drift stays between its tints and only moves in steps", () => {
  const cyc = WISP_COLOURS.prism.cycle!
  for (let t = -3; t < 20; t += 0.07) {
    const c = cycleTint(cyc, t)
    for (let i = 0; i < 3; i++) assert.ok(c[i] >= Math.min(...cyc.map((x) => x[i])) - 1e-9 && c[i] <= Math.max(...cyc.map((x) => x[i])) + 1e-9)
  }
  const seen = new Set<string>()
  for (let t = 0; t < WISP_LOOK.PRISM_CYCLE; t += 0.01) seen.add(cycleTint(cyc, t).join())
  assert.equal(seen.size, WISP_LOOK.PRISM_STEPS)
})
