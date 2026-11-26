// The Tempest Titan's size and placement against the arena (look.ts TITAN, its measured silhouette, layout.ts),
// the hit volume against the weak-spot rule, and the clip and glow data the runtime reads.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CENTER, PADS, TIER_Y } from '../src/spire/layout.ts'
import { SLAB } from '../src/spire/arena.ts'
import { eyeCoreOffset } from '../src/spire/rules.ts'
import { T } from '../src/spire/tuning.ts'
import { openRadius, silhouetteRadius, TITAN, titanHover, titanScale, titanSunk, TITAN_CLIPS, TITAN_GLOW, TITAN_GLOWS, TITAN_KINDS, TITAN_PHASE_SEAMS } from '../src/spire/look.ts'

/** The reference scale the hit volume is measured at (the boss is shown at titanScale(tier)). */
const s = TITAN.scale
const S = TITAN.silhouette
const widest = Math.max(...S.radii)
/** Room between the boss and the nearest pad edge (m). */
const MARGIN = 0.05
const sz = (t: number) => titanScale(t)
/** Core heights it hovers at: over each tier, and sunk for the Overload (tiers 0-2: there's no Overload on the Crown). */
const hover = (t: number) => TIER_Y[t] + titanHover(sz(t))
const sunk = (t: number) => TIER_Y[t] + titanSunk(sz(t), TIER_Y[t])

/** The widest the boss gets (m) at scale `k` between world heights y0 and y1 with its core at height `core`. */
const reach = (core: number, k: number, y0: number, y1: number) => silhouetteRadius((y0 - core) / k, (y1 - core) / k) * k

test('it grows as it climbs, and its head stays under the 81 m ceiling over every tier', () => {
  assert.equal(TITAN.tierScale.length, TIER_Y.length)
  for (let t = 1; t < TIER_Y.length; t++) assert.ok(sz(t) > sz(t - 1), `tier ${t} is bigger than tier ${t - 1}`)
  for (let t = 0; t < TIER_Y.length; t++) {
    assert.ok(hover(t) + S.top * sz(t) < 81, `over tier ${t} its head is at ${(hover(t) + S.top * sz(t)).toFixed(1)} m`)
    assert.ok(hover(t) + TITAN.reachTop * sz(t) <= 81, `over tier ${t} its raised arms reach ${(hover(t) + TITAN.reachTop * sz(t)).toFixed(1)} m`)
  }
  assert.ok(S.top > 2.5 && S.bottom < -7, 'silhouette looks like the model (head ~+3 m, funnel tip ~-7.7 m)')
})

test('it fills each ring nicely: from the Gallery up its widest point spans 40-60 % of the open centre', () => {
  for (let t = 1; t < TIER_Y.length; t++) {
    const fill = (widest * sz(t)) / openRadius(PADS, t, CENTER)
    assert.ok(fill >= 0.4 && fill <= 0.6, `tier ${t}: ${(fill * 100).toFixed(0)} %`)
  }
})

test('hovering, nothing pokes through any tier: every slab it reaches is clear of it', () => {
  const poses = [...TIER_Y.map((_, t) => ({ core: hover(t), k: sz(t) })), ...[0, 1, 2].map((t) => ({ core: sunk(t), k: sz(t) }))]
  for (const { core, k } of poses) {
    TIER_Y.forEach((y, u) => {
      const r = reach(core, k, y - SLAB, y)
      assert.ok(r + MARGIN < openRadius(PADS, u, CENTER), `core at ${core} m: ${r.toFixed(2)} m wide at tier ${u}'s slab (open ${openRadius(PADS, u, CENTER).toFixed(2)} m)`)
    })
  }
})

test('rising to the next tier (and growing on the way), the whole body fits through its open centre', () => {
  for (let t = 0; t < TIER_Y.length - 1; t++) {
    // It rises from the Overload height on tier t to the hover over tier t + 1, through t + 1's slab (its funnel
    // stays down in it); it grows from sz(t) to sz(t + 1) on the way, so the bigger size is the one that has to fit.
    assert.ok(widest * sz(t + 1) + MARGIN < openRadius(PADS, t + 1, CENTER), `tier ${t + 1}: ${(widest * sz(t + 1)).toFixed(2)} m vs ${openRadius(PADS, t + 1, CENTER).toFixed(2)} m`)
  }
})

test('out of reach: nothing of it within 3 m above the fight tier floor, except over the open centre', () => {
  TIER_Y.forEach((y, t) => {
    for (const core of t < 3 ? [hover(t), sunk(t)] : [hover(t)]) assert.ok(reach(core, sz(t), y, y + 3) + MARGIN < openRadius(PADS, t, CENTER), `tier ${t}, core at ${core}`)
  })
  // Over the Terrace the funnel hangs in the pit, clear of the ground.
  assert.ok(hover(0) + S.bottom * sz(0) > 0.5)
  // Sunk for an Overload over the Terrace, the funnel (down in the pit) stays out of the ground.
  assert.ok(sunk(0) - TITAN.overloadBottom * sz(0) > 0.2)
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
