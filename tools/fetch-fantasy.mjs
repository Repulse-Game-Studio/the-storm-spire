// Fetches the Creator Hub "Fantasy" asset-pack models the level looks use (shared/src/spire/fantasy.ts) and the four
// tileable ground textures, from the Creator Hub's content server (builder-items.decentraland.org, the files the
// Creator Hub itself copies into a scene). The catalog comes from the @dcl/asset-packs package the scene already
// depends on (platforms/dcl/node_modules). Downloads are cached in tools/.cache/asset-packs/.
//
// Writes:
//   assets/models/fantasy/<slug>.glb        re-pivoted (base or top centre at the origin), native size kept
//   assets/models/fantasy/FanstasyPack_TX.png  the one atlas every Fantasy model shares (referenced by name)
//   assets/textures/fantasy/<floor>.jpg     the ground textures (FANTASY_FLOORS)
//   shared/src/spire/fantasyglb.ts          each model's size (m, at scale 1) and triangle count
//
// Run: npm run fantasy (or node tools/fetch-fantasy.mjs)
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { compact, normalise, readGlb, writeGlb, bounds } from './glb.mjs'
import { CAMP_TEXTURES, FANTASY, FANTASY_FLOORS } from '../shared/src/spire/fantasy.ts'

const here = dirname(fileURLToPath(import.meta.url))
const ROOT = join(here, '..')
const CDN = 'https://builder-items.decentraland.org/contents/'
const CACHE = join(here, '.cache', 'asset-packs', 'fantasy')
const MODELS = join(ROOT, 'assets', 'models', 'fantasy')
const FLOORS = join(ROOT, 'assets', 'textures', 'fantasy')
const ATLAS = 'FanstasyPack_TX.png'

const catalogPath = ['platforms/dcl/node_modules/@dcl/asset-packs/catalog.json', 'node_modules/@dcl/asset-packs/catalog.json']
  .map((p) => join(ROOT, p))
  .find(existsSync)
if (!catalogPath) throw new Error('no @dcl/asset-packs catalog: run npm install in platforms/dcl')
const packs = JSON.parse(readFileSync(catalogPath, 'utf8')).assetPacks
const pack = packs.find((p) => p.name === 'Fantasy')
const byId = new Map(packs.flatMap((p) => p.assets.map((a) => [a.id, a])))

async function fetchTo(file, hash) {
  const dest = join(CACHE, file)
  if (existsSync(dest)) return dest
  const r = await fetch(CDN + hash)
  if (!r.ok) throw new Error(`${r.status} for ${file}`)
  mkdirSync(dirname(dest), { recursive: true })
  writeFileSync(dest, Buffer.from(await r.arrayBuffer()))
  return dest
}

/**
 * The catalog asset for a model: by `id` (any pack) when it has one, else the Fantasy asset with its name; with
 * duplicates (two "Cyan Magic Stone"s) the one with the biggest GLB.
 */
async function assetFor(name, id) {
  const all = id ? [byId.get(id)].filter(Boolean) : pack.assets.filter((a) => a.name === name)
  if (!all.length) throw new Error(id ? `no catalog asset ${id} ("${name}")` : `no Fantasy asset named "${name}"`)
  let best = null
  for (const a of all) {
    const glb = Object.keys(a.contents).find((f) => f.endsWith('.glb'))
    const path = await fetchTo(glb, a.contents[glb])
    const size = readFileSync(path).length
    if (!best || size > best.size) best = { a, glb, path, size }
  }
  return best
}

const tris = (json) => {
  const per = (json.meshes ?? []).map((m) => m.primitives.reduce((s, p) => s + ((p.mode ?? 4) === 4 ? (p.indices !== undefined ? json.accessors[p.indices].count : json.accessors[p.attributes.POSITION].count) / 3 : 0), 0))
  let n = 0
  const walk = (i) => {
    const node = json.nodes[i]
    if (node.mesh !== undefined) n += per[node.mesh]
    for (const c of node.children ?? []) walk(c)
  }
  for (const r of json.scenes[json.scene ?? 0].nodes) walk(r)
  return n
}

/** Point every UV of the model at one spot [u, v] of the palette atlas (fantasy.ts `swatch`): a recolour, same material. */
function swatch(doc, slug, [u, v]) {
  const dv = new DataView(doc.bin.buffer, doc.bin.byteOffset, doc.bin.byteLength)
  const done = new Set()
  for (const p of doc.json.meshes.flatMap((m) => m.primitives)) {
    const i = p.attributes.TEXCOORD_0
    if (i === undefined || done.has(i)) continue
    done.add(i)
    const a = doc.json.accessors[i], view = doc.json.bufferViews[a.bufferView]
    if (a.componentType !== 5126 || a.type !== 'VEC2') throw new Error(`${slug}: swatch needs float VEC2 UVs`)
    const stride = view.byteStride ?? 8, base = (view.byteOffset ?? 0) + (a.byteOffset ?? 0)
    for (let k = 0; k < a.count; k++) {
      dv.setFloat32(base + k * stride, u, true)
      dv.setFloat32(base + k * stride + 4, v, true)
    }
    if (a.min) a.min = [u, v]
    if (a.max) a.max = [u, v]
  }
  if (!done.size) throw new Error(`${slug}: swatch set but the model has no UVs`)
}

mkdirSync(MODELS, { recursive: true })
mkdirSync(FLOORS, { recursive: true })
const out = {}
let atlasDone = false
for (const [slug, spec] of Object.entries(FANTASY)) {
  // `copy`: one of our own models in the same style, read from the repo instead of the catalog (textures embedded).
  const { a, path, glb } = spec.copy ? { a: { contents: {} }, path: join(ROOT, spec.copy), glb: spec.copy } : await assetFor(spec.name, spec.id)
  const doc = readGlb(new Uint8Array(readFileSync(path)))
  const native = Math.max(...bounds(doc.json).size)
  const size = normalise(doc.json, { fit: { axis: 'max', size: native }, pivot: spec.pivot ?? 'base' })
  if (spec.swatch) swatch(doc, slug, spec.swatch)
  // `flat`: no normal maps (each is a texture against the scene's limit); compact drops the images left unused.
  if (spec.flat) for (const m of doc.json.materials ?? []) delete m.normalTexture
  compact(doc)
  // Every texture the model names must sit next to it: the shared atlas once, anything else under its own name.
  for (const img of doc.json.images ?? []) {
    if (!img.uri) continue
    const file = Object.keys(a.contents).find((f) => f.endsWith('/' + img.uri) || f === img.uri)
    if (!file) throw new Error(`${slug}: texture ${img.uri} is not in the catalog entry`)
    if (img.uri === ATLAS && atlasDone) continue
    copyFileSync(await fetchTo(file, a.contents[file]), join(MODELS, img.uri))
    if (img.uri === ATLAS) atlasDone = true
  }
  writeFileSync(join(MODELS, `${slug}.glb`), writeGlb(doc))
  out[slug] = { size: size.map((v) => Math.round(v * 1000) / 1000), tris: tris(doc.json), src: glb }
  console.log(`${slug.padEnd(30)} ${String(out[slug].tris).padStart(5)} tris  ${out[slug].size.join(' x ')}`)
}

// The camp models' textures (CAMP_TEXTURES), from any pack, next to the models.
for (const t of Object.values(CAMP_TEXTURES)) {
  const a = packs.find((p) => p.name === t.pack)?.assets.find((x) => x.name === t.name)
  if (!a) throw new Error(`no catalog asset "${t.name}" in ${t.pack}`)
  const file = Object.keys(a.contents).find((k) => k.endsWith('/' + t.file) || k === t.file)
  if (!file) throw new Error(`${t.name}: no ${t.file}`)
  copyFileSync(await fetchTo(file, a.contents[file]), join(MODELS, t.out))
}

// The ground textures: the Ground items' GLBs are 16 m planes; their textures are what the looks tile.
for (const [key, f] of Object.entries(FANTASY_FLOORS)) {
  const a = pack.assets.find((x) => x.name === f.name)
  const file = Object.keys(a.contents).find((k) => k.endsWith('/' + f.file))
  copyFileSync(await fetchTo(file, a.contents[file]), join(FLOORS, `${key}.jpg`))
}

const ts = `// GENERATED by tools/fetch-fantasy.mjs: do not edit. Each Fantasy model's size (m, x/y/z at scale 1, after its
// pivot: base or top centre at the origin), its triangle count and the Creator Hub file it came from.
export const FANTASY_GLB: Record<string, { size: [number, number, number]; tris: number; src: string }> = ${JSON.stringify(out, null, 2)}
`
writeFileSync(join(ROOT, 'shared', 'src', 'spire', 'fantasyglb.ts'), ts)
console.log(`\n${Object.keys(out).length} models -> assets/models/fantasy, ${Object.keys(FANTASY_FLOORS).length} floor textures -> assets/textures/fantasy`)
