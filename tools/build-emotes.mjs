#!/usr/bin/env node
// Builds the player's scene emotes, assets/emotes/*_emote.glb (T0.6 / T2.6), without Blender.
//
//   npm run assets:emotes
//
// Free CC0 clips from the Quaternius Universal Animation Library (UE-mannequin bone names) are
// retargeted onto the Decentraland avatar rig (tools/lib/retarget.mjs). The rig comes from
// Decentraland's official sample emote (Flag_Emote.glb from the docs repo): its `Armature` and
// every bone in it are copied as-is, so the hierarchy matches what the client expects, and the prop
// is dropped. Each output file holds that armature and ONE clip at 30 fps, keyed on every Avatar_
// bone (translation, rotation, scale) like the official sample.
//
// Decentraland emote rules (docs.decentraland.org → Creating emotes): 30 fps, ≤ 10 s (300 frames),
// ≤ 3 MB, one clip per file, avatar travels ≤ 1 m sideways/forward. The build fails if a clip breaks
// them. Dodge and knockback travel is removed (`inPlace`), and the game moves the player instead
// by the amount recorded in shared/src/generated/emotes.ts.
//
// Sources (.env.local): QUATERNIUS_UAL_DIR, DCL_RIG_GLB. Defaults under /mnt/files/Projects/free-anim-sources/.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NodeIO, PropertyType } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { prune } from '@gltf-transform/functions'
import { retargetClip } from './lib/retarget.mjs'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT_DIR = join(REPO, 'assets/emotes')
const OUT_TS = join(REPO, 'shared/src/generated/emotes.ts')
const FPS = 30
const MAX_SECONDS = 10
const MAX_BYTES = 3 * 1024 * 1024
const MAX_TRAVEL = 1

/**
 * Emote name → source clip(s). Several sources play back to back in one emote.
 * `loop` is how the game should trigger it; `inPlace` removes the clip's net travel.
 * `hold` makes a still clip: the source pose at `hold.at` seconds ('end' = last frame), `hold.seconds`
 * long, to be triggered looping (a held block guard, lying dead).
 */
const EMOTES = {
  attack1: { src: [['UAL2', 'Sword_Regular_A']], inPlace: true },
  attack2: { src: [['UAL2', 'Sword_Regular_B']], inPlace: true },
  attack3: { src: [['UAL2', 'Sword_Regular_C']], inPlace: true },
  /** Hold E: the guard pose of Sword_Block, held. Trigger looping with the upper-body mask. */
  block: { src: [['UAL2', 'Sword_Block']], hold: { at: 0.45, seconds: 1 }, loop: true },
  dodge: { src: [['UAL1', 'Roll']], inPlace: true },
  hit: { src: [['UAL1', 'Hit_Chest']] },
  knockdown: { src: [['UAL2', 'Hit_Knockback'], ['UAL2', 'LayToIdle']], inPlace: true },
  death: { src: [['UAL1', 'Death01']] },
  dead: { src: [['UAL1', 'Death01']], hold: { at: 'end', seconds: 1 }, loop: true }
}

// UAL (UE mannequin) → Decentraland avatar bone names.
const NAME_MAP = {
  Avatar_Hips: 'pelvis',
  Avatar_Spine: 'spine_01',
  Avatar_Spine1: 'spine_02',
  Avatar_Spine2: 'spine_03',
  Avatar_Neck: 'neck_01',
  Avatar_Head: 'Head'
}
for (const [S, s] of [
  ['Left', 'l'],
  ['Right', 'r']
]) {
  Object.assign(NAME_MAP, {
    [`Avatar_${S}Shoulder`]: `clavicle_${s}`,
    [`Avatar_${S}Arm`]: `upperarm_${s}`,
    [`Avatar_${S}ForeArm`]: `lowerarm_${s}`,
    [`Avatar_${S}Hand`]: `hand_${s}`,
    [`Avatar_${S}UpLeg`]: `thigh_${s}`,
    [`Avatar_${S}Leg`]: `calf_${s}`,
    [`Avatar_${S}Foot`]: `foot_${s}`,
    [`Avatar_${S}ToeBase`]: `ball_${s}`
  })
  for (const f of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']) {
    for (let k = 1; k <= 3; k++) NAME_MAP[`Avatar_${S}Hand${f}${k}`] = `${f.toLowerCase()}_0${k}_${s}`
  }
}

// ---------------------------------------------------------------------------------------------

function readEnvLocal() {
  const env = {}
  const file = join(REPO, '.env.local')
  if (!existsSync(file)) return env
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/)
    if (m) env[m[1]] = m[2]
  }
  return env
}
const env = { ...readEnvLocal(), ...process.env }
const UAL_DIR = env.QUATERNIUS_UAL_DIR || '/mnt/files/Projects/free-anim-sources/quaternius'
const RIG = env.DCL_RIG_GLB || '/mnt/files/Projects/free-anim-sources/decentraland/Flag_Emote.glb'
const PACKS = { UAL1: join(UAL_DIR, 'UAL1_Standard.glb'), UAL2: join(UAL_DIR, 'UAL2_Standard.glb') }
for (const f of [RIG, ...Object.values(PACKS)]) {
  if (!existsSync(f)) {
    console.error(`[emotes] missing ${f}. See the header of tools/build-emotes.mjs.`)
    process.exit(1)
  }
}

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const packs = {}
for (const [k, f] of Object.entries(PACKS)) packs[k] = await io.read(f)

/** A fresh copy of the official rig with the prop, mesh and clips removed. */
async function loadRig() {
  const doc = await io.read(RIG)
  const root = doc.getRoot()
  for (const a of root.listAnimations()) a.dispose()
  const armature = root.listScenes()[0].listChildren().find((n) => n.getName() === 'Armature')
  if (!armature) throw new Error(`${RIG} has no Armature node`)
  for (const n of root.listScenes()[0].listChildren()) {
    if (n === armature) continue
    n.traverse((x) => x.dispose())
  }
  for (const s of root.listSkins()) if (s.getName() !== 'Armature') s.dispose()
  for (const m of root.listMeshes()) m.dispose()
  for (const e of root.listExtensionsUsed()) e.dispose()
  const skin = root.listSkins().find((s) => s.getName() === 'Armature')
  return { doc, skin, armature }
}

const results = []
mkdirSync(OUT_DIR, { recursive: true })

for (const [name, spec] of Object.entries(EMOTES)) {
  const { doc, skin } = await loadRig()
  const buffer = doc.getRoot().listBuffers()[0]
  const bones = new Map(skin.listJoints().map((j) => [j.getName(), j]))

  // Retarget each source and join them end to end.
  let times = []
  const rot = new Map()
  const tr = new Map()
  let travel = [0, 0, 0]
  for (const [pack, clip] of spec.src) {
    const p = packs[pack].getRoot()
    const animation = p.listAnimations().find((a) => a.getName() === clip)
    if (!animation) throw new Error(`${pack} has no clip ${clip}`)
    const r = retargetClip({ skin: p.listSkins()[0], animation }, { skin }, { fps: FPS, nameMap: NAME_MAP, inPlace: spec.inPlace })
    let t0 = times.length ? times[times.length - 1] + 1 / FPS : 0
    let frames = r.times
    let pick = (arr) => arr
    if (spec.hold) {
      const k = spec.hold.at === 'end' ? r.times.length - 1 : Math.min(r.times.length - 1, Math.round(spec.hold.at * FPS))
      frames = Array.from({ length: Math.round(spec.hold.seconds * FPS) + 1 }, (_, i) => i / FPS)
      pick = (arr) => frames.map(() => arr[k])
      t0 = 0
    }
    times = times.concat(frames.map((t) => t0 + t))
    for (const [b, v] of r.rotations) rot.set(b, (rot.get(b) ?? []).concat(pick(v)))
    for (const [b, v] of r.translations) tr.set(b, (tr.get(b) ?? []).concat(pick(v)))
    if (!spec.hold && spec.inPlace) travel = travel.map((x, i) => x + r.travel[i])
  }

  const anim = doc.createAnimation(name)
  const input = doc.createAccessor().setType('SCALAR').setArray(new Float32Array(times)).setBuffer(buffer)
  const first = doc.createAccessor().setType('SCALAR').setArray(new Float32Array([0, times[times.length - 1]])).setBuffer(buffer)
  const channel = (node, path, values, keys) => {
    const out = doc.createAccessor().setType(path === 'rotation' ? 'VEC4' : 'VEC3').setArray(new Float32Array(values.flat())).setBuffer(buffer)
    const s = doc.createAnimationSampler().setInput(keys).setOutput(out).setInterpolation('LINEAR')
    anim.addSampler(s).addChannel(doc.createAnimationChannel().setTargetNode(node).setTargetPath(path).setSampler(s))
  }
  // Key every Avatar_ bone so nothing is left over from a previous emote (as the official sample does).
  for (const [boneName, node] of bones) {
    if (!boneName.startsWith('Avatar_')) continue
    const r = rot.get(boneName)
    channel(node, 'rotation', r ?? [node.getRotation(), node.getRotation()], r ? input : first)
    const t = tr.get(boneName)
    channel(node, 'translation', t ?? [node.getTranslation(), node.getTranslation()], t ? input : first)
    channel(node, 'scale', [node.getScale(), node.getScale()], first)
  }

  await doc.transform(prune({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.MATERIAL, PropertyType.TEXTURE, PropertyType.MESH] }))
  const file = join(OUT_DIR, `${name}_emote.glb`)
  await io.write(file, doc)

  const duration = times[times.length - 1]
  const bytes = statSync(file).size
  // Travel left inside the clip: the hips' biggest horizontal offset from the start.
  const hips = tr.get('Avatar_Hips') ?? []
  const h0 = hips[0] ?? [0, 0, 0]
  // Hips translation is in Armature space: cm, and turned 90° about X, so local X/Y are horizontal.
  const sc = 0.01
  let drift = 0
  for (const h of hips) drift = Math.max(drift, Math.hypot(h[0] - h0[0], h[1] - h0[1]) * sc)
  const problems = []
  if (duration > MAX_SECONDS) problems.push(`${duration.toFixed(2)} s > ${MAX_SECONDS} s`)
  if (bytes > MAX_BYTES) problems.push(`${(bytes / 1048576).toFixed(2)} MB > 3 MB`)
  if (drift > MAX_TRAVEL) problems.push(`travels ${drift.toFixed(2)} m > ${MAX_TRAVEL} m`)
  if (problems.length) {
    console.error(`[emotes] ${name}: ${problems.join(', ')}`)
    process.exitCode = 1
  }
  results.push({
    name,
    path: `emotes/${name}_emote.glb`,
    duration: Math.round(duration * 1000) / 1000,
    loop: !!spec.loop,
    travel: Math.round(Math.hypot(travel[0], travel[2]) * 100) / 100,
    source: spec.src.map(([p, c]) => `${p} ${c}`).join(' + ')
  })
  console.log(`[emotes] ${name}: ${duration.toFixed(2)} s, ${(bytes / 1024).toFixed(0)} KB, in-clip drift ${drift.toFixed(2)} m, removed travel ${results.at(-1).travel} m`)
}

mkdirSync(dirname(OUT_TS), { recursive: true })
writeFileSync(
  OUT_TS,
  `// GENERATED by tools/build-emotes.mjs — do not edit. Re-run \`npm run assets:emotes\`.
// Player scene emotes (Decentraland avatar rig). Sources: Quaternius Universal Animation Library, CC0.

export type PlayerEmoteName = ${results.map((r) => `'${r.name}'`).join(' | ')}

export type PlayerEmote = {
  readonly name: PlayerEmoteName
  /** Relative to assets/. Decentraland needs the file name to end in _emote.glb. */
  readonly path: string
  /** Seconds at normal speed. */
  readonly duration: number
  /** Trigger it looping (a held pose). */
  readonly loop: boolean
  /** Metres the source clip travelled; removed from the emote, so move the player this far instead. */
  readonly travel: number
  readonly source: string
}

export const PlayerEmotes: Readonly<Record<PlayerEmoteName, PlayerEmote>> = {
${results.map((r) => `  ${r.name}: ${JSON.stringify(r).replace(/"(\w+)":/g, '$1: ').replace(/"/g, "'").replace(/,(?=\w+: )/g, ', ')}`).join(',\n')}
}
`
)
console.log(`[emotes] wrote ${results.length} emotes to assets/emotes/ and ${OUT_TS}`)
