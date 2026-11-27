// The level's look at runtime (shared/src/spire/looks.ts): builds a look's visual-only parts (textured pad tops and
// sides, edge bands, stepped undersides, roof tops), its decoration and clouds, sky and fog, and repaints the boxes
// level.ts owns (pad bodies, roofs, trims, ground, cliff). applyLook() tears any old look down and builds the new
// one (the game builds DEFAULT_LOOK at setup). Colliders never change: level.ts keeps them.
import { engine, Entity, EnvironmentFog, Material, MeshRenderer, SkyboxTime, TextureWrapMode, Transform, TransitionMode } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion } from '@dcl/sdk/math'
import { Assets } from '@shared'
import * as Layout from '@shared/spire/layout'
import { ARC_STEP, SLAB } from '@shared/spire/arena'
import { buildDecor } from '@shared/spire/decor'
import { buildLookDecor } from '@shared/spire/lookdecor'
import { FANTASY_GLB } from '@shared/spire/fantasyglb'
import { buildLookParts, DEFAULT_LOOK, LookKey, LookPart, LOOKS, RGB, skyAt, Surface, undersideDepth } from '@shared/spire/looks'
import type { TierCharge } from '@shared/spire/rules'
import { model, paint, place, v3 } from './lib'
import { ASSET_ROOT } from './paths'

/** The look now. */
export const lookState = { key: DEFAULT_LOOK as LookKey }

/** The boxes level.ts owns that a look repaints. */
export const lookTargets = {
  bodies: [[], [], [], []] as Entity[][],
  approach: [] as Entity[],
  roofs: [] as Entity[],
  trims: [] as Entity[],
  ground: [] as Entity[],
  cliffs: [] as Entity[]
}

/** The charge colours (level.ts COLORS): crackle A/B, charged A/B. */
export type ChargeColors = { crackleA: Color4; crackleB: Color4; chargedA: Color4; chargedB: Color4 }

type Skin = { e: Entity; s: Surface }
let skins: Skin[][] = [[], [], [], []]
let built: Entity[] = []
let ring: Entity | null = null
let ringAngle = 0
const charge: { c: TierCharge; flick: boolean }[] = [0, 1, 2, 3].map(() => ({ c: 'safe' as TierCharge, flick: false }))
let colors: ChargeColors | null = null

const c4 = (c: RGB, a = 1) => Color4.create(c[0], c[1], c[2], a)
const rot = (yaw: number, flat = false, flip = false) => Quaternion.fromEulerDegrees(flat ? 90 : flip ? 180 : 0, -yaw, 0)

/** Plane UVs: (u along its width, v along its height), bottom-left, bottom-right, top-right, top-left, both sides. */
const planeUvs = ([u, v]: [number, number]) => [0, 0, u, 0, u, v, 0, v, 0, 0, u, 0, u, v, 0, v]

type Pbr = Parameters<typeof Material.setPbrMaterial>[1]

/** A surface's material, optionally tinted toward `tint` (by `k`) and glowing `glow` (the tier charge). */
function surface(e: Entity, s: Surface, tint?: { color: Color4; k: number; glow: number }) {
  const base = s.color
  const k = tint?.k ?? 0
  const col = tint ? [0, 1, 2].map((i) => base[i] * (1 - k) + [tint.color.r, tint.color.g, tint.color.b][i] * k) : base
  const mat: Pbr = { albedoColor: Color4.create(col[0], col[1], col[2], 1), roughness: s.rough ?? 0.85, emissiveIntensity: 0 }
  if (s.floor) mat.texture = Material.Texture.Common({ src: ASSET_ROOT + Assets.floor(s.floor), wrapMode: TextureWrapMode.TWM_REPEAT })
  const glow = tint ? tint.glow : (s.glow ?? 0)
  if (glow > 0) {
    const g = tint ? tint.color : c4(base)
    mat.emissiveColor = Color3.create(g.r, g.g, g.b)
    mat.emissiveIntensity = glow
  }
  Material.setPbrMaterial(e, mat)
}

function partEntity(p: LookPart): Entity {
  const e = engine.addEntity()
  const isPlane = p.kind === 'plane'
  Transform.create(e, { position: v3(p.x, p.y, p.z), scale: v3(p.w, p.h, isPlane ? 1 : p.d), rotation: rot(p.yaw, isPlane && p.flat) })
  if (isPlane) {
    if (p.uv) MeshRenderer.setPlane(e, planeUvs(p.uv))
    else MeshRenderer.setPlane(e)
  } else MeshRenderer.setBox(e)
  surface(e, p.s)
  return e
}

/** Re-tint one tier's pads for its charge (level.ts setTierLook). */
export function tintTier(tier: number, c: TierCharge, flick: boolean, cols: ChargeColors) {
  colors = cols
  charge[tier] = { c, flick }
  const look = LOOKS[lookState.key]
  const body = c4(look.body)
  for (const e of lookTargets.bodies[tier]) {
    if (c === 'safe') paint(e, body)
    else if (c === 'crackle') paint(e, flick ? cols.crackleA : cols.crackleB, true, flick ? 0.9 : 0.4)
    else paint(e, flick ? cols.chargedA : cols.chargedB, true, flick ? 2.2 : 1.3)
  }
  for (const sk of skins[tier]) {
    if (c === 'safe') surface(sk.e, sk.s)
    else if (c === 'crackle') surface(sk.e, sk.s, { color: flick ? cols.crackleA : cols.crackleB, k: 0.55, glow: flick ? 0.9 : 0.4 })
    else surface(sk.e, sk.s, { color: flick ? cols.chargedA : cols.chargedB, k: 0.7, glow: flick ? 2.2 : 1.3 })
  }
}

/** Switch the level to look `key`: tear down the old look's parts and decoration, build the new one. */
export function applyLook(key: LookKey) {
  lookState.key = key
  const look = LOOKS[key]
  for (const e of built) engine.removeEntity(e)
  built = []
  skins = [[], [], [], []]

  // Sky and fog (for the tier the fight is on now: setSkyTier moves it as the fight climbs).
  showSky(skyTier, true)
  for (const e of lookTargets.ground) paint(e, c4(look.sky.ground))
  for (const e of lookTargets.cliffs) paint(e, c4(look.sky.cliff))

  // The boxes level.ts owns. In a textured look the parts are every visible face, so the pad boxes (and the ground
  // box under a textured floor) are colliders only: no box face under a part to flicker against it.
  const show = (e: Entity, on: boolean) => (on ? MeshRenderer.setBox(e) : MeshRenderer.deleteFrom(e))
  for (const e of [...lookTargets.bodies.flat(), ...lookTargets.approach]) show(e, !look.top)
  for (const e of lookTargets.ground) show(e, !look.floor)
  for (const e of lookTargets.approach) paint(e, c4(look.body))
  for (const e of lookTargets.roofs) paint(e, c4(look.roof.body))
  for (const e of lookTargets.trims) paint(e, c4(look.roof.trim), true, key === 'classic' ? 0.5 : 0.8)

  // Visual-only parts: tops and sides tint with their tier's charge.
  for (const p of buildLookParts(Layout, look, SLAB, ARC_STEP)) {
    const e = partEntity(p)
    built.push(e)
    if ((p.role === 'top' || p.role === 'side') && p.tier >= 0) skins[p.tier].push({ e, s: p.s })
  }

  // Decoration and the turning cloud ring.
  const { decor, clouds } = key === 'classic' ? buildDecor(Layout) : buildLookDecor(Layout, key, FANTASY_GLB, undersideDepth(look, SLAB), look)
  for (const d of decor) built.push(model(d.m, v3(d.x, d.y, d.z), v3(d.sx, d.sy, d.sz), { rotation: rot(d.yaw, false, d.flip) }))
  ring = engine.addEntity()
  built.push(ring)
  place(ring, v3(Layout.CENTER.x, 0, Layout.CENTER.z), v3(1, 1, 1))
  for (const d of clouds) built.push(model(d.m, v3(d.x, d.y, d.z), v3(d.sx, d.sy, d.sz), { parent: ring, rotation: rot(d.yaw) }))

  // Put each tier's charge look back on the new parts.
  if (colors) for (let t = 0; t < 4; t++) tintTier(t, charge[t].c, charge[t].flick, colors)
  else for (let t = 0; t < 4; t++) for (const e of lookTargets.bodies[t]) paint(e, c4(look.body))
}

// ---------------- Day into night ----------------

let skyTier = 0
let skyTime = -1

/** The sky and fog for the fight on `tier` (looks.ts skyAt): the client glides the time of day to it. */
function showSky(tier: number, now = false) {
  const s = skyAt(LOOKS[lookState.key], tier)
  // Later in the day: glide forward; back to the afternoon (a new run): glide backward, not through the night.
  const back = skyTime >= 0 && s.time < skyTime
  if (now || s.time !== skyTime) {
    SkyboxTime.createOrReplace(engine.RootEntity, { fixedTime: s.time, transitionMode: back ? TransitionMode.TM_BACKWARD : TransitionMode.TM_FORWARD })
    skyTime = s.time
  }
  EnvironmentFog.createOrReplace(engine.RootEntity, { color: { keys: [{ time: 0.9, color: c4(s.fog) }] }, density: s.density })
}

/** The fight moved to tier `tier` (fight.ts setStage, and 0 on a reset): the day moves toward night with it. */
export function setSkyTier(tier: number) {
  if (tier === skyTier) return
  skyTier = tier
  showSky(tier)
}

/** The cloud ring turns slowly around the spire (deg/s). */
export function setupLookSpin(spin: number) {
  engine.addSystem((dt) => {
    if (!ring) return
    ringAngle = (ringAngle + spin * dt) % 360
    const t = Transform.getMutableOrNull(ring)
    if (t) t.rotation = Quaternion.fromEulerDegrees(0, ringAngle, 0)
  })
}
