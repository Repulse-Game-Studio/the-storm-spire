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
//   swamp_kerb.glb    Chunky edge stones along the shore and both sides of the path (layout.ts SWAMP_EDGES), where the
//                     colliders are (platforms/dcl/src/swampwalls.ts): you bump into the stones you see.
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
if (!existsSync(join(OUT, ATLAS))) throw new Error(`missing ${ATLAS}: run npm run fantasy first`)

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
  const usesBed = prims.some((p) => p.material === 'bed' && p.m.pos.length)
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
    primitives.push({ attributes: { POSITION: at, NORMAL: at + 1, TEXCOORD_0: at + 2 }, material: material === 'bed' ? 1 : 0 })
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
  if (usesBed) {
    json.materials.push({ name: 'swamp_bed', pbrMetallicRoughness: { baseColorTexture: { index: 1 }, metallicFactor: 0, roughnessFactor: 1 } })
    json.textures.push({ source: 1, sampler: 1 })
    json.samplers.push({ magFilter: 9729, minFilter: 9729, wrapS: 33071, wrapT: 33071 }) // linear, clamped
    json.images.push({ uri: BED_TX, mimeType: 'image/png' })
  }
  writeFileSync(join(OUT, `${name}.glb`), writeGlb({ json, bin }))
  console.log(`${name}.glb  ${tris} triangles  ${(bin.length / 1024).toFixed(1)} KB`)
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

/** The land's colour at (x, z): grass and moss, worn to earth where people walk and sit, rock at the crags' feet. */
function landColour(x, z) {
  // Slow noise: the grass drifts between shades over ~8 m patches (fast noise made a checkerboard of 2 m squares).
  const n = noise(x * 0.12, z * 0.12), n2 = noise(x * 0.45 + 40, z * 0.45)
  const fire = Math.hypot(x - F.x, z - F.z)
  if (fire < 1.6) return 0x3a332b // ash round the pit
  if (plazaDist(x, z) === 0) return pick([0x3b4a29, 0x45512c], noise(x, z)) // grass in the flagstones' gaps
  // Worn earth: the ring, a band round the plaza, the walk from the plaza into the ring, the path mouth.
  const worn = Math.max(
    fire < 4.6 ? 1 - (fire - 1.6) / 3 : 0,
    plazaDist(x, z) < 1.4 ? 0.8 - plazaDist(x, z) * 0.4 : 0,
    x > 38.5 && x < P.x0 && z > -6 && z < -3 ? 0.8 : 0,
    Math.abs(x - L.SPAWN.x) < 3.2 && z > P.z1 && z < L.shoreZ(x) ? 0.75 : 0
  )
  if (worn + n2 * 0.35 > 0.75) return pick([0x6b5236, 0x5e4a33, 0x74593a], n)
  if (z < L.SCENE_MIN_Z + 4.5 + n * 1.5) return pick([0x5a554c, 0x4d4a43, 0x635b4e], n2) // stony ground at the crags
  if (L.shoreZ(x) - z < 1.2) return pick([0x3d5129, 0x4a5a2c, 0x45512a], n2) // damp moss by the water
  return pick([0x3f5f2e, 0x4e6e33, 0x55723a, 0x5c7c38], n * 0.85 + n2 * 0.15)
}
/** How far (m) a bed point is from land: the shore or the causeway's sides. Its gradient UV is this over 14 m. */
const bedDepth = (x, z) => Math.min(z - L.shoreZ(x), toLine(x, z, pathL), toLine(x, z, pathR))

function buildGround() {
  const m = mesh(), bed = mesh()
  const STEP = 2, LAND_ROWS = 12, BED_ROWS = 14
  const cols = []
  for (let x = 0; x <= L.SCENE_SIZE + 0.01; x += STEP) {
    const s = L.shoreZ(x), pts = []
    for (let j = 0; j <= LAND_ROWS; j++) {
      const z = L.SCENE_MIN_Z + ((s - BANK_IN - L.SCENE_MIN_Z) * j) / LAND_ROWS
      pts.push([x, j === LAND_ROWS ? LAND_Y + 0.01 : LAND_Y + 0.03 * noise(x * 0.7, z * 0.7), z])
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
      const colour = bank ? pick([0x3a3122, 0x433827], noise(cx, cz)) : landColour(cx, cz)
      // Each triangle its own shade of the same ground: split the quad on alternating diagonals, colour per half.
      const t1 = alt ? [p[0], p[1], p[2]] : [p[0], p[1], p[3]]
      const t2 = alt ? [p[0], p[2], p[3]] : [p[1], p[2], p[3]]
      tri(m, ...t1, cell(colour))
      // The other half a nearby sample: mostly the same colour, now and then the next shade (no checkerboard).
      const c2 = bank ? colour : landColour(cx + 0.35, cz + 0.25)
      tri(m, ...t2, cell(c2))
    }
  }
  return [{ m, material: 'atlas' }, { m: bed, material: 'bed' }]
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

function buildKerb() {
  const m = mesh()
  let count = 0
  for (const line of L.SWAMP_EDGES) {
    // Arc length along the line; a stone every 1-1.3 m, set across the waterline (shore) or on the path's walking height.
    const acc = [0]
    for (let i = 1; i < line.length; i++) acc.push(acc[i - 1] + Math.hypot(line[i].x - line[i - 1].x, line[i].z - line[i - 1].z))
    const total = acc[acc.length - 1]
    for (let s = 0.4; s < total; s += jit(1.15, 1.45)) {
      const i = Math.max(1, acc.findIndex((a) => a >= s)), a = line[i - 1], b = line[i]
      const t = (s - acc[i - 1]) / Math.max(1e-6, acc[i] - acc[i - 1])
      const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t, y = a.y + (b.y - a.y) * t
      const onStair = y > L.APPROACH_PATH.flatY + 0.01
      // Shore and flat path: from the bed up past the walking height. Stair: sitting on the step.
      const y0 = onStair ? y - 0.05 : 0
      const h = (onStair ? 0 : y) + jit(0.32, 0.55)
      stone(m, x + jit(-0.08, 0.08), z + jit(-0.08, 0.08), b.x - a.x, b.z - a.z, jit(0.85, 1.25), jit(0.45, 0.62), y0, h)
      count++
    }
  }
  console.log(`  ${count} edge stones`)
  return m
}

// ---------------- The plaza's flagstones ----------------
/**
 * Irregular grey flagstones over the plaza (a jittered grid of ~1.15 m cells, each stone a six-sided slab with grass
 * round it), a few missing inside and about half kept in a band just outside, so its edge is ragged.
 */
function buildFlagstones() {
  const m = mesh()
  const CELL = 1.15, PAD = 0.7, TOP = L.APPROACH_PATH.flatY, BOT = LAND_Y - 0.03
  let count = 0
  for (let x = P.x0 - PAD + CELL / 2; x < P.x1 + PAD; x += CELL)
    for (let z = P.z0 - PAD + CELL / 2; z < P.z1 + PAD; z += CELL) {
      const inside = plazaDist(x, z) === 0
      if (rnd() > (inside ? 0.96 : 0.45)) continue
      // Off the path where it leaves the plaza: its own mesh draws that.
      if (z > P.z1 - 0.3 && Math.abs(x - L.SPAWN.x) < L.CAMP_PATH_W / 2 + 0.2) continue
      const cx = x + jit(-0.14, 0.14), cz = z + jit(-0.14, 0.14), r = jit(0.44, 0.54), turn = jit(0, Math.PI)
      const top = TOP + jit(-0.012, 0.012)
      const ring = Array.from({ length: 6 }, (_, k) => {
        const a = turn + (k / 6) * Math.PI * 2 + jit(-0.32, 0.32), rr = r * jit(0.72, 1.12) // irregular, not a honeycomb
        return [cx + rr * Math.cos(a), cz + rr * Math.sin(a)]
      })
      // Cool blue-greys from the atlas: neutral greys read pink in the warm afternoon light.
      const uv = cell(rnd() < 0.15 ? pick([0x5c7039, 0x4f6431], rnd()) : pick([0x8b8b95, 0x848488, 0x91929d, 0x6e6f7a], rnd()))
      const T = ring.map(([px, pz]) => [px, top, pz]), B = ring.map(([px, pz]) => [px, BOT, pz]), mid = [cx, (top + BOT) / 2, cz]
      for (let k = 1; k < 5; k++) tri(m, T[0], T[k], T[k + 1], uv)
      const side = cell(pick([0x5f5f5f, 0x656565], rnd()))
      for (let k = 0; k < 6; k++) quad(m, B[k], B[(k + 1) % 6], T[(k + 1) % 6], T[k], side, mid)
      count++
    }
  console.log(`  ${count} flagstones`)
  return m
}

writeBedTexture()
glb('swamp_ground', buildGround())
glb('swamp_kerb', [{ m: buildKerb(), material: 'atlas' }])
glb('camp_flagstones', [{ m: buildFlagstones(), material: 'atlas' }])
