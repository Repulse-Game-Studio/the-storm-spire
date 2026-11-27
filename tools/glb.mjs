// Tiny GLB reader/writer for tools/make-models.mjs (no dependencies). It can:
//  - recolour: replace materials (flat colour + emissive), optionally keyed by the source material's name
//  - normalise: wrap the scene in one root node so the model is a given size with its pivot at the base or centre
// Textures that no material uses any more are dropped, and the binary chunk is compacted.

/** Parse a .glb buffer into { json, bin }. */
export function readGlb(buf) {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength)
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('not a GLB')
  let off = 12
  let json = null
  let bin = new Uint8Array(0)
  while (off < buf.byteLength) {
    const len = dv.getUint32(off, true)
    const type = dv.getUint32(off + 4, true)
    const body = buf.subarray(off + 8, off + 8 + len)
    if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(body))
    else if (type === 0x004e4942) bin = body
    off += 8 + len
  }
  return { json, bin }
}

/** Serialise { json, bin } back to a .glb buffer. */
export function writeGlb({ json, bin }) {
  const pad = (n) => (4 - (n % 4)) % 4
  let jb = new TextEncoder().encode(JSON.stringify(json))
  const jp = pad(jb.length)
  const binLen = bin.length + pad(bin.length)
  const total = 12 + 8 + jb.length + jp + (bin.length ? 8 + binLen : 0)
  const out = new Uint8Array(total)
  const dv = new DataView(out.buffer)
  dv.setUint32(0, 0x46546c67, true)
  dv.setUint32(4, 2, true)
  dv.setUint32(8, total, true)
  dv.setUint32(12, jb.length + jp, true)
  dv.setUint32(16, 0x4e4f534a, true)
  out.set(jb, 20)
  out.fill(0x20, 20 + jb.length, 20 + jb.length + jp)
  if (bin.length) {
    const o = 20 + jb.length + jp
    dv.setUint32(o, binLen, true)
    dv.setUint32(o + 4, 0x004e4942, true)
    out.set(bin, o + 8)
  }
  return out
}

/**
 * Add a looping clip `clip` that turns node `nodeName` one full revolution about its local Y axis in `seconds`
 * (counter-clockwise seen from above). Replaces a clip of the same name. The keys are 90 degrees apart: glTF slerps.
 */
export function addSpin(doc, { node: nodeName, clip, seconds }) {
  const { json } = doc
  const node = json.nodes.findIndex((n) => n.name === nodeName)
  if (node < 0) throw new Error(`addSpin: no node named ${nodeName}`)
  const times = new Float32Array([0, 0.25, 0.5, 0.75, 1].map((k) => k * seconds))
  const rots = new Float32Array([0, 1, 2, 3, 4].flatMap((k) => [0, Math.sin((k * Math.PI) / 4), 0, Math.cos((k * Math.PI) / 4)]))
  const base = doc.bin.length + ((4 - (doc.bin.length % 4)) % 4)
  const bin = new Uint8Array(base + times.byteLength + rots.byteLength)
  bin.set(doc.bin, 0)
  bin.set(new Uint8Array(times.buffer), base)
  bin.set(new Uint8Array(rots.buffer), base + times.byteLength)
  doc.bin = bin
  json.buffers[0].byteLength = bin.length
  json.bufferViews ??= []
  json.accessors ??= []
  const view = (byteOffset, byteLength) => json.bufferViews.push({ buffer: 0, byteOffset, byteLength }) - 1
  const input = json.accessors.push({ bufferView: view(base, times.byteLength), componentType: 5126, count: 5, type: 'SCALAR', min: [0], max: [seconds] }) - 1
  const output = json.accessors.push({ bufferView: view(base + times.byteLength, rots.byteLength), componentType: 5126, count: 5, type: 'VEC4' }) - 1
  json.animations = (json.animations ?? []).filter((a) => a.name !== clip)
  json.animations.push({ name: clip, samplers: [{ input, output, interpolation: 'LINEAR' }], channels: [{ sampler: 0, target: { node, path: 'rotation' } }] })
  return doc
}

// ---- 4x4 column-major matrices ----
export const ident = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
export function mul(a, b) {
  const o = new Array(16).fill(0)
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]
  return o
}
export function trs(n) {
  if (n.matrix) return n.matrix.slice()
  const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1]
  const [sx, sy, sz] = n.scale ?? [1, 1, 1]
  const [tx, ty, tz] = n.translation ?? [0, 0, 0]
  return [
    (1 - 2 * (y * y + z * z)) * sx, 2 * (x * y + z * w) * sx, 2 * (x * z - y * w) * sx, 0,
    2 * (x * y - z * w) * sy, (1 - 2 * (x * x + z * z)) * sy, 2 * (y * z + x * w) * sy, 0,
    2 * (x * z + y * w) * sz, 2 * (y * z - x * w) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1
  ]
}
export const apply = (m, p) => [0, 1, 2].map((r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r])

/** World-space bounds of the default scene, from each mesh's POSITION min/max box corners. */
export function bounds(json) {
  const lo = [Infinity, Infinity, Infinity]
  const hi = [-Infinity, -Infinity, -Infinity]
  const visit = (i, parent) => {
    const n = json.nodes[i]
    const m = mul(parent, trs(n))
    if (n.mesh !== undefined) {
      for (const p of json.meshes[n.mesh].primitives) {
        const a = json.accessors[p.attributes.POSITION]
        for (let c = 0; c < 8; c++) {
          const q = apply(m, [c & 1 ? a.max[0] : a.min[0], c & 2 ? a.max[1] : a.min[1], c & 4 ? a.max[2] : a.min[2]])
          for (let k = 0; k < 3; k++) {
            lo[k] = Math.min(lo[k], q[k])
            hi[k] = Math.max(hi[k], q[k])
          }
        }
      }
    }
    for (const c of n.children ?? []) visit(c, m)
  }
  for (const i of json.scenes[json.scene ?? 0].nodes) visit(i, ident())
  return { lo, hi, size: hi.map((h, k) => h - lo[k]) }
}

/**
 * Wrap the scene in a root node. `fit`: { axis: 'x'|'y'|'z'|'max', size } scales uniformly so that extent = size.
 * `pivot`: 'base' (bottom centre at the origin), 'top' (top centre) or 'center'. Optional `rotate` (glTF quaternion) is applied first.
 */
export function normalise(json, { fit, pivot = 'base', rotate }) {
  const sc = json.scenes[json.scene ?? 0]
  if (rotate) {
    json.nodes.push({ name: 'rotate', rotation: rotate, children: sc.nodes })
    sc.nodes = [json.nodes.length - 1]
  }
  const b = bounds(json)
  const ext = fit.axis === 'max' ? Math.max(...b.size) : b.size['xyz'.indexOf(fit.axis)]
  const s = fit.size / ext
  const cx = (b.lo[0] + b.hi[0]) / 2, cz = (b.lo[2] + b.hi[2]) / 2
  const cy = pivot === 'base' ? b.lo[1] : pivot === 'top' ? b.hi[1] : (b.lo[1] + b.hi[1]) / 2
  json.nodes.push({ name: 'root', scale: [s, s, s], translation: [-cx * s, -cy * s, -cz * s], children: sc.nodes })
  sc.nodes = [json.nodes.length - 1]
  return bounds(json).size
}

/**
 * Replace materials. `spec` is one material for everything, or { byName: { srcName: mat }, default: mat }.
 * A mat is { color: [r,g,b,a?], emissive?: [r,g,b], metallic?, roughness?, blend? }, or 'keep' to leave it.
 */
export function recolour(json, spec) {
  const make = (m, name) => {
    const out = {
      name,
      pbrMetallicRoughness: { baseColorFactor: [...m.color.slice(0, 3), m.color[3] ?? 1], metallicFactor: m.metallic ?? 0, roughnessFactor: m.roughness ?? 0.6 }
    }
    if (m.emissive) out.emissiveFactor = m.emissive
    if (m.emissive && m.strength && m.strength !== 1) {
      out.extensions = { KHR_materials_emissive_strength: { emissiveStrength: m.strength } }
      json.extensionsUsed = [...new Set([...(json.extensionsUsed ?? []), 'KHR_materials_emissive_strength'])]
    }
    if ((m.color[3] ?? 1) < 1 || m.blend) out.alphaMode = 'BLEND'
    if (m.doubleSided) out.doubleSided = true
    return out
  }
  json.materials = (json.materials ?? []).map((old) => {
    const m = spec.byName ? (spec.byName[old.name] ?? spec.default) : spec
    return !m || m === 'keep' ? old : make(m, old.name)
  })
  // Primitives with no material get the default one.
  for (const mesh of json.meshes) {
    for (const p of mesh.primitives) {
      if (p.material === undefined) {
        const m = spec.byName ? spec.default : spec
        if (m && m !== 'keep') {
          json.materials.push(make(m, 'default'))
          p.material = json.materials.length - 1
        }
      }
    }
  }
}

/** Drop textures/images no material references, then rebuild the binary chunk with only the used buffer views. */
export function compact(doc) {
  const { json } = doc
  const texRefs = (m) =>
    [m.pbrMetallicRoughness?.baseColorTexture, m.pbrMetallicRoughness?.metallicRoughnessTexture, m.normalTexture, m.occlusionTexture, m.emissiveTexture].filter(Boolean)
  if (json.textures) {
    const usedTex = new Set((json.materials ?? []).flatMap((m) => texRefs(m).map((r) => r.index)))
    const remap = []
    let n = 0
    json.textures.forEach((_, i) => (remap[i] = usedTex.has(i) ? n++ : -1))
    for (const m of json.materials ?? []) for (const r of texRefs(m)) r.index = remap[r.index]
    json.textures = json.textures.filter((_, i) => usedTex.has(i))
    const usedImg = new Set(json.textures.map((t) => t.source))
    const imgMap = []
    let k = 0
    ;(json.images ?? []).forEach((_, i) => (imgMap[i] = usedImg.has(i) ? k++ : -1))
    json.images = (json.images ?? []).filter((_, i) => usedImg.has(i))
    for (const t of json.textures) t.source = imgMap[t.source]
    if (!json.textures.length) {
      delete json.textures
      delete json.samplers
    }
    if (!json.images.length) delete json.images
  }
  // Rebuild buffer views: keep those referenced by accessors or images.
  const usedBv = new Set()
  for (const a of json.accessors ?? []) if (a.bufferView !== undefined) usedBv.add(a.bufferView)
  for (const im of json.images ?? []) if (im.bufferView !== undefined) usedBv.add(im.bufferView)
  const parts = []
  const bvMap = []
  let off = 0
  const views = []
  json.bufferViews.forEach((bv, i) => {
    if (!usedBv.has(i)) return
    const pad = (4 - (off % 4)) % 4
    if (pad) parts.push(new Uint8Array(pad))
    off += pad
    const data = doc.bin.subarray(bv.byteOffset ?? 0, (bv.byteOffset ?? 0) + bv.byteLength)
    parts.push(data)
    bvMap[i] = views.length
    views.push({ ...bv, buffer: 0, byteOffset: off })
    off += bv.byteLength
  })
  const bin = new Uint8Array(off)
  let o = 0
  for (const p of parts) {
    bin.set(p, o)
    o += p.length
  }
  json.bufferViews = views
  for (const a of json.accessors ?? []) if (a.bufferView !== undefined) a.bufferView = bvMap[a.bufferView]
  for (const im of json.images ?? []) if (im.bufferView !== undefined) im.bufferView = bvMap[im.bufferView]
  json.buffers = [{ byteLength: bin.length }]
  doc.bin = bin
  return doc
}
