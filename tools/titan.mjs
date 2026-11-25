// Reads the Tempest Titan GLB (the boss model) for tools/check-titan.mjs and tools/make-models.mjs: its node tree,
// its animation clips (names and lengths) and its vertices in any pose (rest, or a clip sampled at a time), so the
// tools can check it against docs/concepts/boss/tempest-titan/CONTRACT.md and shared/src/spire/look.ts.
// No dependencies (tools/glb.mjs does the GLB parsing).
import { readFileSync } from 'node:fs'
import { apply, ident, mul, readGlb, trs } from './glb.mjs'

/** Load a GLB file: { json, bin }. */
export const loadGlb = (file) => readGlb(new Uint8Array(readFileSync(file)))

/** Every node's slash-joined path from the scene root (the GltfNodeModifiers `path` format), by node index. */
export function nodePaths(json) {
  const out = new Map()
  const visit = (i, prefix) => {
    const n = json.nodes[i]
    const p = prefix ? `${prefix}/${n.name}` : n.name
    out.set(i, p)
    for (const c of n.children ?? []) visit(c, p)
  }
  for (const i of json.scenes[json.scene ?? 0].nodes) visit(i, '')
  return out
}

/** Clip name -> length in seconds (the last keyframe time over all its samplers). */
export function clipLengths(json) {
  const out = {}
  for (const a of json.animations ?? []) {
    let t = 0
    for (const s of a.samplers) t = Math.max(t, json.accessors[s.input].max?.[0] ?? 0)
    out[a.name] = t
  }
  return out
}

function floats(doc, index) {
  const a = doc.json.accessors[index]
  const bv = doc.json.bufferViews[a.bufferView]
  const n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type]
  const stride = bv.byteStride ?? n * 4
  const dv = new DataView(doc.bin.buffer, doc.bin.byteOffset + (bv.byteOffset ?? 0) + (a.byteOffset ?? 0))
  const out = []
  for (let i = 0; i < a.count; i++) {
    const v = []
    for (let k = 0; k < n; k++) v.push(a.componentType === 5126 ? dv.getFloat32(i * stride + k * 4, true) : NaN)
    out.push(n === 1 ? v[0] : v)
  }
  return out
}

/** A clip's channels, ready to sample: [{ node, path, times, values, interp }]. */
function channels(doc, clip) {
  const a = (doc.json.animations ?? []).find((x) => x.name === clip)
  if (!a) return []
  return a.channels.map((c) => {
    const s = a.samplers[c.sampler]
    return { node: c.target.node, path: c.target.path, times: floats(doc, s.input), values: floats(doc, s.output), interp: s.interpolation ?? 'LINEAR' }
  })
}

function sample(ch, t) {
  const { times, values, interp } = ch
  const cubic = interp === 'CUBICSPLINE'
  const val = (i) => (cubic ? values[i * 3 + 1] : values[i])
  if (t <= times[0]) return val(0)
  const last = times.length - 1
  if (t >= times[last]) return val(last)
  let i = 0
  while (times[i + 1] < t) i++
  if (interp === 'STEP') return val(i)
  const k = (t - times[i]) / (times[i + 1] - times[i])
  const a = val(i), b = val(i + 1)
  if (ch.path !== 'rotation') return a.map((v, j) => v + (b[j] - v) * k)
  // nlerp along the short way (good enough for an envelope).
  const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]
  const s = d < 0 ? -1 : 1
  const q = a.map((v, j) => v + (s * b[j] - v) * k)
  const l = Math.hypot(...q) || 1
  return q.map((v) => v / l)
}

/**
 * Every vertex in model space for one pose: the rest pose (clip null) or `clip` at time `t`.
 * Returns [{ p: [x, y, z], node: name }].
 */
export function vertices(doc, clip = null, t = 0) {
  const { json } = doc
  const over = new Map()
  for (const ch of clip ? channels(doc, clip) : []) {
    const o = over.get(ch.node) ?? {}
    o[ch.path] = sample(ch, t)
    over.set(ch.node, o)
  }
  const out = []
  const visit = (i, parent) => {
    const n = json.nodes[i]
    const m = mul(parent, trs({ ...n, ...(over.get(i) ?? {}) }))
    if (n.mesh !== undefined) {
      for (const prim of json.meshes[n.mesh].primitives) for (const p of floats(doc, prim.attributes.POSITION)) out.push({ p: apply(m, p), node: n.name })
    }
    for (const c of n.children ?? []) visit(c, m)
  }
  for (const i of json.scenes[json.scene ?? 0].nodes) visit(i, ident())
  return out
}

/** Every triangle in model space (rest pose), for line-of-sight checks: [[a, b, c, nodeName]]. */
export function triangles(doc) {
  const { json } = doc
  const out = []
  const visit = (i, parent) => {
    const n = json.nodes[i]
    const m = mul(parent, trs(n))
    if (n.mesh !== undefined) {
      for (const prim of json.meshes[n.mesh].primitives) {
        const pos = floats(doc, prim.attributes.POSITION).map((p) => apply(m, p))
        const idx = prim.indices !== undefined ? intsOf(doc, prim.indices) : pos.map((_, k) => k)
        for (let k = 0; k + 2 < idx.length; k += 3) out.push([pos[idx[k]], pos[idx[k + 1]], pos[idx[k + 2]], n.name])
      }
    }
    for (const c of n.children ?? []) visit(c, m)
  }
  for (const i of json.scenes[json.scene ?? 0].nodes) visit(i, ident())
  return out
}

function intsOf(doc, index) {
  const a = doc.json.accessors[index]
  const bv = doc.json.bufferViews[a.bufferView]
  const dv = new DataView(doc.bin.buffer, doc.bin.byteOffset + (bv.byteOffset ?? 0) + (a.byteOffset ?? 0))
  const size = { 5121: 1, 5123: 2, 5125: 4 }[a.componentType]
  const out = []
  for (let i = 0; i < a.count; i++) out.push(size === 1 ? dv.getUint8(i) : size === 2 ? dv.getUint16(i * 2, true) : dv.getUint32(i * 4, true))
  return out
}

/**
 * The silhouette as height bands: for each band [y0, y1) of the model (metres, scale 1, the core's centre at 0),
 * the largest horizontal distance of any vertex from the vertical axis through the core (yaw-proof: the game turns
 * the model about that axis). `verts` from vertices().
 */
export function profile(verts, bands) {
  return bands.map(([y0, y1]) => {
    let r = 0
    for (const { p } of verts) if (p[1] >= y0 && p[1] < y1) r = Math.max(r, Math.hypot(p[0], p[2]))
    return r
  })
}

/** Top and bottom of a pose. */
export function heights(verts) {
  let top = -Infinity, bottom = Infinity
  for (const { p } of verts) {
    top = Math.max(top, p[1])
    bottom = Math.min(bottom, p[1])
  }
  return { top, bottom }
}
