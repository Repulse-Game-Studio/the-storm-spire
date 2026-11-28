#!/usr/bin/env node
// Drag the decoration around in the Decentraland Creator Hub, then bring the edits back into the code.
//
//   npm run hub:export   Writes every decoration of the look (default: the game's DEFAULT_LOOK), with the edits made so
//                        far, into platforms/dcl/assets/scene/main.composite as entities named hub/deco/<look>/<id>,
//                        plus copies of what the code builds around it (hub/ref/…: the look's textured pad faces,
//                        undersides and floor, shelter roofs, the cliff wall, the vents, the Sentinel). CLOSE THE SCENE IN THE CREATOR HUB FIRST (back to the scene list): an open
//                        scene autosaves over the file. Then open it and move, rotate, scale, delete or duplicate
//                        the hub/deco models (Ctrl+D a model to add another one).
//   npm run hub:import   Reads main.composite (the Hub autosaves it; the scene can stay open) and writes the
//                        differences from the generated decoration into shared/src/spire/handplaced.ts (GENERATED),
//                        which both builds apply (shared/src/spire/placements.ts). A moved or deleted vent
//                        (hub/ref/vent.<i>) rewrites VENTS in layout.ts: run npm test after. Commit both.
//
// Flags: --look <key> (export/import another look), --force (export even if the Hub seems to have the scene open).
// The runtime removes every hub/… entity at startup (platforms/dcl/src/index.ts), so the copies never show twice,
// but main.composite is still an editor file: don't commit it (git checkout platforms/dcl/assets/scene/main.composite).
// Clouds aren't exported: they turn on a ring. Moving any other hub/ref piece does nothing (layout.ts and looks.ts own them).
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import * as L from '../shared/src/spire/layout.ts'
import { buildDecor } from '../shared/src/spire/decor.ts'
import { buildLookDecor } from '../shared/src/spire/lookdecor.ts'
import { FANTASY_GLB } from '../shared/src/spire/fantasyglb.ts'
import { buildLookParts, DEFAULT_LOOK, LOOKS, padMeshes, pathMesh, undersideDepth } from '../shared/src/spire/looks.ts'
import { ARC_STEP, padBoxes, shelterParts, SLAB } from '../shared/src/spire/arena.ts'
import { TITAN, titanHover, titanScale } from '../shared/src/spire/look.ts'
import { applyPlacements, decoIds } from '../shared/src/spire/placements.ts'
import { HAND_PLACED } from '../shared/src/spire/handplaced.ts'
import { quatFromEulerDeg, quatMultiply } from '../shared/src/math.ts'

const args = process.argv.slice(2)
const cmd = args[0]
const flag = (name) => args.includes(`--${name}`)
const opt = (name) => (args.indexOf(`--${name}`) > 0 ? args[args.indexOf(`--${name}`) + 1] : undefined)

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..')
// --composite / --out: work on other files (tests), not the scene's main.composite and handplaced.ts.
const COMPOSITE = opt('composite') ?? join(REPO, 'platforms/dcl/assets/scene/main.composite')
const HANDPLACED = opt('out') ?? join(REPO, 'shared/src/spire/handplaced.ts')
const BACKUPS = join(REPO, 'tools/.cache/hub-backups')
const ASSET_ROOT = 'assets/shared/' // platforms/dcl/src/paths.ts
const modelSrc = (m) => `${ASSET_ROOT}models/${m}.glb` // shared/src/assets.ts Assets.model
const lookKey = opt('look') ?? DEFAULT_LOOK
if (!LOOKS[lookKey]) fail(`unknown look "${lookKey}" (looks: ${Object.keys(LOOKS).join(', ')})`)

const PREFIX = `hub/deco/${lookKey}/`
const ID = /^[a-z]+\.[^/.]+\.\d+$/ // decoIds: <role>.<model>.<n>

function fail(msg) {
  console.error(`[hub] ${msg}`)
  process.exit(1)
}

/** The look's generated decoration, before any hand edits (platforms/dcl/src/looks.ts builds the same). */
function generated() {
  const look = LOOKS[lookKey]
  return lookKey === 'classic' ? buildDecor(L).decor : buildLookDecor(L, lookKey, FANTASY_GLB, undersideDepth(look, SLAB), look).decor
}

/** A decoration's world rotation: its hand-placed one, or yaw and flip the way the Decentraland build turns them. */
const decoQuat = (d) => d.q ?? quatFromEulerDeg(d.flip ? 180 : 0, -d.yaw, 0)

// ---------------- Composite helpers ----------------

const NAME_SCHEMA = { type: 'object', properties: { value: { type: 'string', serializationType: 'utf8-string' } }, serializationType: 'map' }

function readComposite() {
  if (!existsSync(COMPOSITE)) fail(`no ${COMPOSITE}: open platforms/dcl in the Creator Hub once so it writes one`)
  return JSON.parse(readFileSync(COMPOSITE, 'utf8'))
}
function component(c, name, create) {
  let comp = c.components.find((x) => x.name === name)
  if (!comp && create) c.components.push((comp = { name, ...(name.startsWith('core::') ? {} : { jsonSchema: create }), data: {} }))
  return comp
}
const names = (c) => Object.fromEntries(Object.entries(component(c, 'core-schema::Name')?.data ?? {}).map(([e, v]) => [e, v.json.value]))

/**
 * Is this scene open in the Creator Hub (it autosaves its in-memory copy over main.composite)? Newer Hubs (0.58+) keep
 * the editor inside the app, so no process tells an open scene from the scene list. With the Hub's "Allow other AI
 * apps to edit your scenes" setting on, it writes <userData>/mcp-server.json while it runs and <scene>/.mcp.json
 * while the scene is open (with the same url): that tells. 'closed' | 'open' | 'unknown' (Hub up, setting off).
 */
function hubState() {
  const userData = process.platform === 'win32' ? join(process.env.APPDATA ?? '', 'creator-hub') : process.platform === 'darwin' ? join(process.env.HOME ?? '', 'Library/Application Support/creator-hub') : join(process.env.HOME ?? '', '.config/creator-hub')
  const read = (f) => {
    try {
      return JSON.parse(readFileSync(f, 'utf8'))
    } catch {
      return null
    }
  }
  const server = read(join(userData, 'mcp-server.json'))
  let live = false
  if (server?.pid) {
    try {
      process.kill(server.pid, 0)
      live = true
    } catch {}
  }
  if (live) {
    const scene = read(join(dirname(COMPOSITE), '../../.mcp.json'))
    const url = scene?.mcpServers?.['creator-hub']?.url
    return url && url === server.url ? 'open' : 'closed'
  }
  return hubRunning() ? 'unknown' : 'closed'
}

/** Is the Creator Hub app running at all? */
function hubRunning() {
  try {
    if (process.platform === 'win32') {
      const out = execFileSync('tasklist', ['/FI', 'IMAGENAME eq Decentraland Creator Hub.exe', '/NH'], { encoding: 'utf8' })
      return out.includes('Creator Hub')
    }
    execFileSync('pgrep', ['-if', 'creator.hub|--data-laye[r]'])
    return true
  } catch {
    return false
  }
}

// ---------------- export ----------------

/** A look surface as a composite PBR material: the same fields platforms/dcl/src/looks.ts pbrOf() sets. */
function surface(s) {
  const [r, g, b] = s.color
  const pbr = { albedoColor: { r, g, b, a: 1 }, roughness: s.rough ?? 0.85, emissiveIntensity: 0 }
  if (s.floor) pbr.texture = { tex: { $case: 'texture', texture: { src: `${ASSET_ROOT}textures/fantasy/${s.floor}.jpg`, wrapMode: 0 } } } // Assets.floor, TWM_REPEAT
  if (s.glow) Object.assign(pbr, { emissiveColor: { r, g, b }, emissiveIntensity: s.glow })
  return pbr
}
/** Plane UVs, both sides (platforms/dcl/src/looks.ts planeUvs). */
const planeUvs = ([u, v]) => [0, 0, u, 0, u, v, 0, v, 0, 0, u, 0, u, v, 0, v]

/**
 * What an export was made from: the look's generated decoration (ids and models) and the vents. The export names an
 * entity `hub/meta/<this>`; the import refuses a composite whose fingerprint differs (the layout or the generator changed
 * since: its copies sit where the OLD layout put them, so every difference would read as a hand edit).
 */
function fingerprint() {
  const gen = generated()
  const ids = decoIds(gen)
  const data = JSON.stringify({ look: lookKey, deco: gen.map((d, i) => [ids[i], d.m, Math.round(d.x * 100), Math.round(d.y * 100), Math.round(d.z * 100)]), vents: L.VENTS.map((v) => [v.tier, Math.round(v.x * 100), Math.round(v.z * 100)]) })
  return createHash('sha1').update(data).digest('hex').slice(0, 12)
}

function exportScene() {
  const hub = hubState()
  if (!flag('force') && hub === 'open') {
    fail('the Creator Hub has this scene open: it keeps showing (and autosaving) its old copy over an export. Go back to its scene list (the back arrow, top left), run this again, then open the scene.')
  }
  if (!flag('force') && hub === 'unknown') {
    fail(
      'the Creator Hub is running, and with its "Allow other AI apps to edit your scenes" setting off this cannot tell whether the scene is open. ' +
        'Go back to its scene list (the back arrow, top left), then run: npm run hub:export -- --force (or turn that setting on).'
    )
  }
  const c = readComposite()
  mkdirSync(BACKUPS, { recursive: true })
  const backup = join(BACKUPS, `main.composite.${new Date().toISOString().replace(/[:.]/g, '-')}.json`)
  copyFileSync(COMPOSITE, backup)

  // Remove the copies a previous export wrote (every hub/… entity), from every component and the editor tree.
  const old = new Set(Object.entries(names(c)).filter(([, n]) => n.startsWith('hub/')).map(([e]) => e))
  for (const comp of c.components) for (const e of old) delete comp.data[e]
  const nodes = component(c, 'inspector::Nodes')?.data?.['0']?.json
  if (!nodes) fail('main.composite has no inspector::Nodes: open the scene in the Creator Hub once, close it, and run this again')
  nodes.value = nodes.value.filter((n) => !old.has(String(n.entity)))
  for (const n of nodes.value) n.children = n.children.filter((ch) => !old.has(String(ch)))

  let next = 512
  for (const comp of c.components) for (const e of Object.keys(comp.data)) next = Math.max(next, Number(e) + 1)

  const transform = component(c, 'core::Transform', true)
  const gltf = component(c, 'core::GltfContainer', true)
  const mesh = component(c, 'core::MeshRenderer', true)
  const material = component(c, 'core::Material', true)
  const name = component(c, 'core-schema::Name', NAME_SCHEMA)
  const root = nodes.value.find((n) => n.entity === 0)

  const add = (label, parent, t) => {
    const e = next++
    transform.data[e] = {
      json: {
        position: { x: t.p[0], y: t.p[1], z: t.p[2] },
        rotation: t.q ?? { x: 0, y: 0, z: 0, w: 1 },
        scale: { x: t.s?.[0] ?? 1, y: t.s?.[1] ?? 1, z: t.s?.[2] ?? 1 },
        parent: parent ?? 0
      }
    }
    name.data[e] = { json: { value: label } }
    nodes.value.push({ entity: e, children: [] })
    ;(parent ? nodes.value.find((n) => n.entity === parent) : root).children.push(e)
    return e
  }
  const group = (label) => {
    const e = add(label, 0, { p: [0, 0, 0] })
    nodes.value.find((n) => n.entity === e).open = false
    return e
  }
  const glb = (e, src) => (gltf.data[e] = { json: { src, visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 } })
  const box = (e, rgb, glow = 0) => {
    mesh.data[e] = { json: { mesh: { $case: 'box', box: { uvs: [] } } } }
    material.data[e] = { json: { material: { $case: 'pbr', pbr: surface({ color: rgb, glow, rough: 0.8 }) } } }
  }

  // The decoration, with the edits made so far, one collapsed group per role.
  // applyPlacements returns the kept generated decorations first, in order, then the added ones: name them so.
  const gen = generated()
  const decor = applyPlacements(gen, HAND_PLACED[lookKey])
  const removed = new Set(HAND_PLACED[lookKey]?.removed ?? [])
  const keptIds = decoIds(gen).filter((id) => !removed.has(id))
  const groups = {}
  let placed = 0
  decor.forEach((d, i) => {
    const id = i < keptIds.length ? keptIds[i] : `placed.${d.m.split('/').pop()}.${placed++}`
    const role = id.split('.')[0]
    groups[role] ??= group(`${PREFIX}${role}`)
    glb(add(`${PREFIX}${id}`, groups[role], { p: [d.x, d.y, d.z], q: decoQuat(d), s: [d.sx, d.sy, d.sz] }), modelSrc(d.m))
  })

  // What the code builds around the decoration, as the game shows it (not imported: layout.ts and looks.ts own it).
  const look = LOOKS[lookKey]
  const ref = group('hub/ref (code-built level: moving these does nothing)')
  const yawQ = (yaw) => quatFromEulerDeg(0, -yaw, 0)
  const at = (b) => ({ p: [b.x, b.y, b.z], q: yawQ(b.yaw), s: [b.w, b.h, b.d] })
  // Pad bodies: a textured look hides them under its parts (platforms/dcl/src/looks.ts applyLook).
  if (!look.top) L.PADS.forEach((pad, i) => padBoxes(pad, L.CENTER).forEach((b, j) => box(add(`hub/ref/pad.${i}.${j}`, ref, at(b)), look.body)))
  // Shelters: the roof and trim show; pillars and walls are hidden colliders (platforms/dcl/src/level.ts).
  L.SHELTERS.forEach((s, i) =>
    shelterParts(s, L.TIER_Y).forEach((b, j) => {
      if (b.part === 'roof') box(add(`hub/ref/shelter.${i}.roof.${j}`, ref, at(b)), look.roof.body)
      if (b.part === 'trim') box(add(`hub/ref/shelter.${i}.trim.${j}`, ref, at(b)), look.roof.trim, lookKey === 'classic' ? 0.5 : 0.8)
    })
  )
  // Ground (a textured look lays its floor plane over it) and the cliff wall round the scene edge (level.ts setupDecor).
  const depth = L.SCENE_SIZE - L.SCENE_MIN_Z
  if (!look.floor) box(add('hub/ref/ground', ref, { p: [L.CENTER.x, 0.025, L.SCENE_MIN_Z + depth / 2], s: [L.SCENE_SIZE, 0.05, depth] }), look.sky.ground)
  ;[
    [L.CENTER.x, L.SCENE_MIN_Z + 0.25, L.SCENE_SIZE, 0.5],
    [L.CENTER.x, L.SCENE_SIZE - 0.25, L.SCENE_SIZE, 0.5],
    [0.25, L.SCENE_MIN_Z + depth / 2, 0.5, depth],
    [L.SCENE_SIZE - 0.25, L.SCENE_MIN_Z + depth / 2, 0.5, depth]
  ].forEach(([x, z, w, d], i) => box(add(`hub/ref/cliff.${i}`, ref, { p: [x, L.RIM_WALL_H / 2, z], s: [w, L.RIM_WALL_H, d] }), look.sky.cliff))
  // Meshed pads (the Terrace ring, tools/make-pads.mjs): the model carries its own materials and texture.
  padMeshes(L, look).forEach((spec, i) => glb(add(`hub/ref/look/${spec.root}.${i}`, ref, { p: [L.CENTER.x, spec.y, L.CENTER.z], q: yawQ(spec.yaw) }), modelSrc(spec.model)))
  const path = pathMesh(L, look)
  if (path) glb(add(`hub/ref/look/${path.root}`, ref, { p: [0, 0, 0] }), modelSrc(path.model))
  // The swamp's ground, edge stones and the plaza's flagstones (tools/make-camp.mjs): world-space models at the origin.
  for (const m of look.swamp ?? []) glb(add(`hub/ref/look/${m.split('/').pop()}`, ref, { p: [0, 0, 0] }), modelSrc(m))
  // The look's visual parts: textured pad tops and sides, edge bands, the stepped undersides, roof tops, the floor.
  const parts = group('hub/ref/look')
  buildLookParts(L, look, SLAB, ARC_STEP).forEach((p, i) => {
    const plane = p.kind === 'plane'
    const e = add(`hub/ref/look/${p.role}.${i}`, parts, { p: [p.x, p.y, p.z], q: quatFromEulerDeg(plane && p.flat ? 90 : 0, -p.yaw, 0), s: [p.w, p.h, plane ? 1 : p.d] })
    mesh.data[e] = { json: { mesh: plane ? { $case: 'plane', plane: { uvs: p.uv ? planeUvs(p.uv) : [] } } : { $case: 'box', box: { uvs: [] } } } }
    material.data[e] = { json: { material: { $case: 'pbr', pbr: surface(p.s) } } }
  })
  L.VENTS.forEach((v, i) => glb(add(`hub/ref/vent.${i}`, ref, { p: [v.x, v.y, v.z], q: yawQ((i * 47) % 360), s: [v.r, v.r, v.r] }), modelSrc('vent')))
  const ts = titanScale(0)
  glb(add('hub/ref/sentinel', ref, { p: [L.CENTER.x, L.TIER_Y[0] + titanHover(ts), L.CENTER.z], q: quatFromEulerDeg(0, 180, 0), s: [ts, ts, ts] }), modelSrc(TITAN.model))

  add(`hub/meta/${fingerprint()}`, 0, { p: [0, -50, 0] }) // what this export was made from (see fingerprint)
  writeFileSync(COMPOSITE, JSON.stringify(c, null, 2))
  console.log(`[hub] exported ${decor.length} ${lookKey} decorations (${Object.keys(groups).length} groups) and the stand-ins into main.composite`)
  console.log(`[hub] backup of the previous file: ${backup}`)
  console.log('[hub] now open platforms/dcl in the Creator Hub, edit the hub/deco models, then run: npm run hub:import')
}

// ---------------- import ----------------

const rotate = (q, v) => {
  // v' = q v q*, the same as Decentraland's Vector3.rotate
  const { x, y, z, w } = q
  const ix = w * v[0] + y * v[2] - z * v[1]
  const iy = w * v[1] + z * v[0] - x * v[2]
  const iz = w * v[2] + x * v[1] - y * v[0]
  const iw = -x * v[0] - y * v[1] - z * v[2]
  return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x]
}

/** An entity's world transform, through its parents (the role groups, or whatever the creator nested it in). */
function world(transforms, e) {
  const t = transforms[e]?.json
  if (!t) return null
  const local = { p: [t.position?.x ?? 0, t.position?.y ?? 0, t.position?.z ?? 0], q: t.rotation ?? { x: 0, y: 0, z: 0, w: 1 }, s: [t.scale?.x ?? 1, t.scale?.y ?? 1, t.scale?.z ?? 1] }
  if (!t.parent) return local
  const up = world(transforms, String(t.parent))
  if (!up) return local
  const scaled = [local.p[0] * up.s[0], local.p[1] * up.s[1], local.p[2] * up.s[2]]
  const r = rotate(up.q, scaled)
  return { p: [up.p[0] + r[0], up.p[1] + r[1], up.p[2] + r[2]], q: quatMultiply(up.q, local.q), s: [up.s[0] * local.s[0], up.s[1] * local.s[1], up.s[2] * local.s[2]] }
}

const round = (n) => Math.round(n * 1e4) / 1e4
const near = (a, b, eps = 1e-3) => Math.abs(a - b) <= eps
const sameRot = (a, b) => Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w) >= 1 - 1e-5
const modelOf = (src) => (src?.startsWith(`${ASSET_ROOT}models/`) && src.endsWith('.glb') ? src.slice(`${ASSET_ROOT}models/`.length, -4) : null)

function importScene() {
  const c = readComposite()
  const meta = Object.values(names(c)).find((n) => n.startsWith('hub/meta/'))
  const print = fingerprint()
  if (!flag('force') && meta !== `hub/meta/${print}`) {
    fail(
      meta
        ? 'the editor holds an export of an OLDER layout (the decoration or vents changed since), so its differences are not your edits. Nothing was imported. Close the scene in the Creator Hub, run npm run hub:export, reopen it, then edit. (--force imports anyway)'
        : 'the editor holds an export from before exports were fingerprinted, so this cannot tell your edits from layout changes. Nothing was imported. Close the scene in the Creator Hub, run npm run hub:export, reopen it, then edit. (--force imports anyway)'
    )
  }
  const transforms = component(c, 'core::Transform')?.data ?? {}
  const gltf = component(c, 'core::GltfContainer')?.data ?? {}
  const gen = generated()
  const ids = decoIds(gen)
  const byId = new Map(ids.map((id, i) => [id, gen[i]]))

  const entities = Object.entries(names(c)).filter(([e, n]) => n.startsWith(PREFIX) && gltf[e])
  if (!entities.length) fail(`main.composite has no ${PREFIX}… models: run npm run hub:export first (with the scene closed in the Creator Hub)`)
  if (!Object.values(names(c)).some((n) => n.startsWith('hub/ref/look/'))) {
    console.log('[hub] note: main.composite has no hub/ref/look pieces, so the Hub saved an older export over the latest one. Your edits still import; re-export (scene closed) to see the whole level.')
  }

  const moved = {}
  const added = []
  const seen = new Set()
  const others = []
  for (const [e, n] of entities) {
    const m = modelOf(gltf[e].json.src)
    const w = world(transforms, e)
    if (!m || !w) {
      others.push(n)
      continue
    }
    const placed = { m, p: w.p.map(round), q: [w.q.x, w.q.y, w.q.z, w.q.w].map(round), s: w.s.map(round) }
    const id = n.slice(PREFIX.length)
    const d = ID.test(id) && !seen.has(id) ? byId.get(id) : undefined
    if (!d || d.m !== m) {
      added.push(placed) // a duplicate (Ctrl+D), a hand-added copy, or a model swapped in the Hub
      continue
    }
    seen.add(id)
    const same = near(d.x, w.p[0]) && near(d.y, w.p[1]) && near(d.z, w.p[2]) && near(d.sx, w.s[0]) && near(d.sy, w.s[1]) && near(d.sz, w.s[2]) && sameRot(decoQuat(d), w.q)
    if (!same) moved[id] = placed
  }
  const removed = ids.filter((id) => !seen.has(id))

  const edits = {}
  if (Object.keys(moved).length) edits.moved = moved
  if (removed.length) edits.removed = removed
  if (added.length) edits.added = added
  const all = { ...HAND_PLACED }
  if (Object.keys(edits).length) all[lookKey] = edits
  else delete all[lookKey]

  importVents(c)

  const body = JSON.stringify(all, null, 2)
  writeFileSync(
    HANDPLACED,
    `// GENERATED by tools/hub.mjs import (npm run hub:import): the decoration edits made in the Creator Hub.\n` +
      `// Don't edit by hand; see shared/src/spire/placements.ts.\n` +
      `import type { Placements } from './placements'\n\n` +
      `export const HAND_PLACED: Placements = ${body}\n`
  )
  console.log(`[hub] ${lookKey}: ${Object.keys(moved).length} moved, ${removed.length} removed, ${added.length} added -> ${HANDPLACED}`)
  if (others.length) console.log(`[hub] skipped ${others.length} hub/deco entities whose model isn't one of the game's (assets/shared/models): ${others.slice(0, 5).join(', ')}`)
  // The Creator Hub's preview only rebuilds bin/index.js when a file inside the scene folder changes, and these edits
  // land in shared/: touch the scene's entry file so a running preview (and the next Play) bundles them.
  const now = new Date()
  utimesSync(join(REPO, 'platforms/dcl/src/index.ts'), now, now)
  const foreign = Object.entries(names(c)).filter(([e, n]) => !n.startsWith('hub/') && gltf[e])
  if (foreign.length) console.log(`[hub] note: ${foreign.length} other model(s) in main.composite (${foreign.slice(0, 3).map(([, n]) => n).join(', ')}) exist only in the Decentraland build`)
}

/**
 * Vents are gameplay (layout.ts), so their moves go into the source, not handplaced.ts: a moved or deleted
 * hub/ref/vent.<i> stand-in rewrites the VENTS list in layout.ts (same tier, new radius and angle round CENTER).
 * Run npm test afterwards: the layout tests check the lift columns, lids and shelter clearance.
 */
function importVents(c) {
  const transforms = component(c, 'core::Transform')?.data ?? {}
  const found = new Map()
  for (const [e, n] of Object.entries(names(c))) {
    const m = n.match(/^hub\/ref\/vent\.(\d+)$/)
    if (m && Number(m[1]) < L.VENTS.length) found.set(Number(m[1]), world(transforms, e))
  }
  if (!found.size) return // nothing exported (or every vent deleted, which is surely a mistake)
  const vents = []
  let changed = false
  L.VENTS.forEach((v, i) => {
    const w = found.get(i)
    if (!w) return void (changed = true)
    if (!near(w.p[1], v.y, 0.5)) console.log(`[hub] vent ${i}: height change ignored (a vent sits on its tier, y ${v.y})`)
    const dx = w.p[0] - L.CENTER.x
    const dz = w.p[2] - L.CENTER.z
    const r = Math.round(Math.hypot(dx, dz) * 100) / 100
    let deg = Math.round((((Math.atan2(dz, dx) * 180) / Math.PI + 360) % 360) * 100) / 100
    // On a tier of arcs a vent sits at the middle of its arc (layout.ts VENTS): snap to the arc it was dropped on
    // (or the nearest one, if it landed in a gap).
    const arcs = L.PADS.filter((p) => p.tier === v.tier && p.kind === 'arc' && p.a1 - p.a0 < 360)
    if (arcs.length) {
      const off = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180)
      const mid = arcs.map((p) => ((p.a0 + p.a1) / 2) % 360).sort((a, b) => off(deg, a) - off(deg, b))[0]
      if (off(deg, mid) > 0.01) console.log(`[hub] vent ${i}: snapped from ${deg} deg to its arc's middle, ${mid} deg`)
      deg = Math.round(mid * 100) / 100
    }
    const at = { x: L.CENTER.x + r * Math.cos((deg * Math.PI) / 180), z: L.CENTER.z + r * Math.sin((deg * Math.PI) / 180) }
    const keep = near(at.x, v.x, 0.01) && near(at.z, v.z, 0.01)
    if (!keep) changed = true
    vents.push({ ...v, i, r, deg, keep })
  })
  if (!changed) return

  const LAYOUT = join(REPO, 'shared/src/spire/layout.ts')
  const src = readFileSync(LAYOUT, 'utf8')
  const start = src.indexOf('export const VENTS: Vent[] = [')
  const end = src.indexOf('\n]', start)
  if (start < 0 || end < 0) fail('vents moved, but layout.ts has no "export const VENTS: Vent[] = [ … ]" block to rewrite')
  const old = src.slice(start, end)
  const comments = old.split('\n').filter((l) => l.trim().startsWith('//'))
  const oldCalls = [...old.matchAll(/vent\([^)]*\)/g)].map((m) => m[0])
  const lines = ['export const VENTS: Vent[] = [']
  const tiers = [...new Set(L.VENTS.map((v) => v.tier))]
  tiers.forEach((t, k) => {
    const row = vents.filter((v) => v.tier === t)
    if (comments[k]) lines.push(comments[k])
    if (!row.length) return
    // An untouched vent keeps its original call (radius and angle as written); a moved one gets its new place.
    lines.push('  ' + row.map((v) => (v.keep ? oldCalls[v.i] : `vent(${v.tier}, ${v.to}, ${v.r}, ${v.deg})`)).join(', ') + ',')
  })
  writeFileSync(LAYOUT, src.slice(0, start) + lines.join('\n') + src.slice(end))
  console.log(`[hub] vents: ${L.VENTS.length - found.size} removed, ${vents.filter((v) => !v.keep).length} moved -> shared/src/spire/layout.ts VENTS (run npm test: the layout tests check them)`)
}

if (cmd === 'export') exportScene()
else if (cmd === 'import') importScene()
else fail('usage: node tools/hub.mjs export|import [--look <key>] [--force]')
