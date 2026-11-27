// The Hearth Ring at base camp (layout.ts CAMPFIRE, numbers in tuning.ts HEARTH; docs/concepts/camp-hub, concept A).
// The models are decoration (lookdecor.ts, role 'camp'); this file adds what they can't do on their own. It puts all
// of it on the models as placed (campfire.ts placedHearth), so moving the fire or a seat in the Creator Hub moves
// its flames, light and sit spots too:
//
// - Sitting. Every sit spot has an invisible pointer-only box (decoration never collides, so nothing here blocks
//   walking). A click moves the avatar to stand just in front of the spot, facing the fire, and once it has arrived
//   plays a looping sitting emote, so it stays seated until the player moves (which ends the emote: the stand-up).
//   The order matters: a scene-driven move cancels a full-body emote on desktop, so the emote comes after the move.
//   "Taken" comes from the other avatars' positions this client sees (no sync); emotes are broadcast, so everyone
//   sees everyone sitting.
// - The fire. The fire ring (decoration) has stones and charred logs but no flames. Here: the flame model
//   (campfire_flame, emissive tongues with a looping `burn` clip), embers and smoke (fx.ts hearth*), and one warm
//   point light with a throttled flicker and no shadow. The emissive flame carries it where lights are off (Low,
//   mobile). Particle flames were tried first: they render, but in afternoon light they read as smoke puffs.
//   2+ avatars round the fire flare it. All of it exists only in the lobby (emitter and light budgets in the fight).
import {
  Animator,
  AvatarAnchorPointType,
  AvatarAttach,
  ColliderLayer,
  engine,
  Entity,
  GltfContainer,
  InputAction,
  LightSource,
  MeshCollider,
  ParticleSystem,
  PlayerIdentityData,
  PointerEvents,
  pointerEventsSystem,
  Transform
} from '@dcl/sdk/ecs'
import { Color3, Quaternion } from '@dcl/sdk/math'
import { movePlayerTo, triggerEmote } from '~system/RestrictedActions'
import { Assets } from '@shared'
import * as Layout from '@shared/spire/layout'
import { CAMPFIRE, Seat } from '@shared/spire/layout'
import { placedHearth } from '@shared/spire/campfire'
import { FX, FX_GAME_SET } from '@shared/spire/fx'
import { HEARTH_HOVER } from '@shared/spire/onboarding'
import { HEARTH } from '@shared/spire/tuning'
import { emitter, fire as fireBurst, setRate } from './particles'
import { place, playerChest, v3, V3 } from './lib'
import { ASSET_ROOT } from './paths'
import { run } from './state'
import { placedDecor } from './looks'
import { setSeatSolids } from './campsolids'

/** The fire as placed (setupHearth reads it from the decoration; CAMPFIRE's until then). */
let F = CAMPFIRE.fire

/** Where the avatar root stands to sit on `s`: HEARTH.hipBack m from the spot toward the fire. */
export function standPoint(s: Seat): V3 {
  const dx = F.x - s.x, dz = F.z - s.z, d = Math.hypot(dx, dz) || 1
  return v3(s.x + (dx / d) * HEARTH.hipBack, 0.1, s.z + (dz / d) * HEARTH.hipBack)
}

type Spot = { seat: Seat; e: Entity; stand: V3; taken: boolean }
const spots: Spot[] = []

// ---------------- Sitting ----------------

function setHover(e: Entity, text: string) {
  const pe = PointerEvents.getMutableOrNull(e)
  if (!pe) return
  for (const entry of pe.pointerEvents) if (entry.eventInfo) entry.eventInfo.hoverText = text
}

let pending: { spot: Spot; t: number } | null = null
let probe: { e: Entity; t: number; spot: Spot } | null = null
let probed = false

function sit(spot: Spot) {
  if (run.flow !== 'lobby' || spot.taken) return
  const at = v3(F.x, 0.9, F.z)
  setSeatSolids(false) // the log's or stump's collider would push you off the seat (campsolids.ts)
  seated = spot
  void movePlayerTo({ newRelativePosition: spot.stand, avatarTarget: at, cameraTarget: v3(F.x, 0.6, F.z) })
  pending = { spot, t: 0 }
}

let seated: Spot | null = null
/** Once you've stood up and walked off (STAND_OFF m from where you sat), the seats are solid again. */
const STAND_OFF = 1.2
function updateSeated() {
  if (!seated || pending) return
  const p = playerChest(), s = seated.stand
  if (Math.hypot(p.x - s.x, p.z - s.z) < STAND_OFF) return
  seated = null
  setSeatSolids(true)
}

/** After the move lands (or HEARTH.arriveMax s), play the sitting emote. */
function updateSit(dt: number) {
  if (pending) {
    pending.t += dt
    const p = playerChest(), s = pending.spot.stand
    if (Math.hypot(p.x - s.x, p.z - s.z) < HEARTH.arriveR || pending.t > HEARTH.arriveMax) {
      const emote = HEARTH.emotes[pending.spot.seat.kind === 'log' ? 0 : 1]
      void triggerEmote({ predefinedEmote: emote })
      console.log(`[hearth] sit ${pending.spot.seat.kind} ${spots.indexOf(pending.spot)}: ${emote} after ${pending.t.toFixed(2)} s, at (${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)})`)
      if (!probed) startProbe(pending.spot)
      pending = null
    }
  }
  if (probe) {
    probe.t += dt
    if (probe.t > 1.5) logProbe()
  }
}

// The seat fit (HEARTH.hipBack, CAMPFIRE.seatH) comes from where the hips really are while seated: once per session
// an empty entity rides AAPT_HIP for 1.5 s and its offset from the player is logged. The Explorer writes an attached
// entity's position back relative to the local player, in world axes (player-avatar skill).
function startProbe(spot: Spot) {
  probed = true
  const e = engine.addEntity()
  Transform.create(e, { position: v3(0, 0, 0), scale: v3(1, 1, 1), rotation: Quaternion.Identity() })
  AvatarAttach.create(e, { anchorPointId: AvatarAnchorPointType.AAPT_HIP })
  probe = { e, t: 0, spot }
}

function logProbe() {
  if (!probe) return
  const o = Transform.get(probe.e).position, p = playerChest(), s = probe.spot.seat
  const hip = v3(p.x + o.x, p.y + o.y, p.z + o.z)
  const back = Math.hypot(hip.x - probe.spot.stand.x, hip.z - probe.spot.stand.z)
  console.log(
    `[hearth] hip probe: player (${p.x.toFixed(3)}, ${p.y.toFixed(3)}, ${p.z.toFixed(3)}) offset (${o.x.toFixed(3)}, ${o.y.toFixed(3)}, ${o.z.toFixed(3)})` +
      ` -> hip (${hip.x.toFixed(3)}, ${hip.y.toFixed(3)}, ${hip.z.toFixed(3)}); seat (${s.x.toFixed(3)}, ${s.y}, ${s.z.toFixed(3)}),` +
      ` hip ${back.toFixed(3)} m behind the root, ${Math.hypot(hip.x - s.x, hip.z - s.z).toFixed(3)} m from the spot`
  )
  engine.removeEntity(probe.e)
  probe = null
}

/** Another avatar (not you) within HEARTH.takenR of a spot's standing point marks it taken. */
let takenT = 0
function updateTaken(dt: number) {
  takenT += dt
  if (takenT < HEARTH.takenEvery) return
  takenT = 0
  const others: V3[] = []
  for (const [e] of engine.getEntitiesWith(PlayerIdentityData, Transform)) {
    if (e === engine.PlayerEntity) continue
    others.push(Transform.get(e).position)
  }
  for (const s of spots) {
    const taken = others.some((o) => Math.hypot(o.x - s.stand.x, o.z - s.stand.z) < HEARTH.takenR)
    if (taken === s.taken) continue
    s.taken = taken
    setHover(s.e, taken ? HEARTH_HOVER.taken : HEARTH_HOVER.sit)
  }
  companyCount = 1 + others.filter((o) => Math.hypot(o.x - F.x, o.z - F.z) < CAMPFIRE.company).length
}

// ---------------- The fire ----------------

type FireRt = { flames: Entity; embers: Entity; smoke: Entity; light: Entity; flare: Entity | null }
let fireRt: FireRt | null = null
let companyCount = 1
let flaring = false
let flickerT = 0
let flickerPhase = 0

function lightUp(): FireRt {
  const flames = engine.addEntity()
  place(flames, v3(F.x, 0, F.z), v3(1, 1, 1))
  GltfContainer.create(flames, { src: ASSET_ROOT + Assets.model(HEARTH.flameModel), visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
  Animator.create(flames, { states: [{ clip: 'burn', playing: true, loop: true, speed: 1, shouldReset: false }] })
  const embers = emitter('hearthEmbers', FX_GAME_SET, v3(F.x, 0.5, F.z))
  const smoke = emitter('hearthSmoke', FX_GAME_SET, v3(F.x, 1.2, F.z))
  const light = engine.addEntity()
  place(light, v3(F.x, HEARTH.light.y, F.z), v3(1, 1, 1))
  const [r, g, b] = HEARTH.light.color
  LightSource.create(light, {
    type: { $case: 'point', point: {} },
    color: Color3.create(r, g, b),
    intensity: HEARTH.light.intensity,
    range: HEARTH.light.range,
    shadow: false
  })
  flaring = false
  return { flames, embers, smoke, light, flare: null }
}

function putOut(f: FireRt) {
  for (const e of [f.flames, f.embers, f.smoke, f.light, f.flare]) if (e !== null) engine.removeEntity(e)
}

function updateFire(dt: number) {
  const lobby = run.flow === 'lobby'
  if (lobby && !fireRt) fireRt = lightUp()
  if (!lobby && fireRt) {
    putOut(fireRt)
    fireRt = null
  }
  if (!fireRt) return
  const f = fireRt
  // The company flare: more flames and embers and a brighter light while 2+ avatars are round the fire, and a
  // spray of sparks as it starts. Every client counts the avatars it sees, so they all agree without a sync.
  const want = companyCount >= 2
  if (want !== flaring) {
    flaring = want
    const k = want ? HEARTH.flare : { flames: 1, embers: 1 }
    Transform.getMutable(f.flames).scale = v3(k.flames, k.flames, k.flames)
    setRate(f.embers, FX.hearthEmbers.rate * k.embers)
    ParticleSystem.getMutable(f.embers).maxParticles = Math.ceil(FX.hearthEmbers.max * k.embers)
    if (want) {
      if (f.flare === null) f.flare = emitter('hearthFlare', FX_GAME_SET, v3(F.x, 0.6, F.z))
      fireBurst(f.flare)
    }
  }
  // The flicker: two slow sines and a little noise, written at most HEARTH.flickerHz times a second.
  flickerT += dt
  flickerPhase += dt
  if (flickerT < 1 / HEARTH.flickerHz) return
  flickerT = 0
  const n = 0.55 * Math.sin(flickerPhase * 7.1) + 0.3 * Math.sin(flickerPhase * 13.3 + 1.7) + 0.15 * (Math.random() * 2 - 1)
  const base = HEARTH.light.intensity * (flaring ? HEARTH.flare.light : 1)
  LightSource.getMutable(f.light).intensity = base * (1 + HEARTH.flicker * n)
}

// ---------------- Setup ----------------

export function setupHearth() {
  const ring = placedHearth(Layout, placedDecor()) // after setupLevel built the look
  F = ring.fire
  for (const seat of ring.seats) {
    const e = engine.addEntity()
    // A box round the spot, from the ground to a little above the seat, turned to face the fire.
    const yawDeg = (Math.atan2(F.x - seat.x, F.z - seat.z) * 180) / Math.PI
    place(e, v3(seat.x, (seat.y + 0.3) / 2, seat.z), v3(0.8, seat.y + 0.3, 0.7), undefined, Quaternion.fromEulerDegrees(0, yawDeg, 0))
    MeshCollider.setBox(e, ColliderLayer.CL_POINTER)
    const spot: Spot = { seat, e, stand: standPoint(seat), taken: false }
    pointerEventsSystem.onPointerDown(
      { entity: e, opts: { button: InputAction.IA_POINTER, hoverText: HEARTH_HOVER.sit, maxDistance: HEARTH.reach, showFeedback: true } },
      () => sit(spot)
    )
    spots.push(spot)
  }
  engine.addSystem((dt) => {
    updateSit(dt)
    updateSeated()
    updateTaken(dt)
    updateFire(dt)
  })
}
