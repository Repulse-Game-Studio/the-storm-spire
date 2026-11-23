// Fight flow: idle → fight → dead | won, the 5:00 clock, bell tolls, slam scheduling,
// wave hits (HP + knockback impulse), seed delivery into the bell, death and restart.
import { AudioSource, engine, InputModifier, Physics, Transform } from '@dcl/sdk/ecs'
import { Quaternion } from '@dcl/sdk/math'
import { movePlayerTo } from '~system/RestrictedActions'
import { Arena, BELL_SOUND } from './arena'
import { COLORS, paint, playerPos, rgb, v3, zone } from './lib'
import { carrying, clearSeeds, consumeSeed, updateSeeds } from './seeds'
import { CENTER, START, TUNING as T, tuning } from './tuning'
import { clearWaves, queueSlam, updateWaves } from './waves'

export type Phase = 'idle' | 'fight' | 'dead' | 'won'

export const fight = {
  phase: 'idle' as Phase,
  remaining: T.FIGHT_SECONDS,
  hp: T.MAX_HP,
  seeds: 0,
  deathReason: '',
  flash: { text: '', t: 0, toll: false },
  hits: 0
}

let arena: Arena
let invuln = 0
let slamTimer = 0
let tollBucket = 0
let armed = false // must be seen outside the arena before stepping in starts a fight
let ringT = -1 // bell swing/glow time, -1 = still
let pulseT = -1

export const fmtTime = (s: number) => {
  const c = Math.max(0, Math.ceil(s))
  return `${Math.floor(c / 60)}:${String(c % 60).padStart(2, '0')}`
}

const flash = (text: string, seconds = 2, toll = false) => (fight.flash = { text, t: seconds, toll })

// Difficulty from seeds delivered.
export const waveSpeed = () => T.WAVE_SPEED + T.WAVE_SPEED_PER_SEED * fight.seeds
export const slamInterval = () => Math.max(T.WAVE_INTERVAL_MIN, T.WAVE_INTERVAL - T.WAVE_INTERVAL_PER_SEED * fight.seeds)
export const wavesPerSlam = () => Math.min(T.ROOT_COUNT, Math.floor(T.WAVES_PER_SLAM + T.WAVES_PER_SLAM_PER_SEED * fight.seeds))
export const inRush = () => fight.phase === 'fight' && fight.remaining <= T.FINAL_RUSH_SECONDS

function ringBell(withPulse: boolean) {
  ringT = 0
  paint(arena.bell, COLORS.bronze, true, 3)
  if (withPulse) pulseT = 0
  AudioSource.playSound(arena.bell, BELL_SOUND, true)
}

function lockMovement(on: boolean) {
  if (on) InputModifier.createOrReplace(engine.PlayerEntity, { mode: InputModifier.Mode.Standard({ disableAll: true }) })
  else InputModifier.deleteFrom(engine.PlayerEntity)
}

export function startFight() {
  if (fight.phase !== 'idle') return
  fight.phase = 'fight'
  fight.remaining = T.FIGHT_SECONDS
  tollBucket = Math.ceil(fight.remaining / T.TOLL_EVERY_SECONDS)
  slamTimer = 1.5
  flash('THE BELLROOT AWAKENS', 2.5)
}

function die(reason: string) {
  fight.phase = 'dead'
  fight.deathReason = reason
  clearWaves()
  clearSeeds()
  lockMovement(true)
  ringBell(true)
}

function win() {
  fight.phase = 'won'
  clearWaves()
  clearSeeds()
  ringBell(true)
}

/** Death/win screen button: teleport back to the start and reset everything. */
export function restart() {
  clearWaves()
  clearSeeds()
  lockMovement(false)
  fight.phase = 'idle'
  fight.remaining = T.FIGHT_SECONDS
  fight.hp = T.MAX_HP
  fight.seeds = 0
  fight.hits = 0
  fight.deathReason = ''
  fight.flash = { text: '', t: 0, toll: false }
  invuln = 0
  armed = false
  void movePlayerTo({ newRelativePosition: v3(START.x, START.y + 1, START.z), cameraTarget: v3(CENTER.x, 8, CENTER.z) })
}

/** Debug: jump the clock to the final stretch (starts the fight if needed). */
export function skipTimer() {
  if (fight.phase === 'idle') startFight()
  if (fight.phase !== 'fight') return
  fight.remaining = T.DEBUG_SKIP_TO_SECONDS
  tollBucket = Math.ceil(fight.remaining / T.TOLL_EVERY_SECONDS)
}

function deliver() {
  if (fight.phase !== 'fight' || !consumeSeed()) return
  fight.seeds++
  ringBell(false)
  if (fight.seeds >= T.SEEDS_TO_WIN) return win()
  flash(`SEED ${fight.seeds}/${T.SEEDS_TO_WIN} — the roots grow angrier`, 2.5)
}

function scheduleSlams(dt: number) {
  slamTimer -= dt
  if (slamTimer > 0) return
  const rush = inRush()
  const count = rush ? T.RUSH_ROOTS : wavesPerSlam()
  slamTimer = rush ? T.RUSH_INTERVAL : slamInterval()
  const roots = [...Array(T.ROOT_COUNT).keys()].sort(() => Math.random() - 0.5).slice(0, count)
  for (const r of roots) queueSlam(r, waveSpeed())
}

export function setupFight(a: Arena) {
  arena = a

  // Drop zone: the hollow just above the bell. Landing in it with a seed rings the bell.
  const inner = T.TRUNK_INNER_RADIUS * 1.4
  zone(v3(CENTER.x, T.BELL_TOP + 2, CENTER.z), v3(inner, 4, inner), {
    enter: (who) => who === (engine.PlayerEntity as number) && deliver()
  })

  engine.addSystem((dt) => {
    const p = playerPos()
    const feet = v3(p.x, p.y - T.PLAYER_FEET_OFFSET, p.z)
    const dist = Math.hypot(p.x - CENTER.x, p.z - CENTER.z)

    if (fight.flash.t > 0) fight.flash.t -= dt
    if (invuln > 0) invuln -= dt

    if (fight.phase === 'idle') {
      if (dist > T.ARENA_RADIUS + 1) armed = true
      else if (armed && dist < T.ARENA_RADIUS) startFight()
    }

    if (fight.phase === 'fight') {
      fight.remaining -= dt
      const bucket = Math.ceil(fight.remaining / T.TOLL_EVERY_SECONDS)
      if (fight.remaining > 0 && bucket < tollBucket) {
        tollBucket = bucket
        ringBell(true)
        flash(`THE BELL TOLLS · ${fmtTime(fight.remaining)} left`, 2.5, true)
      }
      if (fight.remaining <= 0) die('The final toll. Time ran out.')
    }

    if (fight.phase === 'fight') {
      scheduleSlams(dt)
      if (updateSeeds(dt, feet, true)) flash('SEED! Climb the branches and glide into the bell', 3)
    }

    const hit = updateWaves(dt, feet, fight.phase === 'fight' && invuln <= 0)
    if (hit) {
      fight.hp--
      fight.hits++
      invuln = T.INVULN_SECONDS
      const away = v3(feet.x - hit.x, 0, feet.z - hit.z)
      const len = Math.hypot(away.x, away.z) || 1
      Physics.applyImpulseToPlayer(v3(away.x / len, T.KNOCKBACK_UP, away.z / len), T.KNOCKBACK_IMPULSE * tuning.push)
      if (fight.hp <= 0) die('The roots shook you apart.')
      else flash(`HIT! ${fight.hp} HP left`, 1.2)
    }

    animateBell(dt)
  })
}

function animateBell(dt: number) {
  if (ringT >= 0) {
    ringT += dt
    const swing = 8 * Math.sin(ringT * 7) * Math.exp(-ringT * 1.2)
    Transform.getMutable(arena.bellPivot).rotation = Quaternion.fromEulerDegrees(swing, 0, swing * 0.5)
    if (ringT > 3) {
      ringT = -1
      Transform.getMutable(arena.bellPivot).rotation = Quaternion.Identity()
      paint(arena.bell, COLORS.bronze)
    }
  }
  if (pulseT >= 0) {
    pulseT += dt
    const k = pulseT / 1.8
    const s = 2 + k * 60
    Transform.getMutable(arena.pulse).scale = v3(s, s, s)
    // Fade in 6 steps so we don't create a new material every frame.
    paint(arena.pulse, rgb(1, 0.8, 0.3, (0.35 * Math.ceil((1 - k) * 6)) / 6), true)
    if (k >= 1) {
      pulseT = -1
      Transform.getMutable(arena.pulse).scale = v3(0, 0, 0)
    }
  }
}

export const isCarrying = carrying
