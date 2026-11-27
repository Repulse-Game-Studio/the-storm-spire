// The player's side of the fight (the Beacon-keeper): input (free keys only), aim (Lance and Dash), the three
// abilities (Grounding Ward, Gale Dash and Beacon Lance, all from the start), the pooled Sunspark projectiles the wisps
// fire (fireSunspark, called only by companion.ts: you can't shoot), damage taken (i-frames, ward block, Second Wind),
// healing and the rune stomp check.
// The Sentinel is hit as a sphere (EYE_RADIUS × eye.scale, just behind its chest core at eyePos); the core
// (sentinelHit 'core') is the weak spot.
//
// Free inputs (Decentraland reserves WASD, Shift, Space and right mouse). LMB is unbound.
//   E    IA_PRIMARY   Talent tray: tap = next card, hold = take it. End screen: Retry
//   F    IA_SECONDARY Grounding Ward (parry). End screen: Back to start
//   1    IA_ACTION_3  Gale Dash
//   2    IA_ACTION_4  Beacon Lance (hold to charge, release)
// Healing: the potions on the tiers (potions.ts), drunk by walking over them. Keys 3 and 4 are unbound.
import { engine, Entity, InputAction, inputSystem, Physics, PointerEventType, Transform } from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { takeTouch, touchHeld, touchUp } from './touch'
import { addHooks, aliveShards, damageShard, hittable, shardCenter, Shardling, shardlings } from './adds'
import { climbHooks } from './climb'
import { emberBurst, glassBurst, glintBurst, pulse, rise } from './fx'
import { boltFx } from './stormkit'
import { cameraPos, glowPlane, ribbon, tint } from './glow'
import { BoltLook, WISP_COLOURS, WISP_LOOK as WL, wispPath } from '@shared/spire/wisplook'
import { prismSplits, swarmMotes } from '@shared/spire/balance'
import { BLOCKERS } from '@shared/spire/layout'
import { clearRune, Rune, runes, solidAt, surfaceAt } from './level'
import { segmentBlocked } from '@shared/spire/rules'
import { eye, eyePos, sentinelHit } from './sentinel'
import { stormHooks } from './storm'
import { box, clamp, dist2d, dist3, hide, lookAt, norm, paint, playerChest, playerFeet, rgb, sphere, tuning, v3, V3 } from './lib'
import {
  burnMax,
  burnPerStack,
  cdTotal,
  dmgMul,
  grantXp,
  lance,
  nextPick,
  pickTalent,
  rollCrit,
  stompMul,
  stormboundLose,
  wardWindow
} from './progression'
import { flash, hud, hurtFeed, healFeed, popSkill, run, say } from './state'
import { sfx } from './sfx'
import { AbilityId, T } from '@shared/spire/tuning'

const COL = {
  spark: rgb(1, 0.85, 0.3),
  ward: rgb(1, 0.82, 0.35, 0.28), // gold: yours (palette.ts)
  slip: rgb(0.85, 1, 0.95, 0.35), // the Slipstream gale trail
  lance: rgb(1, 0.6, 0.2) // the Beacon Lance: its charging orb and beam
}

/** Hooks into fight.ts (set at startup). */
export const playerHooks = {
  /** Returns false when the hit didn't land (the boss is immune during an Overload). */
  damageBoss: (_amount: number, _kind: string, _at: V3, _crit: boolean, _weak: boolean): boolean => false,
  die: (_reason: string) => {},
  canAct: () => false,
  endScreen: () => false, // the win / death screen is up (E retries, F goes back to start)
  retry: () => {},
  restart: () => {}
}

// ---------------- Aim ----------------

export type Aim = { origin: V3; dir: V3 }
/**
 * What a Sunspark bolt homes onto (null = flies straight). For a Shardling it follows the add, for the eye `point`;
 * a 'prop' is something else the wisp may shoot (the practice crystals, practice.ts).
 */
export type SparkTarget = { kind: 'boss' | 'shard' | 'prop'; point: V3; shard?: Shardling; prop?: SparkProp } | null
type Target = SparkTarget

/** A target besides the boss and the Shardlings: it says where it is, whether it's still there, and takes hits. */
export type SparkProp = { centre: () => V3; alive: () => boolean; hit: (at: V3) => void }
/** Every SparkProp a spark can hit (practice.ts registers the practice crystals). */
export const sparkProps: SparkProp[] = []

/**
 * Where a shot goes. Camera mode: from the muzzle (chest, a bit up and forward) towards the point
 * AIM_DISTANCE along the camera's ray, so the crosshair and the bolt agree despite the third-person
 * camera sitting behind and above you. Avatar mode (or no camera Transform): the avatar's facing,
 * kept level.
 */
export function getAim(): Aim {
  const chest = playerChest()
  const cam = Transform.getOrNull(engine.CameraEntity)
  if (run.aimSource === 'camera' && cam) {
    const f = Vector3.rotate(v3(0, 0, 1), cam.rotation)
    const fd = norm(f.x, f.y, f.z)
    const h = Math.hypot(fd.x, fd.z) || 1
    const origin = v3(chest.x + (fd.x / h) * T.MUZZLE_FORWARD, chest.y + T.MUZZLE_UP, chest.z + (fd.z / h) * T.MUZZLE_FORWARD)
    const D = T.AIM_DISTANCE
    const p = cam.position
    const aimAt = v3(p.x + fd.x * D, p.y + fd.y * D, p.z + fd.z * D)
    return { origin, dir: norm(aimAt.x - origin.x, aimAt.y - origin.y, aimAt.z - origin.z) }
  }
  const pt = Transform.getOrNull(engine.PlayerEntity)
  const f = Vector3.rotate(v3(0, 0, 1), pt ? pt.rotation : Quaternion.Identity())
  const dir = norm(f.x, 0, f.z)
  const origin = v3(chest.x + dir.x * T.MUZZLE_FORWARD, chest.y + T.MUZZLE_UP, chest.z + dir.z * T.MUZZLE_FORWARD)
  return { origin, dir }
}

const angleBetween = (a: V3, b: V3) => (Math.acos(clamp(a.x * b.x + a.y * b.y + a.z * b.z, -1, 1)) * 180) / Math.PI

/**
 * Point inside the eye closest to the aim ray (kept within 0.9 × its radius). Aim at the middle and the shot
 * homes into the pupil (it always faces you: a weak-spot crit); aim at the rim and it lands on the glass.
 */
function bossAimPoint(aim: Aim): V3 {
  const C = eyePos()
  const R = T.EYE_RADIUS * eye.scale * 0.9
  const s = Math.max(0, (C.x - aim.origin.x) * aim.dir.x + (C.y - aim.origin.y) * aim.dir.y + (C.z - aim.origin.z) * aim.dir.z)
  const p = v3(aim.origin.x + aim.dir.x * s, aim.origin.y + aim.dir.y * s, aim.origin.z + aim.dir.z * s)
  const d = dist3(p, C)
  if (d <= R) return p
  const k = R / d
  return v3(C.x + (p.x - C.x) * k, C.y + (p.y - C.y) * k, C.z + (p.z - C.z) * k)
}

/** Beacon Lance aim assist: the eye, if it's within AIM_ASSIST_DEG of the crosshair (measured to its sphere's edge). */
function lanceTarget(aim: Aim): V3 | null {
  if (eye.dead) return null
  const C = eyePos()
  const to = norm(C.x - aim.origin.x, C.y - aim.origin.y, C.z - aim.origin.z)
  const slack = (Math.atan2(T.EYE_RADIUS * eye.scale, dist3(C, aim.origin)) * 180) / Math.PI
  return Math.max(0, angleBetween(aim.dir, to) - slack) < T.AIM_ASSIST_DEG ? bossAimPoint(aim) : null
}

// ---------------- Projectiles ----------------

type Bolt = {
  e: Entity
  head: Entity // the fireball / mote sprite
  glint: Entity // the crystal's star-shaped glint
  tail: Entity // the comet tail (a glow stretched behind it)
  look: BoltLook // what it looks like (the wisp's path when it was fired)
  paintKey: string // the colours its entities were last painted with
  age: number // seconds in flight (spin, wobble)
  phase: number // so motes in one volley don't wobble in step
  active: boolean
  pos: V3
  dir: V3
  travel: number
  dmg: number
  size: number // × SPARK_SIZE (overcharged bolts are bigger, Swarm's motes smaller)
  slip: boolean // boosted by the Slipstream trail (once)
  target: Target
  pierce: boolean
  pierced: Shardling[]
}
const bolts: Bolt[] = []
const BOLT_POOL = 40 // Swarm (up to 5 motes) + Forkspark (2) from up to 3 wisps, plus the Updraft Rider volley

let wardFx: Entity
let lanceOrb: Entity // the charge glowing in front of you
let lanceHeld = 0 // seconds the Lance key has been held
// The beam and Fork Lance's forks: glow ribbons (glow.ts), where each runs, and the seconds it has left. [0] = the beam.
type LanceBeam = { e: Entity; from: V3; to: V3; w: number; t: number }
const beams: LanceBeam[] = []
const BEAM_POOL = 1 + T.FORK_COUNT + T.TALENTS.branching.max

// Slipstream: the gale trail a dash leaves (points sampled while it runs; wisp bolts that pass close are boosted).
const slip = { pts: [] as V3[], fx: [] as Entity[], left: 0, sampling: 0, sampleT: 0 }
let dashLeft = 0 // the dash's i-frame window (Shatterstep)
let burnTick = 0 // Sunfire: seconds to the next burn tick …
let burnAcc = 0 // … and the fraction of HP not dealt yet

export function setupPlayer() {
  for (let i = 0; i < BOLT_POOL; i++) {
    bolts.push({
      e: box(v3(0, -20, 0), v3(0, 0, 0), COL.spark, { glow: true, intensity: 3 }), // the Prism crystal
      head: glowPlane('glow', COL.spark, { glow: 4, billboard: 'all' }),
      glint: glowPlane('spark', COL.spark, { glow: 5, billboard: 'all' }),
      tail: glowPlane('glow', COL.spark, { glow: 2.5, alpha: 0.8 }),
      look: 'comet',
      paintKey: '',
      age: 0,
      phase: i * 1.3,
      active: false,
      pos: v3(0, 0, 0),
      dir: v3(0, 0, 1),
      travel: 0,
      dmg: 0,
      size: 1,
      slip: false,
      target: null,
      pierce: false,
      pierced: []
    })
  }
  wardFx = sphere(v3(0, -20, 0), v3(0, 0, 0), COL.ward, { glow: true, intensity: 1 })
  lanceOrb = glowPlane('glow', COL.lance, { glow: 4, billboard: 'all' })
  for (let i = 0; i < BEAM_POOL; i++) beams.push({ e: glowPlane('beam', COL.lance, { glow: 4 }), from: v3(0, 0, 0), to: v3(0, 0, 0), w: 0, t: 0 })
  for (let i = 0; i < T.SLIP_POINTS; i++) slip.fx.push(sphere(v3(0, -20, 0), v3(0, 0, 0), COL.slip, { glow: true, intensity: 1.5 }))
  stormHooks.ground = groundStrike

  addHooks.hurt = (amount, from, knock, reason) => hurtPlayer(amount, from, knock, reason)
  stormHooks.hurt = (amount, from, knock, reason, dot) => hurtPlayer(amount, from, knock, reason, dot)
  stormHooks.parried = onParry
  climbHooks.hurt = (amount, from, knock, reason, dot) => hurtPlayer(amount, from, knock, reason, dot)
}

export function resetPlayer() {
  for (const b of bolts) hideBolt(b)
  hide(wardFx)
  hide(lanceOrb)
  for (const b of beams) {
    hide(b.e)
    b.t = 0
  }
  air.peak = 0
  air.grounded = true
  slip.pts = []
  slip.left = 0
  slip.sampling = 0
  for (const e of slip.fx) hide(e)
  dashLeft = 0
  burnTick = 0
  burnAcc = 0
}

function hideBolt(b: Bolt) {
  b.active = false
  hide(b.e)
  hide(b.head)
  hide(b.glint)
  hide(b.tail)
}

/** Paint a bolt for the wisp's current path (only when its colours changed). */
function dressBolt(b: Bolt) {
  const path = wispPath(run.talents)
  const C = WISP_COLOURS[path]
  b.look = C.look
  const key = `${path}`
  if (key === b.paintKey) return
  b.paintKey = key
  const bolt = rgb(C.bolt[0], C.bolt[1], C.bolt[2])
  const trail = rgb(C.trail[0], C.trail[1], C.trail[2])
  // A comet's head is a soft fireball, a mote a soft dot; a crystal glints.
  tint(b.head, bolt)
  tint(b.glint, trail)
  tint(b.tail, trail)
  if (C.look === 'shard') paint(b.e, rgb(C.bolt[0], C.bolt[1], C.bolt[2], 0.85), true, 3.5)
}

/** Draw a bolt in flight: a fireball with a comet tail, a spinning crystal shard, or a wobbling mote. */
function drawBolt(b: Bolt, cam: V3) {
  const k = T.SPARK_SIZE * b.size * (b.slip ? 1.5 : 1)
  const ahead = v3(b.pos.x + b.dir.x, b.pos.y + b.dir.y, b.pos.z + b.dir.z)
  if (b.look === 'shard') {
    const t = Transform.getMutable(b.e)
    t.position = b.pos
    t.rotation = Quaternion.multiply(lookAt(b.pos, ahead), Quaternion.fromEulerDegrees(0, 0, 45 + b.age * WL.SHARD_SPIN))
    t.scale = v3(k * WL.SHARD_THICK, k * WL.SHARD_THICK, k * WL.SHARD_LEN)
    const g = Transform.getMutable(b.glint)
    g.position = b.pos
    const s = k * 2.2 * (0.8 + 0.4 * Math.abs(Math.sin(b.age * 14 + b.phase)))
    g.scale = v3(s, s, 1)
    return
  }
  let at = b.pos
  if (b.look === 'mote') {
    // Wobble off the flight line (visual only: hits use the true position).
    const side = norm(-b.dir.z, 0, b.dir.x)
    const w = Math.sin(b.age * WL.MOTE_WOBBLE_HZ * Math.PI * 2 + b.phase) * WL.MOTE_WOBBLE
    const u = Math.cos(b.age * WL.MOTE_WOBBLE_HZ * 1.3 * Math.PI * 2 + b.phase) * WL.MOTE_WOBBLE * 0.6
    at = v3(b.pos.x + side.x * w, b.pos.y + u, b.pos.z + side.z * w)
  }
  const head = (b.look === 'mote' ? WL.MOTE_SIZE : WL.COMET_HEAD) * k
  const h = Transform.getMutable(b.head)
  h.position = at
  h.scale = v3(head, head, 1)
  const len = Math.min(b.travel, (b.look === 'mote' ? 0.35 : 1) * WL.COMET_TAIL * (b.slip ? 1.4 : 1))
  if (len < 0.05) return hide(b.tail)
  ribbon(b.tail, v3(at.x - b.dir.x * len, at.y - b.dir.y * len, at.z - b.dir.z * len), at, head * WL.COMET_TAIL_W, cam)
}

function fireBolt(origin: V3, dir: V3, dmg: number, target: Target, size = 1) {
  const b = bolts.find((k) => !k.active)
  if (!b) return
  b.active = true
  b.pos = v3(origin.x, origin.y, origin.z)
  b.dir = dir
  b.travel = 0
  b.dmg = dmg
  b.size = size
  b.slip = false
  b.target = target
  b.pierce = run.talents.piercing > 0 // Piercing Light: through Shardlings, on to the eye
  b.pierced = []
  b.age = 0
  dressBolt(b)
  hide(b.e)
  hide(b.head)
  hide(b.glint)
  hide(b.tail)
  drawBolt(b, cameraPos())
  run.stats.wispShots++
}

function updateBolts(dt: number) {
  const cam = cameraPos()
  for (const b of bolts) {
    if (!b.active) continue
    b.age += dt
    // Its Shardling is gone: a piercing bolt flies on to the eye, any other one flies straight.
    if (b.target && b.target.kind === 'shard' && (!b.target.shard || !hittable(b.target.shard)))
      b.target = b.pierce && !eye.dead ? { kind: 'boss', point: eyePos() } : null
    // Its practice crystal shattered: fly straight on.
    if (b.target && b.target.kind === 'prop' && !b.target.prop?.alive()) b.target = null
    const step = T.SPARK_SPEED * dt
    // Sub-step so fast bolts don't tunnel through a Shardling.
    const n = Math.max(1, Math.ceil(step / 0.6))
    let done = false
    for (let k = 0; k < n && !done; k++) {
      const s = step / n
      // Home in on the assisted target (if it still exists).
      if (b.target) {
        const tp = b.target.kind === 'shard' && b.target.shard ? shardCenter(b.target.shard) : b.target.point
        const want = norm(tp.x - b.pos.x, tp.y - b.pos.y, tp.z - b.pos.z)
        b.dir = turn(b.dir, want, (T.SPARK_TURN_DEG * Math.PI * (dt / n)) / 180)
      }
      const prev = b.pos
      b.pos = v3(b.pos.x + b.dir.x * s, b.pos.y + b.dir.y * s, b.pos.z + b.dir.z * s)
      b.travel += s
      // Slipstream: a bolt passing through the gale trail deals double (once).
      if (!b.slip && slip.left > 0 && slip.pts.some((p) => dist3(p, b.pos) <= T.SLIP_RADIUS)) {
        b.slip = true
        b.dmg *= T.SLIP_MUL
        glintBurst(b.pos, 2, 0.6)
      }
      // Cover works both ways: the shelters stop your spells too.
      if (segmentBlocked(prev, b.pos, BLOCKERS)) {
        emberBurst(b.pos, 2, 0.8)
        done = true
        break
      }
      for (const w of shardlings) {
        if (!hittable(w) || b.pierced.includes(w)) continue
        if (dist3(b.pos, shardCenter(w)) <= T.SHARD_HIT_RADIUS) {
          const crit = rollCrit()
          const dealt = b.dmg * (crit ? T.CRIT_MUL : 1)
          damageShard(w, dealt, crit)
          if (crit) {
            run.stats.crits++
            chainArc(shardCenter(w), dealt, w)
          }
          run.stats.wispHits++
          emberBurst(b.pos, 3, 1)
          sfx('hit')
          if (b.pierce) {
            // Piercing Light: keep flying; a bolt chasing this add goes on to the boss.
            b.pierced.push(w)
            if (b.target && b.target.shard === w) b.target = eye.dead ? null : { kind: 'boss', point: eyePos() }
            continue
          }
          done = true
          break
        }
      }
      if (done) break
      for (const pr of sparkProps) {
        if (!pr.alive() || dist3(b.pos, pr.centre()) > T.PRACTICE_HIT_RADIUS) continue
        pr.hit(b.pos)
        emberBurst(b.pos, 3, 1)
        done = true
        break
      }
      if (done) break
      const hit = sentinelHit(prev, b.pos)
      if (hit !== 'none') {
        const weak = hit === 'core'
        const crit = weak || rollCrit()
        const dealt = b.dmg * (crit ? T.CRIT_MUL : 1)
        if (playerHooks.damageBoss(dealt, 'wisp', b.pos, crit, weak)) {
          run.stats.wispHits++
          // The wisp homes on the core, so its core hits still crit but aren't counted: only the Lance scores weak spots.
          if (crit) run.stats.crits++
        }
        onEyeHit(b.pos, dealt, crit)
        emberBurst(b.pos, crit ? 5 : 3, 1.5)
        done = true
        break
      }
      // Stops inside a pad's slab only, so a shot fired up from a lower tier passes under the pads it doesn't hit.
      if (solidAt(b.pos) || b.travel >= T.SPARK_RANGE) {
        emberBurst(b.pos, 2, 0.8)
        done = true
      }
    }
    if (done) {
      hideBolt(b)
      continue
    }
    drawBolt(b, cam)
  }
}

// ---------------- What a wisp hit sets off (the path, evolutions) ----------------

/** The nearest hittable Shardling within `range` of `at` (horizontal + a height band), not in `skip`. */
function nearestShard(at: V3, range: number, skip: Shardling[] = []): Shardling | null {
  let best: Shardling | null = null
  let bestD = range
  for (const w of shardlings) {
    if (!hittable(w) || skip.includes(w)) continue
    const c = shardCenter(w)
    const d = dist3(at, c)
    if (d <= bestD) {
      bestD = d
      best = w
    }
  }
  return best
}

/** A wisp bolt hit the eye for `dealt`: Soul Siphon, a Sunfire stack, Prism's shards, Chain Spark. */
function onEyeHit(at: V3, dealt: number, crit: boolean) {
  // Soul Siphon: every wisp hit on the eye heals.
  if (run.talents.siphon > 0) heal(T.SIPHON_HEAL * run.talents.siphon, false)
  // Sunfire: one more burn stack, and all of them burn on for SUNFIRE_SECONDS.
  const max = burnMax()
  if (max > 0) {
    run.burnStacks = Math.min(max, run.burnStacks + 1)
    run.burnLeft = T.SUNFIRE_SECONDS
  }
  // Prism: shards split off; each goes to a Shardling near you, else back into the eye.
  const n = prismSplits(run.talents, T)
  if (n > 0) {
    const taken: Shardling[] = []
    const me = playerChest()
    for (let i = 0; i < n; i++) {
      const w = nearestShard(me, T.PRISM_SHARD_RANGE, taken)
      const d = dealt * T.PRISM_SPLIT_DMG
      if (w) {
        taken.push(w)
        boltFx(at, shardCenter(w), 0.12, 0.18, 2)
        damageShard(w, d, false)
      } else {
        glassBurst(at, 2, 1.2)
        playerHooks.damageBoss(d, 'prism', at, false, false)
      }
    }
  }
  if (crit) chainArc(at, dealt, null)
}

/** Chain Spark: a crit arcs on for CHAIN_DMG of its damage to a Shardling near the hit, else the eye. */
function chainArc(at: V3, dealt: number, from: Shardling | null) {
  if (run.talents.chainspark <= 0) return
  const d = dealt * T.CHAIN_DMG
  const w = nearestShard(at, T.CHAIN_RANGE, from ? [from] : [])
  if (w) {
    boltFx(at, shardCenter(w), 0.15, 0.2, 2)
    damageShard(w, d, false)
  } else if (!eye.dead) {
    const e = eyePos()
    boltFx(at, from ? e : v3(e.x + 1.2, e.y + 1.5, e.z), 0.15, 0.2, 2)
    playerHooks.damageBoss(d, 'chain', e, false, false)
  }
}

/** Sunfire: the burn on the eye ticks every SUNFIRE_TICK (fight time), even when the wisp can't see it. */
function updateBurn(fdt: number) {
  if (run.burnStacks <= 0) return
  if (run.flow !== 'fight' || eye.dead) {
    run.burnStacks = 0
    return
  }
  run.burnLeft -= fdt
  burnTick -= fdt
  if (burnTick <= 0) {
    burnTick += T.SUNFIRE_TICK
    burnAcc += run.burnStacks * burnPerStack() * T.SUNFIRE_TICK
    const whole = Math.floor(burnAcc)
    if (whole >= 1) {
      burnAcc -= whole
      const e = eyePos()
      emberBurst(v3(e.x, e.y + 0.6, e.z), 1 + Math.min(3, Math.floor(run.burnStacks / 3)), 1.2)
      playerHooks.damageBoss(whole, 'burn', e, false, false)
    }
  }
  if (run.burnLeft <= 0) {
    run.burnStacks = 0
    burnAcc = 0
  }
}

// ---------------- Slipstream and Shatterstep (Gale Dash upgrades) ----------------

function updateDashTrail(fdt: number) {
  if (dashLeft > 0) {
    dashLeft = Math.max(0, dashLeft - fdt)
    // Shatterstep: every Shardling you pass through while the dash runs shatters.
    if (run.talents.shatterstep > 0) {
      const f = playerFeet()
      for (const w of aliveShards()) {
        if (!hittable(w)) continue
        if (dist2d(f, v3(w.x, 0, w.z)) <= T.SHATTER_RADIUS && Math.abs(w.y - f.y) < 2.5) {
          glassBurst(shardCenter(w), 6, 2)
          damageShard(w, T.SHATTER_DAMAGE, false)
        }
      }
    }
  }
  if (slip.left <= 0) return
  slip.left = Math.max(0, slip.left - fdt)
  if (slip.sampling > 0) {
    slip.sampling -= fdt
    slip.sampleT -= fdt
    if (slip.sampleT <= 0 && slip.pts.length < T.SLIP_POINTS) {
      slip.sampleT = T.SLIP_SAMPLE
      slip.pts.push(playerChest())
    }
  }
  const k = slip.left / T.SLIP_SECONDS
  slip.fx.forEach((e, i) => {
    const p = slip.pts[i]
    if (!p || slip.left <= 0) return hide(e)
    const t = Transform.getMutable(e)
    const s = (0.5 + 0.9 * k) * (1 + 0.15 * Math.sin(slip.left * 9 + i))
    t.position = p
    t.scale = v3(s, s, s)
  })
  if (slip.left <= 0) slip.pts = []
}

function turn(a: V3, b: V3, maxRad: number): V3 {
  const dot = clamp(a.x * b.x + a.y * b.y + a.z * b.z, -1, 1)
  const ang = Math.acos(dot)
  if (ang <= maxRad || ang < 1e-4) return b
  const k = maxRad / ang
  return norm(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k)
}

/** Rotate a direction around +Y by `deg`. */
function yawDir(d: V3, deg: number): V3 {
  const r = Vector3.rotate(d, Quaternion.fromEulerDegrees(0, deg, 0))
  return norm(r.x, r.y, r.z)
}

// ---------------- Abilities ----------------

const ready = (id: AbilityId) => run.cooldowns[id] <= 0
function spend(id: AbilityId) {
  run.cooldowns[id] = run.noCooldowns ? 0 : cdTotal(id)
}

/**
 * THE Sunspark cast (only the wisps call it: companion.ts): one bolt of `dmg` from `origin` straight at the target
 * (or along `fallbackDir` with no target) that keeps homing, plus Forkspark side bolts at SPLIT_DAMAGE. Crits, the
 * pupil weak spot, Piercing Light and Soul Siphon apply in flight (updateBolts).
 */
export function fireSunspark(origin: V3, target: SparkTarget, fallbackDir: V3, dmg: number) {
  const first = target ? norm(target.point.x - origin.x, target.point.y - origin.y, target.point.z - origin.z) : fallbackDir
  // Lightning Rod: a grounded strike overcharges this volley's main bolt (or motes).
  let main = dmg
  let size = 1
  if (run.rodCharges > 0) {
    run.rodCharges--
    main *= T.ROD_MUL
    size = 1.8
    glintBurst(origin, 4, 1)
  }
  const motes = swarmMotes(run.talents, T)
  if (motes > 0) fireFan(origin, target, first, motes, T.SWARM_SPREAD_DEG, main * T.SWARM_MOTE_DMG, size * 0.7)
  else fireBolt(origin, first, main, target, size)
  // Forkspark: I adds a bolt on the right, II one on the left too. They home onto the same target.
  for (const sgn of [1, -1].slice(0, run.talents.splitspark)) {
    fireBolt(origin, yawDir(first, sgn * T.SPLIT_SPREAD_DEG), dmg * T.SPLIT_DAMAGE, target)
  }
  sfx('spark')
}

/** `n` homing bolts of `dmg` fanned evenly across ± `spreadDeg` around `dir` (Swarm's motes, the Updraft Rider volley). */
export function fireFan(origin: V3, target: SparkTarget, dir: V3, n: number, spreadDeg: number, dmg: number, size = 1) {
  for (let i = 0; i < n; i++) {
    const a = n === 1 ? 0 : -spreadDeg + (2 * spreadDeg * i) / (n - 1)
    fireBolt(origin, yawDir(dir, a), dmg, target, size)
  }
}

/** Lightning Rod: a lightning strike (bolt or Skyfall) that catches you while the ward is up is grounded. */
function groundStrike(at: V3): boolean {
  if (run.talents.lightningrod <= 0 || run.wardLeft <= 0 || run.flow !== 'fight') return false
  run.rodCharges = Math.min(T.ROD_MAX, run.rodCharges + 1)
  run.stats.rodStrikes++
  const c = playerChest()
  glintBurst(v3(c.x, c.y + 0.5, c.z), 10, 2)
  boltFx(v3(at.x, at.y + 0.2, at.z), v3(c.x, c.y + 0.4, c.z), 0.25, 0.3, 2)
  sfx('crit')
  say(`GROUNDED! Next wisp bolt x${T.ROD_MUL}${run.rodCharges > 1 ? ` (${run.rodCharges} stored)` : ''}`, 1.6)
  return true
}

function castWard() {
  run.wardLeft = wardWindow()
  sfx('ward')
  spend('ward')
}

function onParry() {
  run.stats.parries++
  run.cooldowns.ward = 0 // a perfect parry refunds the ward
  grantXp(T.PARRY_XP, playerChest())
}

function startLance() {
  run.lanceCharge = 0
  lanceHeld = 0
  sfx('charge')
}

function cancelLance() {
  run.lanceCharge = -1
  hide(lanceOrb)
}

/** Show beam `i` (0 = the Lance, then the forks) from `from` to `to`, `w` wide. */
function showBeam(i: number, from: V3, to: V3, w: number) {
  const b = beams[i]
  if (!b) return
  Object.assign(b, { from, to, w, t: T.LANCE_BEAM_SECONDS })
  tint(b.e, COL.lance, 1, 4)
  ribbon(b.e, from, to, w)
}

/**
 * Release the Lance: a straight beam that pierces Shardlings and stops at cover (Overcharge: not at cover), the eye
 * or a pad's slab. Its form changes it: Stormpiercer hits harder and wider, Fork Lance sends forks to the Shardlings
 * near you (else the eye), Quickdraw charges fast and Rekindle gives cooldown back on an eye hit.
 */
function releaseLance() {
  const held = run.lanceCharge
  cancelLance()
  if (held < T.LANCE_MIN_CHARGE) {
    say(`Beacon Lance fizzled: hold ${T.ABILITIES.lance.key} a little longer.`)
    return
  }
  const k = clamp((held - T.LANCE_MIN_CHARGE) / (T.LANCE_MAX_CHARGE - T.LANCE_MIN_CHARGE), 0, 1)
  const dmg = (T.LANCE_DAMAGE[0] + (T.LANCE_DAMAGE[1] - T.LANCE_DAMAGE[0]) * k) * dmgMul() * lance.dmgMul()
  const widthMul = lance.widthMul()
  const pierce = lance.piercesCover()
  const aim = getAim()
  const target = lanceTarget(aim)
  let dir = aim.dir
  if (target) dir = norm(target.x - aim.origin.x, target.y - aim.origin.y, target.z - aim.origin.z)
  // March along the ray: pierce Shardlings, stop at a shelter, the eye, or inside a pad's slab.
  let end = v3(aim.origin.x + dir.x * T.LANCE_RANGE, aim.origin.y + dir.y * T.LANCE_RANGE, aim.origin.z + dir.z * T.LANCE_RANGE)
  const hitShards = new Set<Shardling>()
  let hitEye = false
  let prev = v3(aim.origin.x, aim.origin.y, aim.origin.z)
  for (let s = 0; s <= T.LANCE_RANGE; s += 0.5) {
    const p = v3(aim.origin.x + dir.x * s, aim.origin.y + dir.y * s, aim.origin.z + dir.z * s)
    if (!pierce && segmentBlocked(prev, p, BLOCKERS)) {
      end = p
      break
    }
    for (const w of aliveShards()) if (hittable(w) && !hitShards.has(w) && dist3(p, shardCenter(w)) <= T.LANCE_WIDTH * widthMul) hitShards.add(w)
    const hit = sentinelHit(prev, p)
    prev = p
    if (hit !== 'none') {
      end = p
      const weak = hit === 'core'
      const crit = weak || rollCrit()
      hitEye = playerHooks.damageBoss(dmg * (crit ? T.CRIT_MUL : 1), 'lance', p, crit, weak)
      if (hitEye) {
        if (crit) run.stats.crits++
        if (weak) run.stats.weakSpots++
        run.stats.lanceHits++
      }
      break
    }
    if (!pierce && solidAt(p)) {
      end = p
      break
    }
  }
  const shardMul = lance.shardMul()
  for (const w of hitShards) {
    const crit = rollCrit()
    damageShard(w, dmg * shardMul * (crit ? T.CRIT_MUL : 1), crit)
  }
  const [w0, w1] = T.LANCE_BEAM_WIDTH
  const width = (w0 + (w1 - w0) * k) * widthMul
  showBeam(0, aim.origin, end, width)
  emberBurst(end, 8, 2.5)
  fireForks(aim.origin, dmg, width, hitShards)
  sfx('lance')
  run.stats.lances++
  spend('lance')
  // Rekindle: an eye hit gives part of the cooldown back.
  const refund = lance.refund()
  if (hitEye && refund > 0) run.cooldowns.lance *= 1 - refund
}

/**
 * Fork Lance: each fork leaps from you to a Shardling within FORK_RANGE (nearest first, the ones the beam missed
 * before the ones it hit), else to the eye. A fork to the eye stops at cover (Overcharge's piercing is Stormpiercer's).
 */
function fireForks(from: V3, dmg: number, width: number, pierced: Set<Shardling>) {
  const n = lance.forks()
  if (n <= 0) return
  const f = playerFeet()
  const near = aliveShards()
    .filter((w) => hittable(w) && dist2d(f, v3(w.x, w.y, w.z)) <= T.FORK_RANGE)
    .sort((a, b) => Number(pierced.has(a)) - Number(pierced.has(b)) || dist2d(f, v3(a.x, a.y, a.z)) - dist2d(f, v3(b.x, b.y, b.z)))
  const each = dmg * lance.forkDmg()
  for (let i = 0; i < n; i++) {
    const w = near[i]
    const crit = rollCrit()
    if (w) {
      const at = shardCenter(w)
      damageShard(w, each * (crit ? T.CRIT_MUL : 1), crit)
      showBeam(1 + i, from, at, width * 0.5)
      continue
    }
    if (eye.dead) break
    const C = eyePos()
    const at = bossAimPoint({ origin: from, dir: norm(C.x - from.x, C.y - from.y, C.z - from.z) })
    if (segmentBlocked(from, at, BLOCKERS)) continue
    if (playerHooks.damageBoss(each * (crit ? T.CRIT_MUL : 1), 'lance', at, crit, false) && crit) run.stats.crits++
    showBeam(1 + i, from, at, width * 0.5)
  }
}

/** The beams fade out (and keep facing the camera); the charge orb sits in front of you, growing and pulsing. */
function updateLanceFx(dt: number) {
  for (const b of beams) {
    if (b.t <= 0) continue
    b.t = Math.max(0, b.t - dt)
    const f = b.t / T.LANCE_BEAM_SECONDS
    if (f <= 0) hide(b.e)
    else {
      ribbon(b.e, b.from, b.to, b.w * (0.4 + 0.6 * f))
      tint(b.e, COL.lance, f, 4 * f)
    }
  }
  if (run.lanceCharge < 0) return
  const k = Math.min(1, run.lanceCharge / T.LANCE_MAX_CHARGE)
  const aim = getAim()
  const s = (0.4 + 1.1 * k) * (k >= 1 ? 1 + 0.15 * Math.sin(run.lanceCharge * 30) : 1)
  const t = Transform.getMutable(lanceOrb)
  t.position = v3(aim.origin.x + aim.dir.x * 0.4, aim.origin.y + aim.dir.y * 0.4, aim.origin.z + aim.dir.z * 0.4)
  t.scale = v3(s, s, s)
}

function castDash() {
  const aim = getAim()
  const h = Math.hypot(aim.dir.x, aim.dir.z) || 1
  const d = v3((aim.dir.x / h) * T.DASH_IMPULSE, T.DASH_UP, (aim.dir.z / h) * T.DASH_IMPULSE)
  Physics.applyImpulseToPlayer(v3(d.x * tuning.push, d.y * tuning.push, d.z * tuning.push))
  run.iframes = Math.max(run.iframes, T.DASH_IFRAMES)
  dashLeft = T.DASH_IFRAMES
  if (run.talents.slipstream > 0) {
    // A fresh gale trail, sampled while the dash runs.
    slip.pts = [playerChest()]
    slip.left = T.SLIP_SECONDS
    slip.sampling = T.DASH_IFRAMES + 0.1
    slip.sampleT = T.SLIP_SAMPLE
  }
  const f = playerFeet()
  emberBurst(v3(f.x, f.y + 0.6, f.z), 8, 1.5)
  sfx('dash')
  run.stats.dashes++
  spend('dash')
}

export function heal(amount: number, show: boolean) {
  const h = Math.min(amount, run.maxHp - run.hp)
  if (h <= 0) return
  const before = run.hp
  run.hp += h
  if (show) {
    const f = playerFeet()
    rise(v3(f.x, f.y + 0.5, f.z), 'heal', 10, 2.5)
    healFeed(before)
    flash(Color4.create(0.2, 1, 0.4, 0.25))
  }
}

// ---------------- Taking damage ----------------

/** Any damage source. `from` = knockback origin (null = none). `dot` = tick damage (no i-frames, no knockback). */
export function hurtPlayer(amount: number, from: V3 | null, knock: number, reason: string, dot = false) {
  if (run.flow !== 'fight') return
  if (!dot && run.iframes > 0) return
  let dmg = amount
  if (run.wardLeft > 0) dmg *= T.WARD_BLOCK
  dmg = Math.round(dmg)
  const f = playerFeet()
  if (!dot) {
    run.iframes = T.HIT_IFRAMES
    run.stats.hitsTaken++
    stormboundLose()
    flash(Color4.create(1, 0.1, 0.05, 0.45))
    sfx('hurt')
    emberBurst(v3(f.x, f.y + 1, f.z), 5, 1.5)
    if (from && knock > 0) Physics.applyKnockbackToPlayer(v3(from.x, from.y, from.z), knock * tuning.push)
  }
  loseHp(dmg, reason)
}

/**
 * Fall damage (wash-back): a flat `amount`, no knockback, not a hit (no hitsTaken, no i-frames), and the ward
 * doesn't halve it. Second Wind still applies.
 */
export function fallDamage(amount: number, reason: string) {
  if (run.flow !== 'fight') return
  const dmg = Math.round(amount)
  flash(Color4.create(1, 0.1, 0.05, 0.45))
  sfx('hurt')
  loseHp(dmg, reason)
}

function loseHp(dmg: number, reason: string) {
  const f = playerFeet()
  if (run.god || run.calm) return
  if (dmg > 0) hurtFeed(run.hp, dmg)
  run.hp -= dmg
  run.stats.damageTaken += dmg
  if (run.hp <= 0) {
    if (run.talents.secondwind > 0 && !run.secondWindUsed) {
      run.secondWindUsed = true
      run.hp = 1
      run.iframes = T.SECONDWIND_IFRAMES
      glintBurst(v3(f.x, f.y + 1, f.z), 10, 2)
      say('SECOND WIND! You cling on at 1 HP.', 3)
      return
    }
    run.hp = 0
    playerHooks.die(reason)
  }
}

// ---------------- Stomps ----------------

const air = { grounded: true, peak: 0, groundY: 0 }
export const airState = air

function updateStomp() {
  const f = playerFeet()
  const g = surfaceAt(f.x, f.z, f.y)
  air.groundY = g
  const grounded = f.y - g < T.GROUND_EPS
  if (!grounded) {
    if (air.grounded) air.peak = f.y
    air.peak = Math.max(air.peak, f.y)
  } else if (!air.grounded) {
    // Landed. A rune under you (on the surface you landed on) + enough drop = stomp.
    const drop = air.peak - g
    if (drop >= T.STOMP_MIN_DROP) {
      for (const r of runes) {
        if (r.active && dist2d(f, v3(r.x, 0, r.z)) <= T.RUNE_RADIUS + 0.35 && Math.abs(g - r.y) < 0.2) stomp(r)
      }
    }
  }
  air.grounded = grounded
}

function stomp(r: Rune) {
  const { x, y, z } = r
  clearRune(r, true)
  run.stats.stomps++
  const crit = rollCrit()
  const dmg = T.RUNE_DAMAGE * dmgMul() * stompMul() * (crit ? T.CRIT_MUL : 1)
  // The rune is wired to the eye: the hit lands on the Sentinel.
  playerHooks.damageBoss(dmg, 'stomp', eyePos(), crit, false)
  popSkill('stomp')
  grantXp(T.RUNE_XP, v3(x, y + 2.8, z))
  flash(Color4.create(1, 0.8, 0.3, 0.25))
  if (run.talents.thunderstep > 0) {
    // Thunderstep: a small ring from the rune that burns Shardlings nearby.
    pulse(v3(x, y + 0.1, z), T.THUNDERSTEP_RADIUS * 2, 0.4)
    for (const w of aliveShards()) {
      if (dist2d(shardCenter(w), v3(x, y, z)) <= T.THUNDERSTEP_RADIUS && Math.abs(w.y - y) < 2)
        damageShard(w, T.THUNDERSTEP_ADD_DAMAGE * dmgMul() * run.talents.thunderstep, false)
    }
  }
}

/** Debug: stomp the first active rune (or report none). */
export function debugStomp() {
  const r = runes.find((k) => k.active)
  if (r) stomp(r)
  else say('No runes up. Use "Runes" first.')
}

// ---------------- Per frame ----------------

const pressed = (a: InputAction) => inputSystem.isTriggered(a, PointerEventType.PET_DOWN)

/** The talent tray: tap E = next card, hold E for PICK_HOLD_SECONDS = take it. The fight is paused meanwhile. */
function updateTray(dt: number) {
  if (run.picks.length === 0) {
    run.pickHold = -1
    return
  }
  if (pressed(InputAction.IA_PRIMARY)) run.pickHold = 0
  if (run.pickHold < 0) return
  if (inputSystem.isPressed(InputAction.IA_PRIMARY)) {
    run.pickHold += dt
    if (run.pickHold >= T.PICK_HOLD_SECONDS) pickTalent(run.pickHighlight)
  } else {
    nextPick() // released before the hold finished: a tap
    run.pickHold = -1
  }
}

/** `dt` real time, `fdt` fight time. */
export function updatePlayer(dt: number, fdt: number) {
  if (playerHooks.endScreen()) {
    if (pressed(InputAction.IA_PRIMARY)) playerHooks.retry()
    else if (pressed(InputAction.IA_SECONDARY)) playerHooks.restart()
    return
  }
  updateTray(dt)

  for (const id of T.ABILITY_ORDER) if (run.cooldowns[id] > 0) run.cooldowns[id] = Math.max(0, run.cooldowns[id] - fdt)
  if (run.iframes > 0) run.iframes = Math.max(0, run.iframes - fdt)
  if (run.wardLeft > 0) run.wardLeft = Math.max(0, run.wardLeft - fdt)

  // Ward bubble follows you.
  const chest = playerChest()
  if (run.wardLeft > 0) {
    const t = Transform.getMutable(wardFx)
    const s = 2.6 + 0.4 * (run.wardLeft / wardWindow())
    t.position = v3(chest.x, chest.y + 0.1, chest.z)
    t.scale = v3(s, s, s)
  } else hide(wardFx)

  updateBolts(fdt)
  updateBurn(fdt)
  updateDashTrail(fdt)
  updateLanceFx(dt)
  updateStomp()

  // You can't shoot: Sunspark is the wisps' (companion.ts). Every ability needs a running fight (a Lance held when
  // the fight stops or the talent tray opens is dropped, with no cooldown spent).
  if (!playerHooks.canAct()) {
    if (run.lanceCharge >= 0) cancelLance()
    return
  }
  // A key, or its square on a touch screen (touch.ts). Every press flashes its slot, even on cooldown, so each press
  // is answered.
  const hit = {} as Record<AbilityId, boolean>
  for (const [a, id] of KEYS) {
    hit[id] = pressed(a) || takeTouch(id)
    if (hit[id]) hud.slotFlash[id] = 0.1
  }
  if (hit.ward) {
    if (ready('ward')) castWard()
    else cooling('ward')
  }
  if (hit.dash) {
    if (ready('dash')) castDash()
    else cooling('dash')
  }
  // Beacon Lance: hold 2 (or its square), release to fire.
  if (hit.lance) {
    if (ready('lance') && run.lanceCharge < 0) startLance()
    else if (run.lanceCharge < 0) cooling('lance')
  }
  if (run.lanceCharge >= 0) {
    run.lanceCharge += fdt * lance.chargeRate() // Quickdraw and Swift Beacon charge it faster
    lanceHeld += fdt // the auto-release goes by real time held, not charge
    const keyUp = inputSystem.isTriggered(InputAction.IA_ACTION_4, PointerEventType.PET_UP) || !inputSystem.isPressed(InputAction.IA_ACTION_4)
    const released = keyUp && !touchHeld('lance')
    if (released || lanceHeld >= T.LANCE_AUTO_RELEASE) {
      releaseLance()
      touchUp('lance') // a lost finger-up (or the auto-release) never leaves the square held
    }
  }
}

const KEYS: [InputAction, AbilityId][] = [
  [InputAction.IA_SECONDARY, 'ward'],
  [InputAction.IA_ACTION_3, 'dash'],
  [InputAction.IA_ACTION_4, 'lance']
]

function cooling(id: AbilityId) {
  say(`${T.ABILITIES[id].name} is cooling down (${run.cooldowns[id].toFixed(1)} s).`, 1.2)
}
