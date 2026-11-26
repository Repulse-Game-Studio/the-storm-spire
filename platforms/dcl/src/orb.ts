// Storm Orb: the boss's glow gathers into an orb, which homes on your chest with a limited turn rate. A pulsing
// ring under you marks the target. Press F (Grounding Ward; `run.wardLeft > 0`, driven by player.ts) as it reaches
// you to send it back into the boss (stormHooks.parry), or sidestep. The boss holds still for the wind-up. An orb
// that bursts on the floor splashes (stormrules.orbBlast).
// Looks: each orb is a glow sprite (glow.ts) on a carrier entity that also holds its comet trail (vfx.ts); the
// target ring is the ring texture laid flat.
import { engine, Entity, Transform } from '@dcl/sdk/ecs'
import { orbTrailFor, popFx, setOrbTrail } from './vfx'
import { clamp, dist3, hide, norm, place, playerChest, playerFeet, v3, V3 } from './lib'
import { flat, glowPlane, tint } from './glow'
import { surfaceAt } from './level'
import { eye, eyePos } from './sentinel'
import { popSkill, run } from './state'
import { sfx } from './sfx'
import { HUE } from './palette'
import { hold, phase, stormHooks, teleT } from './stormkit'
import { orbBlast } from '@shared/spire/stormrules'
import { T } from '@shared/spire/tuning'

// Magenta = the Storm Orb (palette.ts); parried, it turns gold (yours).
const COL = {
  orb: HUE.orb,
  orbBack: HUE.you,
  target: HUE.orb
}

type Orb = {
  e: Entity // the carrier: moved and scaled; its children are the glow sprite and the trail
  glow: Entity
  trail: Entity[] // comet trail emitters, children of e (vfx.ts)
  state: 'off' | 'wait' | 'windup' | 'fly' | 'back'
  t: number
  wait: number
  windup: number
  side: number // sideways offset (m) of where it gathers on the boss, so a throw's orbs don't overlap
  pos: V3
  dir: V3
  travel: number
}
const orbs: Orb[] = []
let targetRing: Entity
// The landing blast: a magenta shock ring on the floor per orb, growing to ORB_BLAST_RADIUS, then fading.
const blasts: { e: Entity; at: V3; t: number }[] = []

export function setupOrb() {
  for (let i = 0; i < 4; i++) {
    const e = engine.addEntity()
    place(e, v3(0, -20, 0), v3(0, 0, 0))
    const glow = glowPlane('glow', COL.orb, { glow: 2.5, billboard: 'all' })
    const G = T.ORB_GLOW_SIZE
    Transform.createOrReplace(glow, { parent: e, position: v3(0, 0, 0), scale: v3(G, G, G), rotation: { x: 0, y: 0, z: 0, w: 1 } })
    orbs.push({
      e,
      glow,
      trail: orbTrailFor(e),
      state: 'off',
      t: 0,
      wait: 0,
      windup: 0,
      side: 0,
      pos: v3(0, 0, 0),
      dir: v3(0, 0, 1),
      travel: 0
    })
  }
  targetRing = glowPlane('ring', COL.target, { alpha: 0.8, glow: 1.5 })
  for (let i = 0; i < 4; i++) blasts.push({ e: glowPlane('ring', COL.orb, { alpha: 0.9, glow: 2.5 }), at: v3(0, 0, 0), t: 0 })
}

export const orbBusy = () => orbs.some((o) => o.state !== 'off')
const charging = () => orbs.some((o) => o.state === 'wait' || o.state === 'windup')

export function resetOrb() {
  for (const o of orbs) {
    o.state = 'off'
    hide(o.e)
    setOrbTrail(o.trail, false)
  }
  if (targetRing) hide(targetRing)
  for (const b of blasts) {
    b.t = 0
    hide(b.e)
  }
  hold('orb', false)
}

/**
 * Throw this phase's orbs one after the other: the first launches when its wind-up (the telegraph) ends, each next
 * one ORB_STAGGER later, after its own short wind-up. Each aims at you when it launches, so they come from different
 * angles if you move.
 */
export function startOrb() {
  const n = Math.max(1, phase().orbs)
  const first = teleT(T.ORB_WINDUP)
  let k = 0
  for (const o of orbs) {
    if (k >= n) break
    if (o.state !== 'off') continue
    o.state = 'wait'
    o.t = 0
    tint(o.glow, COL.orb, 1, 2.5) // magenta again if it was last parried (gold)
    o.windup = k === 0 ? first : Math.min(first, T.ORB_FOLLOW_WINDUP)
    o.wait = k === 0 ? 0 : first + k * T.ORB_STAGGER - o.windup // launches at first + k × stagger
    o.side = k === 0 ? 0 : (k % 2 ? 1 : -1) * T.ORB_SIDE
    k++
  }
  if (!k) return
  hold('orb', true)
  sfx('warn') // the cast bar (storm.ts) carries the HUD line
}

/** Where an orb gathers: on the boss's core sphere, on the side facing you, `side` m to the side. */
function mouth(chest: V3, side: number): V3 {
  const e = eyePos()
  const d = norm(chest.x - e.x, chest.y - e.y, chest.z - e.z)
  const k = T.EYE_RADIUS * eye.scale + T.ORB_SIZE * 0.5
  const h = Math.hypot(d.x, d.z) || 1
  return v3(e.x + d.x * k + (-d.z / h) * side, e.y + d.y * k, e.z + d.z * k + (d.x / h) * side)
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
      o.pos = mouth(chest, o.side)
      const s = T.ORB_SIZE * (0.3 + 0.7 * k)
      const t = Transform.getMutable(o.e)
      t.position = o.pos
      t.scale = v3(s, s, s)
      if (o.t >= o.windup) {
        o.state = 'fly'
        o.t = 0
        o.travel = 0
        o.dir = norm(chest.x - o.pos.x, chest.y - o.pos.y, chest.z - o.pos.z)
        tint(o.glow, COL.orb, 1, 2.5)
        setOrbTrail(o.trail, true)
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
        tint(o.glow, COL.orbBack, 1, 3)
        setOrbTrail(o.trail, true, HUE.you)
        popFx(o.pos)
        sfx('parry')
        popSkill('parry')
        stormHooks.parried()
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
        setOrbTrail(o.trail, false)
      } else if (dist3(o.pos, h) <= T.EYE_RADIUS * eye.scale) {
        o.state = 'off'
        hide(o.e)
        setOrbTrail(o.trail, false)
        popFx(h)
        stormHooks.parry(h)
      }
    }
  }
  updateBlasts(dt)
  if (!charging()) hold('orb', false)
  // Pulsing target ring under you while an orb is coming.
  if (targeted) {
    const f = playerFeet()
    const y = surfaceAt(f.x, f.z, f.y + 0.5)
    const s = 2.1 + 0.3 * Math.sin(clock * 12)
    flat(targetRing, v3(f.x, Math.max(y, f.y - 3) + 0.05, f.z), 0, s, s)
  } else hide(targetRing)
}

function burst(o: Orb, direct: boolean) {
  o.state = 'off'
  hide(o.e)
  setOrbTrail(o.trail, false)
  popFx(o.pos, HUE.orb)
  sfx('pop')
  startBlast(o.pos)
  const hit = orbBlast(o.pos, playerChest(), playerFeet(), direct, T.ORB_SPLASH_RADIUS, T.ORB_BLAST_RADIUS, T.ORB_SPLASH_HEIGHT)
  if (hit === 'full') stormHooks.hurt(T.ORB_DAMAGE, o.pos, T.ORB_KNOCK, 'A storm orb blew you off your feet.')
  else if (hit === 'splash') stormHooks.hurt(T.ORB_SPLASH_DAMAGE, o.pos, T.ORB_SPLASH_KNOCK, "A storm orb's blast caught you.")
}

/** The shock ring where an orb burst, on the floor under it. */
function startBlast(at: V3) {
  const b = blasts.find((x) => x.t <= 0) ?? blasts[0]
  b.at = v3(at.x, surfaceAt(at.x, at.z, at.y + 0.5) + 0.06, at.z)
  b.t = T.ORB_BLAST_SECONDS * 2 // grows for the first half, fades over the second
}

function updateBlasts(dt: number) {
  for (const b of blasts) {
    if (b.t <= 0) continue
    b.t = Math.max(0, b.t - dt)
    if (b.t <= 0) {
      hide(b.e)
      continue
    }
    const age = T.ORB_BLAST_SECONDS * 2 - b.t
    const grow = Math.min(1, age / T.ORB_BLAST_SECONDS)
    const fade = Math.min(1, b.t / T.ORB_BLAST_SECONDS)
    // The ring texture's bright band sits near its edge, so its diameter is about twice the blast radius.
    const s = 2 * T.ORB_BLAST_RADIUS * (0.3 + 0.7 * grow) * 1.1
    flat(b.e, b.at, 0, s, s)
    tint(b.e, COL.orb, 0.9 * fade, 2.5 * fade)
  }
}

/** Rotate unit vector `a` towards unit vector `b` by at most `maxRad`. */
function turnTowards(a: V3, b: V3, maxRad: number): V3 {
  const dot = clamp(a.x * b.x + a.y * b.y + a.z * b.z, -1, 1)
  const ang = Math.acos(dot)
  if (ang <= maxRad || ang < 1e-4) return b
  const k = maxRad / ang
  return norm(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k)
}
