import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  PADS, SHELTERS, BLOCKERS, VENTS, ventLanding, RUNE_SPOTS, ENTRIES, SPAWN, GATE, TERRACE_START, GATE_BEAM,
  TIER_Y, TIER_NAMES, CENTER, SCENE_SIZE, SCENE_MIN_Z, RIM_WALL_H, tierInnerR, tierOuterR, PRACTICE_CRYSTALS, CAMP_ROUTE, CAMP_PATH_W, VENT_LIDS,
} from '../src/spire/layout.ts'
import { TITAN, titanHover, titanScale } from '../src/spire/look.ts'
import { SLAB } from '../src/spire/arena.ts'
import { padContains, padUnder, segmentBlocked, solidAt } from '../src/spire/rules.ts'
import { T } from '../src/spire/tuning.ts'

const onTier = (tier: number, x: number, z: number) => PADS.some((p) => p.tier === tier && padContains(p, x, z))

test('constants', () => {
  assert.deepEqual(TIER_Y, [4, 16, 28, 40])
  for (let i = 1; i < TIER_Y.length; i++) assert.equal(TIER_Y[i] - TIER_Y[i - 1], 12)
  assert.equal(TIER_NAMES.length, 4)
  assert.equal(SCENE_SIZE, 96)
  assert.deepEqual(CENTER, { x: 48, z: 48 })
})

test('open centre: no pad or blocker at the arena centre, the Crown is still a ring', () => {
  for (const y of [0, ...TIER_Y]) assert.equal(padUnder(PADS, { x: CENTER.x, y: y + 0.1, z: CENTER.z }, 0.3), null)
  assert.ok(!segmentBlocked({ x: CENTER.x, y: 0, z: CENTER.z }, { x: CENTER.x, y: 80, z: CENTER.z }, BLOCKERS))
  const crown = PADS.filter((p) => p.tier === 3)
  assert.equal(crown.length, 1)
  assert.ok(crown[0].kind === 'arc' && crown[0].rIn === 38 && crown[0].rOut === 44 && crown[0].a1 - crown[0].a0 >= 360)
})

test('everything fits the 96 x 112 m scene and under 81 m', (t) => {
  for (const p of PADS) {
    if (p.kind === 'arc') {
      assert.ok(CENTER.x - p.rOut >= 0 && CENTER.x + p.rOut <= SCENE_SIZE, 'arc in scene')
      assert.ok(p.y < 81)
    } else {
      const ext = (Math.abs(p.w * Math.cos((p.yawDeg * Math.PI) / 180)) + Math.abs(p.d * Math.sin((p.yawDeg * Math.PI) / 180))) / 2
      const extz = (Math.abs(p.w * Math.sin((p.yawDeg * Math.PI) / 180)) + Math.abs(p.d * Math.cos((p.yawDeg * Math.PI) / 180))) / 2
      assert.ok(p.x - ext >= 0 && p.x + ext <= SCENE_SIZE && p.z - extz >= SCENE_MIN_Z && p.z + extz <= SCENE_SIZE, 'box in scene')
      assert.ok(p.y < 81)
    }
  }
  // The eye over the Crown (its hit sphere grows with it) and the Skyfall sky plate both stay under the 81 m ceiling.
  const s3 = titanScale(3)
  assert.ok(TIER_Y[3] + titanHover(s3) + (T.EYE_RADIUS * s3) / TITAN.scale < 81)
  assert.ok(T.SKYFALL_SKY_Y < 81)
})

test('the Bowl: each tier starts further out than the one below ends, so no tier roofs another', () => {
  for (let t = 1; t < TIER_Y.length; t++) {
    assert.ok(tierInnerR(t) > tierOuterR(t - 1) + 1, `tier ${t} starts at ${tierInnerR(t)} m, tier ${t - 1} ends at ${tierOuterR(t - 1)} m`)
    assert.ok(tierOuterR(t) - tierInnerR(t) >= 6, `tier ${t} is at least 6 m deep`)
  }
  assert.ok(tierInnerR(0) >= 6, 'the Terrace rings a pit the Titan hangs in')
})

test('no shelters: nothing on the tiers blocks the eye (removed by design, layout.ts)', () => {
  assert.equal(SHELTERS.length, 0)
  assert.equal(BLOCKERS.length, 0)
})

test('vents sit on their tier', () => {
  for (let i = 0; i <= 2; i++) {
    const v = VENTS.filter((x) => x.tier === i && x.to === i + 1)
    assert.ok(v.length >= 2, `tier ${i} vents`)
    for (const e of v) assert.ok(onTier(i, e.x, e.z), `vent ${i} at ${e.x},${e.z}`)
  }
  assert.ok(!VENTS.some((x) => x.tier < 0), 'no base-camp vent: the trail is walked')
})

test('a vent sits in the middle of its platform: across its width, and along its arc', () => {
  const off = (a: number, b: number) => Math.abs((((a - b) % 360) + 540) % 360 - 180)
  for (const v of VENTS) {
    const own = PADS.find((p) => p.tier === v.tier && p.kind === 'arc')!
    if (own.kind === 'arc') assert.ok(Math.abs(Math.hypot(v.x - CENTER.x, v.z - CENTER.z) - (own.rIn + own.rOut) / 2) < 1e-6, `tier ${v.tier} vent off its platform's middle radius`)
    const arcs = PADS.filter((p): p is Extract<(typeof PADS)[number], { kind: 'arc' }> => p.tier === v.tier && p.kind === 'arc' && p.a1 - p.a0 < 360)
    if (!arcs.length) continue // a full ring has no middle
    const deg = (Math.atan2(v.z - CENTER.z, v.x - CENTER.x) * 180) / Math.PI
    const near = Math.min(...arcs.map((p) => off(deg, (p.a0 + p.a1) / 2)))
    assert.ok(near < 0.01, `the tier ${v.tier} vent at ${deg.toFixed(1)} deg is ${near.toFixed(1)} deg off its arc's middle`)
  }
})

test('entries and runes are on pads of their tier', () => {
  for (let t = 0; t < 4; t++) {
    assert.ok(ENTRIES[t].length >= 2)
    for (const e of ENTRIES[t]) assert.equal(padUnder(PADS, e, 0.3)?.tier, t)
    assert.ok(RUNE_SPOTS.filter((r) => r.tier === t).length >= 4)
  }
  for (const r of RUNE_SPOTS) assert.ok(onTier(r.tier, r.x, r.z), 'rune')
  assert.ok(onTier(0, TERRACE_START.x, TERRACE_START.z))
})

test('approach leads from SPAWN to GATE', () => {
  assert.ok(onTier(-1, SPAWN.x, SPAWN.z))
  assert.ok(SPAWN.z < 0 && SPAWN.z > SCENE_MIN_Z, 'the camp is in the south row')
  assert.ok(GATE.z - SPAWN.z >= 18, 'a walk up to the trail')
  assert.ok(onTier(0, GATE.x, GATE.z))
  const ap = PADS.filter((p) => p.tier === -1)
  assert.ok(ap.every((p) => p.kind === 'box'))
  const boxes = ap.filter((p): p is Extract<typeof p, { kind: 'box' }> => p.kind === 'box').sort((a, b) => a.y - b.y)
  assert.ok(boxes.length >= 3)
  // Two pads touch when a point on one's outline (sampled, rotated boxes) lies on the other (with 0.3 m of slack).
  const outline = (p: (typeof boxes)[0]) => {
    const c = Math.cos((p.yawDeg * Math.PI) / 180), sn = Math.sin((p.yawDeg * Math.PI) / 180)
    const pts: { x: number; z: number }[] = []
    for (let k = 0; k <= 20; k++) {
      const u = (k / 20 - 0.5) * p.w, v = (k / 20 - 0.5) * p.d
      for (const [lx, lz] of [[u, -p.d / 2], [u, p.d / 2], [-p.w / 2, v], [p.w / 2, v]]) pts.push({ x: p.x + lx * c - lz * sn, z: p.z + lx * sn + lz * c })
    }
    return pts
  }
  const touch = (a: (typeof boxes)[0], b: (typeof boxes)[0]) => outline(a).some((q) => padContains(b, q.x, q.z, 0.3)) || outline(b).some((q) => padContains(a, q.x, q.z, 0.3))
  // Walk it: from the spawn pad, through touching pads, every climb a single jump, to the top step.
  const start = padUnder(PADS, SPAWN, 0.3)
  assert.ok(start && start.tier === -1 && start.kind === 'box')
  const last = boxes[boxes.length - 1]
  const seen = new Set([start])
  const todo = [start]
  while (todo.length) {
    const p = todo.pop()!
    for (const q of boxes) if (!seen.has(q) && touch(p as (typeof boxes)[0], q) && q.y - p.y <= 0.8 + 1e-9) (seen.add(q), todo.push(q))
  }
  assert.ok(seen.has(last), 'the top step is reachable from the spawn, a single jump at a time')
  assert.ok(seen.size === boxes.length, `every approach pad is on the walk (${seen.size} of ${boxes.length})`)
  assert.ok(TIER_Y[0] - last.y <= 0.8 + 1e-9, 'last step to terrace is a single jump')
  // The stair is walked: from any approach pad, the next pad up that it really meets is a step the avatar walks up
  // (0.4 m at most; 0.25 m is comfortable). On a curve a step's box reaches on under the one after next at the inner
  // edge (the treads narrow there, like a spiral stair's), so only the next one up counts.
  const meet = (a: (typeof boxes)[0], b: (typeof boxes)[0]) => outline(a).some((q) => padContains(b, q.x, q.z, 0.02)) || outline(b).some((q) => padContains(a, q.x, q.z, 0.02))
  for (const p of boxes) {
    const up = boxes.filter((q) => q.y > p.y + 1e-9 && meet(p, q))
    if (!up.length) continue
    const next = Math.min(...up.map((q) => q.y))
    assert.ok(next - p.y <= 0.25 + 1e-9, `a ${(next - p.y).toFixed(2)} m step up from (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`)
  }
  // Its far end (along its own heading: the path curves), just inside.
  const yaw = (last.yawDeg * Math.PI) / 180
  const edge = { x: last.x - Math.sin(yaw) * (last.d / 2 - 0.2), z: last.z + Math.cos(yaw) * (last.d / 2 - 0.2) }
  assert.ok(onTier(0, edge.x, edge.z), 'last approach pad overlaps terrace')
})

test('no two overlapping approach pads share a top height (their textured tops would z-fight)', () => {
  const boxes = PADS.filter((p): p is Extract<(typeof PADS)[number], { kind: 'box' }> => p.tier === -1 && p.kind === 'box')
  // Sample each pad's top on a grid (inset 5 cm) and look for another pad at the same height covering the point.
  for (const a of boxes) {
    const c = Math.cos((a.yawDeg * Math.PI) / 180), sn = Math.sin((a.yawDeg * Math.PI) / 180)
    for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) {
      const lx = (i / 12 - 0.5) * (a.w - 0.1), lz = (j / 12 - 0.5) * (a.d - 0.1)
      const x = a.x + lx * c - lz * sn, z = a.z + lx * sn + lz * c
      for (const b of boxes) {
        if (b === a || Math.abs(b.y - a.y) >= 0.005) continue
        assert.ok(!padContains(b, x, z, -0.05), `approach pads at (${a.x.toFixed(1)}, ${a.z.toFixed(1)}) and (${b.x.toFixed(1)}, ${b.z.toFixed(1)}) overlap at y ${a.y}`)
      }
    }
  }
})

test('the practice crystals stand beside the path, off it, within the wisp\'s reach from it', () => {
  assert.ok(PRACTICE_CRYSTALS.length >= 2)
  const route = CAMP_ROUTE
  const toRoute = (x: number, z: number) =>
    Math.min(...route.slice(1).map((b, k) => {
      const a = route[k], dx = b.x - a.x, dz = b.z - a.z
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)))
      return Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t))
    }))
  for (const c of PRACTICE_CRYSTALS) {
    const d = toRoute(c.x, c.z)
    assert.ok(d > CAMP_PATH_W / 2 + 0.8, `crystal at ${c.x},${c.z} is on the path (${d.toFixed(1)} m)`)
    assert.ok(d < T.PRACTICE_RANGE - 3, `crystal at ${c.x},${c.z} is out of the wisp's reach from the path`)
    assert.equal(padUnder(PADS, { x: c.x, y: 0.2, z: c.z }, 0.3), null, 'on the ground, not on a pad')
  }
  // The route is the forest walk and the stair: long enough to read the kit card (the 12 m stair is climbed slower
  // than the flat path, so 36 m takes about as long as the old 43 m flat walk).
  const len = route.slice(1).reduce((t, b, k) => t + Math.hypot(b.x - route[k].x, b.z - route[k].z), 0)
  assert.ok(len >= 36, `the camp route is ${len.toFixed(1)} m`)
})

test('vent lids stop the overshoot without blocking a lift or the tier above', () => {
  assert.equal(VENT_LIDS.length, VENTS.length)
  VENTS.forEach((v, i) => {
    const lid = VENT_LIDS[i]
    const land = TIER_Y[v.to]
    assert.ok(lid.y - land >= 5, 'head room on the landing (a double jump clears a tall ring)')
    assert.ok(lid.y < land + 12 - SLAB - 3, 'well under the tier above: the lift can never carry you up to it')
    assert.ok(Math.hypot(lid.x - v.x, lid.z - v.z) + v.r < lid.r, 'the lid covers its whole vent column')
    // No lid crosses another vent's lift (its column runs from its tier up to 2 m over its destination).
    for (const w of VENTS) {
      if (lid.y < w.y || lid.y > TIER_Y[w.to] + 2) continue
      assert.ok(Math.hypot(lid.x - w.x, lid.z - w.z) > lid.r + w.r, `the lid over vent ${i} cuts the lift at ${w.x.toFixed(1)},${w.z.toFixed(1)}`)
    }
  })
})

// ---- footprint clearance (vent columns) ----
const circleHitsShape = (cx: number, cz: number, r: number, s: (typeof BLOCKERS)[number]) => {
  if (s.kind === 'cyl') return Math.hypot(cx - s.x, cz - s.z) < r + s.r
  const { lx, lz } = (() => {
    const c = Math.cos((s.yawDeg * Math.PI) / 180), sn = Math.sin((s.yawDeg * Math.PI) / 180)
    const dx = cx - s.x, dz = cz - s.z
    return { lx: dx * c + dz * sn, lz: -dx * sn + dz * c }
  })()
  const qx = Math.max(-s.w / 2, Math.min(s.w / 2, lx)), qz = Math.max(-s.d / 2, Math.min(s.d / 2, lz))
  return Math.hypot(lx - qx, lz - qz) < r
}

test('no vent column intersects a shelter footprint in its y-span', () => {
  for (const v of VENTS) {
    const top = TIER_Y[v.to] + 2
    for (const b of BLOCKERS) {
      if (b.y1 < v.y || b.y0 > top) continue
      assert.ok(!circleHitsShape(v.x, v.z, v.r, b), `vent ${v.tier}->${v.to} at ${v.x.toFixed(1)},${v.z.toFixed(1)} hits a blocker`)
    }
  }
})

test('every climbing vent clears its destination pads, and its toss lands on one', () => {
  for (const v of VENTS) {
    for (let a = 0; a < 360; a += 15) {
      for (const k of [0.3, 0.7, 0.98]) {
        const x = v.x + v.r * k * Math.cos((a * Math.PI) / 180), z = v.z + v.r * k * Math.sin((a * Math.PI) / 180)
        const hit = PADS.some((p) => p.tier === v.to && p.y > v.y && padContains(p, x, z))
        assert.ok(!hit, `vent ${v.tier}->${v.to} at ${v.x.toFixed(1)},${v.z.toFixed(1)} overlaps a destination pad at ${x.toFixed(1)},${z.toFixed(1)}`)
      }
    }
    // The toss at the top sets you down on the next tier, a little past its inner edge, with room to spare.
    const land = ventLanding(v)
    assert.ok(PADS.some((p) => p.tier === v.to && padContains(p, land.x, land.z, -1)), `vent ${v.tier}->${v.to} lands off tier ${v.to} at ${land.x.toFixed(1)},${land.z.toFixed(1)}`)
    assert.ok(land.dist > 0 && land.dist < 10, `vent ${v.tier}->${v.to}: a ${land.dist.toFixed(1)} m toss`)
  }
})

// ---- Cover with the eye hovering over the centre (TIER_Y + titanHover at that tier's size) ----
const eyeOver = (t: number) => ({ x: CENTER.x, y: TIER_Y[t] + titanHover(titanScale(t)), z: CENTER.z })
const partsOf = (s: (typeof SHELTERS)[number]) => (s.back ? [s.shape, s.back] : [s.shape])
/** Standing inside a shelter part that reaches the floor (a wall) isn't possible. */
const inWall = (t: number, x: number, z: number) =>
  SHELTERS.some((s) => s.tier === t && partsOf(s).some((b) => b.y0 <= TIER_Y[t] + 0.5 && circleHitsShape(x, z, 0.01, b)))
const boxLocal = (b: Extract<(typeof BLOCKERS)[number], { kind: 'box' }>, x: number, z: number) => {
  const c = Math.cos((b.yawDeg * Math.PI) / 180), sn = Math.sin((b.yawDeg * Math.PI) / 180)
  const dx = x - b.x, dz = z - b.z
  return { lx: dx * c + dz * sn, lz: -dx * sn + dz * c }
}

test('every point under an arch or slab roof is hidden from the eye (feet + 1 m chest)', () => {
  for (const s of SHELTERS) {
    if (!s.back || s.shape.kind !== 'box') continue
    const r = s.shape
    let n = 0
    for (let x = r.x - 6; x <= r.x + 6; x += 0.25) for (let z = r.z - 6; z <= r.z + 6; z += 0.25) {
      const { lx, lz } = boxLocal(r, x, z)
      if (Math.abs(lx) > r.w / 2 - 0.05 || Math.abs(lz) > r.d / 2 - 0.05) continue // under the roof
      if (inWall(s.tier, x, z) || padUnder(PADS, { x, y: TIER_Y[s.tier] + 0.1, z }, 0.3)?.tier !== s.tier) continue
      n++
      assert.ok(segmentBlocked(eyeOver(s.tier), { x, y: TIER_Y[s.tier] + 1, z }, BLOCKERS), `${s.look} t${s.tier}: ${x.toFixed(2)},${z.toFixed(2)} is visible`)
    }
    assert.ok(n > 100, `${s.look} t${s.tier}: only ${n} points under the roof`)
    // The roof centre itself, explicitly.
    assert.ok(segmentBlocked(eyeOver(s.tier), { x: r.x, y: TIER_Y[s.tier] + 1, z: r.z }, BLOCKERS))
  }
})

test('the back wall faces the centre: the open side of a lean-to faces outward', () => {
  for (const s of SHELTERS) {
    if (!s.back) continue
    const roofR = Math.hypot(s.shape.x - CENTER.x, s.shape.z - CENTER.z)
    const backR = Math.hypot(s.back.x - CENTER.x, s.back.z - CENTER.z)
    assert.ok(backR < roofR, `${s.look} t${s.tier}: back wall is not on the inner side`)
    assert.equal(s.back.y0, TIER_Y[s.tier])
    assert.equal(s.back.y1, s.shape.y1)
  }
})

test('at least 8 m^2 of floor behind each parapet and stub wall', () => {
  const step = 0.25
  for (const s of SHELTERS) {
    if (s.back) continue
    const k = s.shape
    let safe = 0
    for (let x = k.x - 10; x <= k.x + 10; x += step) for (let z = k.z - 10; z <= k.z + 10; z += step) {
      if (padUnder(PADS, { x, y: TIER_Y[s.tier] + 0.1, z }, 0.3)?.tier !== s.tier || inWall(s.tier, x, z)) continue
      if (segmentBlocked(eyeOver(s.tier), { x, y: TIER_Y[s.tier] + T.FEET_OFFSET, z }, [k])) safe += step * step
    }
    assert.ok(safe >= 8, `${s.look} t${s.tier} at ${k.x.toFixed(1)},${k.z.toFixed(1)}: only ${safe} m^2 behind it`)
  }
})

test('no rune spot, entry pad, vent or the Terrace start sits in a shelter wall', () => {
  const walls = (t: number) => SHELTERS.filter((s) => s.tier === t).flatMap(partsOf).filter((b) => b.y0 <= TIER_Y[t] + 0.5)
  const clear = (t: number, x: number, z: number, r: number, what: string) => {
    for (const b of walls(t)) assert.ok(!circleHitsShape(x, z, r, b), `${what} t${t} at ${x.toFixed(1)},${z.toFixed(1)} hits a wall`)
  }
  for (const s of RUNE_SPOTS) clear(s.tier, s.x, s.z, T.RUNE_RADIUS, 'rune')
  ENTRIES.forEach((list, t) => list.forEach((e) => clear(t, e.x, e.z, 0.5, 'entry')))
  for (const v of VENTS) if (v.tier >= 0) clear(v.tier, v.x, v.z, v.r, 'vent')
  clear(0, TERRACE_START.x, TERRACE_START.z, 0.5, 'Terrace start')
})

test('gate beam sits on the gate, inside the scene and under 81 m', () => {
  assert.equal(GATE_BEAM.x, GATE.x)
  assert.equal(GATE_BEAM.z, GATE.z)
  assert.ok(GATE_BEAM.y + GATE_BEAM.h < 81)
  assert.ok(GATE_BEAM.r < GATE.w / 2) // between the gate posts
})

test('the cliff wall hides the ground outside from every tier', () => {
  // Eye height on the top tier (feet + 1.8 m) plus a margin for a jump: the wall's top must be above it, so every line
  // of sight past the edge goes up into the sky.
  assert.ok(RIM_WALL_H >= TIER_Y[TIER_Y.length - 1] + 1.8 + 3, `wall ${RIM_WALL_H} m vs the Crown eye`)
})
