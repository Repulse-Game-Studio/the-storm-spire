// Checks the wisp's path models (assets/models/wisp_*.glb, or the files given as arguments) against what the game
// uses (shared/src/spire/wisplook.ts WISP_MODELS, WISP_CLIPS) and docs/concepts/wisp/MODELING.md "Round 2". Strict
// (exit 1): one root node named `wisp` that no clip moves, exactly the `idle` and `fire` clips at their lengths,
// `fire` starting and ending on idle's first frame, an `idle` that loops cleanly, glowing `glow_` materials, the size
// box and the budget. The bud (wisp_base) also has `open` (WISP_HATCH long), which starts on idle's first frame. Run: npm run check:wisps (npm test and npm run models run it too).
import { existsSync, statSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { clipLengths, loadGlb, nodePaths, triangles, vertices } from './titan.mjs'
import { WISP_BUDGET, WISP_CLIPS, WISP_HATCH, WISP_MODELS, WISP_ROOT } from '../shared/src/spire/wisplook.ts'

const here = dirname(fileURLToPath(import.meta.url))
const files = process.argv.length > 2 ? process.argv.slice(2) : Object.values(WISP_MODELS).map((m) => join(here, '..', 'assets', 'models', `${m.model}.glb`))
const FRAME = 1 / 30 + 1e-3
const TOL = 0.005 // metres: how far a pose may drift and still count as the same pose
const BOX = 0.5 // metres: the largest extent on any axis (0.40 m, the moth's wings 0.50 m)
let bad = 0

for (const file of files) {
  const errors = []
  const fail = (m) => errors.push(m)
  if (!existsSync(file)) {
    console.error(`check-wisps: ${file} is missing (run npm run models)`)
    bad++
    continue
  }
  const doc = loadGlb(file)
  const { json } = doc

  // ---- The root: one node named wisp; the game moves it, so no clip may ----
  const roots = json.scenes[json.scene ?? 0].nodes
  const root = roots.length === 1 ? roots[0] : -1
  if (root < 0 || json.nodes[root].name !== WISP_ROOT) fail(`the scene must have one root node named ${WISP_ROOT}`)
  for (const a of json.animations ?? []) for (const ch of a.channels) if (ch.target.node === root) fail(`clip ${a.name} moves the root node (the game moves the root itself)`)

  // ---- Clips ----
  const lengths = clipLengths(json)
  const isBase = basename(file).startsWith(WISP_MODELS.base.model) || basename(file) === 'ember_bud.glb'
  const wanted = isBase ? { ...WISP_CLIPS, open: { seconds: WISP_HATCH } } : WISP_CLIPS
  for (const [clip, spec] of Object.entries(wanted)) {
    const len = lengths[clip]
    if (len === undefined) fail(`clip ${clip} is missing`)
    else if (Math.abs(len - spec.seconds) > FRAME) fail(`clip ${clip} is ${len.toFixed(3)} s (contract: ${spec.seconds} s)`)
  }
  for (const clip of Object.keys(lengths)) if (!(clip in wanted)) fail(`extra clip ${clip} (the game plays only ${Object.keys(wanted).join(', ')})`)
  const diff = (a, b) => Math.max(...a.map((v, k) => Math.hypot(v.p[0] - b[k].p[0], v.p[1] - b[k].p[1], v.p[2] - b[k].p[2])))
  if (lengths.idle !== undefined) {
    const idle0 = vertices(doc, 'idle', 0)
    const d = diff(vertices(doc, 'idle', lengths.idle), idle0)
    if (d > TOL) fail(`idle does not loop: its last frame is ${d.toFixed(3)} m off its first`)
    if (lengths.open !== undefined) {
      const e = diff(vertices(doc, 'open', 0), idle0)
      if (e > TOL) fail(`open does not start on idle's first frame (${e.toFixed(3)} m off)`)
    }
    if (lengths.fire !== undefined) {
      for (const [at, t] of [['start', 0], ['end', lengths.fire]]) {
        const e = diff(vertices(doc, 'fire', t), idle0)
        if (e > TOL) fail(`fire does not ${at} on idle's first frame (${e.toFixed(3)} m off)`)
      }
    }
  }

  // ---- Size, materials, budget ----
  const pts = vertices(doc, null).map((v) => v.p)
  const ext = [0, 1, 2].map((k) => Math.max(...pts.map((p) => p[k])) - Math.min(...pts.map((p) => p[k])))
  if (Math.max(...ext) > BOX) fail(`it measures ${ext.map((v) => v.toFixed(2)).join(' x ')} m (at most ${BOX} m on any axis)`)
  const glow = (json.materials ?? []).filter((m) => m.name?.startsWith('glow_'))
  if (!glow.length) fail('no glow_ material (the game flashes those)')
  for (const m of glow) if (!(m.emissiveFactor ?? [0, 0, 0]).some((v) => v > 0)) fail(`material ${m.name} must be emissive`)
  for (const ext of json.extensionsUsed ?? []) if (ext !== 'KHR_materials_emissive_strength') fail(`extension ${ext} is not allowed (plain glTF only)`)
  const tris = triangles(doc).length
  if (tris > WISP_BUDGET.triangles) fail(`${tris} triangles (budget ${WISP_BUDGET.triangles})`)
  const kb = statSync(file).size / 1024
  if (kb > WISP_BUDGET.kb) fail(`${kb.toFixed(0)} KB (budget ${WISP_BUDGET.kb} KB)`)

  const nodes = [...nodePaths(json).values()].length
  const clips = Object.entries(lengths).map(([n, t]) => `${n} ${t.toFixed(2)} s`).join(', ')
  console.log(`${basename(file)}: ${tris} tris, ${kb.toFixed(0)} KB, ${nodes} nodes, ${ext.map((v) => v.toFixed(2)).join(' x ')} m, clips ${clips || 'none'}`)
  for (const e of errors) console.error(`  FAIL ${e}`)
  if (errors.length) bad++
}
process.exit(bad ? 1 : 0)
