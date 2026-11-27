// Native particle emitters and floor decals, built from the engine-free recipes in shared/src/spire/fx.ts.
// One entity per emitter, created once and re-fired (never created per hit). docs/research/boss-vfx.md has the limits.
//
// - emitter(name, set, pos)  a ParticleSystem from an FX recipe. Bursts start stopped; loops start playing unless
//                            told otherwise.
// - fire(e)                  re-fires a burst: the explorer only plays a system whose state CHANGED, so this writes
//                            PS_STOPPED now and PS_PLAYING on the next tick (two writes in one tick collapse).
// - setPlaying(e, on)        starts or stops a looping emitter.
// - setHue(e, hue)           re-tints an emitter (e.g. the core charge in the attack's colour).
// - setRate / setForce / setBox   change a looping emitter's rate, push or box size while it runs (gusts, sweep).
// - decal(name, set, pos)    a flat textured disc on the floor; playDecal() grows/fades it once, stopDecal() hides it.
import {
  engine,
  Entity,
  Material,
  MaterialTransparencyMode,
  MeshRenderer,
  ParticleSystem,
  PBParticleSystem,
  PBParticleSystem_BlendMode,
  PBParticleSystem_PlaybackState,
  PBParticleSystem_SimulationSpace,
  Transform,
  Tween
} from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { Assets } from '@shared'
import { FX, FX_DECALS, FX_TEXTURES, FxDecal, FxDecalName, FxEmitter, FxHue, FxName, FxSet, FxShape } from '@shared/spire/fx'
import { HUE } from './palette'
import { ASSET_ROOT } from './paths'
import type { V3 } from './lib'

/** FX colour names -> the game's palette (palette.ts) plus a few effect-only tones. */
export const FX_HUE: Record<FxHue, Color4> = {
  lightning: HUE.lightning,
  sweep: HUE.sweep,
  you: HUE.you,
  clap: HUE.clap,
  tall: HUE.tall,
  orb: HUE.orb,
  shard: HUE.shard,
  heal: HUE.heal,
  updraft: HUE.updraft,
  white: Color4.create(1, 1, 1, 1),
  storm: Color4.create(0.55, 0.75, 1, 1), // the Titan's pale storm blue
  smoke: Color4.create(0.5, 0.55, 0.65, 1), // grey-blue dust
  fire: Color4.create(1, 0.42, 0.1, 1), // the campfire's flames (hearth.ts)
  ember: Color4.create(1, 0.6, 0.22, 1)
}

export const texPath = (set: FxSet, name: keyof typeof FX_TEXTURES) => ASSET_ROOT + Assets.fx(set, name)
const mix = (a: number, b: number, t: number) => a + (b - a) * t

function shapeOf(s: FxShape | undefined): PBParticleSystem['shape'] {
  if (!s || 'point' in s) return ParticleSystem.Shape.Point()
  if ('sphere' in s) return ParticleSystem.Shape.Sphere({ radius: s.sphere })
  if ('cone' in s) return ParticleSystem.Shape.Cone({ angle: s.cone.angle, radius: s.cone.radius })
  return ParticleSystem.Shape.Box({ size: Vector3.create(s.box[0], s.box[1], s.box[2]) })
}

/** Start colour (pushed toward white by `hot`) -> the hue, fading to transparent. */
function colours(spec: FxEmitter, hue: Color4) {
  const hot = spec.hot ?? 0
  const a = spec.alpha ?? 1
  const start = Color4.create(mix(hue.r, 1, hot), mix(hue.g, 1, hot), mix(hue.b, 1, hot), a)
  return {
    initialColor: { start: Color4.create(1, 1, 1, 1), end: Color4.create(1, 1, 1, 1) },
    colorOverTime: { start, end: Color4.create(hue.r, hue.g, hue.b, 0) }
  }
}

function toComponent(spec: FxEmitter, set: FxSet, hue: Color4, playing: boolean): PBParticleSystem {
  const tex = FX_TEXTURES[spec.tex]
  const burst = spec.burst !== undefined
  const ps: PBParticleSystem = {
    active: true,
    loop: !burst,
    prewarm: false,
    rate: burst ? 0 : (spec.rate ?? 10),
    maxParticles: spec.max,
    lifetime: spec.life,
    gravity: spec.gravity ?? 0,
    initialSize: { start: spec.size[0], end: spec.size[1] },
    sizeOverTime: { start: (spec.grow ?? [1, 0])[0], end: (spec.grow ?? [1, 0])[1] },
    initialVelocitySpeed: { start: (spec.speed ?? [1, 1])[0], end: (spec.speed ?? [1, 1])[1] },
    ...colours(spec, hue),
    texture: { src: texPath(set, spec.tex) },
    blendMode: tex.blend === 'add' ? PBParticleSystem_BlendMode.PSB_ADD : PBParticleSystem_BlendMode.PSB_ALPHA,
    billboard: true,
    faceTravelDirection: spec.face ?? false,
    shape: shapeOf(spec.shape),
    simulationSpace: spec.world ? PBParticleSystem_SimulationSpace.PSS_WORLD : PBParticleSystem_SimulationSpace.PSS_LOCAL,
    playbackState: playing ? PBParticleSystem_PlaybackState.PS_PLAYING : PBParticleSystem_PlaybackState.PS_STOPPED
  }
  if ('sheet' in tex) ps.spriteSheet = { tilesX: tex.sheet.x, tilesY: tex.sheet.y, framesPerSecond: tex.sheet.fps }
  if (spec.spin) ps.rotationOverTime = Quaternion.fromEulerDegrees(0, 0, spec.spin)
  if (spec.force) ps.additionalForce = Vector3.create(spec.force[0], spec.force[1], spec.force[2])
  if (spec.drag) ps.limitVelocity = { speed: spec.drag.speed, dampen: spec.drag.dampen }
  if (burst) ps.bursts = { values: [{ time: 0, count: spec.burst!, cycles: 1, interval: 0.01, probability: 1 }] }
  return ps
}

type Meta = { spec: FxEmitter; set: FxSet }
const meta = new Map<Entity, Meta>()

export function emitter(
  name: FxName,
  set: FxSet,
  pos: V3,
  opts: { parent?: Entity; hue?: Color4; playing?: boolean } = {}
): Entity {
  const spec: FxEmitter = FX[name]
  const e = engine.addEntity()
  const t = { position: Vector3.create(pos.x, pos.y, pos.z), scale: Vector3.One(), rotation: Quaternion.Identity() }
  if (opts.parent !== undefined) Transform.create(e, { ...t, parent: opts.parent })
  else Transform.create(e, t)
  const playing = opts.playing ?? spec.burst === undefined
  ParticleSystem.create(e, toComponent(spec, set, opts.hue ?? FX_HUE[spec.hue], playing))
  meta.set(e, { spec, set })
  return e
}

// fire(): stop on this tick, play on the next.
let tick = 0
const refire = new Map<Entity, number>()
engine.addSystem(() => {
  tick++
  for (const [e, at] of refire) {
    if (at >= tick) continue
    ParticleSystem.getMutable(e).playbackState = PBParticleSystem_PlaybackState.PS_PLAYING
    refire.delete(e)
  }
})

/** Re-fires a burst emitter (optionally moving it first). */
export function fire(e: Entity, at?: V3) {
  if (at) Transform.getMutable(e).position = Vector3.create(at.x, at.y, at.z)
  ParticleSystem.getMutable(e).playbackState = PBParticleSystem_PlaybackState.PS_STOPPED
  refire.set(e, tick)
}

export function setPlaying(e: Entity, on: boolean) {
  refire.delete(e)
  ParticleSystem.getMutable(e).playbackState = on
    ? PBParticleSystem_PlaybackState.PS_PLAYING
    : PBParticleSystem_PlaybackState.PS_STOPPED
}

export function setHue(e: Entity, hue: Color4) {
  const m = meta.get(e)
  if (!m) return
  const c = colours(m.spec, hue)
  const ps = ParticleSystem.getMutable(e)
  ps.initialColor = c.initialColor
  ps.colorOverTime = c.colorOverTime
}

/** A looping emitter's spawn rate (particles per second). */
export function setRate(e: Entity, rate: number) {
  ParticleSystem.getMutable(e).rate = rate
}

/** The constant force (world space, m/s²) on every particle of an emitter. */
export function setForce(e: Entity, f: V3) {
  ParticleSystem.getMutable(e).additionalForce = Vector3.create(f.x, f.y, f.z)
}

/** Resize a box-shaped emitter (local space: it turns with the entity). */
export function setBox(e: Entity, size: V3) {
  ParticleSystem.getMutable(e).shape = ParticleSystem.Shape.Box({ size: Vector3.create(size.x, size.y, size.z) })
}

// ---- Floor decals ------------------------------------------------------------------------------------------------

type Decal = {
  spin: Entity
  disc: Entity
  spec: FxDecal
  set: FxSet
  hue: Color4
  t: number
  on: boolean
  seconds: number
  from: number
  to: number
  painted: number // the alpha step last written (materials are only rewritten when it changes)
}
const decals: Decal[] = []

function paintDecal(d: Decal, alpha: number) {
  const src = texPath(d.set, d.spec.tex)
  const h = d.hue
  Material.setPbrMaterial(d.disc, {
    texture: Material.Texture.Common({ src }),
    emissiveTexture: Material.Texture.Common({ src }),
    albedoColor: Color4.create(h.r, h.g, h.b, alpha),
    emissiveColor: Color3.create(h.r * alpha, h.g * alpha, h.b * alpha),
    emissiveIntensity: d.spec.glow ?? 2,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND,
    castShadows: false,
    metallic: 0,
    roughness: 1
  })
}

/** A floor decal at `pos` (its y is the floor height; it sits 3 cm above to avoid z-fighting). Hidden until played. */
export function decal(name: FxDecalName, set: FxSet, pos: V3, hue?: Color4): Entity {
  const spec: FxDecal = FX_DECALS[name]
  const spin = engine.addEntity()
  Transform.create(spin, { position: Vector3.create(pos.x, pos.y + 0.03, pos.z), scale: Vector3.One(), rotation: Quaternion.Identity() })
  const disc = engine.addEntity()
  Transform.create(disc, { parent: spin, position: Vector3.Zero(), scale: Vector3.Zero(), rotation: Quaternion.fromEulerDegrees(90, 0, 0) })
  MeshRenderer.setPlane(disc)
  const d: Decal = { spin, disc, spec, set, hue: hue ?? FX_HUE[spec.hue], t: 0, on: false, seconds: spec.seconds, from: spec.from, to: spec.to, painted: 0 }
  paintDecal(d, 0)
  if (spec.spin) Tween.setRotateContinuous(spin, Quaternion.fromEulerDegrees(0, 1, 0), spec.spin)
  decals.push(d)
  return spin
}

/** Plays a decal once. `seconds` and `size` (a fixed diameter) override the recipe, e.g. to match a telegraph. */
export function playDecal(e: Entity, at?: V3, opts: { hue?: Color4; seconds?: number; size?: number } = {}) {
  const d = decals.find((x) => x.spin === e)
  if (!d) return
  if (at) Transform.getMutable(e).position = Vector3.create(at.x, at.y + 0.03, at.z)
  if (opts.hue) {
    d.hue = opts.hue
    d.painted = -1
  }
  d.seconds = opts.seconds ?? d.spec.seconds
  d.from = opts.size ?? d.spec.from
  d.to = opts.size ?? d.spec.to
  d.t = 0
  d.on = true
}

export function stopDecal(e: Entity) {
  const d = decals.find((x) => x.spin === e)
  if (!d) return
  d.on = false
  Transform.getMutable(d.disc).scale = Vector3.Zero()
}

engine.addSystem((dt) => {
  for (const d of decals) {
    if (!d.on) continue
    d.t += dt / d.seconds
    const t = Math.min(1, d.t)
    const ease = 1 - (1 - t) * (1 - t)
    const size = mix(d.from, d.to, ease)
    const fadeIn = Math.min(1, (t * d.seconds) / 0.25) // telegraphs reach full strength in 0.25 s
    const a = d.t >= 1 ? 0 : d.spec.fade === 'in' ? d.spec.alpha * fadeIn : d.spec.alpha * (1 - t) * (1 - t)
    Transform.getMutable(d.disc).scale = d.t >= 1 ? Vector3.Zero() : Vector3.create(size, size, 1)
    const step = Math.round(a * 20)
    if (step !== d.painted) {
      d.painted = step
      paintDecal(d, step / 20)
    }
    if (d.t >= 1) d.on = false
  }
})
