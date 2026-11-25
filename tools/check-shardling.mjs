// Checks the shipped Shardling model (assets/models/shardling.glb, or the file given as the first argument) against
// what the game uses (shared/src/spire/shardlook.ts) and docs/concepts/shardling/titan-pup/CONTRACT.md. Strict (exit 1):
// the root node, every glow node at its exact GltfNodeModifiers path as a leaf with exactly one material of the right
// name, no stone mesh on a glow material, every clip the game plays with its contract length and loop-ready ends,
// nothing above the floor at the start of `emerge`, and the budget (up to 8 are alive at once).
// Run: npm run check:shardling (npm test and npm run models run it too).
import { existsSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { clipLengths, heights, loadGlb, nodePaths, triangles, vertices } from './titan.mjs'
import { SHARD_CLIPS, SHARD_GLOW, SHARDLING } from '../shared/src/spire/shardlook.ts'

const here = dirname(fileURLToPath(import.meta.url))
const file = process.argv[2] ?? join(here, '..', 'assets', 'models', `${SHARDLING.model}.glb`)
if (!existsSync(file)) {
  console.error(`check-shardling: ${file} is missing (run npm run models)`)
  process.exit(1)
}
const doc = loadGlb(file)
const { json } = doc
const errors = []
const fail = (m) => errors.push(m)
const FRAME = 1 / 30 + 1e-3

// ---- Nodes and glow materials ----
const paths = nodePaths(json)
const byPath = new Map([...paths].map(([i, p]) => [p, i]))
const rootNodes = json.scenes[json.scene ?? 0].nodes
if (rootNodes.length !== 1 || json.nodes[rootNodes[0]].name !== SHARDLING.root) fail(`the scene must have one root node named ${SHARDLING.root}`)
const names = json.nodes.map((n) => n.name)
for (const n of new Set(names)) if (names.filter((x) => x === n).length > 1) fail(`node name ${n} is not unique`)
const matName = (p) => json.materials?.[p.material]?.name
const glowMats = new Set(SHARD_GLOW.map((g) => g.material))
for (const g of SHARD_GLOW) {
  const i = byPath.get(g.path)
  if (i === undefined) {
    fail(`glow node ${g.path.split('/').pop()} is missing (wanted at ${g.path})`)
    continue
  }
  const n = json.nodes[i]
  const prims = n.mesh === undefined ? [] : json.meshes[n.mesh].primitives
  const mats = [...new Set(prims.map(matName))]
  // A leaf: Godot's client applies a node's modifier to its whole subtree, Unity's to that node's own mesh only.
  if (n.children?.length) fail(`glow node ${n.name} has children; keep glow nodes leaves`)
  if (prims.length === 0) fail(`glow node ${n.name} has no mesh`)
  else if (mats.length !== 1 || mats[0] !== g.material) fail(`glow node ${n.name} must use only the ${g.material} material (has ${mats.join(', ')})`)
}
const glowPaths = new Set(SHARD_GLOW.map((g) => g.path))
json.nodes.forEach((n, i) => {
  if (n.mesh === undefined || glowPaths.has(paths.get(i))) return
  const bad = json.meshes[n.mesh].primitives.map(matName).filter((m) => glowMats.has(m))
  if (bad.length) fail(`stone node ${n.name} uses the glow material ${[...new Set(bad)].join(', ')}`)
})
for (const m of json.materials ?? []) {
  if (glowMats.has(m.name) && !(m.emissiveFactor ?? [0, 0, 0]).some((v) => v > 0)) fail(`material ${m.name} must be emissive`)
  if (m.doubleSided) fail(`material ${m.name} is double-sided (the contract wants single-sided)`)
}
for (const ext of json.extensionsUsed ?? []) if (ext !== 'KHR_materials_emissive_strength') fail(`extension ${ext} is not allowed (plain glTF only)`)

// ---- Clips ----
const lengths = clipLengths(json)
const rest = vertices(doc, null)
const restAt = new Map()
const maxDiff = (a, b) => Math.max(...a.map((v, k) => Math.hypot(v.p[0] - b[k].p[0], v.p[1] - b[k].p[1], v.p[2] - b[k].p[2])))
for (const [clip, spec] of Object.entries(SHARD_CLIPS)) {
  const len = lengths[clip]
  if (len === undefined) {
    fail(`clip ${clip} is missing`)
    continue
  }
  if (Math.abs(len - spec.seconds) > FRAME) fail(`clip ${clip} is ${len.toFixed(3)} s (contract: ${spec.seconds} s)`)
  restAt.set(clip, { start: vertices(doc, clip, 0), end: vertices(doc, clip, len) })
}
for (const clip of Object.keys(lengths)) if (!(clip in SHARD_CLIPS)) console.log(`  note: extra clip ${clip} (the game doesn't play it)`)
// Rest = frame 0 of chase; chase and hit start and end on it, emerge ends on it (5 mm: the spinning rings are round).
const TOL = 0.005
const chase0 = restAt.get('chase')?.start
if (chase0) {
  if (maxDiff(chase0, rest) > TOL) fail(`chase frame 0 is not the rest pose (${maxDiff(chase0, rest).toFixed(3)} m off)`)
  for (const [clip, ends] of [['chase', ['end']], ['hit', ['start', 'end']], ['emerge', ['end']], ['fuse', ['start']]]) {
    const r = restAt.get(clip)
    if (!r) continue
    for (const e of ends) {
      const d = maxDiff(r[e], chase0)
      if (d > TOL) fail(`${clip} does not ${e} on the rest pose (${d.toFixed(3)} m off)`)
    }
  }
}
const emerge0 = restAt.get('emerge')?.start
if (emerge0 && heights(emerge0).top > 0) fail(`emerge frame 0 shows above the floor (top at ${heights(emerge0).top.toFixed(2)} m)`)

// ---- Size and budget ----
const h = heights(rest)
if (Math.abs(h.top - SHARDLING.height) > 0.08) fail(`the rest pose is ${h.top.toFixed(2)} m tall (shardlook.ts: ${SHARDLING.height} m)`)
if (h.bottom < -1e-3) fail(`the rest pose reaches under the floor (${h.bottom.toFixed(2)} m)`)
const tris = triangles(doc).length
const prims = json.nodes.reduce((s, n) => s + (n.mesh === undefined ? 0 : json.meshes[n.mesh].primitives.length), 0)
const kb = statSync(file).size / 1024
const B = SHARDLING.budget
if (tris > B.triangles) fail(`${tris} triangles (budget ${B.triangles})`)
if (prims > B.primitives) fail(`${prims} primitives (budget ${B.primitives})`)
if (kb > B.kb) fail(`${kb.toFixed(0)} KB (budget ${B.kb})`)

console.log(`check-shardling: ${tris} triangles, ${prims} primitives, ${kb.toFixed(0)} KB, ${Object.keys(lengths).length} clips, ${h.top.toFixed(2)} m tall`)
for (const e of errors) console.log(`  FAIL: ${e}`)
if (errors.length) {
  console.log(`check-shardling: ${errors.length} problem(s)`)
  process.exit(1)
}
console.log('check-shardling: OK')
