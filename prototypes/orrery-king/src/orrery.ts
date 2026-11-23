// The Orrery King: arena, planets, king, shields and the fight loop. Throwaway prototype code.
//
// Planet motion: each planet hangs off its own pivot entity at the centre. A system turns the
// pivot's Transform every frame; the planet (deck collider, core, triggers) is a child, so it
// moves on a circle without any per-planet maths. See README "Riding the planets" for why.
import { engine, Entity, InputModifier, Physics, Transform, AvatarLocomotionSettings } from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { movePlayerTo } from '~system/RestrictedActions'
import { angleDelta, box, cylinder, label, lookRotation, paint, playerPos, rgb, sphere, v3, yaw, yawDeg, zone } from './lib'
import * as T from './tuning'

export type Phase = 'ready' | 'fight' | 'eclipse' | 'dead' | 'won'

/** Everything the UI reads. */
export const fight = {
  phase: 'ready' as Phase,
  timeLeft: T.FIGHT_SECONDS,
  speedMult: 1,
  locked: T.PLANETS.map(() => false),
  riding: -1, // planet index the player stands on (ride trigger), -1 = none
  push: 1, // debug multiplier on every impulse/force (units are only known in the client)
  carryAssist: T.CARRY_ASSIST_DEFAULT,
  eclipseT: 0, // seconds since 0:00
  flash: 0, // 0..1 white screen flash for the eclipse
  message: '',
  messageT: 0,
  winTime: 0,
  onFloor: false
}

export const lockedCount = () => fight.locked.filter(Boolean).length

type Planet = {
  def: T.PlanetDef
  pivot: Entity
  anchor: Entity // empty child at the planet's centre-top; force source key for carry assist
  deck: Entity
  globe: Entity
  core: Entity
  angle: number // current arm yaw in degrees
  lastGeyser: number
}

const planets: Planet[] = []
const shields: { root: Entity; tilt: Quaternion; dir: number }[] = []
let king: Entity
let kingYaw = 180
let eclipseOrb: Entity
let eclipseBeam: Entity
let clock = 0 // seconds since the scene started, for cooldowns and spin
let alignFrom: number[] = []
let assistOn: Entity | null = null

const BRASS = rgb(0.7, 0.55, 0.25)
const STONE = rgb(0.4, 0.4, 0.46)
const DARK = rgb(0.18, 0.18, 0.22)
const KING_Y = T.PEDESTAL_HEIGHT
const HEAD = v3(T.CENTRE.x, KING_Y + 3.3, T.CENTRE.z)

const coreColor = (i: number) => {
  const [r, g, b] = T.PLANETS[i].color
  return rgb(r, g, b)
}

function say(text: string, seconds = 4) {
  fight.message = text
  fight.messageT = seconds
}

// ---------------------------------------------------------------------------- build

export function setupOrrery() {
  // Floor across all 16 parcels.
  box(v3(32, -0.05, 32), v3(64, 0.1, 64), rgb(0.16, 0.15, 0.22))
  // Brass orbit tracks on the floor so you can read the orbits from below.
  for (const p of T.PLANETS) {
    for (let k = 0; k < 24; k++) {
      const a = (k * 15 * Math.PI) / 180
      box(v3(T.CENTRE.x + Math.sin(a) * p.radius, 0.02, T.CENTRE.z + Math.cos(a) * p.radius), v3(0.3, 0.04, 1.2), BRASS, {
        collider: false,
        rotation: yaw(k * 15 + 90)
      })
    }
  }

  buildStart()
  buildKing()
  T.PLANETS.forEach((def, i) => buildPlanet(def, i))
  buildEclipse()

  AvatarLocomotionSettings.createOrReplace(engine.PlayerEntity, T.LOCOMOTION)
  engine.addSystem(update)
}

function buildStart() {
  const deckTop = T.PLANETS[0].height
  const s = T.START_DECK
  // Start deck at the top of the ramp; the outer planet passes its inner (north) edge.
  box(v3(s.x, deckTop - 0.25, s.z), v3(s.size, 0.5, s.size), STONE)
  label('JUMP ONTO ASH WHEN IT PASSES', v3(s.x, deckTop + 2.5, s.z), 1.2)

  // Ramp from the foot to the deck's west edge.
  const a = v3(T.RAMP_FOOT.x, 0, T.RAMP_FOOT.z)
  const b = v3(s.x - s.size / 2, deckTop, s.z)
  const len = Vector3.distance(a, b)
  box(v3((a.x + b.x) / 2, (a.y + b.y) / 2 - 0.2, (a.z + b.z) / 2), v3(3, 0.4, len + 0.4), STONE, { rotation: lookRotation(a, b) })

  // Start pad at the foot: stepping on it starts the 5:00 clock.
  box(v3(a.x, 0.05, a.z), v3(3, 0.1, 3), rgb(0.2, 0.9, 0.4), { collider: false, glow: 1.5 })
  label('START\n(climb the ramp)', v3(a.x, 3, a.z), 1.5)
  zone(v3(a.x, 1, a.z), v3(3, 2, 3), { enter: () => startFight() })
}

function buildKing() {
  // Pedestal column: too tall to climb from the floor.
  cylinder(v3(T.CENTRE.x, KING_Y / 2, T.CENTRE.z), v3(T.PEDESTAL_DIAMETER, KING_Y, T.PEDESTAL_DIAMETER), STONE, { collider: true })
  cylinder(v3(T.CENTRE.x, KING_Y - 0.15, T.CENTRE.z), v3(T.PEDESTAL_DIAMETER + 0.6, 0.3, T.PEDESTAL_DIAMETER + 0.6), BRASS, {
    collider: true
  })

  // The king: a seated brass automaton (local +Z = facing).
  king = engine.addEntity()
  Transform.create(king, { position: v3(T.CENTRE.x, KING_Y, T.CENTRE.z), rotation: yaw(kingYaw) })
  const metal = rgb(0.55, 0.5, 0.45)
  box(v3(0, 0.5, 0), v3(2.4, 1, 2), DARK, { parent: king }) // seat
  box(v3(0, 2.3, -0.9), v3(2.4, 3.6, 0.4), DARK, { parent: king }) // throne back
  box(v3(0, 1.9, 0), v3(1.4, 1.8, 1), metal, { parent: king, collider: false }) // body
  box(v3(-0.35, 1.2, 0.8), v3(0.5, 0.5, 1.2), metal, { parent: king, collider: false }) // thighs
  box(v3(0.35, 1.2, 0.8), v3(0.5, 0.5, 1.2), metal, { parent: king, collider: false })
  box(v3(-0.95, 2.1, 0.2), v3(0.4, 1.4, 0.4), metal, { parent: king, collider: false }) // arms
  box(v3(0.95, 2.1, 0.2), v3(0.4, 1.4, 0.4), metal, { parent: king, collider: false })
  sphere(v3(0, 3.3, 0.1), v3(1, 1.1, 1), metal, { parent: king })
  sphere(v3(-0.2, 3.4, 0.55), v3(0.18, 0.18, 0.1), rgb(1, 0.2, 0.1), { parent: king, glow: 4 }) // eyes
  sphere(v3(0.2, 3.4, 0.55), v3(0.18, 0.18, 0.1), rgb(1, 0.2, 0.1), { parent: king, glow: 4 })
  // Crown.
  cylinder(v3(0, 4.0, 0.1), v3(1.1, 0.4, 1.1), rgb(1, 0.8, 0.2), { parent: king, glow: 1 })
  for (let k = 0; k < 5; k++) {
    const a = (k * 72 * Math.PI) / 180
    box(v3(Math.sin(a) * 0.45, 4.45, 0.1 + Math.cos(a) * 0.45), v3(0.15, 0.5, 0.15), rgb(1, 0.8, 0.2), { parent: king, collider: false, glow: 1 })
  }

  // Six shield rings, one per planet.
  for (let i = 0; i < T.PLANETS.length; i++) {
    const root = engine.addEntity()
    const tilt = Quaternion.fromEulerDegrees(20 + i * 25, i * 60, 0)
    Transform.create(root, { position: v3(T.CENTRE.x, KING_Y + 2.4, T.CENTRE.z), rotation: tilt })
    const radius = 2.2 + i * 0.3
    const n = 16
    for (let k = 0; k < n; k++) {
      const a = (k * 360) / n
      const rad = (a * Math.PI) / 180
      box(v3(Math.sin(rad) * radius, 0, Math.cos(rad) * radius), v3(0.12, 0.12, ((2 * Math.PI * radius) / n) * 0.8), coreColor(i), {
        parent: root,
        collider: false,
        glow: 2,
        rotation: yaw(a + 90)
      })
    }
    shields.push({ root, tilt, dir: i % 2 === 0 ? 1 : -1 })
  }

  // Crown trigger: the final glide target.
  zone(v3(T.CENTRE.x, T.CROWN_ZONE.y, T.CENTRE.z), v3(T.CROWN_ZONE.size.x, T.CROWN_ZONE.size.y, T.CROWN_ZONE.size.z), {
    enter: () => touchCrown()
  })
}

function buildPlanet(def: T.PlanetDef, i: number) {
  const pivot = engine.addEntity()
  const angle = T.START_ANGLES[i] ?? 0
  Transform.create(pivot, { position: v3(T.CENTRE.x, def.height, T.CENTRE.z), rotation: yaw(angle) })

  // Arm from just outside the king to the planet (decoration, no collider).
  const armStart = 3.2
  box(v3(0, -0.4, (armStart + def.radius) / 2), v3(0.25, 0.25, def.radius - armStart), BRASS, { parent: pivot, collider: false })

  // Anchor: an unscaled child at the deck's top centre so children aren't stretched by the deck's scale.
  const anchor = engine.addEntity()
  Transform.create(anchor, { position: v3(0, 0, def.radius), parent: pivot })

  const D = T.DECK_DIAMETER
  const [r, g, b] = def.color
  const deck = cylinder(v3(0, -T.DECK_THICKNESS / 2, 0), v3(D, T.DECK_THICKNESS, D), rgb(r * 0.8, g * 0.8, b * 0.8), {
    parent: anchor,
    collider: true
  })
  const G = T.PLANET_SPHERE_DIAMETER
  const globe = sphere(v3(0, -T.DECK_THICKNESS - G * 0.35, 0), v3(G, G, G), rgb(r, g, b), { parent: anchor, glow: 0.3 })
  const core = cylinder(v3(0, 0.06, 0), v3(T.CORE_DIAMETER, 0.12, T.CORE_DIAMETER), rgb(r, g, b), { parent: anchor, glow: 4 })
  label(`${i + 1} ${def.name}`, v3(0, 2.6, 0), 1.4, Color4.White(), anchor)

  const p: Planet = { def, pivot, anchor, deck, globe, core, angle, lastGeyser: -99 }
  planets.push(p)

  // Ride detector: the whole deck, a bit taller than the avatar.
  zone(v3(0, 1.2, 0), v3(D + 0.6, 2.4, D + 0.6), {
    enter: () => (fight.riding = i),
    exit: () => {
      if (fight.riding === i) fight.riding = -1
    }
  }, anchor)
  // Weak point: geyser launch, and locks the planet on first touch.
  zone(v3(0, 0.6, 0), v3(T.CORE_DIAMETER + 0.2, 1.2, T.CORE_DIAMETER + 0.2), { enter: () => touchCore(i) }, anchor)
}

function buildEclipse() {
  eclipseOrb = sphere(HEAD, v3(0, 0, 0), rgb(1, 0.95, 0.7, 0.55), { glow: 6 })
  eclipseBeam = box(HEAD, v3(0, 0, 0), rgb(1, 1, 0.8, 0.8), { collider: false, glow: 8 })
}

// ---------------------------------------------------------------------------- rules

export function startFight() {
  if (fight.phase !== 'ready') return
  fight.phase = 'fight'
  fight.timeLeft = T.FIGHT_SECONDS
  say('The Orrery King awakens. Lock all six cores!')
}

function touchCore(i: number) {
  const p = planets[i]
  if (fight.phase === 'dead' || fight.phase === 'won') return
  if (clock - p.lastGeyser < T.GEYSER_COOLDOWN) return
  p.lastGeyser = clock
  Physics.applyImpulseToPlayer(v3(0, 1, 0), T.GEYSER_IMPULSE * fight.push)
  if (fight.phase === 'ready') startFight()
  if (fight.phase !== 'fight' || fight.locked[i]) return
  lockPlanet(i)
  const left = T.PLANETS.length - lockedCount()
  say(left > 0 ? `${p.def.name} locked! ${left} shield layer${left === 1 ? '' : 's'} left.` : 'Shield down! Glide onto his CROWN!')
}

/** Stops the planet, dims it and drops one shield ring. */
function lockPlanet(i: number) {
  if (fight.locked[i]) return
  const p = planets[i]
  fight.locked[i] = true
  paint(p.core, DARK)
  paint(p.deck, rgb(0.3, 0.3, 0.34))
  paint(p.globe, rgb(0.25, 0.25, 0.28))
  Transform.getMutable(shields[i].root).scale = v3(0, 0, 0)
}

function touchCrown() {
  if (fight.phase !== 'fight') return
  const left = T.PLANETS.length - lockedCount()
  if (left > 0) {
    say(`The shield repels you: ${left} layer${left === 1 ? '' : 's'} remain.`)
    Physics.applyKnockbackToPlayer(HEAD, 20 * fight.push)
    return
  }
  fight.phase = 'won'
  fight.winTime = T.FIGHT_SECONDS - fight.timeLeft
  clearAssist()
  say('The Orrery King is dethroned!', 999)
}

/** Debug: jump the clock to DEBUG_SKIP_TO seconds left (starts the fight if needed). */
export function skipTimer() {
  if (fight.phase === 'ready') startFight()
  if (fight.phase === 'fight') fight.timeLeft = Math.min(fight.timeLeft, T.DEBUG_SKIP_TO)
}

/** Debug: lock every planet (to test the crown / win screen). */
export function lockAll() {
  if (fight.phase === 'ready') startFight()
  planets.forEach((_, i) => lockPlanet(i))
  say('Debug: all cores locked.')
}

export function restart() {
  InputModifier.deleteFrom(engine.PlayerEntity)
  clearAssist()
  fight.phase = 'ready'
  fight.timeLeft = T.FIGHT_SECONDS
  fight.speedMult = 1
  fight.eclipseT = 0
  fight.flash = 0
  fight.riding = -1
  fight.winTime = 0
  planets.forEach((p, i) => {
    fight.locked[i] = false
    p.angle = T.START_ANGLES[i] ?? 0
    p.lastGeyser = -99
    const [r, g, b] = p.def.color
    paint(p.core, rgb(r, g, b), 4)
    paint(p.deck, rgb(r * 0.8, g * 0.8, b * 0.8))
    paint(p.globe, rgb(r, g, b), 0.3)
    Transform.getMutable(shields[i].root).scale = v3(1, 1, 1)
  })
  Transform.getMutable(eclipseOrb).scale = v3(0, 0, 0)
  Transform.getMutable(eclipseBeam).scale = v3(0, 0, 0)
  void movePlayerTo({
    newRelativePosition: v3(T.RESPAWN.x, T.RESPAWN.y, T.RESPAWN.z),
    cameraTarget: v3(T.CENTRE.x, 10, T.CENTRE.z)
  })
  say('Step on START (or press Start) to begin.')
}

function die() {
  fight.phase = 'dead'
  clearAssist()
  InputModifier.createOrReplace(engine.PlayerEntity, { mode: InputModifier.Mode.Standard({ disableAll: true }) })
  say('Eclipsed.', 999)
}

function clearAssist() {
  if (assistOn) Physics.removeForceFromPlayer(assistOn)
  assistOn = null
}

// ---------------------------------------------------------------------------- per frame

function update(dt: number) {
  clock += dt
  if (fight.messageT > 0) fight.messageT -= dt
  if (fight.phase === 'dead') fight.flash = Math.max(0, fight.flash - dt * 0.5)

  // Clock and speed-ups.
  if (fight.phase === 'fight') {
    fight.timeLeft = Math.max(0, fight.timeLeft - dt)
    const steps = Math.floor((T.FIGHT_SECONDS - fight.timeLeft) / T.SPEED_UP_EVERY)
    const mult = 1 + steps * T.SPEED_STEP
    if (mult !== fight.speedMult && fight.timeLeft > 0) say(`The orrery quickens! Orbits x${mult.toFixed(2)}`)
    fight.speedMult = mult
    if (fight.timeLeft <= 0) {
      fight.phase = 'eclipse'
      fight.eclipseT = 0
      alignFrom = planets.map((p) => p.angle)
      clearAssist()
      say('THE PLANETS ALIGN...', 999)
    }
  }

  // Planets.
  if (fight.phase === 'ready' || fight.phase === 'fight') {
    const mult = fight.phase === 'fight' ? fight.speedMult : 1
    planets.forEach((p, i) => {
      if (!fight.locked[i]) p.angle = (p.angle + p.def.speed * mult * dt) % 360
    })
  } else if (fight.phase === 'eclipse') {
    fight.eclipseT += dt
    const k = Math.min(1, fight.eclipseT / T.ECLIPSE_ALIGN_SECONDS)
    const ease = k * k * (3 - 2 * k)
    planets.forEach((p, i) => (p.angle = alignFrom[i] + angleDelta(alignFrom[i], T.ECLIPSE_ALIGN_DEG) * ease))
    updateEclipse()
  }
  for (const p of planets) Transform.getMutable(p.pivot).rotation = yaw(p.angle)

  // Carry assist: push along the planet's direction of travel while standing on it.
  updateAssist()

  // King slowly turns to face the player.
  const me = playerPos()
  if (fight.phase !== 'won') {
    const want = yawDeg(v3(T.CENTRE.x, 0, T.CENTRE.z), me)
    const d = angleDelta(kingYaw, want)
    const step = T.KING_TURN_DEG_PER_S * dt
    kingYaw += Math.max(-step, Math.min(step, d))
    Transform.getMutable(king).rotation = yaw(kingYaw)
  }

  // Shields spin.
  shields.forEach((s, i) => {
    Transform.getMutable(s.root).rotation = Quaternion.multiply(s.tilt, yaw(clock * T.SHIELD_SPIN_DEG_PER_S * s.dir * (1 + i * 0.1)))
  })

  // Floor hint.
  fight.onFloor = me.y < 1.2 && Math.hypot(me.x - T.RAMP_FOOT.x, me.z - T.RAMP_FOOT.z) > 4
}

function updateAssist() {
  const i = fight.riding
  const active = fight.carryAssist && i >= 0 && (fight.phase === 'fight' || fight.phase === 'ready') && !fight.locked[i]
  if (!active) {
    clearAssist()
    return
  }
  const p = planets[i]
  const mult = fight.phase === 'fight' ? fight.speedMult : 1
  const omega = (p.def.speed * mult * Math.PI) / 180 // rad/s
  const a = (p.angle * Math.PI) / 180
  // Position = C + r (sin a, 0, cos a)  →  velocity = r ω (cos a, 0, -sin a).
  const speed = Math.abs(omega) * p.def.radius
  const dir = v3(Math.sign(omega) * Math.cos(a), 0, -Math.sign(omega) * Math.sin(a))
  if (assistOn && assistOn !== p.anchor) clearAssist()
  Physics.applyForceToPlayer(p.anchor, dir, speed * T.CARRY_ASSIST_GAIN * fight.push)
  assistOn = p.anchor
}

function updateEclipse() {
  const t = fight.eclipseT - T.ECLIPSE_ALIGN_SECONDS
  if (t < 0) return
  const k = Math.min(1, t / T.ECLIPSE_BEAM_SECONDS)
  const d = T.ECLIPSE_MAX_DIAMETER * k
  Transform.getMutable(eclipseOrb).scale = v3(d, d, d)
  // Beam along the aligned arms.
  const rad = (T.ECLIPSE_ALIGN_DEG * Math.PI) / 180
  const len = 30
  const end = v3(HEAD.x + Math.sin(rad) * len, HEAD.y, HEAD.z + Math.cos(rad) * len)
  const beam = Transform.getMutable(eclipseBeam)
  beam.position = v3((HEAD.x + end.x) / 2, HEAD.y, (HEAD.z + end.z) / 2)
  beam.rotation = lookRotation(HEAD, end)
  beam.scale = v3(1.5 + 3 * k, 1.5 + 3 * k, len)
  fight.flash = k
  if (k >= 1) die()
}
