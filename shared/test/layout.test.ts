import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  PADS, SHELTERS, BLOCKERS, VENTS, RUNE_SPOTS, ENTRIES, SPAWN, GATE, TERRACE_START, SIGNS, GATE_BEAM,
  TIER_Y, TIER_NAMES, CENTER, SCENE_SIZE, SPREAD,
} from '../src/spire/layout.ts'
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
  assert.ok(crown[0].kind === 'arc' && crown[0].rIn === 5.25 && crown[0].rOut === 10.5 && crown[0].a1 - crown[0].a0 >= 360)
})

test('everything fits the 96 m scene and under 81 m', (t) => {
  for (const p of PADS) {
    if (p.kind === 'arc') {
      assert.ok(CENTER.x - p.rOut >= 0 && CENTER.x + p.rOut <= SCENE_SIZE, 'arc in scene')
      assert.ok(p.y < 81)
    } else {
      const ext = (Math.abs(p.w * Math.cos((p.yawDeg * Math.PI) / 180)) + Math.abs(p.d * Math.sin((p.yawDeg * Math.PI) / 180))) / 2
      const extz = (Math.abs(p.w * Math.sin((p.yawDeg * Math.PI) / 180)) + Math.abs(p.d * Math.cos((p.yawDeg * Math.PI) / 180))) / 2
      assert.ok(p.x - ext >= 0 && p.x + ext <= SCENE_SIZE && p.z - extz >= 0 && p.z + extz <= SCENE_SIZE, 'box in scene')
      assert.ok(p.y < 81)
    }
  }
  // The eye over the Crown, the Dawnbreak sun above it and the Skyfall sky plate all stay under the 81 m ceiling.
  assert.ok(TIER_Y[3] + T.EYE_ABOVE + T.EYE_RADIUS + T.SUNFLARE_FROM < 81)
  assert.ok(T.SKYFALL_SKY_Y < 81)
})

test('tier 0 outer radius <= 24 x SPREAD', () => {
  for (const p of PADS) if (p.tier === 0 && p.kind === 'arc') assert.ok(p.rOut <= 24 * SPREAD)
})

test('shelters per tier', () => {
  const n = [0, 1, 2, 3].map((t) => SHELTERS.filter((s) => s.tier === t).length)
  const min = [3, 3, 2, 2]
  n.forEach((c, i) => assert.ok(c >= min[i], `tier ${i} has ${c}`))
  // Shelters are the only cover: each one's shape, plus a back wall for every lean-to (arch, slab).
  assert.equal(BLOCKERS.length, SHELTERS.length + SHELTERS.filter((s) => s.back).length)
  for (const s of SHELTERS) assert.equal(!!s.back, s.look === 'arch' || s.look === 'slab', `${s.look} back wall`)
})

test('vents sit on their tier', () => {
  for (let i = 0; i <= 2; i++) {
    const v = VENTS.filter((x) => x.tier === i && x.to === i + 1)
    assert.ok(v.length >= 2, `tier ${i} vents`)
    for (const e of v) assert.ok(onTier(i, e.x, e.z), `vent ${i} at ${e.x},${e.z}`)
  }
  const a = VENTS.filter((x) => x.tier === -1 && x.to === 0)
  assert.ok(a.length >= 1)
  for (const e of a) assert.ok(onTier(-1, e.x, e.z))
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
  assert.ok(onTier(0, GATE.x, GATE.z))
  const ap = PADS.filter((p) => p.tier === -1)
  assert.ok(ap.every((p) => p.kind === 'box'))
  const boxes = ap.filter((p): p is Extract<typeof p, { kind: 'box' }> => p.kind === 'box').sort((a, b) => a.y - b.y)
  assert.ok(boxes.length >= 3)
  const gap = (a: (typeof boxes)[0], b: (typeof boxes)[0]) => {
    const gx = Math.max(0, Math.abs(a.x - b.x) - (a.w + b.w) / 2)
    const gz = Math.max(0, Math.abs(a.z - b.z) - (a.d + b.d) / 2)
    return Math.hypot(gx, gz)
  }
  for (let i = 1; i < boxes.length; i++) {
    const g = gap(boxes[i - 1], boxes[i])
    assert.ok(g === 0 || (g <= 3 && boxes[i].y - boxes[i - 1].y <= 1.5), `step ${i}: gap ${g}`)
  }
  // spawn pad is the lowest; last step reaches the terrace
  assert.equal(padUnder(PADS, SPAWN, 0.3)?.tier, -1)
  const last = boxes[boxes.length - 1]
  assert.ok(TIER_Y[0] - last.y <= 1.5, 'last step to terrace is a jump')
  const edge = { x: last.x, z: last.z + last.d / 2 - 0.2 }
  assert.ok(onTier(0, edge.x, edge.z), 'last approach pad overlaps terrace')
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

test('every climbing vent clears its destination pads but sits within 2 m of one', () => {
  for (const v of VENTS) {
    for (let a = 0; a < 360; a += 15) {
      for (const k of [0.3, 0.7, 0.98]) {
        const x = v.x + v.r * k * Math.cos((a * Math.PI) / 180), z = v.z + v.r * k * Math.sin((a * Math.PI) / 180)
        const hit = PADS.some((p) => p.tier === v.to && p.y > v.y && padContains(p, x, z))
        assert.ok(!hit, `vent ${v.tier}->${v.to} at ${v.x.toFixed(1)},${v.z.toFixed(1)} overlaps a destination pad at ${x.toFixed(1)},${z.toFixed(1)}`)
      }
    }
    // The approach vent feeds the stepped trail into the Terrace gate, so it has no pad to step onto.
    if (v.to >= 1) assert.ok(PADS.some((p) => p.tier === v.to && padContains(p, v.x, v.z, v.r + 2)), `vent ${v.tier}->${v.to} too far from tier ${v.to}`)
  }
})

// ---- Cover with the eye hovering over the centre (TIER_Y + EYE_ABOVE) ----
const eyeOver = (t: number) => ({ x: CENTER.x, y: TIER_Y[t] + T.EYE_ABOVE, z: CENTER.z })
const partsOf = (s: (typeof SHELTERS)[number]) => (s.back ? [s.shape, s.back] : [s.shape])
/** Standing inside a shelter part that reaches the floor (a wall) isn't possible. */
const inWall = (t: number, x: number, z: number) =>
  SHELTERS.some((s) => s.tier === t && partsOf(s).some((b) => b.y0 <= TIER_Y[t] + 0.5 && circleHitsShape(x, z, 0.01, b)))
const boxLocal = (b: Extract<(typeof BLOCKERS)[number], { kind: 'box' }>, x: number, z: number) => {
  const c = Math.cos((b.yawDeg * Math.PI) / 180), sn = Math.sin((b.yawDeg * Math.PI) / 180)
  const dx = x - b.x, dz = z - b.z
  return { lx: dx * c + dz * sn, lz: -dx * sn + dz * c }
}

test('with the eye over the centre, every tier has sheltered standing room', () => {
  // A 0.5 m grid over each tier's pads; a cell counts if a shelter blocks the eye -> chest line (the shelter rule)
  // and you can stand there (not inside a wall).
  const step = 0.5
  const min = [30, 30, 16, 16] // m^2
  for (let t = 0; t < 4; t++) {
    let safe = 0
    for (let x = 0; x < SCENE_SIZE; x += step) for (let z = 0; z < SCENE_SIZE; z += step) {
      if (padUnder(PADS, { x, y: TIER_Y[t] + 0.1, z }, 0.3)?.tier !== t || inWall(t, x, z)) continue
      if (segmentBlocked(eyeOver(t), { x, y: TIER_Y[t] + T.FEET_OFFSET, z }, BLOCKERS)) safe += step * step
    }
    assert.ok(safe >= min[t], `tier ${t}: only ${safe} m^2 sheltered`)
  }
})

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

test('trail signs: three, in walking order, beside the trail, standing on its pads, clear of the vent and walls', () => {
  assert.equal(SIGNS.length, 3)
  for (let i = 0; i < SIGNS.length; i++) {
    const s = SIGNS[i]
    if (i > 0) assert.ok(s.z > SIGNS[i - 1].z, 'walking order south → north')
    assert.ok(s.x >= 0 && s.x <= SCENE_SIZE && s.z >= 0 && s.z <= SCENE_SIZE, 'in the scene')
    // Near the trail: within 4 m of its centre line, between the spawn point and the gate.
    assert.ok(Math.abs(s.x - SPAWN.x) <= 4 && s.z >= SPAWN.z - 1 && s.z <= GATE.z, `sign ${i} near the trail`)
    // Standing on a trail pad at its surface, not inside one (post base and the label above it).
    const under = padUnder(PADS, { x: s.x, y: s.y + 0.1, z: s.z }, 0.3)
    assert.equal(under?.tier, -1, `sign ${i} stands on the trail`)
    assert.equal(under?.y, s.y)
    for (const dy of [0.1, 1, 2.2]) assert.ok(!solidAt(PADS, { x: s.x, y: s.y + dy, z: s.z }, 1), `sign ${i} inside a pad`)
    for (const b of BLOCKERS) assert.ok(!circleHitsShape(s.x, s.z, 0.3, b), `sign ${i} in a wall`)
    for (const v of VENTS) assert.ok(Math.hypot(s.x - v.x, s.z - v.z) >= v.r + 0.4, `sign ${i} in a vent column`)
    assert.ok(!(Math.abs(s.x - SPAWN.x) < 0.5 && Math.abs(s.z - SPAWN.z) < 0.5), 'not on the spawn point')
  }
})

test('gate beam sits on the gate, inside the scene and under 81 m', () => {
  assert.equal(GATE_BEAM.x, GATE.x)
  assert.equal(GATE_BEAM.z, GATE.z)
  assert.ok(GATE_BEAM.y + GATE_BEAM.h < 81)
  assert.ok(GATE_BEAM.r < GATE.w / 2) // between the gate posts
})
