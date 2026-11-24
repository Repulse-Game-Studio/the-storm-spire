// Storm Orb (ported from Tallow's wax glob in attacks.ts): the eye's glow gathers into an orb, which homes
// on your chest with a limited turn rate. A pulsing ring under you marks the target. Press F (Grounding Ward;
// `run.wardLeft > 0`, driven by player.ts exactly as for Tallow's glob) as it reaches you to send it back
// into the eye (stormHooks.parry), or sidestep. The eye holds still for the wind-up.
import { Entity, Transform } from '@dcl/sdk/ecs'
import { floatText, glintBurst, NUM, shardBurst } from './fx'
import { clamp, cylinder, dist2d, dist3, hide, norm, paint, playerChest, playerFeet, rgb, sphere, v3, V3 } from './lib'
import { surfaceAt } from './level'
import { eye, eyePos } from './sentinel'
import { run, setWarning } from './state'
import { sfx } from './sfx'
import { hold, phase, stormHooks, teleT } from './stormkit'
import { T } from './tuning'

const COL = {
  orb: rgb(0.55, 0.8, 1),
  orbBack: rgb(1, 0.9, 0.45),
  target: rgb(0.45, 0.85, 1, 0.4)
}
const FOLLOW_WINDUP = 0.35 // Tallow: wind-up of the 2nd+ orb of a throw (the first carries the telegraph)

type Orb = {
  e: Entity
  state: 'off' | 'wait' | 'windup' | 'fly' | 'back'
  t: number
  wait: number
  windup: number
  pos: V3
  dir: V3
  travel: number
}
const orbs: Orb[] = []
let targetRing: Entity

export function setupOrb() {
  for (let i = 0; i < 4; i++) {
    orbs.push({
      e: sphere(v3(0, -20, 0), v3(0, 0, 0), COL.orb, { glow: true, intensity: 2.5 }),
      state: 'off',
      t: 0,
      wait: 0,
      windup: 0,
      pos: v3(0, 0, 0),
      dir: v3(0, 0, 1),
      travel: 0
    })
  }
  targetRing = cylinder(v3(0, -20, 0), v3(0, 0, 0), COL.target, { glow: true, intensity: 0.8 })
}

export const orbBusy = () => orbs.some((o) => o.state !== 'off')
const charging = () => orbs.some((o) => o.state === 'wait' || o.state === 'windup')

export function resetOrb() {
  for (const o of orbs) {
    o.state = 'off'
    hide(o.e)
  }
  if (targetRing) hide(targetRing)
  hold('orb', false)
}

export function startOrb() {
  const n = Math.max(1, phase().orbs)
  let k = 0
  for (const o of orbs) {
    if (k >= n) break
    if (o.state !== 'off') continue
    o.state = 'wait'
    o.t = 0
    o.wait = k * T.ORB_STAGGER
    o.windup = k === 0 ? teleT(T.ORB_WINDUP) : FOLLOW_WINDUP
    k++
  }
  if (!k) return
  hold('orb', true)
  sfx('warn')
  const parry = run.level >= T.ABILITIES.ward.unlock
  setWarning(
    k > 1 ? `STORM ORBS x${k}` : 'STORM ORB',
    parry ? 'Press F (Grounding Ward) just as it reaches you, or sidestep' : 'Sidestep it! (the Ward unlocks at level 2)',
    teleT(T.ORB_WINDUP) + 0.6,
    'orange'
  )
}

/** Where an orb gathers: on the eye's surface, on the side facing you. */
function mouth(chest: V3): V3 {
  const e = eyePos()
  const d = norm(chest.x - e.x, chest.y - e.y, chest.z - e.z)
  const k = T.EYE_RADIUS * eye.scale + T.ORB_SIZE * 0.5
  return v3(e.x + d.x * k, e.y + d.y * k, e.z + d.z * k)
}

export function updateOrb(dt: number, clock: number) {
  const chest = playerChest()
  let targeted = false
  for (const o of orbs) {
    if (o.state === 'off') continue
    o.t += dt
    if (o.state === 'wait') {
      targeted = true
      if (o.t >= o.wait) {
        o.state = 'windup'
        o.t = 0
      }
    } else if (o.state === 'windup') {
      targeted = true
      const k = Math.min(1, o.t / o.windup)
      o.pos = mouth(chest)
      const s = T.ORB_SIZE * (0.3 + 0.7 * k)
      const t = Transform.getMutable(o.e)
      t.position = o.pos
      t.scale = v3(s, s, s)
      if (o.t >= o.windup) {
        o.state = 'fly'
        o.t = 0
        o.travel = 0
        o.dir = norm(chest.x - o.pos.x, chest.y - o.pos.y, chest.z - o.pos.z)
        paint(o.e, COL.orb, true, 2.5)
        sfx('glob')
      }
    } else if (o.state === 'fly') {
      targeted = true
      const want = norm(chest.x - o.pos.x, chest.y - o.pos.y, chest.z - o.pos.z)
      o.dir = turnTowards(o.dir, want, (T.ORB_TURN_DEG * Math.PI * dt) / 180)
      const step = T.ORB_SPEED * dt
      o.pos = v3(o.pos.x + o.dir.x * step, o.pos.y + o.dir.y * step, o.pos.z + o.dir.z * step)
      o.travel += step
      Transform.getMutable(o.e).position = o.pos
      const d = dist3(o.pos, chest)
      if (run.wardLeft > 0 && d <= T.PARRY_RADIUS) {
        // PARRY: send it back into the eye.
        o.state = 'back'
        o.t = 0
        paint(o.e, COL.orbBack, true, 3)
        glintBurst(o.pos, 8, 2.5)
        sfx('parry')
        floatText(v3(chest.x, chest.y + 1.2, chest.z), 'PARRY!', NUM.parry, 5)
        continue
      }
      if (d <= T.ORB_HIT_RADIUS) {
        burst(o, true)
        continue
      }
      const floor = surfaceAt(o.pos.x, o.pos.z, o.pos.y)
      if (o.pos.y <= floor + 0.25 || o.travel >= T.ORB_MAX_TRAVEL) burst(o, false)
    } else if (o.state === 'back') {
      const h = eyePos()
      const dir = norm(h.x - o.pos.x, h.y - o.pos.y, h.z - o.pos.z)
      const step = T.PARRY_SPEED * dt
      o.pos = v3(o.pos.x + dir.x * step, o.pos.y + dir.y * step, o.pos.z + dir.z * step)
      Transform.getMutable(o.e).position = o.pos
      if (eye.dead || o.t > 4) {
        o.state = 'off'
        hide(o.e)
      } else if (dist3(o.pos, h) <= T.EYE_RADIUS * eye.scale) {
        o.state = 'off'
        hide(o.e)
        glintBurst(h, 10, 3)
        stormHooks.parry(h)
      }
    }
  }
  if (!charging()) hold('orb', false)
  // Pulsing target ring under you while an orb is coming.
  if (targeted) {
    const f = playerFeet()
    const y = surfaceAt(f.x, f.z, f.y + 0.5)
    const s = 1.6 + 0.25 * Math.sin(clock * 12)
    const t = Transform.getMutable(targetRing)
    t.position = v3(f.x, Math.max(y, f.y - 3) + 0.05, f.z)
    t.scale = v3(s, 0.03, s)
  } else hide(targetRing)
}

function burst(o: Orb, direct: boolean) {
  o.state = 'off'
  hide(o.e)
  shardBurst(o.pos, 8, 2)
  glintBurst(o.pos, 4, 1.5)
  sfx('pop')
  const f = playerFeet()
  const chest = playerChest()
  const floorSplash = dist2d(o.pos, f) <= T.ORB_SPLASH_RADIUS * 0.7 && Math.abs(o.pos.y - f.y) < 1.5 // not through a pad above you
  if (direct || dist3(o.pos, chest) <= T.ORB_SPLASH_RADIUS || floorSplash)
    stormHooks.hurt(T.ORB_DAMAGE, o.pos, T.ORB_KNOCK, 'A storm orb blew you off your feet.')
}

/** Rotate unit vector `a` towards unit vector `b` by at most `maxRad`. */
function turnTowards(a: V3, b: V3, maxRad: number): V3 {
  const dot = clamp(a.x * b.x + a.y * b.y + a.z * b.z, -1, 1)
  const ang = Math.acos(dot)
  if (ang <= maxRad || ang < 1e-4) return b
  const k = maxRad / ang
  return norm(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k)
}
