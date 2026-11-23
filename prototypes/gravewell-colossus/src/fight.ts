// Fight flow: idle → fight (5:00 clock) → collapse at 0:00 → dead, or → won via the core.
// Owns the centre pull (continuous force), debris throws (knockback), the pit, anchors and restart.
import { AvatarLocomotionSettings, engine, Entity, InputModifier, Physics, Transform } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'
import { movePlayerTo } from '~system/RestrictedActions'
import { collapseArena, resetArena } from './arena'
import { chainArm, CORE_POS, handPos, isChained, openChest, resetColossus, Side, SIDES, anchorPos, updateColossus } from './colossus'
import { ARENA_R, CENTER, CFG, forceScale, live, PIT_R, RIM, START_POS, START_R, TIERS } from './config'
import { box, cylinder, isMe, playerPos, rgb, V3, v3, zone } from './lib'

export type Phase = 'idle' | 'fight' | 'collapse' | 'dead' | 'won'

export const fight = {
  phase: 'idle' as Phase,
  remaining: CFG.FIGHT_SECONDS,
  elapsed: 0,
  hp: CFG.MAX_HP,
  coreOpen: false,
  phaseT: 0,
  deathReason: '',
  wonWith: 0,
  pull: 0, // current pull magnitude (after all multipliers), for the HUD
  pitGrace: 0,
  pitRescue: 0,
  debrisTimer: 0,
  hits: 0,
  hold: { east: 0, west: 0 } as Record<Side, number>,
  onAnchor: { east: false, west: false } as Record<Side, boolean>
}

export const minute = () => Math.min(4, Math.floor(fight.elapsed / 60))
const active = () => fight.phase === 'fight' || fight.phase === 'collapse'

type Chunk = { e: Entity; marker: Entity; from: V3; to: V3; t: number; hit: boolean }
let chunks: Chunk[] = []
const pullSource = engine.addEntity()
let pullTimer = 0
let oobCooldown = 0

const horiz = (p: V3) => Math.hypot(p.x - CENTER.x, p.z - CENTER.z)

/** Floor height at a horizontal distance from the centre (ignores sliding-panel gaps). */
function floorAt(d: number) {
  if (d < PIT_R) return 0
  for (const t of TIERS) if (d < t.outer) return t.top
  return 0
}

function teleportToStart() {
  void movePlayerTo({ newRelativePosition: v3(START_POS.x, START_POS.y, START_POS.z), cameraTarget: v3(CENTER.x, 6, CENTER.z) })
}

// ---------------------------------------------------------------- flow
export function startFight() {
  if (fight.phase !== 'idle') return
  fight.phase = 'fight'
  fight.remaining = CFG.FIGHT_SECONDS
  fight.elapsed = 0
  fight.hp = CFG.MAX_HP
  fight.debrisTimer = 2
  fight.hits = 0
}

export function debugSkip() {
  if (fight.phase === 'idle') startFight()
  if (fight.phase !== 'fight') return
  fight.remaining = CFG.DEBUG_SKIP_TO
  fight.elapsed = CFG.FIGHT_SECONDS - CFG.DEBUG_SKIP_TO
}

function startCollapse() {
  fight.phase = 'collapse'
  fight.phaseT = 0
  fight.remaining = 0
  collapseArena()
}

function stopEverything() {
  Physics.removeForceFromPlayer(pullSource)
  fight.pull = 0
  clearDebris()
}

function die(reason: string) {
  if (fight.phase === 'dead') return
  fight.phase = 'dead'
  fight.phaseT = 0
  fight.deathReason = reason
  stopEverything()
  InputModifier.createOrReplace(engine.PlayerEntity, { mode: InputModifier.Mode.Standard({ disableAll: true }) })
}

function win() {
  fight.phase = 'won'
  fight.wonWith = fight.remaining
  stopEverything()
}

export function restart() {
  stopEverything()
  resetArena()
  resetColossus()
  InputModifier.deleteFrom(engine.PlayerEntity)
  Object.assign(fight, {
    phase: 'idle',
    remaining: CFG.FIGHT_SECONDS,
    elapsed: 0,
    hp: CFG.MAX_HP,
    coreOpen: false,
    phaseT: 0,
    pitGrace: 0,
    pitRescue: 0,
    hold: { east: 0, west: 0 },
    onAnchor: { east: false, west: false }
  })
  teleportToStart()
}

// ---------------------------------------------------------------- pull
function updatePull(p: V3, d: number) {
  let m = 0
  if (active() && d < ARENA_R && d > 0.5 && fight.pitGrace <= 0) {
    const closeness = 1 - Math.min(1, Math.max(0, (d - PIT_R) / (RIM.outer - PIT_R)))
    const shape = CFG.PULL_RIM_FRACTION + (1 - CFG.PULL_RIM_FRACTION) * closeness
    m = CFG.PULL_BASE * (1 + CFG.PULL_STEP_PER_MIN * minute()) * shape
    if (fight.coreOpen) m *= CFG.PULL_CORE_MULT
    if (fight.phase === 'collapse') m *= CFG.PULL_COLLAPSE_MULT
    m *= live.pullMul * forceScale()
  }
  fight.pull = m
  if (m <= 0) Physics.removeForceFromPlayer(pullSource)
  else Physics.applyForceToPlayer(pullSource, v3(CENTER.x - p.x, 0, CENTER.z - p.z), m)
}

// ---------------------------------------------------------------- pit
function updatePit(dt: number, p: V3, d: number) {
  fight.pitGrace = Math.max(0, fight.pitGrace - dt)
  const inPit = d < PIT_R - 0.3 && p.y < 1.8
  if (fight.pitRescue > 0) {
    fight.pitRescue -= dt
    if (fight.pitRescue <= 0 && inPit) {
      // The launch impulse didn't get them out: teleport to tier 2, south side.
      void movePlayerTo({ newRelativePosition: v3(CENTER.x, TIERS[1].top + 1, CENTER.z - 12), cameraTarget: v3(CENTER.x, 6, CENTER.z) })
      fight.pitGrace = 1
      return
    }
  }
  if (!inPit || fight.pitGrace > 0) return
  if (fight.phase === 'collapse') return die('Swallowed by the gravewell.')
  fight.hp -= 1
  if (fight.hp <= 0) return die('The colossus pulled you into the pit.')
  // Launch back out: up and away from the centre.
  const out = d > 0.1 ? { x: (p.x - CENTER.x) / d, z: (p.z - CENTER.z) / d } : { x: 0, z: -1 }
  Physics.applyImpulseToPlayer(v3(out.x * CFG.PIT_LAUNCH_OUT * forceScale(), CFG.PIT_LAUNCH_UP * forceScale(), out.z * CFG.PIT_LAUNCH_OUT * forceScale()))
  fight.pitGrace = CFG.PIT_GRACE_SECONDS
  fight.pitRescue = CFG.PIT_RESCUE_SECONDS
}

// ---------------------------------------------------------------- debris
function throwDebris(p: V3) {
  const free = SIDES.filter((s) => !isChained(s))
  const from = free.length ? handPos(free[Math.floor(Math.random() * free.length)]) : v3(CENTER.x, 19, CENTER.z)
  const ang = Math.random() * Math.PI * 2
  const r = Math.random() * CFG.DEBRIS_SPREAD
  const tx = p.x + Math.cos(ang) * r
  const tz = p.z + Math.sin(ang) * r
  const to = v3(tx, floorAt(horiz({ x: tx, y: 0, z: tz })) + CFG.DEBRIS_SIZE / 2, tz)
  const s = CFG.DEBRIS_SIZE
  const e = box(from, v3(s, s, s), rgb(0.45, 0.3, 0.2), { collider: false })
  const marker = cylinder(v3(tx, to.y - s / 2 + 0.06, tz), v3(CFG.DEBRIS_HIT_RADIUS * 2, 0.04, CFG.DEBRIS_HIT_RADIUS * 2), rgb(1, 0.15, 0.1, 0.6), { glow: true })
  chunks.push({ e, marker, from, to, t: 0, hit: false })
}

function updateDebris(dt: number, p: V3) {
  const flight = CFG.DEBRIS_FLIGHT_SECONDS
  for (const c of chunks) {
    c.t += dt
    const s = Math.min(1, c.t / flight)
    const pos = Vector3.lerp(c.from, c.to, s)
    pos.y += 4 * CFG.DEBRIS_ARC_HEIGHT * s * (1 - s)
    const tr = Transform.getMutable(c.e)
    tr.position = pos
    if (s < 1) tr.rotation = Quaternion.fromEulerDegrees(c.t * 200, c.t * 140, 0)
    if (!c.hit && Math.hypot(pos.x - p.x, pos.z - p.z) < CFG.DEBRIS_HIT_RADIUS && pos.y > p.y - 1 && pos.y < p.y + 2.5) {
      c.hit = true
      fight.hits++
      // Knockback toward the centre (the worst direction to be pushed).
      const d = horiz(p)
      const toC = d > 0.1 ? { x: (CENTER.x - p.x) / d, z: (CENTER.z - p.z) / d } : { x: 0, z: 0 }
      Physics.applyImpulseToPlayer(v3(toC.x, CFG.DEBRIS_KNOCK_UP, toC.z), CFG.DEBRIS_KNOCK * forceScale())
    }
  }
  const done = chunks.filter((c) => c.t >= flight + CFG.DEBRIS_LINGER_SECONDS)
  for (const c of done) {
    engine.removeEntity(c.e)
    engine.removeEntity(c.marker)
  }
  chunks = chunks.filter((c) => c.t < flight + CFG.DEBRIS_LINGER_SECONDS)

  if (fight.phase !== 'fight') return
  fight.debrisTimer -= dt
  if (fight.debrisTimer <= 0) {
    throwDebris(p)
    fight.debrisTimer = Math.max(CFG.DEBRIS_INTERVAL_MIN, CFG.DEBRIS_INTERVAL - CFG.DEBRIS_INTERVAL_STEP_PER_MIN * minute())
  }
}

function clearDebris() {
  for (const c of chunks) {
    engine.removeEntity(c.e)
    engine.removeEntity(c.marker)
  }
  chunks = []
}

// ---------------------------------------------------------------- anchors / core
function updateAnchors(dt: number) {
  if (fight.phase !== 'fight') return
  for (const side of SIDES) {
    if (isChained(side)) continue
    if (fight.onAnchor[side]) {
      fight.hold[side] += dt
      if (fight.hold[side] >= CFG.ANCHOR_HOLD_SECONDS) {
        fight.hold[side] = CFG.ANCHOR_HOLD_SECONDS
        chainArm(side)
      }
    } else fight.hold[side] = 0
  }
  if (!fight.coreOpen && SIDES.every(isChained)) {
    fight.coreOpen = true
    openChest()
  }
}

// ---------------------------------------------------------------- setup
export function setupFight() {
  AvatarLocomotionSettings.createOrReplace(engine.PlayerEntity, CFG.LOCOMOTION)

  for (const side of SIDES) {
    const a = anchorPos(side)
    zone(v3(a.x, a.y + 1.25, a.z), v3(3, 2.5, 3), {
      enter: (who) => isMe(who) && (fight.onAnchor[side] = true),
      exit: (who) => isMe(who) && (fight.onAnchor[side] = false)
    })
  }

  // The core: a trigger in front of the open chest. Dive-glide into it from the rim.
  const coreZoneCentre = v3(CORE_POS.x, CORE_POS.y, CORE_POS.z - 1.5)
  zone(coreZoneCentre, v3(5, 5, 3.5), {
    enter: (who) => isMe(who) && fight.phase === 'fight' && fight.coreOpen && win()
  })

  engine.addSystem((dt) => {
    updateColossus(dt)
    const p = playerPos()
    const d = horiz(p)

    // Fell off the outside of the bowl: back to the start platform.
    oobCooldown = Math.max(0, oobCooldown - dt)
    if (d > ARENA_R + 0.5 && p.y < RIM.top - 3 && oobCooldown <= 0 && fight.phase !== 'dead') {
      oobCooldown = 2
      teleportToStart()
    }

    switch (fight.phase) {
      case 'idle':
        if (d < START_R) startFight()
        break
      case 'fight':
        fight.remaining -= dt
        fight.elapsed += dt
        if (fight.remaining <= 0) startCollapse()
        break
      case 'collapse':
        fight.phaseT += dt
        if (fight.phaseT >= CFG.COLLAPSE_SECONDS) die('Time ran out. The sinkhole collapsed.')
        break
      case 'dead':
        fight.phaseT += dt
        if (fight.phaseT >= CFG.DEATH_SCREEN_SECONDS) restart()
        return
      case 'won':
        return
    }

    if (active()) {
      updatePit(dt, p, d)
      updateAnchors(dt)
      // Backup for the core trigger in case TriggerArea misses a fast glide.
      if (fight.phase === 'fight' && fight.coreOpen && Vector3.distance(p, coreZoneCentre) < 2.2) win()
    }
    // updatePit/win may have ended the fight this frame: don't re-apply the pull.
    if (!active() && fight.phase !== 'idle') return
    updateDebris(dt, p)
    pullTimer -= dt
    if (pullTimer <= 0) {
      pullTimer = CFG.PULL_UPDATE_SECONDS
      updatePull(p, d)
    }
  })
}
