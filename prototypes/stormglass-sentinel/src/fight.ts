// Fight flow: lobby → fight → (finale) → dead | won. The eye, its leading lightning strikes,
// mirror reflections, HP and the 5:00 timer. All numbers come from tuning.ts.
import { engine, Entity, Physics, Transform, Tween } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'
import { movePlayerTo } from '~system/RestrictedActions'
import {
  buildPillars,
  crumbleRandom,
  mirrorUnderPlayer,
  Pillar,
  resetVents,
  shatterMirror,
  stopVentForces,
  surfaceAt
} from './arena'
import { after, box, clamp, clearTimers, cylinder, isMe, lerp, paint, playerChest, playerFeet, rgb, sphere, tuning, v3, V3, zone } from './lib'
import { T } from './tuning'

type Phase = 'lobby' | 'fight' | 'finale' | 'dead' | 'won'

const EYE_COLORS = {
  body: rgb(0.45, 0.75, 1, 0.85),
  iris: rgb(0.1, 0.15, 0.4),
  charge: rgb(1, 0.95, 0.3),
  hit: rgb(1, 1, 1),
  rage: rgb(1, 0.25, 0.2)
}
const BOLT_COLOR = rgb(1, 1, 0.6)

export const fight = {
  phase: 'lobby' as Phase,
  timeLeft: T.FIGHT_SECONDS,
  hp: T.PLAYER_HP,
  eyeHits: 0,
  deathReason: '',
  flash: '',
  flashLeft: 0,
  charging: false,
  onMirror: false,
  chargeTime: T.CHARGE_START
}

// Strike state
let cooldown = 0
let chargeT = 0
let chargeLen = 0
let target = v3(0, 0, 0) // strike point (x, surface y, z)
let lastMirrorAt = -999
let lastMirror: Pillar | null = null
let clock = 0
let finaleT = 0

// Velocity estimate: recent feet positions
const samples: { t: number; x: number; z: number }[] = []

// Entities
let eyeRoot: Entity
let eyeBody: Entity
let eyeIris: Entity
let discOuter: Entity
let discInner: Entity
let bolts: Entity[] = []

export function setupFight() {
  eyeRoot = engine.addEntity()
  Transform.create(eyeRoot, { position: T.EYE_POS })
  const d = T.EYE_DIAMETER
  eyeBody = sphere(v3(0, 0, 0), v3(d, d, d), EYE_COLORS.body, { parent: eyeRoot, glow: true })
  eyeIris = sphere(v3(0, 0, d * 0.42), v3(d * 0.45, d * 0.45, d * 0.2), EYE_COLORS.iris, { parent: eyeRoot })
  // A crystal "crown" of shards around the eye.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    const shard = box(v3(Math.cos(a) * d * 0.75, Math.sin(a) * d * 0.75, -d * 0.1), v3(0.4, 1.6, 0.4), EYE_COLORS.body, {
      parent: eyeRoot,
      glow: true,
      collider: false
    })
    Transform.getMutable(shard).rotation = Quaternion.fromEulerDegrees(0, 0, (a * 180) / Math.PI - 90)
  }

  discOuter = cylinder(v3(0, -10, 0), v3(0, 0, 0), rgb(1, 0.2, 0.1, 0.25))
  discInner = cylinder(v3(0, -10, 0), v3(0, 0, 0), rgb(1, 0.9, 0.2, 0.6), { glow: true })
  bolts = [0, 1].map(() => box(v3(0, -10, 0), v3(0, 0, 0), BOLT_COLOR, { collider: false, glow: true }))

  // Stepping north past the line starts the fight.
  const S = T.ARENA_SIZE
  const depth = S - T.ARENA_ENTRY_Z
  zone(v3(S / 2, 30, T.ARENA_ENTRY_Z + depth / 2), v3(S, 60, depth), {
    enter: (who) => isMe(who) && startFight()
  })

  buildPillars()
  engine.addSystem(update)
}

// ---------------- Flow ----------------

export function startFight() {
  if (fight.phase !== 'lobby') return
  fight.phase = 'fight'
  fight.timeLeft = T.FIGHT_SECONDS
  cooldown = T.FIRST_STRIKE_DELAY
  say('The Sentinel wakes. Bounce its lightning off a mirror!')
}

export function skipTimer() {
  if (fight.phase === 'lobby') startFight()
  if (fight.phase === 'fight') fight.timeLeft = Math.min(fight.timeLeft, T.DEBUG_SKIP_TO)
}

export function restart() {
  clearTimers()
  stopVentForces()
  Object.assign(fight, {
    phase: 'lobby',
    timeLeft: T.FIGHT_SECONDS,
    hp: T.PLAYER_HP,
    eyeHits: 0,
    deathReason: '',
    charging: false,
    onMirror: false,
    chargeTime: T.CHARGE_START
  })
  endCharge()
  bolts.forEach(hide)
  Tween.deleteFrom(eyeRoot)
  const t = Transform.getMutable(eyeRoot)
  t.position = v3(T.EYE_POS.x, T.EYE_POS.y, T.EYE_POS.z)
  t.scale = v3(1, 1, 1)
  paint(eyeBody, EYE_COLORS.body, true)
  paint(eyeIris, EYE_COLORS.iris)
  buildPillars()
  resetVents()
  samples.length = 0
  void movePlayerTo({ newRelativePosition: T.START_POS, cameraTarget: T.EYE_POS })
  say('Walk north into the arena (or press Start).')
}

function die(reason: string) {
  if (fight.phase === 'dead' || fight.phase === 'won') return
  fight.phase = 'dead'
  fight.deathReason = reason
  fight.charging = false
  endCharge()
  stopVentForces()
}

function win() {
  fight.phase = 'won'
  fight.charging = false
  endCharge()
  stopVentForces()
  Tween.setScale(eyeRoot, v3(1, 1, 1), v3(0.01, 0.01, 0.01), 2.5)
}

function say(msg: string, seconds = 3) {
  fight.flash = msg
  fight.flashLeft = seconds
}

// ---------------- Per frame ----------------

function update(dt: number) {
  clock += dt
  if (fight.flashLeft > 0) fight.flashLeft -= dt

  const feet = playerFeet()
  samples.push({ t: clock, x: feet.x, z: feet.z })
  while (samples.length > 2 && clock - samples[0].t > T.VELOCITY_WINDOW) samples.shift()

  // The eye never moves; it only turns to watch you.
  if (fight.phase !== 'won') {
    Transform.getMutable(eyeRoot).rotation = lookAt(T.EYE_POS, playerChest())
  }

  fight.onMirror = !!mirrorUnderPlayer()

  if (fight.phase === 'fight') {
    fight.timeLeft -= dt
    if (fight.timeLeft <= 0) {
      fight.timeLeft = 0
      startFinale()
    } else {
      updateStrike(dt)
    }
  } else if (fight.phase === 'finale') {
    updateFinale(dt)
  }
}

const timerProgress = () => 1 - fight.timeLeft / T.FIGHT_SECONDS // 0 at 5:00 → 1 at 0:00

function estimateVelocity(): V3 {
  if (samples.length < 2) return v3(0, 0, 0)
  const a = samples[0]
  const b = samples[samples.length - 1]
  const span = b.t - a.t
  if (span <= 0) return v3(0, 0, 0)
  let vx = (b.x - a.x) / span
  let vz = (b.z - a.z) / span
  const speed = Math.hypot(vx, vz)
  if (speed > T.MAX_LEAD_SPEED) {
    vx *= T.MAX_LEAD_SPEED / speed
    vz *= T.MAX_LEAD_SPEED / speed
  }
  return v3(vx, 0, vz)
}

function updateStrike(dt: number) {
  if (!fight.charging) {
    cooldown -= dt
    if (cooldown <= 0) beginCharge()
    return
  }

  chargeT += dt
  const k = Math.min(1, chargeT / chargeLen)
  // Telegraph: faint full-size disc + a bright disc that grows to it.
  const D = T.STRIKE_RADIUS * 2
  Transform.getMutable(discInner).scale = v3(D * k, 0.06, D * k)
  // Eye heats up while charging.
  const s = 1 + 0.15 * k
  Transform.getMutable(eyeBody).scale = v3(T.EYE_DIAMETER * s, T.EYE_DIAMETER * s, T.EYE_DIAMETER * s)

  const m = mirrorUnderPlayer()
  if (m) {
    lastMirrorAt = clock
    lastMirror = m
  }

  if (chargeT >= chargeLen) release()
}

function beginCharge() {
  chargeLen = lerp(T.CHARGE_START, T.CHARGE_END, timerProgress())
  fight.chargeTime = chargeLen
  const feet = playerFeet()
  const vel = estimateVelocity()
  const lead = chargeLen * T.LEAD_FACTOR
  const S = T.ARENA_SIZE
  const x = clamp(feet.x + vel.x * lead, 1, S - 1)
  const z = clamp(feet.z + vel.z * lead, T.ARENA_ENTRY_Z, S - 1)
  target = v3(x, surfaceAt(x, z), z)
  chargeT = 0
  lastMirrorAt = -999
  lastMirror = null
  fight.charging = true

  const D = T.STRIKE_RADIUS * 2
  const t = Transform.getMutable(discOuter)
  t.position = v3(x, target.y + 0.04, z)
  t.scale = v3(D, 0.04, D)
  const ti = Transform.getMutable(discInner)
  ti.position = v3(x, target.y + 0.07, z)
  ti.scale = v3(0, 0, 0)
  paint(eyeIris, EYE_COLORS.charge, true, 3)
}

function endCharge() {
  hide(discOuter)
  hide(discInner)
  if (eyeBody) Transform.getMutable(eyeBody).scale = v3(T.EYE_DIAMETER, T.EYE_DIAMETER, T.EYE_DIAMETER)
  if (eyeIris && fight.phase !== 'won') paint(eyeIris, fight.phase === 'finale' ? EYE_COLORS.rage : EYE_COLORS.iris, fight.phase === 'finale', 3)
}

function release() {
  fight.charging = false
  cooldown = lerp(T.COOLDOWN_START, T.COOLDOWN_END, timerProgress())
  endCharge()

  const mirror = lastMirror
  if (mirror && mirror.mirror && clock - lastMirrorAt <= T.MIRROR_GRACE) {
    // Reflect: eye → mirror → eye.
    const p = v3(mirror.x, mirror.h + 0.1, mirror.z)
    showBolt(0, T.EYE_POS, p, 0.35)
    showBolt(1, p, T.EYE_POS, 0.35)
    shatterMirror(mirror)
    hitEye()
    return
  }

  showBolt(0, T.EYE_POS, target, 0.3)
  const f = playerFeet()
  const horiz = Math.hypot(f.x - target.x, f.z - target.z)
  const above = f.y - target.y
  if (horiz <= T.STRIKE_RADIUS && above <= T.DODGE_HEIGHT && above >= -1.5) hitPlayer()
}

function hitPlayer() {
  fight.hp -= 1
  Physics.applyKnockbackToPlayer(v3(target.x, target.y - 1, target.z), T.KNOCKBACK * tuning.push)
  if (fight.hp <= 0) {
    fight.hp = 0
    die('The lightning found you.')
  } else {
    say(`Struck! ${fight.hp} HP left.`)
  }
}

function hitEye() {
  fight.eyeHits += 1
  paint(eyeBody, EYE_COLORS.hit, true, 4)
  after(0.25, () => paint(eyeBody, fight.phase === 'finale' ? EYE_COLORS.rage : EYE_COLORS.body, true))
  if (fight.eyeHits >= T.EYE_HITS) {
    win()
    return
  }
  crumbleRandom(T.CRUMBLE_PER_HIT)
  say(`Reflected! Sentinel ${fight.eyeHits}/${T.EYE_HITS}. The pillars crumble…`)
}

// ---------------- Finale (timer ran out) ----------------

function startFinale() {
  fight.phase = 'finale'
  fight.charging = false
  endCharge()
  finaleT = 0
  paint(eyeBody, EYE_COLORS.rage, true, 4)
  say('TIME! The Sentinel unleashes the storm.')
}

function updateFinale(dt: number) {
  finaleT += dt
  const k = Math.min(1, finaleT / T.FINALE_CHARGE)
  const f = playerFeet()
  const D = T.FINALE_RADIUS * 2
  const t = Transform.getMutable(discOuter)
  t.position = v3(f.x, surfaceAt(f.x, f.z) + 0.04, f.z)
  t.scale = v3(D, 0.04, D)
  const ti = Transform.getMutable(discInner)
  ti.position = v3(f.x, surfaceAt(f.x, f.z) + 0.07, f.z)
  ti.scale = v3(D * k, 0.06, D * k)
  if (finaleT >= T.FINALE_CHARGE) {
    showBolt(0, T.EYE_POS, f, 1.2)
    Physics.applyKnockbackToPlayer(v3(f.x, f.y - 1, f.z), T.FINALE_KNOCKBACK * tuning.push)
    die('Time ran out. The storm took you.')
  }
}

// ---------------- Visual helpers ----------------

/** fromLookAt (+Z towards the target), nudged so a straight-down look isn't degenerate. */
function lookAt(from: V3, to: V3) {
  const nudge = Math.hypot(to.x - from.x, to.z - from.z) < 0.01 ? 0.01 : 0
  return Quaternion.fromLookAt(from, v3(to.x + nudge, to.y, to.z))
}

function hide(e: Entity) {
  if (!e) return
  const t = Transform.getMutable(e)
  t.scale = v3(0, 0, 0)
  t.position = v3(T.EYE_POS.x, -10, T.EYE_POS.z)
}

function showBolt(i: number, from: V3, to: V3, thickness: number) {
  const e = bolts[i]
  const len = Vector3.distance(from, to)
  const t = Transform.getMutable(e)
  t.position = Vector3.lerp(from, to, 0.5)
  t.rotation = lookAt(from, to)
  t.scale = v3(thickness, thickness, len)
  after(T.BOLT_SHOW_SECONDS, () => hide(e))
}
