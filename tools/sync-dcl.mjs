#!/usr/bin/env node
// Prepares platforms/dcl before every start/build/deploy (wired as npm pre-scripts):
//   0. Fetches the Creator Hub Fantasy assets into assets/ if any is missing (tools/fetch-fantasy.mjs; not in git),
//      then builds the meshed pads, which embed one of their textures (tools/make-pads.mjs; not in git either).
//   1. Copies the shared assets/ folder to platforms/dcl/assets/shared/
//      (Decentraland can only load files inside the scene folder; the copy is git-ignored).
//   2. Writes title, parcels, base, spawn point and worldConfiguration from
//      shared/world.json into scene.json.
//   3. Writes platforms/dcl/src/hud/art.generated.json: which HUD images (assets/ui) and fonts (assets/fonts) exist,
//      so the HUD draws its colour fallback for a missing file (git-ignored).
//   4. Writes platforms/dcl/src/preload.generated.json: every shipped file the client can preload (models, images,
//      sounds, videos), in load order, for src/preload.ts (git-ignored).
// Pass --watch to keep copying assets while `npm run dcl` is running.
//
// --scene <dir> prepares another scene folder instead (e.g. platforms/dcl-fxlab, the effects test scene): it copies
// the assets into <dir>/assets/shared/, borrows platforms/dcl's SDK (a real <dir>/node_modules folder holding links
// to ../dcl's @dcl and .bin: sdk-commands reinstalls over a node_modules that is itself a link), and leaves that
// scene's own scene.json alone.
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, watch, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..')
const SRC = join(REPO, 'assets')
const sceneArg = process.argv.indexOf('--scene')
const SCENE = sceneArg > 0 ? join(REPO, process.argv[sceneArg + 1]) : null
const DEST = join(SCENE ?? join(REPO, 'platforms/dcl'), 'assets/shared')
const SCENE_JSON = join(REPO, 'platforms/dcl/scene.json')
const ART_JSON = join(REPO, 'platforms/dcl/src/hud/art.generated.json')
const PRELOAD_JSON = join(REPO, 'platforms/dcl/src/preload.generated.json')

function copyAssets() {
  rmSync(DEST, { recursive: true, force: true })
  // ui-src/ holds the full-size art make-hud draws the HUD textures from; the scene only needs ui/.
  cpSync(SRC, DEST, { recursive: true, filter: (p) => !p.endsWith('.md') && !p.endsWith('.blend') && !p.includes(`${join(SRC, 'ui-src')}`) })
  console.log(`[sync-dcl] copied assets/ -> ${DEST}`)
  if (!SCENE) {
    writeArtManifest()
    writePreloadManifest()
  }
}

// The file types the client's AssetLoad preloads, and the folder order to ask for them in: what the walk-up camp shows
// first, then the HUD, then sounds, and the (large) cinematic videos last.
const PRELOAD_EXT = /\.(glb|gltf|png|jpe?g|mp3|ogg|wav|mp4)$/i
const PRELOAD_ORDER = ['models', 'sky', 'textures', 'ui', 'sfx', 'music', 'videos']

function writePreloadManifest() {
  const rank = (f) => {
    const i = PRELOAD_ORDER.indexOf(f.split('/')[0])
    return i < 0 ? PRELOAD_ORDER.length : i
  }
  const files = readdirSync(DEST, { recursive: true })
    .map((f) => String(f).replaceAll('\\', '/'))
    .filter((f) => PRELOAD_EXT.test(f))
    .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
  writeIfChanged(PRELOAD_JSON, JSON.stringify({ files }, null, 2) + '\n', 'src/preload.generated.json')
}

function writeIfChanged(path, text, label) {
  if (existsSync(path) && readFileSync(path, 'utf8') === text) return
  writeFileSync(path, text)
  console.log(`[sync-dcl] updated ${label}`)
}

function writeArtManifest() {
  const list = (dir) => (existsSync(join(SRC, dir)) ? readdirSync(join(SRC, dir)).filter((f) => !f.endsWith('.md') && !f.endsWith('.txt')).map((f) => `${dir}/${f}`) : [])
  writeIfChanged(ART_JSON, JSON.stringify({ files: [...list('ui'), ...list('fonts')].sort() }, null, 2) + '\n', 'src/hud/art.generated.json')
}

function writeSceneJson() {
  const world = JSON.parse(readFileSync(join(REPO, 'shared/world.json'), 'utf8'))
  const scene = JSON.parse(readFileSync(SCENE_JSON, 'utf8'))
  scene.display = { ...scene.display, title: world.title, description: world.description }
  scene.scene = { parcels: world.parcels, base: world.base }
  const { position: p, cameraTarget } = world.spawn
  scene.spawnPoints = [
    {
      name: 'spawn1',
      default: true,
      position: { x: [p.x], y: [p.y], z: [p.z] },
      cameraTarget
    }
  ]
  // Deploying to a Decentraland World needs the NAME/ENS the deploying wallet holds.
  if (world.worldConfiguration) scene.worldConfiguration = world.worldConfiguration
  else delete scene.worldConfiguration
  const next = JSON.stringify(scene, null, 2) + '\n'
  if (readFileSync(SCENE_JSON, 'utf8') !== next) {
    writeFileSync(SCENE_JSON, next)
    console.log('[sync-dcl] updated scene.json from shared/world.json')
  }
}

/**
 * The Creator Hub Fantasy models and ground texture are not in the repo (see NOTICE.md): tools/fetch-fantasy.mjs
 * downloads them from Decentraland's content server into assets/models/fantasy and assets/textures/fantasy. Fetch
 * them now if any is missing (a fresh clone), so the scene never ships without them.
 */
async function ensureFantasy() {
  const { FANTASY, FANTASY_FLOORS } = await import('../shared/src/spire/fantasy.ts')
  const need = [
    ...Object.keys(FANTASY).map((s) => join(SRC, 'models/fantasy', `${s}.glb`)),
    join(SRC, 'models/fantasy/FanstasyPack_TX.png'),
    ...Object.keys(FANTASY_FLOORS).map((k) => join(SRC, 'textures/fantasy', `${k}.jpg`))
  ]
  if (need.every(existsSync)) return
  console.log('[sync-dcl] fetching the Creator Hub Fantasy assets (npm run fantasy)')
  const r = spawnSync(process.execPath, [join(REPO, 'tools/fetch-fantasy.mjs')], { stdio: 'inherit' })
  if (r.status !== 0 || !need.every(existsSync)) throw new Error('[sync-dcl] could not fetch the Creator Hub Fantasy assets: run `npm run fantasy` (needs the network and platforms/dcl/node_modules)')
}

if (!existsSync(SRC)) throw new Error(`Missing ${SRC}`)
await ensureFantasy()
// The meshed pads embed a Fantasy texture, so they're built here, not committed (tools/make-pads.mjs).
if (spawnSync(process.execPath, [join(REPO, 'tools/make-pads.mjs')], { stdio: 'inherit' }).status !== 0) throw new Error('[sync-dcl] npm run pads failed')
// The swamp's ground and edge stones share the Fantasy palette texture, so they're built here too (tools/make-camp.mjs).
if (spawnSync(process.execPath, [join(REPO, 'tools/make-camp.mjs')], { stdio: 'inherit' }).status !== 0) throw new Error('[sync-dcl] npm run camp failed')
copyAssets()
if (SCENE) {
  const nm = join(SCENE, 'node_modules')
  if (existsSync(nm) && lstatSync(nm).isSymbolicLink()) rmSync(nm)
  mkdirSync(nm, { recursive: true })
  for (const name of ['@dcl', '.bin']) {
    const link = join(nm, name)
    if (existsSync(link)) continue
    symlinkSync(join('../../dcl/node_modules', name), link, 'dir')
    console.log(`[sync-dcl] linked ${link} -> platforms/dcl/node_modules/${name}`)
  }
} else writeSceneJson()

if (process.argv.includes('--watch')) {
  let timer
  watch(SRC, { recursive: true }, () => {
    clearTimeout(timer)
    timer = setTimeout(copyAssets, 200)
  })
  if (!SCENE) watch(join(REPO, 'shared/world.json'), () => writeSceneJson())
  console.log('[sync-dcl] watching assets/ and shared/world.json')
}
