// Where the decoration goes in the Overgrown Garden look (looks.ts garden), built from the Creator Hub Fantasy pack:
// the shelters, the gate, the tiers' rims, the vines and crystals hanging under them, the camp, the forest path and
// the cliff rim. Pure data from the layout and the models' sizes (both passed in; this module imports nothing at
// runtime, so `node --test` can load it). The classic look's decoration is decor.ts.
//
// Rules (decor.test.ts checks them for every look):
//  - Decoration never collides and never changes gameplay. Colliders stay the primitives in level.ts.
//  - Nothing stands on a vent's lift column, a rune spot, an entry pad or the gate; nothing hangs into a lower tier's
//    play space. No rock under the tiers: they float (looks.ts gives them stepped undersides instead).
//  - Everything stays inside the scene and under MAX_Y; crags never stand up into a floating tier.
//
// Yaw uses the layout convention (local +X = world (cos yaw, sin yaw)); `flip` turns a model upside down (180 deg
// about its local X), so a base-pivot model hangs down from where it's placed.
import type * as Layout from './layout'
import type { Pad, Shelter } from './layout'
import type { Deco, DecoRole } from './decor'
import type { Look, LookKey } from './looks'

type Sizes = Record<string, { size: [number, number, number]; tris: number }>
type FantasyLook = Exclude<LookKey, 'classic'>

const SLAB = 1
const MAX_Y = 81

/**
 * Decoration for a Fantasy look: `sizes` is fantasyglb.ts FANTASY_GLB, `underDepth` looks.ts undersideDepth, `look`
 * the look itself (its stepped layers and whether crystals hang from them). Same shape as decor.ts buildDecor.
 */
export function buildLookDecor(L: typeof Layout, key: FantasyLook, sizes: Sizes, underDepth: number, look: Pick<Look, 'under' | 'crystals' | 'water'>): { decor: Deco[]; clouds: Deco[]; cloudLimit: number } {
  const { CAMP_PATH, CENTER, ENTRIES, GATE, PADS, RIM_WALL_H, RUNE_SPOTS, SCENE_MIN_Z, SCENE_SIZE, SHELTERS, SPAWN, TIER_Y, VENTS } = L
  const rad = (d: number) => (d * Math.PI) / 180
  const pol = (r: number, deg: number) => ({ x: CENTER.x + r * Math.cos(rad(deg)), z: CENTER.z + r * Math.sin(rad(deg)) })

  let seed = 23 * 7919 // deterministic: the same placements every run
  const rnd = () => {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff
    return seed / 0x7fffffff
  }
  const jitter = (lo: number, hi: number) => lo + rnd() * (hi - lo)
  const pick = <X>(list: X[]) => list[Math.floor(rnd() * list.length) % list.length]

  const out: Deco[] = []
  let role: DecoRole = 'ruin'
  const put = (m: string, x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw = 0, flip = false) => {
    const d: Deco = { m: `fantasy/${m}`, role, x, y, z, sx, sy, sz, yaw }
    if (flip) d.flip = true
    out.push(d)
  }
  const size = (m: string) => {
    const s = sizes[m]
    if (!s) throw new Error(`lookdecor: no size for fantasy/${m} (run npm run fantasy)`)
    return s.size
  }
  /** Place `m` scaled to w x h x d m (any size left out scales with the average of the given ones). */
  const fit = (m: string, x: number, y: number, z: number, dims: { w?: number; h?: number; d?: number }, yaw = 0, flip = false) => {
    const [a, b, c] = size(m)
    const ks = [dims.w && dims.w / a, dims.h && dims.h / b, dims.d && dims.d / c].filter((k): k is number => !!k)
    const k = ks.reduce((p, q) => p + q, 0) / ks.length
    put(m, x, y, z, dims.w ? dims.w / a : k, dims.h ? dims.h / b : k, dims.d ? dims.d / c : k, yaw, flip)
  }
  /** Place `m` at a uniform scale `k`. */
  const at = (m: string, x: number, y: number, z: number, k: number, yaw = 0, flip = false) => put(m, x, y, z, k, k, k, yaw, flip)

  // ---------------- Keep-out spots (decor.ts uses the same) ----------------
  type Spot = { x: number; z: number; y: number; r: number }
  const keepOut: Spot[] = [
    ...VENTS.map((v) => ({ x: v.x, z: v.z, y: v.y, r: v.r + 1.2 })),
    ...VENTS.map((v) => ({ x: v.x, z: v.z, y: TIER_Y[v.to], r: v.r + 2.5 })),
    ...RUNE_SPOTS.map((s) => ({ x: s.x, z: s.z, y: TIER_Y[s.tier], r: 2.2 })),
    ...ENTRIES.flat().map((e) => ({ x: e.x, z: e.z, y: e.y, r: 2.2 })),
    { x: GATE.x, z: GATE.z, y: GATE.y, r: GATE.w / 2 + 3 }
  ]
  const clear = (x: number, y: number, z: number, r: number) => keepOut.every((k) => Math.abs(k.y - y) > 2 || Math.hypot(k.x - x, k.z - z) > k.r + r)
  const shelterNear = (tier: number, x: number, z: number, r: number) => SHELTERS.some((s: Shelter) => s.tier === tier && Math.hypot(s.shape.x - x, s.shape.z - z) < r)
  const arcs = (tier: number) => PADS.filter((p): p is Extract<Pad, { kind: 'arc' }> => p.kind === 'arc' && p.tier === tier)
  const rOut = (tier: number) => Math.max(...arcs(tier).map((p) => p.rOut))
  const rIn = (tier: number) => Math.min(...arcs(tier).map((p) => p.rIn))

  /**
   * Walk every arc of `tier` at radius r, a spot every `every` m of arc length, `margin` m in from the arc ends.
   * Calls fn(x, z, deg) for each spot that is clear of keep-outs (radius `room`) and, if `shelters`, of shelters.
   */
  function along(tier: number, r: number, every: number, margin: number, room: number, fn: (x: number, z: number, deg: number, i: number) => void, shelters = 4) {
    let i = 0
    for (const p of arcs(tier)) {
      const span = Math.min(360, p.a1 - p.a0)
      const dm = ((p.a1 - p.a0 >= 360 ? 0 : margin) / r) * (180 / Math.PI)
      const usable = span - 2 * dm
      if (usable <= 0) continue
      const n = Math.max(1, Math.floor((rad(usable) * r) / every))
      for (let k = 0; k < n; k++) {
        const deg = p.a0 + dm + ((k + 0.5) * usable) / n
        const c = pol(r, deg)
        if (!clear(c.x, TIER_Y[tier], c.z, room)) continue
        if (shelters > 0 && shelterNear(tier, c.x, c.z, shelters)) continue
        fn(c.x, c.z, deg, i++)
      }
    }
  }

  // ---------------- Shelter dressing (level.ts keeps the box colliders) ----------------
  const kit = { wall: 'stone_brick_wall', pillar: 'tall_wooden_column' }
  role = 'shelter'
  for (const sh of SHELTERS as Shelter[]) {
    const k = sh.shape
    if (k.kind !== 'box') continue
    const roofed = sh.look === 'arch' || sh.look === 'slab'
    if (roofed) {
      const base = TIER_Y[sh.tier], h = k.y0 - base
      const c = Math.cos(rad(k.yawDeg)), sn = Math.sin(rad(k.yawDeg))
      for (const side of [-1, 1]) {
        const off = side * (k.w / 2 - 0.3)
        fit(kit.pillar, k.x + off * c, base, k.z + off * sn, { w: 0.8, h, d: 0.8 }, k.yawDeg)
      }
      const b = sh.back
      if (b && b.kind === 'box') fit(kit.wall, b.x, b.y0, b.z, { w: b.w, h: b.y1 - b.y0, d: Math.max(0.4, b.d) }, b.yawDeg)
    } else fit(kit.wall, k.x, k.y0, k.z, { w: k.w, h: k.y1 - k.y0, d: k.d }, k.yawDeg)
  }

  // ---------------- The gate ----------------
  role = 'gate'
  fit('stone_archway', GATE.x, GATE.y, GATE.z, { w: 10, h: 6.6, d: 2 }, 0)
  for (const side of [-1, 1]) fit('swamp_vine_tree_lamp', GATE.x + side * 6.4, GATE.y, GATE.z - 1.6, { h: 4.6 }, side > 0 ? 180 : 0)

  // ---------------- The tiers ----------------
  const y0 = (tier: number) => TIER_Y[tier]
  const under = (tier: number) => TIER_Y[tier] - SLAB

  {
    // Vines spill over every outer edge (and the inner ones, thinner), hanging down past the earth. Their width (local
    // +X) runs along the rim (yaw deg + 90), not out from it; the meshes are double-sided, so either face can show.
    // A straight vine on a curved wall: its ends stand (w/2)^2 / 2R further from the centre than its middle, so the
    // middle goes half that in from the wall and the ends half that out, and the vine hugs the wall instead of
    // hanging in front of it.
    role = 'hang'
    const hug = (t: number, R: number, deg: number, w: number, h: number, m: string) => {
      const c = pol(R - (w / 2) ** 2 / (4 * R), deg)
      fit(m, c.x, y0(t) + 0.02, c.z, { w, h }, deg + 90)
    }
    // Every other spot only (half the vines: the triangle budget); the random draws are still made for every spot, so
    // everything placed after keeps its place.
    for (const t of [0, 1, 2, 3]) {
      along(t, rOut(t), 5, 0.8, 0, (_x, _z, deg, i) => {
        const w = jitter(5, 7), h = Math.min(TIER_Y[t] - 0.4, jitter(3.4, 4.8))
        if (i % 2 === 0) hug(t, rOut(t) + 0.02, deg, w, h, (i / 2) % 2 ? 'vines' : 'low_hanging_vines')
      }, 0)
      along(t, rIn(t), 14, 0.8, 0, (_x, _z, deg, i) => {
        const w = jitter(3.5, 4.5), h = jitter(2, 2.8)
        if (i % 2 === 0) hug(t, rIn(t) - 0.02, deg, w, h, 'vines')
      }, 0)
    }
    role = 'ruin'
    // Turquoise acacias on the outer rims of the wide tiers, every other spot (the pink ones between were taken out;
    // their spots still draw their random numbers, so everything placed after keeps its place).
    const acacia = (m: string, x: number, y: number, z: number, dims: { h: number }, yaw: number) => {
      if (m !== 'tall_pink_acacia_tree') fit(m, x, y, z, dims, yaw)
    }
    along(3, rOut(3) - 1.6, 13, 0, 2.2, (x, z, deg, i) => acacia(i % 2 ? 'tall_turquoise_acacia_tree' : 'tall_pink_acacia_tree', x, y0(3), z, { h: jitter(9, 11.5) }, deg + jitter(-30, 30)))
    along(2, rOut(2) - 1.6, 15, 3, 2.2, (x, z, deg, i) => acacia(i % 2 ? 'tall_pink_acacia_tree' : 'tall_turquoise_acacia_tree', x, y0(2), z, { h: jitter(6.5, 8) }, deg))
    along(1, rOut(1) - 1.4, 18, 3, 2, (x, z, deg, i) => acacia(i % 2 ? 'tall_turquoise_acacia_tree' : 'tall_pink_acacia_tree', x, y0(1), z, { h: jitter(5.5, 6.5) }, deg))
    // Grass mounds and plants along the rims; mushrooms and logs between them.
    for (const t of [0, 1, 2, 3]) {
      along(t, rOut(t) - 1.8, 7, 1.5, 2.4, (x, z, deg, i) => {
        const g = i % 3 === 0 ? 'grass_mound_large' : 'grass_mound_small'
        fit(g, x, y0(t) + 0.01, z, { w: g === 'grass_mound_large' ? jitter(3.5, 4.5) : jitter(2.2, 3), h: 0.25 }, jitter(0, 360))
      })
      along(t, rOut(t) - 0.9, 3.2, 1, 1, (x, z, deg, i) => {
        const plant = pick(['cyan_leaf_shrub', 'dracaena', 'purple_heart_plant', 'wild_long_mushrooms', 'mysterious_mushroom'])
        at(plant, x, y0(t), z, plant.includes('mushroom') ? jitter(2, 3) : jitter(1.2, 1.8), jitter(0, 360))
      })
    }
    along(0, rOut(0) - 1.2, 14, 2, 1.8, (x, z, deg, i) => (i % 2 ? fit('large_log', x, y0(0), z, { w: jitter(3, 4) }, deg + jitter(-15, 15)) : fit('broken_squared_stone_column', x, y0(0), z, { h: 1.6 }, deg)))
  }

  // ---------------- Crystals under the floating tiers (looks with `crystals`) ----------------
  // Blue crystals hang upside down from every step of the underside a player can see: the slab's lip outside the
  // first layer, each layer's lip outside the next (inner and outer edges), and big ones from the bottom of the stack.
  if (look.crystals) {
    role = 'hang'
    for (let t = 0; t < TIER_Y.length; t++) {
      const lo = rOut(t), li = rIn(t)
      let y = under(t)
      const steps = [0, ...look.under.map((u) => u.inset)]
      // Crystals cost 514 triangles each: one row on the first lip wide enough to hang from (outer edge every 8 m,
      // inner every 18 m), and big ones from the bottom of the stack every 12 m.
      let lipDone = false
      for (let i = 0; i < steps.length; i++) {
        const a = steps[i], b = i + 1 < steps.length ? steps[i + 1] : null
        if (i > 0) y -= look.under[i - 1].h
        const hang = (r: number, every: number, size: [number, number]) =>
          along(t, r, every, 1.2, 0, (x, z) => {
            const h = Math.min(jitter(size[0], size[1]), y - 0.5)
            if (h > 0.7) fit('blue_crystal', x, y, z, { h }, jitter(0, 360), true)
          }, 0)
        if (b === null) {
          hang((lo + li) / 2, 12, [2.2, 3.4])
          continue
        }
        if (lipDone || b - a < 0.45) continue
        lipDone = true
        hang(lo - (a + b) / 2, 8, [1.2, 2.2])
        hang(li + (a + b) / 2, 18, [1, 1.6])
      }
    }
  }

  // ---------------- The base camp ----------------
  role = 'camp'
  const cx = SPAWN.x, cz = SPAWN.z
  const ring = L.CAMPFIRE
  fit('fairy_fountain', ring.fountain.x, 0, ring.fountain.z, { h: 1.6 })
  fit('large_log', cx + 9, 0, cz - 2, { w: 4 }, 80)
  fit('tall_turquoise_acacia_tree', cx + 11, 0, cz + 3, { h: 7 })
  // The mushroom patch west of the plaza, pushed out to the Hearth Ring's back edge (two of six kept out). The same
  // random draws as before, so everything after this keeps its place (and its hand edits).
  for (let i = 0; i < 6; i++) {
    const m = pick(['mysterious_mushroom', 'wild_long_mushrooms', 'cyan_leaf_shrub'])
    const u = jitter(-2, 2), v = jitter(-3, 3), k = jitter(1.4, 2), yaw = jitter(0, 360)
    if (i % 3 === 2) continue
    // Spread round the back of the ring (west), clear of the barrel (~143 deg) and the open east mouth.
    const deg = [165, 120, 0, 200, 245][i] + u * 4, r = ring.r + 1.5 + Math.abs(v) * 0.15
    at(m, ring.fire.x + r * Math.cos(rad(deg)), 0, ring.fire.z + r * Math.sin(rad(deg)), k, yaw)
  }
  // The Hearth Ring itself (layout.ts CAMPFIRE): the fire ring, three logs and four stumps at seat height round it,
  // a woodpile, a barrel and the two torches at the path mouth. No random draws here (see above).
  fit('fire_ring', ring.fire.x, 0, ring.fire.z, { w: 2.07 })
  for (const l of ring.logs) fit('medium_log', l.x, 0, l.z, { w: 3.05, h: ring.seatH.log }, l.yaw)
  for (const s of ring.stumps) fit('tree_stump', s.x, 0, s.z, { h: ring.seatH.stump }, s.yaw)
  fit('woodpile', ring.woodpile.x, 0, ring.woodpile.z, { w: 3 }, ring.woodpile.yaw)
  fit('fairy_dust_barrel', ring.barrel.x, 0, ring.barrel.z, { h: 1.05 }, 30)
  for (const t of ring.torches) fit('magic_gemstone_torch', t.x, 0, t.z, { h: 1.6 }, t.x < cx ? 0 : 180)
  // ---------------- The path from the camp to the trail (CAMP_ROUTE, an S-bend) ----------------
  // Spots beside the path, `off` m from its centre line, on the left (-1) or right (+1). They must stay off the path's
  // other legs (the S-bend doubles back), the plaza, the practice crystals and the scene edge.
  const route = L.CAMP_ROUTE
  const toRoute = (x: number, z: number) => {
    let best = Infinity
    for (let i = 0; i + 1 < route.length; i++) {
      const a = route[i], b = route[i + 1]
      const dx = b.x - a.x, dz = b.z - a.z, len2 = dx * dx + dz * dz
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / len2))
      best = Math.min(best, Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t)))
    }
    return best
  }
  const inPlaza = (x: number, z: number, m: number) => Math.abs(x - SPAWN.x) < 6 + m && Math.abs(z - SPAWN.z) < 4 + m
  const nearCrystal = (x: number, z: number, m: number) => L.PRACTICE_CRYSTALS.some((c) => Math.hypot(c.x - x, c.z - z) < m)
  const beside = (every: number, off: [number, number], room: number, fn: (x: number, z: number, yaw: number, side: number, i: number) => void, alternate = false, from = 1.5, to = 1) => {
    for (const s of L.routeSpots(every, from, to)) {
      for (const side of [-1, 1]) {
        if (alternate && (s.i + (side > 0 ? 1 : 0)) % 2) continue // big things take turns, left then right
        const o = jitter(off[0], off[1])
        const c = Math.cos(rad(s.yaw)), sn = Math.sin(rad(s.yaw))
        const x = s.x + side * o * c, z = s.z + side * o * sn
        if (toRoute(x, z) < L.CAMP_PATH_W / 2 + room || inPlaza(x, z, room) || nearCrystal(x, z, room + 1.6)) continue
        if (x < room + 2 || x > SCENE_SIZE - room - 2 || z < SCENE_MIN_Z + room + 3) continue
        fn(x, z, s.yaw, side, s.i)
      }
    }
  }
  role = 'camp'
  {
    // A small forest: a verge of ferns, shrubs and mushrooms, acacias leaning over the path, a second row of trees
    // behind them, lamp trees glowing here and there, logs and grass between.
    beside(2.6, [2.9, 3.6], 0.6, (x, z) => {
      const plant = pick(['cyan_leaf_shrub', 'dracaena', 'purple_heart_plant', 'wild_long_mushrooms', 'mysterious_mushroom', 'witches_mushroom'])
      at(plant, x, 0, z, plant.includes('mushroom') ? jitter(1.8, 2.8) : jitter(1.1, 1.6), jitter(0, 360))
    })
    beside(5, [4.6, 6], 1.8, (x, z, yaw, side, i) =>
      i % 5 === 2
        ? fit('swamp_vine_tree_lamp', x, 0, z, { h: jitter(4.4, 5.2) }, yaw + (side > 0 ? 180 : 0))
        : fit(i % 2 ? 'tall_turquoise_acacia_tree' : 'tall_pink_acacia_tree', x, 0, z, { h: jitter(6, 8) }, jitter(0, 360)),
      true
    )
    // With the swamp (look.water) the back row is thinner (every other pair: the triangle budget) and the logs and
    // grass mounds go (they'd float); their random draws still happen, so the cliff rim below keeps its place.
    beside(7, [8.5, 11], 2.2, (x, z, yaw, side, i) => {
      const h = jitter(7, 9.5), turn = jitter(0, 360)
      if (!(look.water && Math.floor(i / 2) % 2)) fit(i % 2 ? 'tall_pink_acacia_tree' : 'tall_turquoise_acacia_tree', x, 0, z, { h }, turn)
    }, true)
    beside(
      6,
      [6.5, 8],
      1.2,
      (x, z, yaw, side, i) => {
        if (i % 2) {
          const w = jitter(3, 4.2), turn = yaw + jitter(-25, 25)
          if (!look.water) fit('large_log', x, 0, z, { w }, turn)
        } else {
          const w = jitter(3.5, 5), turn = jitter(0, 360)
          if (!look.water) fit('grass_mound_large', x, 0.1, z, { w, h: 0.25 }, turn)
        }
      },
      true
    )
  }

  // ---------------- Camp dressing round the Hearth Ring (docs/concepts/camp-hub, concept A) ----------------
  // Moss underfoot, a planted edge between the ring and the crags (south) and to the west, two acacias behind the
  // ring, stepping stones out of its open east side and banner pillars at the path mouth. Its own random, so the
  // draws above and below (the forest path, the cliff rim) and every existing id keep their places.
  {
    role = 'camp'
    let s2 = 4111
    const r2 = () => {
      s2 = (Math.imul(s2, 1103515245) + 12345) & 0x7fffffff
      return s2 / 0x7fffffff
    }
    const j2 = (lo: number, hi: number) => lo + r2() * (hi - lo)
    const p2 = <X>(list: X[]) => list[Math.floor(r2() * list.length) % list.length]
    const F = ring.fire
    // What's already there (the ring's props, the mushrooms, the path-mouth trees), then what this block adds.
    const taken: Spot[] = out.filter((d) => d.role === 'camp' && !d.m.includes('grass_mound')).map((d) => ({ x: d.x, z: d.z, y: 0, r: d.m.includes('acacia') ? 1.2 : 0.9 }))
    const free = (x: number, z: number, r: number) => {
      const dx = x - F.x, dz = z - F.z, d = Math.hypot(dx, dz)
      if (d < ring.r + 1.2 + r) return false // the seats and the fire
      if (d < 8 && Math.abs((Math.atan2(dz, dx) * 180) / Math.PI) < 60) return false // the ring's open east mouth
      if (inPlaza(x, z, r + 0.5) || toRoute(x, z) < L.CAMP_PATH_W / 2 + r + 0.5) return false
      if (x < r + 10 || z < -11 + r * 0.5) return false // the west and south crags' feet
      return taken.every((t) => Math.hypot(t.x - x, t.z - z) > t.r + r)
    }
    const claim = (x: number, z: number, r: number) => taken.push({ x, z, y: 0, r })

    // Moss carpets: flattened grass mounds whose edges sink under the floor plane (FLOOR_Y), so they read as moss
    // growing over the keystone. The first one lies low under the ring (the fire ring and seats stand on it).
    // With the swamp (looks.ts `water`) the ground itself is painted (make-camp.mjs): no moss carpets. moss() still
    // takes its random draws, so everything after keeps its place.
    const moss = (x: number, z: number, dims: { w: number; h: number; d: number }, yaw: number) => {
      if (!look.water) fit('large_green_grass_mound', x, 0, z, dims, yaw)
    }
    moss(F.x, F.z, { w: 10, h: 0.12, d: 10 }, 20)
    const mossAt: [number, number, number][] = [[31.5, -7.6, 7], [30.5, -1.4, 7], [25, -5, 8], [19, -8.2, 7], [39.6, -9.9, 5.5], [34, 1.6, 6]]
    for (const [x, z, w] of mossAt) moss(x, z, { w, h: j2(0.15, 0.19), d: w * j2(0.85, 1.1) }, j2(0, 360))

    // An acacia behind the ring, against the crags (one: they cost ~950 triangles each).
    fit('tall_pink_acacia_tree', 33.2, 0, -10, { h: 7.4 }, j2(0, 360))
    claim(33.2, -10, 1.4)

    // Planting clusters: a shrub (pink-heavy, like the concept's flowering bushes), grass tufts round it, often a rock.
    const cluster = (x: number, z: number) => {
      if (!free(x, z, 0.9)) return
      if (look.water && z > L.shoreZ(x) - 1.2) return // on dry land only
      claim(x, z, 1.1)
      // Shrubs cost 370-540 triangles, tufts 27: half the clusters are grass and rock only (the triangle budget).
      const shrub = r2() < 0.5
      if (shrub) {
        const m = p2(['purple_oyster_plant', 'purple_oyster_plant', 'red_leaf_shrub', 'purple_heart_plant', 'cyan_leaf_shrub', 'dracaena'])
        at(m, x, 0, z, m === 'dracaena' || m === 'cyan_leaf_shrub' ? j2(1, 1.4) : j2(1.3, 1.9), j2(0, 360))
      }
      for (let k = 0, n = (shrub ? 2 : 3) + Math.floor(r2() * 3); k < n; k++) {
        const a = j2(0, 360), d = j2(0.8, 1.5)
        at('tri_spike_grass', x + d * Math.cos(rad(a)), 0, z + d * Math.sin(rad(a)), j2(0.9, 1.5), j2(0, 360))
      }
      const roll = r2()
      if (roll < 0.5) {
        const a = j2(0, 360), d = j2(0.9, 1.4)
        at(roll < 0.15 ? 'pete_rock' : p2(['rocky_balboa', 'rock_with_you']), x + d * Math.cos(rad(a)), 0, z + d * Math.sin(rad(a)), roll < 0.15 ? j2(0.55, 0.8) : j2(0.8, 1.4), j2(0, 360))
      }
    }
    for (let x = 12.5; x < 41; x += j2(3.4, 4.4)) cluster(x, j2(-10.4, -8.8)) // the south edge, at the crags' feet
    for (let z = -6.5; z < 3; z += j2(3.8, 4.6)) cluster(j2(11.5, 14), z) // the west edge
    for (const [x, z] of [[22, -4.2], [24, 1.6]]) cluster(x + j2(-1, 1), z + j2(-0.8, 0.8)) // between
    for (let x = 26; x < 38; x += j2(3.6, 4.4)) cluster(x, j2(1.2, 3)) // framing the north-west side

    // Banner pillars flanking the path mouth, outside the torches, each arm reaching in over the path so the banners
    // face whoever walks out of camp. The model's arm points along its local -Z, which is world (sin yaw, -cos yaw).
    for (const side of [-1, 1]) fit('banner_pillar', cx + side * 5.2, 0, -0.6, { h: 3.2 }, side < 0 ? 90 : -90)

    // Tie the plaza in: moss creeping up to its edges (the raised flagstones hide the half under them), low planting
    // against its sides and corners so it stops reading as a slab dropped on the paving, and more stones so the walk
    // from the plaza into the ring is one trail. Appended after everything above so no existing id moves.
    const mossEdge: [number, number, number][] = [[40.8, -7, 4.5], [40.8, -1.8, 4.5], [42.4, 0.7, 5], [53.6, 0.7, 5], [55.8, -3, 5], [55.8, -7.6, 5], [44.5, -10.3, 5], [51.5, -10.3, 5]]
    for (const [x, z, w] of mossEdge) moss(x, z, { w, h: j2(0.14, 0.17), d: w * j2(0.85, 1.05) }, j2(0, 360))
    const edge = (x: number, z: number) => {
      if (look.water && z > L.shoreZ(x) - 1.2) return // on dry land only
      // Low plants only (the plaza stays readable from the ring), with the tufts and rocks of the clusters above.
      at(p2(['purple_heart_plant', 'red_leaf_shrub', 'purple_heart_plant', 'purple_oyster_plant']), x, 0, z, j2(1.1, 1.5), j2(0, 360))
      for (let k = 0, n = 2 + Math.floor(r2() * 2); k < n; k++) {
        const a = j2(0, 360), d = j2(0.7, 1.2)
        at('tri_spike_grass', x + d * Math.cos(rad(a)), 0, z + d * Math.sin(rad(a)), j2(0.9, 1.4), j2(0, 360))
      }
      if (r2() < 0.5) at(p2(['rocky_balboa', 'rock_with_you']), x + j2(-0.9, 0.9), 0, z + j2(-0.9, 0.9), j2(0.8, 1.2), j2(0, 360))
    }
    // West side (either side of the trail into the ring), the north corners by the banner pillars, east, south.
    for (const [x, z] of [[41.2, -8.1], [41.1, -1.4], [41, 0.6], [55.1, 0.4], [55, -3.4], [55.1, -7.3], [45.4, -9.8], [50.6, -9.8]]) edge(x, z)
    // (The trail from the plaza into the ring is make-camp.mjs's flagstones.)

    // The swamp's shore (looks.ts `water`): reed clumps in the shallows just out from the edge stones, every few
    // metres, and a few lily pads further out.
    if (look.water) {
      for (let x = 2; x < SCENE_SIZE - 2; x += j2(2.4, 3.6)) {
        const z = L.shoreZ(x) + j2(0.5, 1.1)
        if (toRoute(x, z) < L.CAMP_PATH_W / 2 + 1) continue
        for (let k = 0, n = 2 + Math.floor(r2() * 2); k < n; k++) at('two_spiked_grass', x + j2(-0.5, 0.5), 0, z + j2(-0.3, 0.3), j2(1.6, 2.4), j2(0, 360))
      }
      for (let i = 0, tries = 0; i < 6 && tries < 300; tries++) {
        const x = j2(6, 90), z = L.shoreZ(x) + j2(2, 9)
        if (toRoute(x, z) < L.CAMP_PATH_W / 2 + 1.8) continue
        at('swamp_lily_pad', x, 0.06, z, j2(2.2, 3.4), j2(0, 360))
        i++
      }
    }
  }

  // ---------------- The swamp pass (looks.ts `water`) ----------------
  // What the forest and the camp put down before the swamp existed, made to fit it: in the water, the acacias become
  // weeping willows (by the causeway) and dead trees (further out), the shrubs and mushrooms become cattails, the lily
  // pads Genesis City's (lighter); on the camp's land, the acacias become Genesis City trees with real leaf textures.
  // Each keeps its spot, turn and height. Then grass tufts across the camp's land. Own random; the tiers keep theirs.
  if (look.water) {
    const TERRACE_CLEAR = L.TERRACE_R.rOut + 4 // the Terrace's edge and the earth under it, with room for a crown
    let s4 = 31337
    const r4 = () => ((s4 = (Math.imul(s4, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff)
    const inWater = (d: Deco) => d.z > L.shoreZ(d.x) + 0.3 && toRoute(d.x, d.z) > L.CAMP_PATH_W / 2 + 0.4
    const heightOf = (d: Deco) => size(d.m.slice('fantasy/'.length))[1] * d.sy
    const swap = (d: Deco, m: string, h: number) => {
      const k = h / size(m)[1]
      d.m = `fantasy/${m}`
      d.sx = d.sy = d.sz = k
    }
    const shrubs = new Set(['cyan_leaf_shrub', 'dracaena', 'purple_heart_plant', 'wild_long_mushrooms', 'mysterious_mushroom', 'witches_mushroom', 'purple_oyster_plant', 'red_leaf_shrub'])
    for (const d of out) {
      if (d.role !== 'camp') continue
      const m = d.m.slice('fantasy/'.length)
      if (m === 'tall_pink_acacia_tree' || m === 'tall_turquoise_acacia_tree') {
        const h = heightOf(d)
        if (!inWater(d)) {
          const roll = r4()
          if (roll < 0.45) swap(d, 'green_birch_tree', h * 1.15)
          else if (roll < 0.8) swap(d, 'round_green_tree', Math.min(h * 0.8, 5.5))
          else swap(d, 'stylized_autumn_tree', h * 1.1)
        } else {
          r4() // (was the willow-or-dead roll: kept so the draws after stay the same)
          swap(d, r4() < 0.6 ? 'scary_dead_tree' : 'ominous_dead_tree', Math.min(h * 0.85, 6.5))
        }
      } else if (shrubs.has(m) && inWater(d)) swap(d, 'shore_grass', 1.7 + r4() * 0.8)
      else if (m === 'swamp_lily_pad') swap(d, 'lily_pads', 0.09 * (1.6 + r4()))
    }
    // Dead trees all round the swamp, well apart (TREE_GAP m): first the ones above that crowd an earlier one go, then
    // more are dropped in at random spots out in the water, clear of the causeway, the Terrace and the scene's edge.
    const TREE_GAP = 11
    const isDead = (d: Deco) => d.m === 'fantasy/scary_dead_tree' || d.m === 'fantasy/ominous_dead_tree'
    const trees: Deco[] = []
    for (let i = 0; i < out.length; i++) {
      const d = out[i]
      if (!isDead(d)) continue
      if (trees.some((t) => Math.hypot(t.x - d.x, t.z - d.z) < TREE_GAP)) out.splice(i--, 1)
      else trees.push(d)
    }
    const openWater = (x: number, z: number, path: number, tower: number) =>
      z > L.shoreZ(x) + 2.5 && toRoute(x, z) > L.CAMP_PATH_W / 2 + path && Math.hypot(x - CENTER.x, z - CENTER.z) > tower
    for (let tries = 0, n = 0; n < 12 && tries < 600; tries++) {
      const x = 7 + r4() * (SCENE_SIZE - 14), z = 4 + r4() * (SCENE_SIZE - 11)
      if (!openWater(x, z, 3.5, TERRACE_CLEAR) || trees.some((t) => Math.hypot(t.x - x, t.z - z) < TREE_GAP)) continue
      const m = r4() < 0.6 ? 'scary_dead_tree' : 'ominous_dead_tree'
      at(m, x, 0, z, (4.6 + r4() * 1.9) / size(m)[1], r4() * 360)
      trees.push(out[out.length - 1])
      n++
    }
    // Lily pads in little clusters all over the open water (20 triangles each).
    for (let tries = 0, n = 0; n < 34 && tries < 800; tries++) {
      const x = 5 + r4() * (SCENE_SIZE - 10), z = 3 + r4() * (SCENE_SIZE - 9)
      if (!openWater(x, z, 1.2, TERRACE_CLEAR - 2.5)) continue
      for (let k = 0, c = 2 + Math.floor(r4() * 3); k < c; k++) {
        const px = x + (r4() - 0.5) * 2.4, pz = z + (r4() - 0.5) * 2.4
        if (openWater(px, pz, 1.2, TERRACE_CLEAR - 2.5)) at('lily_pads', px, 0.06, pz, (0.09 * (1.6 + r4())) / size('lily_pads')[1], r4() * 360)
      }
      n++
    }
    // Grass tufts over the camp's land: clear of the plaza, the ring and its trail, the path and the crags' feet.
    for (let x = 2.5; x < SCENE_SIZE - 2.5; x += 2.6)
      for (let z = SCENE_MIN_Z + 5.5; z < L.shoreZ(x) - 0.8; z += 2.6) {
        if (r4() > 0.4) continue // ~70 tufts: what the triangle budget leaves
        const gx = x + (r4() - 0.5) * 2, gz = z + (r4() - 0.5) * 2
        if (gz > L.shoreZ(gx) - 0.8 || inPlaza(gx, gz, 0.8) || Math.hypot(gx - ring.fire.x, gz - ring.fire.z) < ring.r + 1.6) continue
        if (gx > ring.fire.x + 2 && gx < SPAWN.x - 5 && Math.abs(gz - ring.fire.z) < 1.8) continue // the trail into the ring
        if (toRoute(gx, gz) < L.CAMP_PATH_W / 2 + 0.6) continue
        at('spiky_grass_plant', gx, 0, gz, 1.1 + r4() * 0.8, r4() * 360)
      }
  }

  // ---------------- The swamp's edge stones (looks.ts `water`; layout.ts SWAMP_EDGES) ----------------
  // One decoration per stone (make-camp.mjs edge_stone_<k>: unit stones, scaled here), so each moves on its own in the
  // Creator Hub; platforms/dcl/src/swampwalls.ts puts a collider on each stone where it ends up. Along the shore and the
  // flat path they rise from the swamp's bed past the walking height; on the stair they sit on its edge. Own random.
  if (look.water) {
    role = 'edge'
    let s3 = 9173
    const r3 = () => ((s3 = (Math.imul(s3, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff)
    const j3 = (lo: number, hi: number) => lo + r3() * (hi - lo)
    for (const line of L.SWAMP_EDGES) {
      const acc = [0]
      for (let i = 1; i < line.length; i++) acc.push(acc[i - 1] + Math.hypot(line[i].x - line[i - 1].x, line[i].z - line[i - 1].z))
      const total = acc[acc.length - 1]
      for (let s = 0.4; s < total; s += j3(1.15, 1.45)) {
        const i = Math.max(1, acc.findIndex((a) => a >= s)), a = line[i - 1], b = line[i]
        const t = (s - acc[i - 1]) / Math.max(1e-6, acc[i] - acc[i - 1])
        const x = a.x + (b.x - a.x) * t + j3(-0.08, 0.08), z = a.z + (b.z - a.z) * t + j3(-0.08, 0.08), y = a.y + (b.y - a.y) * t
        const onStair = y > L.APPROACH_PATH.flatY + 0.01
        const len = j3(0.85, 1.25), wid = j3(0.45, 0.62), h = (onStair ? 0 : y) + j3(0.32, 0.55), k = Math.floor(r3() * 6) % 6
        if (x < 0.9 || x > SCENE_SIZE - 0.9) continue // inside the scene, its ends included
        put(`edge_stone_${k}`, x, onStair ? y - 0.05 : 0, z, len, h, wid, (Math.atan2(b.z - a.z, b.x - a.x) * 180) / Math.PI)
      }
    }
  }

  // ---------------- The cliff rim (Fantasy rock spires; decor.ts explains the rule) ----------------
  role = 'crag'
  const RIM_STEP = 7
  const underside = (d: number, reach: number) =>
    PADS.filter((p) => p.tier >= 1 && p.kind === 'arc' && d - reach < p.rOut + 0.5 && d + reach > p.rIn - 0.5).reduce(
      (lo, p) => Math.min(lo, p.y - underDepth - 0.5),
      Infinity
    )
  const rim = (x: number, z: number, i: number, slim = false) => {
    const place = (slimNow: boolean) => {
      const w = slimNow ? jitter(4.4, 5.4) : i % 3 === 0 ? jitter(8, 10) : jitter(9, 11)
      const inset = w * 0.72
      const cx = Math.min(SCENE_SIZE - inset, Math.max(inset, x))
      const cz = Math.min(SCENE_SIZE - inset, Math.max(SCENE_MIN_Z + inset, z))
      return { w, cx, cz, under: underside(Math.hypot(cx - CENTER.x, cz - CENTER.z), inset) }
    }
    let c = place(slim)
    if (!slim && c.under < Infinity) c = place((slim = true))
    // Boulders at the cliff's foot, never much taller than ~3x their width (stretched further they read as spikes);
    // only the corner crags, clear of every tier, rise most of the wall's height.
    const free = c.under === Infinity && !slim
    const tall = free && i % 3 === 0
    const h = Math.min(c.under, free ? RIM_WALL_H * (tall ? jitter(0.75, 0.95) : jitter(0.35, 0.55)) : c.w * jitter(1.6, 2.6))
    const m = tall ? (i % 2 ? 'rock_hudson' : 'chris_rock') : i % 2 ? 'el_cap_stone' : 'chris_rock'
    const [sx, sy, sz] = size(m)
    // Footprint w across (its widest side), height h: the half-diagonal stays inside the edge.
    const k = c.w / Math.hypot(sx, sz)
    put(m, c.cx, 0, c.cz, k, h / sy, k, jitter(0, 360))
  }
  let n = 0
  for (let x = 0; x <= SCENE_SIZE; x += RIM_STEP) {
    rim(x, SCENE_MIN_Z, n++, true)
    rim(x, SCENE_SIZE, n++)
  }
  for (let z = SCENE_MIN_Z + RIM_STEP; z < SCENE_SIZE; z += RIM_STEP) {
    rim(0, z, n++)
    rim(SCENE_SIZE, z, n++)
  }
  for (const deg of [45, 135, 225, 315]) {
    const p = pol(54, deg)
    put('dog_mountain', p.x, 0, p.z, 0.68, 3.4, 0.68, deg + 90)
  }

  // ---------------- Storm clouds (the classic Quaternius clouds; level.ts turns the ring) ----------------
  const CLOUDS: Deco[] = []
  for (let i = 0; i < 9; i++) {
    const deg = i * 40 + jitter(-8, 8)
    const r = jitter(26, 34)
    const w = jitter(9, 13)
    const long = i % 3 === 2
    CLOUDS.push({ m: long ? 'cloud_long' : 'cloud', role: 'cloud', x: r * Math.cos(rad(deg)), y: jitter(58, 70), z: r * Math.sin(rad(deg)), sx: w, sy: long ? w : w * 0.7, sz: long ? w : w * 0.8, yaw: deg + 90 })
  }

  // Never past the height cap.
  for (const d of out) if (d.y > MAX_Y) d.y = MAX_Y
  return { decor: out, clouds: CLOUDS, cloudLimit: SCENE_SIZE / 2 - 1 }
}
