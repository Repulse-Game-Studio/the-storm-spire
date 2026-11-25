// The Tempest Titan's size and placement against the arena (look.ts TITAN, its measured silhouette, layout.ts),
// the hit volume against the weak-spot rule, and the clip and glow data the runtime reads.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CENTER, PADS, TIER_Y } from '../src/spire/layout.ts'
import { SLAB } from '../src/spire/arena.ts'
import { eyeCoreOffset } from '../src/spire/rules.ts'
import { T } from '../src/spire/tuning.ts'
import { openRadius, silhouetteRadius, TITAN, TITAN_CLIPS, TITAN_GLOW, TITAN_GLOWS, TITAN_KINDS, TITAN_PHASE_SEAMS } from '../src/spire/look.ts'

const s = TITAN.scale
const S = TITAN.silhouette
const widest = Math.max(...S.radii)
/** Room between the boss and the nearest pad edge (m). */
const MARGIN = 0.05
/** Core heights it hovers at: over each tier, and sunk for the Overload (tiers 0-2: there's no Overload on the Crown). */
const hover = (t: number) => TIER_Y[t] + T.EYE_ABOVE
const sunk = (t: number) => TIER_Y[t] + T.OVERLOAD_HOVER

/** The widest the boss gets (m, scaled) between world heights y0 and y1 with its core at height `core`. */
const reach = (core: number, y0: number, y1: number) => silhouetteRadius((y0 - core) / s, (y1 - core) / s) * s

test('the head stays under the 81 m ceiling over the Crown', () => {
  assert.ok(hover(3) + S.top * s < 81)
  assert.ok(S.top > 2.5 && S.bottom < -7, 'silhouette looks like the model (head ~+3 m, funnel tip ~-7.7 m)')
})

test('hovering, nothing pokes through any tier: every slab it reaches is clear of it', () => {
  const cores = [...TIER_Y.map((_, t) => hover(t)), ...[0, 1, 2].map(sunk)]
  for (const core of cores) {
    TIER_Y.forEach((y, u) => {
      const r = reach(core, y - SLAB, y)
      assert.ok(r + MARGIN < openRadius(PADS, u, CENTER), `core at ${core} m: ${r.toFixed(2)} m wide at tier ${u}'s slab (open ${openRadius(PADS, u, CENTER).toFixed(2)} m)`)
    })
  }
})

test('rising to the next tier, the whole body fits through its open centre', () => {
  for (let t = 0; t < TIER_Y.length - 1; t++) {
    // It rises from the Overload height (or the hover) on tier t to the hover over tier t + 1, through t + 1's slab.
    assert.ok(sunk(t) + S.top * s < TIER_Y[t + 1] - SLAB && hover(t + 1) + S.bottom * s > TIER_Y[t + 1], 'it passes the whole slab')
    assert.ok(widest * s + MARGIN < openRadius(PADS, t + 1, CENTER), `tier ${t + 1}: ${(widest * s).toFixed(2)} m vs ${openRadius(PADS, t + 1, CENTER).toFixed(2)} m`)
  }
})

test('out of reach: nothing of it within 3 m above the fight tier floor, except over the open centre', () => {
  TIER_Y.forEach((y, t) => {
    for (const core of t < 3 ? [hover(t), sunk(t)] : [hover(t)]) assert.ok(reach(core, y, y + 3) + MARGIN < openRadius(PADS, t, CENTER), `tier ${t}, core at ${core}`)
  })
  // The funnel tip hangs above the fight tier when it hovers (over the Terrace 1.4 m above its height, 19.5 m out).
  for (let t = 0; t < TIER_Y.length; t++) assert.ok(hover(t) + S.bottom * s > TIER_Y[t] + 1)
  // Sunk for an Overload over the Terrace, the funnel stays out of the ground (the overload clips reach 8.05 m below
  // the core at scale 1, a bit lower than the idle silhouette).
  assert.ok(sunk(0) - 8.05 * s > 0.2)
})

test('hit volume: the weak-spot zone lands on the core, inside the body sphere', () => {
  assert.ok(Math.abs(TITAN.bodyBack - eyeCoreOffset(T.EYE_RADIUS, T.EYE_CORE_RADIUS)) < 1e-9)
  assert.ok(TITAN.bodyBack + T.EYE_CORE_RADIUS <= T.EYE_RADIUS)
  // The sphere reaches past the core's front (0.37 m at scale 1) but not far: shots that miss the chest by more
  // than ~1 m in front of it still miss.
  assert.ok(T.EYE_RADIUS - TITAN.bodyBack > 0.37 * s && T.EYE_RADIUS - TITAN.bodyBack < 1.5)
  // The core (1.34 x 1.79 m at scale 1) is about the size of the weak-spot zone.
  assert.ok(Math.abs(1.34 * s - 2 * T.EYE_CORE_RADIUS) < 0.4)
})

test('clips: every attack kind has windup, charge and fire; loops as in the contract', () => {
  assert.deepEqual([...TITAN_KINDS].sort(), Object.keys(T.CAST_SECONDS).sort())
  for (const k of TITAN_KINDS) {
    assert.deepEqual(TITAN_CLIPS[`windup_${k}`], { loop: false, seconds: 0.6 })
    assert.equal(TITAN_CLIPS[`charge_${k}`].loop, true)
    assert.equal(TITAN_CLIPS[`fire_${k}`].loop, false)
  }
  assert.equal(Object.keys(TITAN_CLIPS).length, 25)
  for (const c of ['idle', 'idle_enraged', 'overload'] as const) assert.equal(TITAN_CLIPS[c].loop, true)
  for (const c of ['hit', 'overload_in', 'overload_out', 'death'] as const) assert.equal(TITAN_CLIPS[c].loop, false)
  assert.ok(TITAN.deathShrinkSeconds < TITAN_CLIPS.death.seconds)
})

test('glow: unique node paths from the root, every slot present, phase 1 rests on the baked cyan', () => {
  const paths = TITAN_GLOW.map((g) => g.path)
  assert.equal(new Set(paths).size, paths.length)
  for (const p of paths) assert.ok(p.startsWith(`${TITAN.root}/`) && !p.endsWith('/'))
  for (const slot of ['core', 'eyes', 'seams']) assert.ok(TITAN_GLOW.some((g) => g.slot === slot))
  assert.equal(TITAN_PHASE_SEAMS.length, T.STORM_PHASES.length)
  assert.equal(TITAN_PHASE_SEAMS[0], null)
  for (const g of [...TITAN_PHASE_SEAMS.slice(1), TITAN_GLOWS.enraged, TITAN_GLOWS.hit, TITAN_GLOWS.dim, TITAN_GLOWS.death]) {
    assert.ok(g && g.intensity > 0 && g.color.every((c) => c >= 0 && c <= 1))
  }
})
