// Fight flow: ready → fight → (dead | won) → restart. Beam sweep, burn meter, braziers,
// stagger + bridges, the 5:00 clock and the tide. Every number comes from tuning.ts.
import {
  AvatarLocomotionSettings,
  EasingFunction,
  engine,
  InputModifier,
  Physics,
  Transform,
  Tween,
  VisibilityComponent
} from '@dcl/sdk/ecs'
import { Quaternion } from '@dcl/sdk/math'
import { movePlayerTo } from '~system/RestrictedActions'
import { Arena, Brazier, buildArena } from './arena'
import { angleDiff, COLORS, isMe, paint, playerPos, rgb, v3, zone } from './lib'
import { BRIDGE, CENTER, LANTERN_Y, RINGS, SPAWN, T } from './tuning'

export type Phase = 'ready' | 'fight' | 'dead' | 'won'

export const state = {
  phase: 'ready' as Phase,
  timeLeft: T.FIGHT_SECONDS,
  burn: 0, // 0..1
  inBeam: false,
  sheltered: false,
  ringsDone: 0,
  staggerLeft: 0,
  beamYaw: 0,
  beamDir: 1,
  nextReverse: 6,
  waterLevel: T.SEA_LEVEL,
  deathReason: '',
  deathTimer: 0,
  wonWithSeconds: 0,
  lighting: null as Brazier | null, // brazier currently being lit
  toast: '',
  toastTimer: 0,
  impulseScale: T.IMPULSE_SCALE, // live knob from the debug panel
  showDebug: true
}

let arena: Arena
let pushing = false
let seaCooldown = 0
let wobble = 0

export function setupFight() {
  arena = buildArena()

  // Locomotion tuning for anyone inside the scene volume (glide speeds make the ring gaps work).
  AvatarLocomotionSettings.createOrReplace(engine.PlayerEntity, T.LOCOMOTION)
  zone(v3(32, 39, 32), v3(64, 86, 64), {
    enter: (who) => isMe(who) && AvatarLocomotionSettings.createOrReplace(engine.PlayerEntity, T.LOCOMOTION),
    exit: (who) => isMe(who) && AvatarLocomotionSettings.deleteFrom(engine.PlayerEntity)
  })

  // Stepping off the dock onto the rocks starts the fight.
  zone(v3(32, 39, 37), v3(64, 86, 54), { enter: (who) => isMe(who) && startFight() })

  arena.onVent((ring) => {
    if (!arena.bridges[ring].raised) return
    Physics.applyImpulseToPlayer(v3(0, 1, 0), T.LEDGE_VENT_IMPULSE * state.impulseScale)
    toast('Updraft! Double-jump and glide inward')
  })

  engine.addSystem(tick)
}

// ── Flow ─────────────────────────────────────────────────────────

export function startFight() {
  if (state.phase !== 'ready') return
  state.phase = 'fight'
  state.timeLeft = T.FIGHT_SECONDS
  state.nextReverse = rand(T.BEAM_REVERSE_EVERY_SEC)
  toast('The Warden wakes. Light the braziers!')
}

function die(reason: string) {
  if (state.phase !== 'fight') return
  state.phase = 'dead'
  state.deathReason = reason
  state.deathTimer = T.DEATH_SCREEN_SECONDS
  stopPush()
  InputModifier.createOrReplace(engine.PlayerEntity, { mode: InputModifier.Mode.Standard({ disableAll: true }) })
}

function win() {
  state.phase = 'won'
  state.wonWithSeconds = state.timeLeft
  stopPush()
  paint(arena.lanternCore, COLORS.warden) // the lantern goes dark
}

/** Back to the dock with everything reset. Used after death, on the win screen and in debug. */
export function restart() {
  state.phase = 'ready'
  state.timeLeft = T.FIGHT_SECONDS
  state.burn = 0
  state.inBeam = state.sheltered = false
  state.ringsDone = 0
  state.staggerLeft = 0
  state.waterLevel = T.SEA_LEVEL
  state.lighting = null
  state.deathReason = ''
  wobble = 0
  stopPush()
  for (const b of arena.braziers) setBrazier(b, false)
  for (const br of arena.bridges) {
    br.raised = false
    for (const s of br.steps) {
      Tween.deleteFrom(s.root)
      Transform.getMutable(s.root).position = v3(s.target.x, BRIDGE.hiddenY, s.target.z)
    }
  }
  setWater(T.SEA_LEVEL)
  paint(arena.lanternCore, COLORS.lantern, 4)
  InputModifier.deleteFrom(engine.PlayerEntity)
  teleportToDock()
}

function teleportToDock() {
  void movePlayerTo({ newRelativePosition: v3(SPAWN.x, SPAWN.y, SPAWN.z), cameraTarget: v3(CENTER.x, 10, CENTER.z) })
}

function ringComplete(ring: number) {
  state.ringsDone = Math.max(state.ringsDone, ring + 1)
  if (ring === RINGS.length - 1) return win()
  state.staggerLeft = T.STAGGER_SECONDS
  wobble = 0
  raiseBridge(ring)
  toast(`The Warden staggers! A stair rises toward ring ${ring + 2}`)
}

function raiseBridge(ring: number) {
  const br = arena.bridges[ring]
  if (!br || br.raised) return
  br.raised = true
  br.steps.forEach((s, i) => {
    const from = v3(s.target.x, BRIDGE.hiddenY, s.target.z)
    Tween.setMove(s.root, from, s.target, (BRIDGE.riseSeconds + i * 0.15) * 1000, EasingFunction.EF_EASEOUTQUAD)
  })
}

// ── Debug helpers (wired to the debug panel) ─────────────────────

export function debugSkipTimer() {
  if (state.phase === 'ready') startFight()
  if (state.phase === 'fight') state.timeLeft = Math.min(state.timeLeft, T.DEBUG_SKIP_TO_SECONDS)
}

export function debugLightRing() {
  if (state.phase === 'ready') startFight()
  if (state.phase !== 'fight') return
  const ring = state.ringsDone
  arena.braziers.filter((b) => b.ring === ring && !b.lit).forEach((b) => setBrazier(b, true))
  ringComplete(ring)
}

export function debugWarp(ring: number) {
  const spec = RINGS[ring]
  const yaw = (arena.ringStartDeg[ring] * Math.PI) / 180
  const pos = v3(CENTER.x + Math.sin(yaw) * spec.radius, spec.top + 1, CENTER.z + Math.cos(yaw) * spec.radius)
  void movePlayerTo({ newRelativePosition: pos, cameraTarget: v3(CENTER.x, spec.top, CENTER.z) })
}

export function bridgeLedge(ring: number) {
  return arena.bridges[ring]?.ledge
}

export function brazierCounts() {
  return RINGS.map((_, ri) => {
    const all = arena.braziers.filter((b) => b.ring === ri)
    return { lit: all.filter((b) => b.lit).length, total: all.length }
  })
}

// ── Per-frame ────────────────────────────────────────────────────

function tick(dt: number) {
  if (state.toastTimer > 0) state.toastTimer -= dt
  seaCooldown = Math.max(0, seaCooldown - dt)

  updateBeam(dt)

  if (state.phase === 'dead') {
    state.deathTimer -= dt
    if (state.deathTimer <= 0) restart()
    return
  }

  if (state.phase === 'fight') {
    state.timeLeft = Math.max(0, state.timeLeft - dt)
    if (state.timeLeft <= T.TIDE_AT_SECONDS_LEFT) {
      const k = Math.min(1, (T.TIDE_AT_SECONDS_LEFT - state.timeLeft) / T.TIDE_RISE_SECONDS)
      setWater(T.SEA_LEVEL + (T.FLOOD_LEVEL - T.SEA_LEVEL) * k)
    }
    if (state.timeLeft <= 0) return die("Time's up. The tide took the tower.")
  }

  const pos = playerPos()
  const feet = pos.y - T.FEET_BELOW_PLAYER_TRANSFORM

  // Water.
  if (feet < state.waterLevel - 0.2 && seaCooldown <= 0) {
    const flooded = state.waterLevel > T.SEA_LEVEL + 0.5
    if (state.phase === 'fight' && (flooded || T.SEA_KILLS_BEFORE_FLOOD)) return die('You were swallowed by the tide.')
    seaCooldown = 2
    teleportToDock()
    if (state.phase === 'fight') toast('Washed back to the dock')
  }

  if (state.phase !== 'fight') {
    stopPush()
    state.inBeam = false
    return
  }

  // Beam exposure.
  const beamOn = state.staggerLeft <= 0
  state.inBeam = beamOn && inBeamCone(pos)
  state.sheltered = state.inBeam && underShelter(pos)
  const exposed = state.inBeam && !state.sheltered
  if (exposed) state.burn += dt / T.BURN_FILL_SECONDS
  else state.burn = Math.max(0, state.burn - T.BURN_DECAY_PER_SEC * dt)
  if (state.burn >= 1) return die('Burned up in the Warden\'s beam.')

  const push = T.BEAM_PUSH * state.impulseScale
  if (exposed && push > 0) {
    Physics.applyForceToPlayer(arena.beamCone, v3(pos.x - CENTER.x, 0, pos.z - CENTER.z), push)
    pushing = true
  } else stopPush()

  updateBraziers(dt, pos, feet)
}

function updateBeam(dt: number) {
  const fighting = state.phase === 'fight'
  if (fighting && state.staggerLeft > 0) {
    state.staggerLeft -= dt
    wobble += dt
  } else if (fighting) {
    state.nextReverse -= dt
    if (state.nextReverse <= 0) {
      state.beamDir = -state.beamDir
      state.nextReverse = rand(T.BEAM_REVERSE_EVERY_SEC)
    }
    const speed = T.BEAM_SPEED_DEG_PER_SEC[Math.min(state.ringsDone, T.BEAM_SPEED_DEG_PER_SEC.length - 1)]
    state.beamYaw = (state.beamYaw + state.beamDir * speed * dt + 360) % 360
  } else if (state.phase === 'ready') {
    state.beamYaw = (state.beamYaw + T.BEAM_IDLE_SPEED_DEG_PER_SEC * dt) % 360
  }

  // Stagger: the Warden reels back and forth. Won: it slumps forward.
  let pitch = 0
  if (fighting && state.staggerLeft > 0) pitch = -12 * Math.sin(wobble * 5) * Math.min(1, state.staggerLeft / 2)
  if (state.phase === 'won') pitch = 35
  Transform.getMutable(arena.wardenPivot).rotation = Quaternion.fromEulerDegrees(pitch, state.beamYaw, 0)

  const beamVisible = state.phase === 'ready' || (fighting && state.staggerLeft <= 0) || state.phase === 'dead'
  const vis = VisibilityComponent.getMutable(arena.beamCone)
  if (vis.visible !== beamVisible) vis.visible = beamVisible
}

/** Angular test: azimuth around the tower within the beam's arc, elevation from the lantern within its band. */
function inBeamCone(pos: { x: number; y: number; z: number }) {
  const dx = pos.x - CENTER.x
  const dz = pos.z - CENTER.z
  const az = (Math.atan2(dx, dz) * 180) / Math.PI
  if (Math.abs(angleDiff(az, state.beamYaw)) > T.BEAM_HALF_ARC_DEG) return false
  const elev = (Math.atan2(LANTERN_Y - pos.y, Math.hypot(dx, dz)) * 180) / Math.PI
  return Math.abs(elev - T.BEAM_PITCH_DEG) <= T.BEAM_HALF_PITCH_DEG
}

/** Does the segment player → lantern pass through any canopy disc? (vertical-cylinder slab test) */
function underShelter(pos: { x: number; y: number; z: number }) {
  const ax = pos.x, ay = pos.y, az = pos.z
  const bx = CENTER.x, by = LANTERN_Y, bz = CENTER.z
  const dy = by - ay
  if (dy <= 0) return false
  for (const s of arena.shelters) {
    const t0 = Math.max(0, (s.y0 - ay) / dy)
    const t1 = Math.min(1, (s.y1 - ay) / dy)
    if (t1 < t0) continue
    for (const t of [t0, (t0 + t1) / 2, t1]) {
      const x = ax + (bx - ax) * t
      const z = az + (bz - az) * t
      if ((x - s.x) ** 2 + (z - s.z) ** 2 <= s.r * s.r) return true
    }
  }
  return false
}

function updateBraziers(dt: number, pos: { x: number; z: number }, feet: number) {
  let on: Brazier | null = null
  for (const b of arena.braziers) {
    if (b.lit) continue
    const near = Math.hypot(pos.x - b.pos.x, pos.z - b.pos.z) <= T.BRAZIER_PLATE_RADIUS
    const level = feet > b.pos.y - 1.2 && feet < b.pos.y + 1.2
    if (near && level) on = b
    else if (b.progress > 0) {
      b.progress = 0
      paint(b.plate, COLORS.coal)
    }
  }
  state.lighting = on
  if (!on) return
  const before = Math.floor(on.progress * 4)
  on.progress += dt / T.BRAZIER_LIGHT_SECONDS
  if (on.progress >= 1) {
    setBrazier(on, true)
    state.lighting = null
    const c = brazierCounts()[on.ring]
    if (c.lit === c.total) ringComplete(on.ring)
    else toast(`Brazier lit (${c.lit}/${c.total} on ring ${on.ring + 1})`)
  } else if (Math.floor(on.progress * 4) !== before) {
    const k = on.progress
    paint(on.plate, rgb(0.25 + 0.75 * k, 0.12 + 0.33 * k, 0.08), 0.5 + 2 * k)
  }
}

function setBrazier(b: Brazier, lit: boolean) {
  b.lit = lit
  b.progress = 0
  paint(b.plate, lit ? COLORS.ember : COLORS.coal, lit ? 2.5 : 0)
  for (const f of b.flames) VisibilityComponent.getMutable(f).visible = lit
}

function setWater(level: number) {
  state.waterLevel = level
  Transform.getMutable(arena.water).position.y = level - 0.1
}

function stopPush() {
  if (!pushing) return
  pushing = false
  Physics.removeForceFromPlayer(arena.beamCone)
}

function toast(text: string) {
  state.toast = text
  state.toastTimer = 3
}

const rand = ([a, b]: number[]) => a + Math.random() * (b - a)

