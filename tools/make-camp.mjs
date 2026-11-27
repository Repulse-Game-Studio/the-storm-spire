#!/usr/bin/env node
// Builds the swamp's ground for the garden look (looks.ts `water`): two models in assets/models/fantasy/, next to the
// Creator Hub Fantasy models whose palette texture they share (FanstasyPack_TX.png: every face points its UVs at one
// colour cell of it, like the pack's own models, so they add no texture and no material of their own):
//
//   swamp_ground.glb  The whole scene floor: the camp's land (grass, moss, earth worn round the ring, the plaza and
//                     the path mouth, rock at the crags' feet) down to a wavy shore (layout.ts shoreZ), a muddy bank
//                     sloping under the water, and the swamp's bed beyond, darker the further it is from land.
//                     looks.ts draws the see-through water surface over it. The bed is flat and coloured by a
//                     smooth gradient texture (swamp_bed.png) by distance from land, so through the water it reads
//                     as depth, not as tiles (flat-coloured, flat-shaded bed triangles did).
//   camp_flagstones.glb  The plaza at spawn: irregular grey flagstones with grass in the gaps and a ragged edge, on
//                     the plaza's (invisible) walking box (layout.ts APPROACH, mesh 'camp').
//   edge_stone_<k>.glb  Chunky edge stones (a few shapes, unit size): lookdecor.ts places them along the shore and both
//                     sides of the path (layout.ts SWAMP_EDGES), one decoration each, movable in the Creator Hub;
//                     platforms/dcl/src/swampwalls.ts puts a collider on each, where it stands.
//
// Flat shaded, world coordinates with the model at the origin, glTF x = -world x (Decentraland mirrors glTF X on
// import; see make-pads.mjs). Git-ignored like the other generated models: npm run fantasy and every sync rebuild them.
// Run: node tools/make-camp.mjs
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeGlb } from './glb.mjs'
import { image, readPng, writePng } from './png.mjs'
import * as L from '../shared/src/spire/layout.ts'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(ROOT, 'assets', 'models', 'fantasy')
const ATLAS = 'FanstasyPack_TX.png'
const BED_TX = 'swamp_bed.png' // the bed's depth gradient (written below)
const LAND_TX = 'camp_land.png' // (no longer used: the land is grass, GRASS_TX, with dirt patches over it)
const GRASS_TX = 'camp_grass.png' // Decentraland's own grass ground texture (fantasy.ts CAMP_TEXTURES), tiled
const DIRT_TX = 'camp_dirt.png' // a soft-edged patch of worn earth (written below), laid over the grass
const GRASS_TILE = 5 // m per repeat of the grass
if (!existsSync(join(OUT, ATLAS))) throw new Error(`missing ${ATLAS}: run npm run fantasy first`)
if (!existsSync(join(OUT, GRASS_TX))) throw new Error(`missing ${GRASS_TX}: run npm run fantasy first`)

// ---------------- The palette: every flat colour cell of the atlas, with a UV at its middle ----------------
const img = readPng(readFileSync(join(OUT, ATLAS)))
const px = (x, y) => [0, 1, 2].map((k) => {
  const v = img.data[(y * img.w + x) * 4 + k]
  return v <= 1 ? v * 255 : v
})
const palette = []
for (let y = 2; y < img.h - 2; y += 3)
  for (let x = 2; x < img.w - 2; x += 3) {
    const c = px(x, y)
    let flat = true
    for (const [dx, dy] of [[-2, -2], [2, -2], [-2, 2], [2, 2], [0, 2], [2, 0]]) {
      const d = px(x + dx, y + dy)
      if (Math.abs(d[0] - c[0]) + Math.abs(d[1] - c[1]) + Math.abs(d[2] - c[2]) > 3) flat = false
    }
    if (flat && !palette.some((p) => Math.abs(p.c[0] - c[0]) + Math.abs(p.c[1] - c[1]) + Math.abs(p.c[2] - c[2]) < 4)) palette.push({ c, uv: [(x + 0.5) / img.w, (y + 0.5) / img.h] })
  }
/** The atlas cell nearest a colour (sRGB, compared roughly in perceptual weight). */
const cell = (hex) => {
  const t = [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255]
  let best = palette[0], bd = Infinity
  for (const p of palette) {
    const d = 2 * (p.c[0] - t[0]) ** 2 + 4 * (p.c[1] - t[1]) ** 2 + 3 * (p.c[2] - t[2]) ** 2
    if (d < bd) (bd = d), (best = p)
  }
  return best.uv
}

// ---------------- Noise (deterministic) ----------------
const hash = (x, z) => {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453
  return s - Math.floor(s)
}
const noise = (x, z) => {
  const xi = Math.floor(x), zi = Math.floor(z), fx = x - xi, fz = z - zi
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz)
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}
const pick = (list, t) => list[Math.min(list.length - 1, Math.floor(t * list.length))]

// ---------------- A mesh under construction: flat-shaded triangles, one palette UV each ----------------
function mesh() {
  return { pos: [], nrm: [], uv: [] }
}
const G = ([x, y, z]) => [-x, y, z] // world -> glTF
/** One triangle (world points) facing `up` (+1: its normal toward +y or outward from `inside`), coloured `uv`. */
function tri(m, a, b, c, uv, inside = null) {
  let [A, B, C] = [G(a), G(b), G(c)]
  const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]]
  let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
  // Facing: up for the ground; away from the stone's centre for a stone's faces.
  const want = inside ? [(A[0] + B[0] + C[0]) / 3 - G(inside)[0], (A[1] + B[1] + C[1]) / 3 - G(inside)[1], (A[2] + B[2] + C[2]) / 3 - G(inside)[2]] : [0, 1, 0]
  if (n[0] * want[0] + n[1] * want[1] + n[2] * want[2] < 0) {
    ;[B, C] = [C, B]
    n = n.map((k) => -k)
  }
  const len = Math.hypot(...n) || 1
  n = n.map((k) => k / len)
  for (const p of [A, B, C]) {
    m.pos.push(...p)
    m.nrm.push(...n)
    m.uv.push(...uv)
  }
}
const quad = (m, a, b, c, d, uv, inside) => (tri(m, a, b, c, uv, inside), tri(m, a, c, d, uv, inside))
/** A triangle (world points, facing up) with a UV per corner: flat-shaded, its colour blended across it. */
function triUV(m, pts, uvs) {
  let [A, B, C] = pts.map(G), U = uvs
  const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]]
  let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
  if (n[1] < 0) {
    ;[B, C] = [C, B]
    U = [U[0], U[2], U[1]]
    n = n.map((k) => -k)
  }
  const len = Math.hypot(...n) || 1
  n = n.map((k) => k / len)
  ;[A, B, C].forEach((q, k) => {
    m.pos.push(...q)
    m.nrm.push(...n)
    m.uv.push(...U[k])
  })
}
/** A flat, upward triangle with a UV per corner (the bed: its gradient blends smoothly across the triangle). */
function triV(m, pts, uvs) {
  let P = pts.map(G), U = uvs
  const u = [P[1][0] - P[0][0], P[1][2] - P[0][2]], v = [P[2][0] - P[0][0], P[2][2] - P[0][2]]
  // glTF faces are counter-clockwise seen from their front (here: from above, +y).
  if (u[1] * v[0] - u[0] * v[1] < 0) (P = [P[0], P[2], P[1]]), (U = [U[0], U[2], U[1]])
  for (let k = 0; k < 3; k++) {
    m.pos.push(...P[k])
    m.nrm.push(0, 1, 0)
    m.uv.push(...U[k])
  }
}

/**
 * Write `name`.glb: one primitive per part, each with its material: 'atlas' (the Fantasy palette, nearest filtering,
 * one flat colour per face) or 'bed' (the depth gradient, linear filtering, blended across faces).
 */
function glb(name, prims) {
  const chunks = [], views = [], accessors = [], primitives = []
  let off = 0, tris = 0
  const push = (arr) => {
    const b = new Uint8Array(arr.buffer)
    chunks.push(b)
    views.push({ buffer: 0, byteOffset: off, byteLength: b.byteLength, target: 34962 })
    off += b.byteLength
    return views.length - 1
  }
  for (const { m, material } of prims) {
    const n = m.pos.length / 3
    if (!n) continue
    tris += n / 3
    const lo = [0, 1, 2].map((k) => Math.min(...m.pos.filter((_, i) => i % 3 === k)))
    const hi = [0, 1, 2].map((k) => Math.max(...m.pos.filter((_, i) => i % 3 === k)))
    const at = accessors.length
    accessors.push({ bufferView: push(new Float32Array(m.pos)), componentType: 5126, count: n, type: 'VEC3', min: lo, max: hi })
    accessors.push({ bufferView: push(new Float32Array(m.nrm)), componentType: 5126, count: n, type: 'VEC3' })
    accessors.push({ bufferView: push(new Float32Array(m.uv)), componentType: 5126, count: n, type: 'VEC2' })
    primitives.push({ attributes: { POSITION: at, NORMAL: at + 1, TEXCOORD_0: at + 2 }, material })
  }
  const bin = new Uint8Array(off)
  let pos = 0
  for (const c of chunks) (bin.set(c, pos), (pos += c.length))
  const json = {
    asset: { version: '2.0', generator: 'tools/make-camp.mjs' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name, mesh: 0 }],
    meshes: [{ name, primitives }],
    // The Fantasy pack's own material (its palette texture, matte), and the bed's gradient when this model has a bed.
    materials: [{ name: 'FantasyPack_MAT', pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 1 } }],
    textures: [{ source: 0, sampler: 0 }],
    samplers: [{ magFilter: 9728, minFilter: 9728 }], // nearest: one flat colour per cell
    images: [{ uri: ATLAS, mimeType: 'image/png' }],
    buffers: [{ byteLength: bin.length }],
    bufferViews: views,
    accessors
  }
  // The blended textures this model uses, each with linear filtering (clamped): its colours blend across a face.
  // uri, repeat (tiled) or clamped, alpha-blended or opaque
  const extra = { bed: [BED_TX, false, false], land: [LAND_TX, false, false], grass: [GRASS_TX, true, false], dirt: [DIRT_TX, false, true] }
  const index = { atlas: 0 }
  for (const key of Object.keys(extra)) {
    if (!primitives.some((q) => q.material === key)) continue
    const [uri, repeat, blend] = extra[key]
    index[key] = json.materials.length
    json.images.push({ uri, mimeType: 'image/png' })
    json.samplers.push(repeat ? { magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 } : { magFilter: 9729, minFilter: 9729, wrapS: 33071, wrapT: 33071 })
    json.textures.push({ source: json.images.length - 1, sampler: json.samplers.length - 1 })
    const mat = { name: `camp_${key}`, pbrMetallicRoughness: { baseColorTexture: { index: json.textures.length - 1 }, metallicFactor: 0, roughnessFactor: 1 } }
    if (blend) mat.alphaMode = 'BLEND'
    json.materials.push(mat)
  }
  for (const q of primitives) q.material = index[q.material]
  writeFileSync(join(OUT, `${name}.glb`), writeGlb({ json, bin }))
  console.log(`${name}.glb  ${tris} triangles  ${(bin.length / 1024).toFixed(1)} KB`)
}

/**
 * The land's colours: u runs grass (0) to worn earth (0.55) to stony ground (1), v dark (0) to light (1). A UV per
 * corner (landUV) blends them across each triangle, so worn ground fades into grass instead of stepping in squares.
 */
function writeLandTexture() {
  const at = [
    [0, 0x37552a, 0x5f7f3a],
    [0.55, 0x4f3d2a, 0x74593a],
    [1, 0x4b4842, 0x66604f]
  ]
  const ch = (c, i) => ((c >> (16 - 8 * i)) & 255) / 255
  const N = 64
  const img = image(N, N)
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const u = x / (N - 1), v = y / (N - 1)
      const k = u <= at[1][0] ? 1 : 2, [u0, d0, l0] = at[k - 1], [u1, d1, l1] = at[k]
      const f = (u - u0) / (u1 - u0)
      const px = [0, 1, 2].map((i) => {
        const a = ch(d0, i) * (1 - v) + ch(l0, i) * v, b = ch(d1, i) * (1 - v) + ch(l1, i) * v
        return a * (1 - f) + b * f
      })
      img.data.set([...px, 1], (y * N + x) * 4)
    }
  writePng(join(OUT, LAND_TX), img)
}

/** The bed's depth gradient: u 0 (by the land) murky olive, to u 1 (open water) near black. */
function writeBedTexture() {
  const stops = [[0, 0x3d3a22], [0.18, 0x2e3420], [0.45, 0x1a241b], [0.75, 0x111a16], [1, 0x0c1311]]
  const img = image(256, 4)
  const ch = (c, i) => ((c >> (16 - 8 * i)) & 255) / 255
  for (let x = 0; x < 256; x++) {
    const t = x / 255
    let k = stops.findIndex((st) => st[0] >= t)
    if (k < 1) k = 1
    const [t0, c0] = stops[k - 1], [t1, c1] = stops[k]
    const f = Math.min(1, Math.max(0, (t - t0) / (t1 - t0)))
    for (let y = 0; y < 4; y++) img.data.set([ch(c0, 0) * (1 - f) + ch(c1, 0) * f, ch(c0, 1) * (1 - f) + ch(c1, 1) * f, ch(c0, 2) * (1 - f) + ch(c1, 2) * f, 1], (y * 256 + x) * 4)
  }
  writePng(join(OUT, BED_TX), img)
}

// ---------------- The ground ----------------
const LAND_Y = 0.08 // looks.ts FLOOR_Y: where the textured floor used to be (the feet offset the game measures)
const BED_Y = 0.015 // under the water surface (looks.ts WATER_Y)
const BANK_IN = 0.6, BANK_OUT = 0.9 // the bank: from this far inland of the shore line to this far out
const F = L.CAMPFIRE.fire, P = { x0: L.SPAWN.x - 6, x1: L.SPAWN.x + 6, z0: L.SPAWN.z - 4, z1: L.SPAWN.z + 4 }
const plazaDist = (x, z) => Math.hypot(Math.max(P.x0 - x, 0, x - P.x1), Math.max(P.z0 - z, 0, z - P.z1))
const toSegment = (x, z, a, b) => {
  const dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)))
  return Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t))
}
const toLine = (x, z, line) => line.reduce((d, p, i) => (i ? Math.min(d, toSegment(x, z, line[i - 1], p)) : d), Infinity)
const [, , pathL, pathR] = L.SWAMP_EDGES

const clamp01 = (t) => Math.min(1, Math.max(0, t))
/**
 * The land at (x, z) as a UV on the land texture: u how worn it is (grass 0, earth 0.55, stone 1), v how light.
 * Worn: the ring round the fire, the plaza and a band round it, the walk from the plaza into the ring, the path's
 * mouth; stony at the crags' feet; darker (damp) by the water. All smooth, so the colours blend.
 */
function landUV(x, z) {
  const fire = Math.hypot(x - F.x, z - F.z), pd = plazaDist(x, z)
  let u = Math.max(
    0.55 * clamp01(1 - (fire - 1.3) / 3.8),
    pd === 0 ? 0.35 : 0.42 * clamp01(1 - pd / 1.8),
    0.5 * clamp01(1 - toSegment(x, z, { x: P.x0, z: F.z }, { x: F.x + 3, z: F.z }) / 1.6),
    0.42 * clamp01(1 - toSegment(x, z, { x: L.SPAWN.x, z: P.z1 }, { x: L.SPAWN.x + 0.6, z: L.shoreZ(L.SPAWN.x) }) / 2.6)
  )
  const crag = clamp01((L.SCENE_MIN_Z + 5.5 - z) / 3)
  if (crag > 0) u = Math.max(u, 0.55 + 0.45 * crag)
  u = clamp01(u + (noise(x * 0.6, z * 0.6) - 0.5) * 0.14)
  let v = 0.2 + 0.65 * noise(x * 0.12, z * 0.12)
  if (L.shoreZ(x) - z < 1.6) v *= 0.55 // damp by the water
  return [u, v]
}
/** How far (m) a bed point is from land: the shore or the causeway's sides. Its gradient UV is this over 14 m. */
const bedDepth = (x, z) => Math.min(z - L.shoreZ(x), toLine(x, z, pathL), toLine(x, z, pathR))

/** A soft-edged patch of worn earth: brown with darker and lighter flecks, its alpha falling off in a ragged edge. */
function writeDirtTexture() {
  const N = 256
  const img = image(N, N)
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const u = (x + 0.5) / N - 0.5, v = (y + 0.5) / N - 0.5
      const a = Math.atan2(v, u), r = Math.hypot(u, v) * 2
      const edge = 0.72 + 0.12 * Math.sin(a * 3 + 1.3) + 0.08 * Math.sin(a * 7 + 0.4) + 0.05 * (noise(x * 0.09, y * 0.09) - 0.5)
      const alpha = Math.min(1, Math.max(0, (edge - r) / 0.28)) ** 1.5 * 0.92
      const f = noise(x * 0.12 + 7, y * 0.12) * 0.6 + noise(x * 0.5, y * 0.5 + 3) * 0.4
      const c = [0.34 + 0.12 * f, 0.26 + 0.09 * f, 0.17 + 0.06 * f]
      img.data.set([...c, alpha], (y * N + x) * 4)
    }
  writePng(join(OUT, DIRT_TX), img)
}

/**
 * Worn earth laid over the grass: one flat quad per patch (DIRT_TX, alpha-blended), turned and sized at random, where
 * people walk and sit: round the fire, a ring round the plaza, the walk from the plaza into the ring, the path's mouth.
 */
function buildDirt() {
  const m = mesh()
  let s = 777
  const r = () => ((s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff)
  const patch = (x, z, size) => {
    const a = r() * Math.PI, c = Math.cos(a) * size / 2, sn = Math.sin(a) * size / 2, y = LAND_Y + 0.008 + r() * 0.004
    const P = [[x - c + sn, y, z - sn - c], [x + c + sn, y, z + sn - c], [x + c - sn, y, z + sn + c], [x - c - sn, y, z - sn + c]]
    const U = [[0, 0], [1, 0], [1, 1], [0, 1]]
    triV(m, [P[0], P[1], P[2]], [U[0], U[1], U[2]])
    triV(m, [P[0], P[2], P[3]], [U[0], U[2], U[3]])
  }
  patch(F.x, F.z, 9.5) // the ring
  for (let k = 0; k < 6; k++) patch(F.x + (r() - 0.5) * 5, F.z + (r() - 0.5) * 5, 3 + r() * 2.5)
  // A ring round the plaza, its walk into the ring and the path's mouth.
  for (let x = P.x0; x <= P.x1; x += 2.2 + r()) for (const z of [P.z0 - 0.4, P.z1 + 0.4]) patch(x + (r() - 0.5), z + (r() - 0.5) * 0.6, 2.4 + r() * 1.6)
  for (let z = P.z0; z <= P.z1; z += 2.2 + r()) for (const x of [P.x0 - 0.4, P.x1 + 0.4]) patch(x + (r() - 0.5) * 0.6, z + (r() - 0.5), 2.4 + r() * 1.6)
  for (let x = F.x + 3; x < P.x0; x += 1.4) patch(x, F.z + (r() - 0.5) * 0.6, 2.6 + r())
  for (let z = P.z1; z < L.PATH_HEAD_Z; z += 1.3) patch(L.SPAWN.x + (r() - 0.5) * 1.2, z, 3.2 + r() * 1.2)
  return m
}

function buildGround() {
  const m = mesh(), bed = mesh(), land = mesh()
  const STEP = 2, LAND_ROWS = 12, BED_ROWS = 14
  const cols = []
  for (let x = 0; x <= L.SCENE_SIZE + 0.01; x += STEP) {
    const s = L.shoreZ(x), pts = []
    for (let j = 0; j <= LAND_ROWS; j++) {
      const z = L.SCENE_MIN_Z + ((s - BANK_IN - L.SCENE_MIN_Z) * j) / LAND_ROWS
      pts.push([x, LAND_Y, z]) // flat: the grass texture carries the detail, and flat faces don't facet
    }
    for (let j = 0; j <= BED_ROWS; j++) {
      // Dense by the shore (where the bed's colour changes), wide out in the open water.
      const z = s + BANK_OUT + (L.SCENE_SIZE - s - BANK_OUT) * (j / BED_ROWS) ** 1.9
      pts.push([x, BED_Y, z]) // flat: a tilted face catches the light differently and shows as a tile
    }
    cols.push(pts)
  }
  for (let i = 0; i + 1 < cols.length; i++) {
    const a = cols[i], b = cols[i + 1]
    for (let j = 0; j + 1 < a.length; j++) {
      const p = [a[j], b[j], b[j + 1], a[j + 1]]
      const cx = (p[0][0] + p[2][0]) / 2, cz = (p[0][2] + p[2][2]) / 2
      const bank = j === LAND_ROWS // the strip from the land's edge down under the water
      const alt = (i + j) % 2
      if (j > LAND_ROWS) {
        // The bed: a UV per corner on the depth gradient, so its colour blends across every triangle.
        const uv = (q) => [Math.min(1, Math.max(0, bedDepth(q[0], q[2]) / 14)), 0.5]
        const [b1, b2] = alt ? [[p[0], p[1], p[2]], [p[0], p[2], p[3]]] : [[p[0], p[1], p[3]], [p[1], p[2], p[3]]]
        triV(bed, b1, b1.map(uv))
        triV(bed, b2, b2.map(uv))
        continue
      }
      const t1 = alt ? [p[0], p[1], p[2]] : [p[0], p[1], p[3]]
      const t2 = alt ? [p[0], p[2], p[3]] : [p[1], p[2], p[3]]
      if (bank) {
        const colour = cell(pick([0x3a3122, 0x433827], noise(cx, cz)))
        tri(m, ...t1, colour)
        tri(m, ...t2, colour)
        continue
      }
      // The land: the grass texture tiled in world space (GRASS_TILE m per repeat); the worn earth is dirt patches over it.
      const uv = (q) => [q[0] / GRASS_TILE, q[2] / GRASS_TILE]
      triV(land, t1, t1.map(uv))
      triV(land, t2, t2.map(uv))
    }
  }
  return [{ m, material: 'atlas' }, { m: land, material: 'grass' }, { m: bed, material: 'bed' }, { m: buildDirt(), material: 'dirt' }]
}

// ---------------- The edge stones ----------------
let seed = 9173
const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff)
const jit = (lo, hi) => lo + rnd() * (hi - lo)

/** One stone: a jittered box `len` along (dx, dz), `wid` across, from y0 to y0 + h, centred on (x, z). */
function stone(m, x, z, dx, dz, len, wid, y0, h) {
  const l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l, vx = -uz, vz = ux
  const corner = (sa, sb, top) => {
    const a = sa * len / 2 + (top ? jit(-0.07, 0.07) : 0), b = sb * wid / 2 + (top ? jit(-0.06, 0.06) : 0)
    return [x + a * ux + b * vx, top ? y0 + h + jit(-0.06, 0.05) : y0, z + a * uz + b * vz]
  }
  const B = [corner(-1, -1, 0), corner(1, -1, 0), corner(1, 1, 0), corner(-1, 1, 0)]
  const T = [corner(-1, -1, 1), corner(1, -1, 1), corner(1, 1, 1), corner(-1, 1, 1)]
  const mid = [x, y0 + h / 2, z]
  // The atlas's neutral and cool greys (its warm greys, 716c6c and the like, turn mauve in the afternoon light).
  const grey = () => cell(pick([0x5f5f5f, 0x656565, 0x4b4b4b, 0x43474b], rnd()))
  quad(m, T[0], T[1], T[2], T[3], cell(rnd() < 0.55 ? pick([0x4f6431, 0x5c7039, 0x435a2b], rnd()) : 0x797979), mid) // top: often mossy
  for (let k = 0; k < 4; k++) quad(m, B[k], B[(k + 1) % 4], T[(k + 1) % 4], T[k], grey(), mid)
}

/**
 * The edge stones as separate models (EDGE_STONES variants, each a unit stone: 1 m along its local X, 1 m tall, 1 m
 * across, its base at the origin), so lookdecor.ts places each stone as its own decoration, movable in the Creator Hub,
 * and swampwalls.ts puts each one's collider where it stands.
 */
const EDGE_STONES = 6
function buildEdgeStone() {
  const m = mesh()
  stone(m, 0, 0, 1, 0, 1, 1, 0, 1)
  return m
}

// ---------------- The plaza's flagstones ----------------
/**
 * Irregular grey flagstones over the plaza (a jittered grid of ~1.15 m cells, each stone a six-sided slab with grass
 * round it), a few missing inside and about half kept in a band just outside, so its edge is ragged.
 */
function buildFlagstones() {
  const m = mesh()
  // Tops at the plaza's walking height (layout.ts PLAZA_Y), 2 cm over the grass: level underfoot, on or off a stone.
  const TOP = L.PLAZA_Y, BOT = LAND_Y - 0.03
  let count = 0
  /**
   * One flagstone: an irregular slab of 5-8 sides, stretched along a random direction, about `r` m across its middle,
   * its top at `top`. Mostly the cool greys, now and then mossy.
   */
  // Where the path's own walking boxes lie (from 1 m inside the plaza on, at FLAG_Y + 1-3 cm), a stone's top is theirs,
  // so you stand on the stone there too; everywhere else the plaza's height.
  const onPath = (x, z) => z > P.z1 - 1.3 && toLine(x, z, L.CAMP_ROUTE) < L.CAMP_PATH_W / 2 + 0.1
  const slab = (cx, cz, r, top) => {
    if (onPath(cx, cz)) top = L.APPROACH_PATH.flatY + 0.02
    const sides = 5 + Math.floor(rnd() * 4), turn = rnd() * Math.PI * 2, stretch = jit(0.75, 1.3), dir = rnd() * Math.PI
    const cd = Math.cos(dir), sd = Math.sin(dir)
    const ring = Array.from({ length: sides }, (_, k) => {
      const a = turn + (k / sides) * Math.PI * 2 + jit(-0.35, 0.35) / sides * 3, rr = r * jit(0.72, 1.12)
      let u = rr * Math.cos(a), v = rr * Math.sin(a)
      const along = (u * cd + v * sd) * stretch, across = (-u * sd + v * cd) / stretch
      return [cx + along * cd - across * sd, cz + along * sd + across * cd]
    })
    const uv = cell(rnd() < 0.15 ? pick([0x5c7039, 0x4f6431], rnd()) : pick([0x8b8b95, 0x848488, 0x91929d, 0x6e6f7a, 0x7c7d86], rnd()))
    const T = ring.map(([px, pz]) => [px, top, pz]), B = ring.map(([px, pz]) => [px, BOT, pz]), mid = [cx, (top + BOT) / 2, cz]
    for (let k = 1; k + 1 < sides; k++) tri(m, T[0], T[k], T[k + 1], uv)
    const side = cell(pick([0x5f5f5f, 0x656565], rnd()))
    for (let k = 0; k < sides; k++) quad(m, B[k], B[(k + 1) % sides], T[(k + 1) % sides], T[k], side, mid)
    count++
  }
  // The plaza: stones of mixed sizes thrown at random (dart throwing), each kept clear of the others by a little grass;
  // dense inside the plaza, thinning out past its edge so the edge is ragged.
  const placed = []
  const PAD = 0.9
  for (let tries = 0; tries < 2600; tries++) {
    const x = jit(P.x0 - PAD, P.x1 + PAD), z = jit(P.z0 - PAD, P.z1 + PAD), d = plazaDist(x, z)
    if (d > 0 && rnd() > 0.55 - d * 0.5) continue
    const r = jit(0.3, 0.62)
    if (placed.some((q) => Math.hypot(q.x - x, q.z - z) < (q.r + r) * 1.05 + jit(0.05, 0.14))) continue
    placed.push({ x, z, r })
    slab(x, z, r, TOP + jit(-0.012, 0.012))
  }
  // The path's first stretch, from the plaza to the water: a lane of the same stones, three abreast, so the plaza runs
  // on into the path. The brick causeway starts where the water does (make-pads.mjs drawFrom).
  for (const sp of L.routeSpots(1.1, 0.6, 0)) {
    const c = Math.cos((sp.yaw * Math.PI) / 180), sn = Math.sin((sp.yaw * Math.PI) / 180)
    for (const o of [-1.45, 0, 1.45]) {
      if (rnd() > 0.93) continue
      const ox = o + jit(-0.18, 0.18), cx = sp.x + ox * c + jit(-0.1, 0.1), cz = sp.z + ox * sn + jit(-0.1, 0.1)
      if (plazaDist(cx, cz) < 0.2) continue // the plaza's own stones are there
      if (cz > L.PATH_HEAD_Z + 0.05) continue // the brick causeway starts here (make-pads.mjs); its edge overlaps them
      slab(cx, cz, jit(0.36, 0.58), TOP + jit(-0.01, 0.01))
    }
  }
  // One row right along the causeway's head, tucked under its edge (the brick sits higher), so no earth shows between.
  {
    const z = L.PATH_HEAD_Z - 0.3, half = L.CAMP_PATH_W / 2 + 0.3
    const mid = L.SHORE_S > 0 ? L.routeSpots(0.25, 0, 0).find((p) => p.z >= z) ?? { x: L.SPAWN.x } : { x: L.SPAWN.x }
    for (let x = mid.x - half + 0.45; x <= mid.x + half - 0.4; x += jit(0.95, 1.1)) {
      slab(x + jit(-0.06, 0.06), z + jit(-0.06, 0.06), jit(0.42, 0.54), TOP + jit(-0.01, 0.005))
    }
  }
  // A trail of the same stones from the plaza's west edge into the ring's open side.
  for (let x = P.x0 - 0.7, k = 0; x > F.x + 2.2; x -= jit(0.85, 1.0), k++) { // into the open side, short of the pit
    slab(x, F.z + (k % 2 ? 0.32 : -0.28) + jit(-0.1, 0.1), jit(0.34, 0.48), TOP)
  }
  console.log(`  ${count} flagstones`)
  return m
}

writeBedTexture()
writeDirtTexture()
glb('swamp_ground', buildGround())
for (let k = 0; k < EDGE_STONES; k++) glb(`edge_stone_${k}`, [{ m: buildEdgeStone(), material: 'atlas' }])
glb('camp_flagstones', [{ m: buildFlagstones(), material: 'atlas' }])
