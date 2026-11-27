// The Sentinel, shown as the Tempest Titan: a storm giant of slate plates with a glowing chest core, hovering over the
// open centre of the arena. It turns (yaw only) to face you, plays a clip for everything it does, recolours its glow
// and breaks apart when beaten.
//
// Model: assets/models/tempest_titan.glb (one GltfContainer). Its origin is the chest core; how it's scaled, which clips
// and glow nodes it has and the colour plan are in shared/src/spire/look.ts; the model <-> game contract is
// docs/concepts/boss/tempest-titan/CONTRACT.md. All body motion is in the clips: the game only moves, turns and scales
// the root entity, and recolours the glow nodes with GltfNodeModifiers.
//
// Movement: it never leaves CENTER horizontally. Its core hovers at TIER_Y[tier] + titanHover(size) and only moves up
// and down: riseToTier() when a new phase starts, setOverload() sinks it to TIER_Y[tier] + titanSunk(...) and back.
// It grows as it climbs: each tier has its own size (look.ts titanScale), and it glides to the new size while it
// rises. While `hold` is true (an attack charging) the glide pauses.
//
// Clips (a small state machine, timed on fight time):
//   idle (idle_enraged in phase 4)
//   a cast: windup_<k> (0.6 s) -> charge_<k> (loops until the cast bar fills) -> fire_<k> -> idle
//           (storm.ts: sentinelCast at the start, sentinelFire when the bar fills; a two-kind move uses the first kind)
//   a big hit while idle: hit -> idle
//   Overload: overload_in -> overload (loops) -> overload_out -> idle
//   beaten: death, then it shrinks away
// A clip the GLB doesn't have yet (shared/src/spire/titanglb.ts lists what it has) plays idle instead; the timing runs
// as if it were there.
//
// Glow (GltfNodeModifiers on the glow nodes, emissive PBR): core + eyes take the attack colour while casting (palette.ts
// castHue) and are white-hot in phase 4; the seams take the phase colour, white on a hit flash; seams and eyes dim
// during the Overload. In phase 1 at rest there are no modifiers at all: the model shows its own baked cyan, which is
// also what a client without GltfNodeModifiers shows all the time.
//
// Hit volume: the weak spot is the core itself (eyePos). The body sphere (T.EYE_RADIUS) sits TITAN.bodyBack
// behind it, so rules.eyeHit's weak-spot zone (T.EYE_CORE_RADIUS) lands right on the core. All three are measured at
// TITAN.scale and grow with the model: eye.scale is the current size over TITAN.scale (times the hit pop).
import { Animator, EasingFunction, engine, Entity, GltfContainer, GltfNodeModifiers, Transform, Tween } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion } from '@dcl/sdk/math'
import type { EntityId } from '@shared'
import { Assets } from '@shared'
import { CENTER, TIER_Y } from '@shared/spire/layout'
import { eyeHit } from '@shared/spire/rules'
import { Glow, GlowSlot, TITAN, TITAN_CLIPS, TITAN_GLOW, TITAN_GLOWS, TITAN_PHASE_SEAMS, TitanClip, TitanKind, titanHover, titanScale, titanSunk } from '@shared/spire/look'
import { TITAN_GLB } from '@shared/spire/titanglb'
import type { StormAttack } from '@shared/spire/tuning'
import { T } from '@shared/spire/tuning'
import { dclPlatform } from './adapter'
import { lerp, place, v3, V3, wrapDeg, yawTo } from './lib'
import { ASSET_ROOT } from './paths'
import { auraHue, chargeFire, chargeFx, chargeOff, followCore } from './vfx'

const LAST_STAGE = T.STORM_PHASES.length - 1
const POP_SECONDS = 0.3
const POP_SCALE = 1.04 // a small scale pop on a big hit (the hit clip does the real recoil); no swell while casting
const FLASH_SMALL = T.BOSS_FLASH_SECONDS * 2.5
const FLASH_BIG = 0.3

export const eye = {
  pos: v3(0, 0, 0) as V3, // the chest core (the model's origin)
  stage: 0,
  tier: 0,
  dead: false,
  scale: 1, // the hit volume's scale factor: the current size over TITAN.scale, times the hit pop
  hold: false,
  overload: false,
  flash: 0 // seconds of white flash left
}

let root: Entity
let facing: V3 = v3(0, 0, -1)
let yawDeg = 180
let popT = 0
let sCur = titanScale(0) // the model's size now (gliding to titanScale(tier) while it rises)
let sFrom = sCur
let sTo = sCur
let yCur = TIER_Y[0] + titanHover(sCur)
let yFrom = yCur
let yTo = yCur
let yT = 1
let castColor: Color4 | null = null
let glowKey = ''
const targetY = () => {
  const y = TIER_Y[eye.tier], s = titanScale(eye.tier)
  return y + (eye.overload ? titanSunk(s, y) : titanHover(s))
}
const smooth = (k: number) => k * k * (3 - 2 * k)
// The Platform adapter does the clip crossfades (Animator has none); it takes the entity as an opaque id.
const rootId = () => root as unknown as EntityId

export function setupSentinel() {
  root = engine.addEntity()
  place(root, v3(CENTER.x, yCur, CENTER.z), v3(sCur, sCur, sCur))
  GltfContainer.create(root, { src: ASSET_ROOT + Assets.model(TITAN.model), visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
  // No playing states: the client doesn't auto-play a clip; resetSentinel starts idle.
  Animator.create(root, { states: [] })
  resetSentinel()
}

export function resetSentinel() {
  Tween.deleteFrom(root)
  Object.assign(eye, { stage: 0, tier: 0, dead: false, scale: 1, hold: false, overload: false, flash: 0 })
  popT = 0
  sCur = sFrom = sTo = titanScale(0)
  yCur = yFrom = yTo = TIER_Y[0] + titanHover(sCur)
  yT = 1
  castColor = null
  eye.pos = v3(CENTER.x, yCur, CENTER.z)
  // Face south (the base camp and the gate) until it first sees you, so sentinelHit() is right from the start.
  yawDeg = 180
  facing = v3(0, 0, -1)
  const t = Transform.getMutable(root)
  t.position = v3(eye.pos.x, eye.pos.y, eye.pos.z)
  t.rotation = Quaternion.fromEulerDegrees(0, yawDeg, 0)
  t.scale = v3(sCur, sCur, sCur)
  eye.scale = sCur / TITAN.scale
  followCore(eye.pos, eye.scale)
  anim.clip = ''
  play('idle', 'idle')
  glowKey = ''
  syncGlow()
}

/** A new phase: its seam colour, and idle_enraged in the last one. */
export function setSentinelStage(i: number) {
  eye.stage = i
  auraHue(i)
  if (anim.mode === 'idle') play('idle', idleClip())
  syncGlow()
}

/** Glide straight up (over CENTER) to the fight height of tier `t`, growing to its size, over EYE_RISE_SECONDS. */
export function riseToTier(t: number) {
  eye.tier = t
  retarget()
}

/**
 * A cast begins (storm.ts beginCast): `kind` is the move's first attack, `color` its colour (palette.ts castHue).
 * Core and eyes glow that colour and it plays windup_<kind>, then charge_<kind>.
 */
export function sentinelCast(kind: StormAttack, color: Color4) {
  castColor = color
  syncGlow()
  if (eye.dead || isOverloadMode()) return
  chargeFx(color)
  anim.kind = kind
  play('windup', `windup_${kind}`)
}

/** The cast bar is full: the attack fires (fire_<kind>), and the glow goes back to rest. */
export function sentinelFire() {
  castColor = null
  syncGlow()
  chargeFire()
  if (anim.mode === 'windup' || anim.mode === 'charge') play('fire', `fire_${anim.kind}`)
}

/** The cast was dropped (a reset, an Overload): back to rest, no fire. */
export function sentinelCastOff() {
  castColor = null
  syncGlow()
  chargeOff()
  if (anim.mode === 'windup' || anim.mode === 'charge') play('idle', idleClip())
}

/** Set by every attack while it charges: the boss stops any height glide until released. */
export function holdStill(on: boolean) {
  eye.hold = on
}

/** Overload: dim, slump and sink (over CENTER) to TIER_Y + titanSunk; recover and rise back when off. */
export function setOverload(on: boolean) {
  if (eye.overload === on) return
  eye.overload = on
  retarget()
  syncGlow()
  if (eye.dead) return
  if (on) play('overload_in', 'overload_in')
  else if (isOverloadMode()) play('overload_out', 'overload_out')
}

function retarget() {
  yFrom = yCur
  yTo = targetY()
  sFrom = sCur
  sTo = titanScale(eye.tier)
  yT = 0
}

/** White seams (and a small pop); a big hit while it idles also plays the hit recoil. */
export function sentinelHitFx(big: boolean) {
  eye.flash = big ? FLASH_BIG : FLASH_SMALL
  if (big) popT = POP_SECONDS
  syncGlow()
  if (big && anim.mode === 'idle') play('hit', 'hit')
}

/** Beaten: everything flashes white, it plays its death clip, then shrinks away. */
export function shatterSentinel() {
  eye.dead = true
  eye.hold = false
  eye.flash = 0
  eye.overload = false
  castColor = null
  syncGlow()
  play('death', 'death')
}

export const eyePos = (): V3 => v3(eye.pos.x, eye.pos.y, eye.pos.z)

/**
 * Whether the Titan is drawn. The intro video is its entrance, so before the intro has played it stays hidden in the
 * lobby; on a client that can't play the video it's shown from the start (fight.ts decides each frame).
 */
let shown = true
export function setSentinelShown(on: boolean) {
  shown = on
}

/** The core is the weak spot only while the boss charges an attack or is overloaded. */
export const coreActive = () => !eye.dead && (eye.hold || eye.overload)

/**
 * Did a projectile step `from` -> `to` hit the boss? 'core' = through the chest core while it is exposed (always
 * crits), 'body' = the body sphere around the chest. See rules.eyeHit.
 */
export function sentinelHit(from: V3, to: V3): 'none' | 'body' | 'core' {
  if (eye.dead) return 'none'
  const k = TITAN.bodyBack * eye.scale
  const c = v3(eye.pos.x - facing.x * k, eye.pos.y, eye.pos.z - facing.z * k)
  return eyeHit(from, to, c, facing, T.EYE_RADIUS * eye.scale, T.EYE_CORE_RADIUS * eye.scale, coreActive())
}

// ---------------- Clips ----------------

type Mode = 'idle' | 'windup' | 'charge' | 'fire' | 'hit' | 'overload_in' | 'overload' | 'overload_out' | 'death'
const anim = { mode: 'idle' as Mode, kind: 'bolts' as TitanKind, t: 0, len: Infinity, clip: '' }

const hasClip = (c: string) => TITAN_GLB.clips[c] !== undefined
/** A one-shot's length: the GLB's own, or the contract's while the GLB lacks the clip. Loops never end by themselves. */
const clipSeconds = (c: TitanClip) => (TITAN_CLIPS[c].loop ? Infinity : (TITAN_GLB.clips[c] ?? TITAN_CLIPS[c].seconds))
const idleClip = (): TitanClip => (eye.stage >= LAST_STAGE && hasClip('idle_enraged') ? 'idle_enraged' : 'idle')
const isOverloadMode = () => anim.mode === 'overload_in' || anim.mode === 'overload' || anim.mode === 'overload_out'

function play(mode: Mode, clip: TitanClip) {
  anim.mode = mode
  anim.t = 0
  anim.len = clipSeconds(clip)
  const c = hasClip(clip) ? clip : idleClip()
  if (!hasClip(c)) return
  // Don't restart a loop that is already playing (a missing clip falling back to the idle that is on).
  if (c === anim.clip && TITAN_CLIPS[c].loop) return
  anim.clip = c
  dclPlatform.playAnimation(rootId(), c, { loop: TITAN_CLIPS[c].loop, fadeSeconds: TITAN.fadeSeconds })
}

function updateClips(dt: number) {
  anim.t += dt
  if (anim.mode === 'death') {
    const shrinkAt = anim.len - TITAN.deathShrinkSeconds
    if (anim.t - dt < shrinkAt && anim.t >= shrinkAt) {
      const s = sCur
      Tween.setScale(root, v3(s, s, s), v3(0.001, 0.001, 0.001), TITAN.deathShrinkSeconds * 1000, EasingFunction.EF_EASEINQUAD)
    }
    return
  }
  if (anim.t < anim.len) return
  if (anim.mode === 'windup') play('charge', `charge_${anim.kind}`)
  else if (anim.mode === 'overload_in') play('overload', 'overload')
  else play('idle', idleClip()) // fire, hit, overload_out
}

// ---------------- Glow ----------------

const castGlow = (slot: GlowSlot): Glow | null =>
  castColor ? { color: [castColor.r, castColor.g, castColor.b], intensity: slot === 'core' ? TITAN_GLOWS.castCore : TITAN_GLOWS.castEyes } : null

/** What each glow slot shows now; null = the model's own baked material. */
function glowFor(slot: GlowSlot): Glow | null {
  if (eye.dead) return TITAN_GLOWS.death
  if (slot === 'seams') {
    if (eye.flash > 0) return TITAN_GLOWS.hit
    if (eye.overload) return TITAN_GLOWS.dim
    return TITAN_PHASE_SEAMS[Math.min(eye.stage, TITAN_PHASE_SEAMS.length - 1)]
  }
  const cast = castGlow(slot)
  if (cast) return cast
  if (slot === 'eyes' && eye.overload) return TITAN_GLOWS.dim
  return eye.stage >= LAST_STAGE ? TITAN_GLOWS.enraged : null
}

/** Write GltfNodeModifiers for the glow nodes the GLB has, only when the look changes; none at all = the baked look. */
function syncGlow() {
  if (!root) return
  const want = { core: glowFor('core'), eyes: glowFor('eyes'), seams: glowFor('seams') }
  const key = JSON.stringify(want)
  if (key === glowKey) return
  glowKey = key
  const modifiers = TITAN_GLOW.filter((g) => want[g.slot] && TITAN_GLB.paths.includes(g.path)).map((g) => {
    const { color, intensity } = want[g.slot]!
    const [r, gr, b] = color
    return {
      path: g.path,
      material: {
        material: {
          $case: 'pbr' as const,
          pbr: { albedoColor: Color4.create(r, gr, b, 1), emissiveColor: Color3.create(r, gr, b), emissiveIntensity: intensity, metallic: 0, roughness: 0.4 }
        }
      }
    }
  })
  if (modifiers.length) GltfNodeModifiers.createOrReplace(root, { modifiers })
  else GltfNodeModifiers.deleteFrom(root)
}

// ---------------- Per frame ----------------

/** Per frame (fight dt). `target` is the player's chest, or null to keep the last facing. */
export function updateSentinel(dt: number, target: V3 | null) {
  if (!root) return
  updateClips(dt)
  if (eye.dead) return

  // Up and down only: the core never leaves CENTER.
  if (!eye.hold && yT < 1) {
    yT = Math.min(1, yT + dt / T.EYE_RISE_SECONDS)
    yCur = lerp(yFrom, yTo, smooth(yT))
    sCur = lerp(sFrom, sTo, smooth(yT))
  }
  eye.pos = v3(CENTER.x, yCur, CENTER.z)

  // Turn toward the player about the vertical axis through the core (a giant doesn't pitch over), at a giant's pace.
  if (target && (target.x !== eye.pos.x || target.z !== eye.pos.z)) {
    const d = wrapDeg(yawTo(eye.pos, target) - yawDeg)
    const step = TITAN.turnDegPerSec * dt
    yawDeg = wrapDeg(yawDeg + Math.max(-step, Math.min(step, d)))
  }
  const a = (yawDeg * Math.PI) / 180
  facing = v3(Math.sin(a), 0, Math.cos(a))

  // A small pop on a big hit (the hit volume pops with it).
  if (popT > 0) popT = Math.max(0, popT - dt)
  const pop = 1 + (POP_SCALE - 1) * (popT / POP_SECONDS)
  eye.scale = (sCur / TITAN.scale) * pop
  // Hidden (before the intro reveals it): no model and its aura parked out of sight.
  followCore(shown ? eye.pos : v3(CENTER.x, -40, CENTER.z), sCur / TITAN.scale)
  const s = shown ? sCur * pop : 0
  const t = Transform.getMutable(root)
  t.position = v3(eye.pos.x, eye.pos.y, eye.pos.z)
  t.rotation = Quaternion.fromEulerDegrees(0, yawDeg, 0)
  t.scale = v3(s, s, s)

  if (eye.flash > 0) {
    eye.flash = Math.max(0, eye.flash - dt)
    if (eye.flash === 0) syncGlow()
  }
}
