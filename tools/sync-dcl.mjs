#!/usr/bin/env node
// Prepares platforms/dcl before every start/build/deploy (wired as npm pre-scripts):
//   1. Copies the shared assets/ folder to platforms/dcl/assets/shared/
//      (Decentraland can only load files inside the scene folder; the copy is git-ignored).
//   2. Writes title, parcels, base, spawn point and worldConfiguration from
//      shared/world.json into scene.json.
//   3. Writes platforms/dcl/src/hud/art.generated.json: which HUD images (assets/ui) and fonts (assets/fonts) exist,
//      so the HUD draws its colour fallback for a missing file (git-ignored).
// Pass --watch to keep copying assets while `npm run dcl` is running.
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, watch, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..')
const SRC = join(REPO, 'assets')
const DEST = join(REPO, 'platforms/dcl/assets/shared')
const SCENE_JSON = join(REPO, 'platforms/dcl/scene.json')
const ART_JSON = join(REPO, 'platforms/dcl/src/hud/art.generated.json')

function copyAssets() {
  rmSync(DEST, { recursive: true, force: true })
  cpSync(SRC, DEST, { recursive: true, filter: (p) => !p.endsWith('.md') && !p.endsWith('.blend') })
  console.log('[sync-dcl] copied assets/ -> platforms/dcl/assets/shared/')
  writeArtManifest()
}

function writeArtManifest() {
  const list = (dir) => (existsSync(join(SRC, dir)) ? readdirSync(join(SRC, dir)).filter((f) => !f.endsWith('.md') && !f.endsWith('.txt')).map((f) => `${dir}/${f}`) : [])
  const next = JSON.stringify({ files: [...list('ui'), ...list('fonts')].sort() }, null, 2) + '\n'
  if (existsSync(ART_JSON) && readFileSync(ART_JSON, 'utf8') === next) return
  writeFileSync(ART_JSON, next)
  console.log('[sync-dcl] updated src/hud/art.generated.json')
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

if (!existsSync(SRC)) throw new Error(`Missing ${SRC}`)
copyAssets()
writeSceneJson()

if (process.argv.includes('--watch')) {
  let timer
  watch(SRC, { recursive: true }, () => {
    clearTimeout(timer)
    timer = setTimeout(copyAssets, 200)
  })
  watch(join(REPO, 'shared/world.json'), () => writeSceneJson())
  console.log('[sync-dcl] watching assets/ and shared/world.json')
}
