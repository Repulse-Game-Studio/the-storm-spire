// Checks the shipped boss model (assets/models/tempest_titan.glb, or the file given as the first argument) against
// what the game uses (shared/src/spire/look.ts) and docs/concepts/boss/tempest-titan/CONTRACT.md:
//  - strict (exit 1): the root node, every glow node at its exact GltfNodeModifiers path with exactly one material of
//    the right name, no stone mesh on a glow material, every clip the game plays with its contract length, and the
//    rest + idle silhouette inside TITAN.silhouette (the shared size tests rely on it);
//  - reported: each other clip's silhouette where it leaves TITAN.silhouette, a stale (too loose) silhouette, and how
//    much of the core a player sees from each tier.
// Run: npm run check:titan (npm run models runs it too, after copying the GLB).
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { clipLengths, heights, loadGlb, nodePaths, profile, triangles, vertices } from './titan.mjs'
import { openRadius, TITAN, TITAN_CLIPS, TITAN_FIRE_RANGE, TITAN_GLOW, titanHover, titanScale, titanSunk } from '../shared/src/spire/look.ts'
import { T } from '../shared/src/spire/tuning.ts'
import { PADS, TIER_Y, TIER_NAMES, CENTER } from '../shared/src/spire/layout.ts'

const here = dirname(fileURLToPath(import.meta.url))
const file = process.argv[2] ?? join(here, '..', 'assets', 'models', `${TITAN.model}.glb`)
if (!existsSync(file)) {
  console.error(`check-titan: ${file} is missing (run npm run models)`)
  process.exit(1)
}
const doc = loadGlb(file)
const { json } = doc
const errors = []
const notes = []
const fail = (m) => errors.push(m)
const FRAME = 1 / 30 + 1e-3

// ---- Nodes and glow materials ----
const paths = nodePaths(json)
const byPath = new Map([...paths].map(([i, p]) => [p, i]))
const rootNodes = json.scenes[json.scene ?? 0].nodes
if (rootNodes.length !== 1 || json.nodes[rootNodes[0]].name !== TITAN.root) fail(`the scene must have one root node named ${TITAN.root}`)
const names = json.nodes.map((n) => n.name)
for (const n of new Set(names)) if (names.filter((x) => x === n).length > 1) fail(`node name ${n} is not unique`)
const matName = (p) => json.materials?.[p.material]?.name
const glowMats = new Set(TITAN_GLOW.map((g) => g.material))
for (const g of TITAN_GLOW) {
  const i = byPath.get(g.path)
  if (i === undefined) {
    const leaf = g.path.split('/').pop()
    const at = names.indexOf(leaf)
    fail(at < 0 ? `glow node ${leaf} is missing (wanted at ${g.path})` : `glow node ${leaf} is at ${paths.get(at)}, not ${g.path}`)
    continue
  }
  const n = json.nodes[i]
  const prims = n.mesh === undefined ? [] : json.meshes[n.mesh].primitives
  const mats = [...new Set(prims.map(matName))]
  // A leaf: Godot's client applies a node's modifier to its whole subtree, Unity's to that node's own mesh only.
  if (n.children?.length) fail(`glow node ${n.name} has children (${n.children.map((c) => json.nodes[c].name).join(', ')}); keep glow nodes leaves`)
  if (prims.length === 0) fail(`glow node ${n.name} has no mesh`)
  else if (mats.length !== 1 || mats[0] !== g.material) fail(`glow node ${n.name} must use only the ${g.material} material (has ${mats.join(', ')})`)
}
const glowPaths = new Set(TITAN_GLOW.map((g) => g.path))
json.nodes.forEach((n, i) => {
  if (n.mesh === undefined || glowPaths.has(paths.get(i))) return
  const bad = json.meshes[n.mesh].primitives.map(matName).filter((m) => glowMats.has(m))
  if (bad.length) fail(`stone node ${n.name} uses the glow material ${[...new Set(bad)].join(', ')} (move it into a glow node)`)
})
for (const m of json.materials ?? []) {
  if (glowMats.has(m.name) && !(m.emissiveFactor ?? [0, 0, 0]).some((v) => v > 0)) fail(`material ${m.name} must be emissive`)
}
const twoSided = (json.materials ?? []).filter((m) => m.doubleSided).map((m) => m.name)
if (twoSided.length) notes.push(`double-sided materials (the contract wants single-sided unless needed): ${twoSided.join(', ')}`)
for (const ext of json.extensionsUsed ?? []) if (ext !== 'KHR_materials_emissive_strength') fail(`extension ${ext} is not allowed (plain glTF only)`)

// ---- Clips ----
const lengths = clipLengths(json)
for (const [clip, spec] of Object.entries(TITAN_CLIPS)) {
  const len = lengths[clip]
  if (len === undefined) {
    fail(`clip ${clip} is missing`)
    continue
  }
  if (clip.startsWith('fire_')) {
    if (len < TITAN_FIRE_RANGE[0] - FRAME || len > TITAN_FIRE_RANGE[1] + FRAME) fail(`clip ${clip} is ${len.toFixed(3)} s (contract: ${TITAN_FIRE_RANGE.join('-')} s)`)
  } else if (Math.abs(len - spec.seconds) > FRAME) fail(`clip ${clip} is ${len.toFixed(3)} s (contract: ${spec.seconds} s)`)
}
for (const clip of Object.keys(lengths)) if (!(clip in TITAN_CLIPS)) notes.push(`extra clip ${clip} (the game doesn't play it)`)

// ---- Silhouette ----
const S = TITAN.silhouette
const bands = S.radii.map((_, i) => [S.from + i, S.from + i + 1])
const envelopeOf = (clip) => {
  const len = clip ? lengths[clip] : 0
  const env = bands.map(() => 0)
  let top = -Infinity, bottom = Infinity
  for (let t = 0; t <= len + 1e-6; t += 1 / 30) {
    const v = vertices(doc, clip, t)
    profile(v, bands).forEach((r, i) => (env[i] = Math.max(env[i], r)))
    const h = heights(v)
    top = Math.max(top, h.top)
    bottom = Math.min(bottom, h.bottom)
    if (!clip) break
  }
  return { env, top, bottom }
}
const fmt = (e) => e.env.map((r) => r.toFixed(2)).join(' ') + `  top ${e.top.toFixed(2)} bottom ${e.bottom.toFixed(2)}`
const merge = (a, b) => ({ env: a.env.map((r, i) => Math.max(r, b.env[i])), top: Math.max(a.top, b.top), bottom: Math.min(a.bottom, b.bottom) })
const rest = envelopeOf(null)
const base = lengths.idle !== undefined ? merge(rest, envelopeOf('idle')) : rest
const over = (e) => {
  const out = []
  e.env.forEach((r, i) => r > S.radii[i] + 1e-6 && out.push(`${bands[i][0]}..${bands[i][1]} m: ${r.toFixed(2)} > ${S.radii[i]}`))
  if (e.top > S.top + 1e-6) out.push(`top ${e.top.toFixed(2)} > ${S.top}`)
  if (e.bottom < S.bottom - 1e-6) out.push(`bottom ${e.bottom.toFixed(2)} < ${S.bottom}`)
  return out
}
const baseOver = over(base)
if (baseOver.length) fail(`the rest + idle silhouette leaves TITAN.silhouette (look.ts): ${baseOver.join('; ')}\n    measured: ${fmt(base)}`)
const slack = Math.max(...base.env.map((r, i) => S.radii[i] - r), S.top - base.top, base.bottom - S.bottom)
if (slack > 0.3) notes.push(`TITAN.silhouette is up to ${slack.toFixed(2)} m looser than the model; measured rest + idle: ${fmt(base)}`)
// Each clip where it actually plays (its tiers, at its hover height), against the arena: does any part of it go
// into a tier's slab (outside that tier's open centre) or above the 81 m ceiling? The shared size tests cover the
// rest + idle silhouette only; this says where the other clips reach further.
const SLAB = 1
const tiersOf = (clip) => {
  const kind = clip.split('_')[1]
  if (clip.startsWith('windup_') || clip.startsWith('charge_') || clip.startsWith('fire_'))
    return [...new Set(T.STORM_PHASES.filter((p) => p.bag.some((m) => m.includes(kind))).map((p) => p.tier))]
  if (clip === 'idle_enraged' || clip === 'death') return [T.STORM_PHASES[T.STORM_PHASES.length - 1].tier]
  if (clip.startsWith('overload')) return T.STORM_PHASES.slice(0, -1).map((p) => p.tier)
  return T.STORM_PHASES.map((p) => p.tier)
}
for (const clip of Object.keys(TITAN_CLIPS)) {
  if (lengths[clip] === undefined) continue
  const poses = []
  for (let t = 0; t <= lengths[clip] + 1e-6; t += 1 / 15) poses.push(vertices(doc, clip, t))
  const found = []
  for (const tier of tiersOf(clip)) {
    // The Titan grows as it climbs: each tier has its own size and hover heights (look.ts).
    const s = titanScale(tier)
    const core = TIER_Y[tier] + (clip.startsWith('overload') ? titanSunk(s, TIER_Y[tier]) : titanHover(s))
    let top = -Infinity
    const into = TIER_Y.map(() => 0)
    for (const v of poses) {
      for (const { p } of v) {
        const y = core + p[1] * s
        top = Math.max(top, y)
        TIER_Y.forEach((ty, u) => {
          if (y >= ty - SLAB && y <= ty) into[u] = Math.max(into[u], Math.hypot(p[0], p[2]) * s - openRadius(PADS, u, CENTER))
        })
      }
    }
    into.forEach((d, u) => d > 0 && found.push(`over the ${TIER_NAMES[tier]} it goes ${d.toFixed(2)} m into the ${TIER_NAMES[u]}'s slab`))
    if (top >= 81) found.push(`over the ${TIER_NAMES[tier]} it reaches ${top.toFixed(1)} m (ceiling 81)`)
  }
  if (found.length) notes.push(`clip ${clip}: ${found.join('; ')}`)
}

// ---- Can players see the core? (rest pose, from each tier's inner edge and 6 m further out, chest height) ----
const tris = triangles(doc)
const coreTris = tris.filter((t) => t[3] === 'core')
const coreBox = coreTris.flat().filter(Array.isArray).reduce((b, p) => ({ lo: b.lo.map((v, k) => Math.min(v, p[k])), hi: b.hi.map((v, k) => Math.max(v, p[k])) }), { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity] })
const coreC = coreBox.lo.map((v, k) => (v + coreBox.hi[k]) / 2)
const targets = [coreC, ...[[-1, 0], [1, 0], [0, -1], [0, 1]].map(([dx, dy]) => [coreC[0] + dx * 0.35 * (coreBox.hi[0] - coreBox.lo[0]), coreC[1] + dy * 0.35 * (coreBox.hi[1] - coreBox.lo[1]), coreBox.hi[2]])]
function hitsTri(o, d, [a, b, c]) {
  const e1 = b.map((v, k) => v - a[k]), e2 = c.map((v, k) => v - a[k])
  const p = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]]
  const det = e1[0] * p[0] + e1[1] * p[1] + e1[2] * p[2]
  if (Math.abs(det) < 1e-9) return false
  const s = o.map((v, k) => v - a[k])
  const u = (s[0] * p[0] + s[1] * p[1] + s[2] * p[2]) / det
  if (u < 0 || u > 1) return false
  const q = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]]
  const v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det
  if (v < 0 || u + v > 1) return false
  const t = (e2[0] * q[0] + e2[1] * q[1] + e2[2] * q[2]) / det
  return t > 1e-4 && t < 0.999
}
const innerR = (tier) => openRadius(PADS, tier, CENTER)
const sight = TIER_Y.map((y, tier) => {
  const r0 = innerR(tier)
  return [r0, r0 + 6].map((r) => {
    // Model space: the Titan faces the player (+Z), the player stands r m out (from the core's axis), chest 1.4 m up.
    const k = titanScale(tier)
    const eye = [0, (1.4 - titanHover(k)) / k, r / k]
    const seen = targets.filter((tg) => {
      const d = tg.map((v, k) => v - eye[k])
      return !tris.some((t) => t[3] !== 'core' && hitsTri(eye, d, t))
    }).length
    return `${r.toFixed(1)} m: ${seen}/${targets.length}`
  })
})
notes.push(`core points visible (rest pose, chest 1.4 m up, facing the player): ${sight.map((s, i) => `${TIER_NAMES[i]} ${s.join(', ')}`).join(' · ')}`)

// ---- Report ----
console.log(`check-titan: ${file}`)
console.log(`  nodes ${json.nodes.length}, clips ${Object.keys(lengths).length} (${Object.keys(lengths).join(', ') || 'none'})`)
console.log(`  rest + idle silhouette: ${fmt(base)}`)
for (const n of notes) console.log(`  note: ${n}`)
for (const e of errors) console.log(`  FAIL: ${e}`)
if (errors.length) {
  console.log(`check-titan: ${errors.length} problem(s)`)
  process.exit(1)
}
console.log('check-titan: ok')
