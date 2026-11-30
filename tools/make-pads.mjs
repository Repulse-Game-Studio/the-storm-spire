// Builds assets/models/pads/<mesh>_<look>.glb: every tier (layout.ts: the arcs that share a `mesh` name, a full ring or
// a tier's separate arcs, in one model) and the approach path (layout.ts APPROACH_PATH: the curved path and its stair) as ONE model per textured look, so each is a
// real mesh with its own UVs, not flat parts laid over its collider boxes.
// Run after changing the pad's radii or the look's band / under layers: npm run pads.
//
// A tier model's origin is CENTER on the tier's top (y 0). Its root node is `<mesh>_<look>`, with one child
// per surface (looks.ts padMesh lists them; the game gives each its material through GltfNodeModifiers):
//   top     the walking surface, UVs = world x, z / top.tile (one texture repeat every `tile` m, never a seam)
//   side    the outer and inner walls below the band, and the slab's underside; wall UVs = (arc length, height) /
//           side.tile, the arc stretched a hair so a whole number of repeats closes the ring with no seam
// Each node's material is baked in: its colour, and for a textured surface the look's floor texture, EMBEDDED (the
// Creator Hub editor can't load a model whose texture is a separate file). So the model looks right on its own, in the
// editor too; the game only overrides it to tint a charging tier. Because it embeds a Creator Hub Fantasy texture, the
// output is git-ignored like those (see NOTICE.md) and rebuilt by `npm run fantasy` and every tools/sync-dcl.mjs run.
//   band    the strip along the top of both walls (when the look has one)
//   under<i> the stepped layers under the slab (look.under: each `inset` m in from both edges, `h` m tall; textured
//           with the layer's `mesh` surface when it has one)
// The colliders are still layout.ts's boxes (arena.ts padBoxes); this mesh never collides (masks 0).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import * as L from '../shared/src/spire/layout.ts'
import { SLAB } from '../shared/src/spire/arena.ts'
import { LOOKS, padMeshes, pathMesh } from '../shared/src/spire/looks.ts'
import { writeGlb } from './glb.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const outDir = join(here, '..', 'assets', 'models', 'pads')
const floors = join(here, '..', 'assets', 'textures', 'fantasy') // fetched by tools/fetch-fantasy.mjs
const SEGMENTS = 128 // around the ring: 2.8 deg each, 7 mm off the true circle at 17 m

/** A mesh being built: flat arrays, triangles turned to face `out` (the face's outward normal). */
function part() {
  const pos = [], nrm = [], uv = [], idx = []
  const vert = (p, n, t) => (pos.push(...p), nrm.push(...n), uv.push(...t), pos.length / 3 - 1)
  /** A triangle turned to face its first vertex's normal (glTF front faces wind counter-clockwise). */
  const tri = (a, b, c) => {
    const ab = [pos[b * 3] - pos[a * 3], pos[b * 3 + 1] - pos[a * 3 + 1], pos[b * 3 + 2] - pos[a * 3 + 2]]
    const ac = [pos[c * 3] - pos[a * 3], pos[c * 3 + 1] - pos[a * 3 + 1], pos[c * 3 + 2] - pos[a * 3 + 2]]
    const cr = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]]
    const facing = cr[0] * nrm[a * 3] + cr[1] * nrm[a * 3 + 1] + cr[2] * nrm[a * 3 + 2]
    if (facing >= 0) idx.push(a, b, c)
    else idx.push(a, c, b)
  }
  /**
   * A quad a-b-c-d (any winding), each half turned on its own: on a tight bend a path quad's inner edge is only a few
   * cm long and the quad isn't quite convex, so one winding for both halves would flip one of them.
   */
  const quad = (a, b, c, d) => (tri(a, b, c), tri(a, c, d))
  return { pos, nrm, uv, idx, vert, quad, tri }
}

// ---------------- Arcs (a tier's pads) ----------------
// Angles in degrees as layout.ts (counter-clockwise from east, world x = r cos, z = r sin), relative to CENTER. Written
// mirrored like the path (glTF x = -world x): Decentraland mirrors glTF X on import, so a partial arc lands where the
// layout puts it (a full ring doesn't care).
const SEG_DEG = 360 / SEGMENTS
const rd = (d) => (d * Math.PI) / 180
const segs = (a0, a1) => Math.max(2, Math.ceil((a1 - a0) / SEG_DEG))
const full = (a0, a1) => a1 - a0 >= 359.999
const at = (r, deg, y) => [-r * Math.cos(rd(deg)), y, r * Math.sin(rd(deg))]
const radial = (deg, k) => [-k * Math.cos(rd(deg)), 0, k * Math.sin(rd(deg))]

/** A flat arc a0..a1 (deg), rIn..rOut at height y, facing up (+1) or down (-1); UVs = world x, z / tile. */
function annulus(m, rIn, rOut, y, up, tile, a0, a1) {
  const n = segs(a0, a1)
  const col = Array.from({ length: n + 1 }, (_, k) => {
    const d = a0 + ((a1 - a0) * k) / n
    return [rIn, rOut].map((r) => m.vert(at(r, d, y), [0, up, 0], [(r * Math.cos(rd(d))) / tile, (r * Math.sin(rd(d))) / tile]))
  })
  for (let i = 0; i < n; i++) m.quad(col[i][0], col[i][1], col[i + 1][1], col[i + 1][0])
}

/**
 * A curved wall of radius r over a0..a1 from y0 down to y1, facing outward (+1) or toward the centre (-1). UVs =
 * (arc length, height) / tile; on a full ring the arc is stretched a hair so whole repeats close it with no seam.
 */
function wall(m, r, y0, y1, out, tile, a0, a1) {
  const arcLen = rd(a1 - a0) * r
  const len = tile && full(a0, a1) ? Math.max(1, Math.round(arcLen / tile)) * tile : arcLen
  const n = segs(a0, a1)
  const col = Array.from({ length: n + 1 }, (_, k) => {
    const d = a0 + ((a1 - a0) * k) / n, u = (k / n) * len
    return [y0, y1].map((y) => m.vert(at(r, d, y), radial(d, out), tile ? [u / tile, y / tile] : [u, y]))
  })
  for (let i = 0; i < n; i++) m.quad(col[i][0], col[i][1], col[i + 1][1], col[i + 1][0])
}

/** The flat end of an arc at angle deg, rIn..rOut, y0 down to y1, facing on round the ring (+1) or back (-1). */
function cap(m, rIn, rOut, y0, y1, deg, dir, tile) {
  // The tangent (counter-clockwise) at deg is (-sin, cos) in world x, z; mirrored for glTF.
  const n = [dir * Math.sin(rd(deg)), 0, dir * Math.cos(rd(deg))]
  const t = tile || 1
  const v = [[rIn, y0], [rOut, y0], [rOut, y1], [rIn, y1]].map(([r, y]) => m.vert(at(r, deg, y), n, [r / t, y / t]))
  m.quad(v[0], v[1], v[2], v[3])
}

// ---------------- The approach path (layout.ts APPROACH_PATH) ----------------
// World coordinates, the model placed at the origin. Decentraland mirrors glTF X on import (and three.js turns models
// 180 deg to match), so a world point (x, y, z) is written as glTF (-x, y, z), normals likewise: the path then lands on
// the layout exactly. The flat part's top sits 3 cm over its pads (and 1 cm over the plaza's top); each step's top 5 mm
// under its pad's, so the top step never shares a plane with the Terrace where they meet.

/** The path's centre at arc length s, with its unit tangent (dx, dz) and the walker's right (rx, rz). */
function along(line, s) {
  let i = line.findIndex((p) => p.s > s) - 1
  if (i < 0) i = s <= 0 ? 0 : line.length - 2
  i = Math.min(i, line.length - 2)
  const a = line[i], b = line[i + 1]
  const t = Math.max(0, Math.min(1, (s - a.s) / (b.s - a.s)))
  const len = Math.hypot(b.x - a.x, b.z - a.z)
  const dx = (b.x - a.x) / len, dz = (b.z - a.z) / len
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, dx, dz, rx: dz, rz: -dx }
}

/**
 * The approach path in look `look`: { top, side, under } parts. The flat path's walls run down to the ground; the
 * stair's walls stop at its underside, a slant from the ground at its foot up to P.stair.under (the Terrace slab's
 * underside) at the top, so the stair joins the platform as a slab as thick as the platform's, not a block to the ground.
 */
function buildPath(P, look, headZ = null) {
  const T = look.top, S = look.side ?? look.top
  const R = look.under[0] ? look.under[0].mesh ?? look.under[0].s : S
  const tT = T.tile ?? 4, tS = S.tile ?? 4, tR = R.tile ?? 4
  const top = part(), side = part(), under = part()
  const s0 = P.steps[0].s0, s1 = P.length
  /** The bottom of the walls at arc length s: the ground on the flat path, the slanted underside on the stair. */
  const floorAt = (s) => (s <= s0 ? 0 : (P.stair.under * (s - s0)) / (s1 - s0))
  const k = P.stair.under / (s1 - s0) // the underside's rise per metre
  const w = P.w / 2
  const V = (x, y, z) => [-x, y, z] // world -> glTF
  const N = (x, y, z) => [-x, y, z]
  const yAt = (s) => {
    const st = P.steps.find((k) => s >= k.s0 - 1e-6 && s < k.s1 - 1e-6) ?? (s >= P.steps[P.steps.length - 1].s0 ? P.steps[P.steps.length - 1] : null)
    return st ? st.y - 0.005 : P.flatY + 0.03
  }
  // Stations: every centre-line sample, plus each step's start (a riser stands there).
  // `headZ`: the swamp look starts the brick at a straight east-west line by the water (layout.ts PATH_HEAD_Z): the
  // first stretch is clipped to z >= headZ, so its front edge is straight, not square to the curving path.
  const cut = headZ !== null
  const crossS = (k) => {
    for (let s = 0; s < P.length; s += 0.01) {
      const c = along(P.line, s)
      if (c.z + k * w * c.rz >= headZ) return s
    }
    return 0
  }
  const sLo = cut ? Math.max(0, Math.min(crossS(-1), crossS(1)) - 0.05) : 0
  const clipZ = (poly) => {
    // Sutherland-Hodgman against z >= headZ, on {x, z} points.
    const out = []
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length], pin = p.z >= headZ, qin = q.z >= headZ
      if (pin) out.push(p)
      if (pin !== qin) {
        const t = (headZ - p.z) / (q.z - p.z)
        out.push({ x: p.x + (q.x - p.x) * t, z: headZ })
      }
    }
    return out
  }
  const stations = [...new Set([sLo, ...P.line.map((p) => p.s), ...P.steps.map((k) => k.s0), P.length].filter((v) => v >= sLo).map((v) => Math.round(v * 1e4) / 1e4))].sort((a, b) => a - b)
  for (let i = 0; i + 1 < stations.length; i++) {
    const s0 = stations[i], s1 = stations[i + 1]
    if (s1 - s0 < 1e-4) continue
    const y = yAt((s0 + s1) / 2)
    const a = along(P.line, s0), b = along(P.line, s1)
    const edge = (c, k) => ({ x: c.x + k * w * c.rx, z: c.z + k * w * c.rz })
    const aL = edge(a, -1), aR = edge(a, 1), bL = edge(b, -1), bR = edge(b, 1)
    // Tread (clipped at the head line)
    if (cut && Math.min(aL.z, aR.z, bL.z, bR.z) < headZ) {
      const poly = clipZ([aL, aR, bR, bL])
      if (poly.length < 3) continue
      const q = poly.map((p) => top.vert(V(p.x, y, p.z), N(0, 1, 0), [p.x / tT, p.z / tT]))
      for (let k = 1; k + 1 < q.length; k++) top.tri(q[0], q[k], q[k + 1])
    } else {
      const q = [aL, aR, bR, bL].map((p) => top.vert(V(p.x, y, p.z), N(0, 1, 0), [p.x / tT, p.z / tT]))
      top.quad(q[0], q[1], q[2], q[3])
    }
    // Side walls, down to the ground (the scene floor covers their foot) or, on the stair, to its underside
    const fa = floorAt(s0), fb = floorAt(s1)
    for (let [sd, pa, pb, c] of [[-1, aL, bL, a], [1, aR, bR, a]]) {
      if (cut && (pa.z < headZ || pb.z < headZ)) {
        if (pa.z < headZ && pb.z < headZ) continue
        const t = (headZ - pa.z) / (pb.z - pa.z), hit = { x: pa.x + (pb.x - pa.x) * t, z: headZ }
        if (pa.z < headZ) pa = hit
        else pb = hit
      }
      const n = N(sd * c.rx, 0, sd * c.rz)
      const v = [[pa, y, s0], [pb, y, s1], [pb, fb, s1], [pa, fa, s0]].map(([p, yy, ss]) => side.vert(V(p.x, yy, p.z), n, [ss / tS, yy / tS]))
      side.quad(v[0], v[1], v[2], v[3])
    }
    // The stair's slanted underside (facing down and on up the stair)
    if (fb > 1e-6) {
      const len = Math.hypot(1, k)
      const n = N((k * a.dx) / len, -1 / len, (k * a.dz) / len)
      const v = [[aL, fa, -w, s0], [aR, fa, w, s0], [bR, fb, w, s1], [bL, fb, -w, s1]].map(([p, yy, u, ss]) => under.vert(V(p.x, yy, p.z), n, [u / tR, Math.hypot(ss - s0, yy) / tR + (s0 * Math.hypot(1, k)) / tR]))
      under.quad(v[0], v[1], v[2], v[3])
    }
    // Riser where the height steps up (facing back down the path)
    const yPrev = i > 0 ? yAt((stations[i - 1] + s0) / 2) : y
    if (y > yPrev + 1e-6) {
      const n = N(-a.dx, 0, -a.dz)
      const v = [[aL, y], [aR, y], [aR, yPrev], [aL, yPrev]].map(([p, yy], j) => side.vert(V(p.x, yy, p.z), n, [(j === 0 || j === 3 ? -w : w) / tS, yy / tS]))
      side.quad(v[0], v[1], v[2], v[3])
    }
  }
  // The clipped start gets a front face along the head line: the head of the causeway, from its top to the ground.
  if (cut) {
    const edgeAt = (k) => {
      const c = along(P.line, crossS(k))
      return { x: c.x + k * w * c.rx, z: headZ }
    }
    const pL = edgeAt(-1), pR = edgeAt(1), y = yAt(sLo + 0.1)
    const n = N(0, 0, -1)
    const v = [[pL, y], [pR, y], [pR, 0], [pL, 0]].map(([p, yy]) => side.vert(V(p.x, yy, p.z), n, [p.x / tS, yy / tS]))
    side.quad(v[0], v[1], v[2], v[3])
  }
  // The end face at the Terrace edge, down to the stair's underside (inside the platform's slab: it closes the mesh).
  const e = along(P.line, P.length), y = yAt(P.length - 0.01)
  const eL = { x: e.x - w * e.rx, z: e.z - w * e.rz }, eR = { x: e.x + w * e.rx, z: e.z + w * e.rz }
  const n = N(e.dx, 0, e.dz)
  const v = [[eL, y], [eR, y], [eR, P.stair.under], [eL, P.stair.under]].map(([p, yy], j) => side.vert(V(p.x, yy, p.z), n, [(j === 0 || j === 3 ? -w : w) / tS, yy / tS]))
  side.quad(v[0], v[1], v[2], v[3])
  return { top, side, under }
}

/**
 * The approach path in look `look` as GLB bytes (null if the look draws it as parts), plus its triangle count.
 * `textureFile` as padGlb.
 */
export function pathGlb(look, textureFile = (floor) => join(floors, `${floor}.jpg`)) {
  const spec = pathMesh(L, look)
  if (!spec) return null
  const parts = buildPath(L.APPROACH_PATH, look, look.water ? L.PATH_HEAD_Z : null)
  const surfaces = Object.fromEntries(spec.nodes.map((n) => [n.path.split('/')[1], n.s]))
  return { spec, bytes: glb(spec.root, parts, surfaces, textureFile), tris: Object.values(parts).reduce((t, m) => t + m.idx.length / 3, 0), parts: Object.keys(parts) }
}

/**
 * One look's model of a group of arcs (a tier: padMeshes): { name: part } for every node padMesh lists. Each arc gets
 * its top, its walls below the band, its band, the slab's underside and the stepped layers under it, each layer `inset`
 * m in from the arc's edges AND its ends (so the steps show at the ends too); a partial arc is closed off at both ends.
 */
function build(arcs, look) {
  const S = look.side ?? look.top
  const tT = look.top.tile ?? 4, tS = S.tile ?? 4
  const band = look.band?.h ?? 0
  const parts = { top: part(), side: part() }
  if (look.band) parts.band = part()
  look.under.forEach((_, i) => (parts[`under${i}`] = part()))
  for (const p of arcs) {
    const a0 = p.a0, a1 = p.a0 + Math.min(360, p.a1 - p.a0), ring = full(a0, a1)
    annulus(parts.top, p.rIn, p.rOut, 0, 1, tT, a0, a1)
    wall(parts.side, p.rOut, -band, -SLAB, 1, tS, a0, a1)
    wall(parts.side, p.rIn, -band, -SLAB, -1, tS, a0, a1)
    annulus(parts.side, p.rIn, p.rOut, -SLAB, -1, tS, a0, a1)
    if (!ring) for (const [d, dir] of [[a0, -1], [a1, 1]]) cap(parts.side, p.rIn, p.rOut, -band, -SLAB, d, dir, tS)
    if (look.band) {
      wall(parts.band, p.rOut, 0, -band, 1, 0, a0, a1)
      wall(parts.band, p.rIn, 0, -band, -1, 0, a0, a1)
      if (!ring) for (const [d, dir] of [[a0, -1], [a1, 1]]) cap(parts.band, p.rIn, p.rOut, 0, -band, d, dir, 0)
    }
    let y = -SLAB
    look.under.forEach((u, i) => {
      const m = parts[`under${i}`]
      const rIn = p.rIn + u.inset, rOut = p.rOut - u.inset
      const s = u.mesh ?? u.s, tile = s.floor ? s.tile ?? 4 : 0
      // In from the ends by `inset` m at the layer's middle radius.
      const da = ring ? 0 : (u.inset / ((rIn + rOut) / 2)) * (180 / Math.PI)
      const b0 = a0 + da, b1 = a1 - da
      wall(m, rOut, y, y - u.h, 1, tile, b0, b1)
      wall(m, rIn, y, y - u.h, -1, tile, b0, b1)
      annulus(m, rIn, rOut, y - u.h, -1, tile || 1, b0, b1)
      if (!ring) for (const [d, dir] of [[b0, -1], [b1, 1]]) cap(m, rIn, rOut, y, y - u.h, d, dir, tile)
      y -= u.h
    })
  }
  return parts
}

/** The parts as a GLB: root node `root`, one child node + mesh + material per part (base colour from its surface). */
function glb(root, parts, surfaces, textureFile) {
  const json = { asset: { version: '2.0', generator: 'storm-spire make-pads' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ name: root, children: [] }], meshes: [], materials: [], accessors: [], bufferViews: [], buffers: [{ byteLength: 0 }] }
  const chunks = []
  let off = 0
  const push = (arr, target) => {
    const bytes = new Uint8Array(arr.buffer)
    chunks.push(bytes)
    const pad = (4 - (bytes.length % 4)) % 4
    if (pad) chunks.push(new Uint8Array(pad))
    json.bufferViews.push({ buffer: 0, byteOffset: off, byteLength: bytes.length, target })
    off += bytes.length + pad
    return json.bufferViews.length - 1
  }
  // A floor texture, embedded once per file.
  const textures = new Map()
  const textureOf = (floor) => {
    if (!textures.has(floor)) {
      const file = textureFile(floor)
      if (!existsSync(file)) throw new Error(`missing ${file}: run npm run fantasy`)
      json.images ??= []
      json.textures ??= []
      json.samplers ??= [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }] // linear, mipmapped, repeat
      json.images.push({ bufferView: push(new Uint8Array(readFileSync(file))), mimeType: 'image/jpeg' })
      json.textures.push({ source: json.images.length - 1, sampler: 0 })
      textures.set(floor, json.textures.length - 1)
    }
    return textures.get(floor)
  }
  for (const [name, m] of Object.entries(parts)) {
    const n = m.pos.length / 3
    const lo = [0, 1, 2].map((k) => Math.min(...m.pos.filter((_, i) => i % 3 === k)))
    const hi = [0, 1, 2].map((k) => Math.max(...m.pos.filter((_, i) => i % 3 === k)))
    const acc = (view, type, count, componentType, extra = {}) => json.accessors.push({ bufferView: view, componentType, count, type, ...extra }) - 1
    const position = acc(push(new Float32Array(m.pos), 34962), 'VEC3', n, 5126, { min: lo, max: hi })
    const normal = acc(push(new Float32Array(m.nrm), 34962), 'VEC3', n, 5126)
    const texcoord = acc(push(new Float32Array(m.uv), 34962), 'VEC2', n, 5126)
    const big = n > 65535
    const indices = acc(push(big ? new Uint32Array(m.idx) : new Uint16Array(m.idx), 34963), 'SCALAR', m.idx.length, big ? 5125 : 5123)
    const s = surfaces[name], c = s.color
    const pbr = { baseColorFactor: [c[0], c[1], c[2], 1], metallicFactor: 0, roughnessFactor: s.rough ?? 0.85 }
    if (s.floor) pbr.baseColorTexture = { index: textureOf(s.floor) }
    json.materials.push({ name, pbrMetallicRoughness: pbr })
    json.meshes.push({ name, primitives: [{ attributes: { POSITION: position, NORMAL: normal, TEXCOORD_0: texcoord }, indices, material: json.materials.length - 1 }] })
    json.nodes.push({ name, mesh: json.meshes.length - 1 })
    json.nodes[0].children.push(json.nodes.length - 1)
  }
  const bin = new Uint8Array(off)
  let at = 0
  for (const c of chunks) (bin.set(c, at), (at += c.length))
  json.buffers[0].byteLength = bin.length
  return writeGlb({ json, bin })
}

/**
 * The model `spec` (one of padMeshes(L, look): a tier's arcs) as GLB bytes, plus its triangle count. `textureFile` maps
 * a floor key to its .jpg (default: the fetched Fantasy floors); tools that try out variants pass their own.
 */
export function padGlb(spec, look, textureFile = (floor) => join(floors, `${floor}.jpg`)) {
  // The model's arc: centred on angle 0 (each placement turns it by spec.yaw), or the full ring.
  const a = spec.arc, half = spec.span / 2
  const parts = build([spec.span >= 360 ? a : { ...a, a0: -half, a1: half }], look)
  const surfaces = Object.fromEntries(spec.nodes.map((n) => [n.path.split('/')[1], n.s]))
  const missing = Object.keys(surfaces).filter((k) => !parts[k])
  if (missing.length) throw new Error(`${spec.root}: no geometry for ${missing.join(', ')}`)
  return { spec, bytes: glb(spec.root, parts, surfaces, textureFile), tris: Object.values(parts).reduce((t, m) => t + m.idx.length / 3, 0), parts: Object.keys(parts) }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  mkdirSync(outDir, { recursive: true })
  let made = 0
  for (const look of Object.values(LOOKS)) {
    const all = padMeshes(L, look)
    for (const root of new Set(all.map((m) => m.root))) {
      const uses = all.filter((m) => m.root === root)
      const out = padGlb(uses[0], look)
      writeFileSync(join(outDir, `${root}.glb`), out.bytes)
      const r = uses[0].arc
      console.log(`pads/${root}.glb  ${(out.bytes.length / 1024).toFixed(1)} KB  ${out.tris} triangles  r ${r.rIn}-${r.rOut}, ${uses[0].span.toFixed(0)} deg, placed ${uses.length}x  (${out.parts.join(', ')})`)
      made++
    }
  }
  for (const look of Object.values(LOOKS)) {
    const out = pathGlb(look)
    if (!out) continue
    writeFileSync(join(outDir, `${out.spec.root}.glb`), out.bytes)
    console.log(`pads/${out.spec.root}.glb  ${(out.bytes.length / 1024).toFixed(1)} KB  ${out.tris} triangles  the approach path, ${L.APPROACH_PATH.length.toFixed(1)} m (${out.parts.join(', ')})`)
    made++
  }
  if (!made) console.log('no meshed pads (layout.ts: an arc with `mesh`) in a textured look')
}
