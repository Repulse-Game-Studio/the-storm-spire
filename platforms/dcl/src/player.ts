// The player's side of the fight (the Beacon-keeper): input (free keys only), aim (Lance and Dash), the five
// abilities, the pooled Sunspark projectiles the wisps fire (fireSunspark, called only by companion.ts: you can't
// shoot), damage taken (i-frames, ward block, Second Wind), healing and the rune stomp check.
// The Sentinel is a sphere (eyePos, EYE_RADIUS × eye.scale); its pupil (sentinelHit 'core') is the weak spot.
//
// Free inputs (Decentraland reserves WASD, Shift, Space and right mouse). LMB is unbound.
//   E    IA_PRIMARY   Talent tray: tap = next card, hold = take it. End screen: Retry
//   F    IA_SECONDARY Grounding Ward (parry). End screen: Back to start
//   1    IA_ACTION_3  Beacon Lance (hold to charge, release)
//   2    IA_ACTION_4  Gale Dash
//   3    IA_ACTION_5  Dawnbreak
//   4    IA_ACTION_6  Storm Tonic
import { engine, Entity, InputAction, inputSystem, Physics, PointerEventType, Transform } from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { addHooks, aliveShards, damageShard, shardCenter, Shardling, shardlings } from './adds'
import { climb, climbHooks } from './climb'
import { emberBurst, glintBurst, pulse, rise, shardBurst } from './fx'
import { BLOCKERS, TIER_Y } from '@shared/spire/layout'
import { clearRune, Rune, runes, solidAt, surfaceAt } from './level'
import { segmentBlocked } from '@shared/spire/rules'
import { eye, eyePos, sentinelHit } from './sentinel'
import { stormHooks } from './storm'
import { box, clamp, dist2d, dist3, hide, lookAt, norm, playerChest, playerFeet, rgb, sphere, tuning, v3, V3 } from './lib'
import {
  cdTotal,
  dmgMul,
  grantXp,
  nextPick,
  pickTalent,
  rollCrit,
  stompMul,
  unlocked,
  wardWindow
} from './progression'
import { flash, hud, hurtFeed, healFeed, popSkill, run, say } from './state'
import { sfx } from './sfx'
import { AbilityId, T } from '@shared/spire/tuning'

const COL = {
  spark: rgb(1, 0.85, 0.3),
  ward: rgb(1, 0.82, 0.35, 0.28), // gold: yours (palette.ts)
  lance: rgb(1, 0.6, 0.2),
  orb: rgb(1, 0.8, 0.35),
  sun: rgb(1, 0.95, 0.6)
}

/** Hooks into fight.ts (set at startup). */
export const playerHooks = {
  damageBoss: (_amount: number, _kind: string, _at: V3, _crit: boolean, _weak: boolean) => {},
  die: (_reason: string) => {},
  canAct: () => false,
  endScreen: () => false, // the win / death screen is up (E retries, F goes back to start)
  retry: () => {},
  restart: () => {}
}

// ---------------- Aim ----------------

export type Aim = { origin: V3; dir: V3 }
/** What a Sunspark bolt homes onto (null = flies straight). For a Shardling it follows the add, for the eye `point`. */
export type SparkTarget = { kind: 'boss' | 'shard'; point: V3; shard?: Shardling } | null
type Target = SparkTarget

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

type Bolt = { e: Entity; active: boolean; pos: V3; dir: V3; travel: number; dmg: number; target: Target; pierce: boolean; pierced: Shardling[] }
const bolts: Bolt[] = []

let wardFx: Entity
let orb: Entity
let lanceBeam: Entity
let sunOrb: Entity
const sun = { t: -1 }

export function setupPlayer() {
  for (let i = 0; i < 18; i++) {
    bolts.push({
      e: box(v3(0, -20, 0), v3(0, 0, 0), COL.spark, { glow: true, intensity: 3 }),
      active: false,
      pos: v3(0, 0, 0),
      dir: v3(0, 0, 1),
      travel: 0,
      dmg: 0,
      target: null,
      pierce: false,
      pierced: []
    })
  }
  wardFx = sphere(v3(0, -20, 0), v3(0, 0, 0), COL.ward, { glow: true, intensity: 1 })
  orb = box(v3(0, -20, 0), v3(0, 0, 0), COL.orb, { glow: true, intensity: 3 })
  lanceBeam = box(v3(0, -20, 0), v3(0, 0, 0), COL.lance, { glow: true, intensity: 3 })
  sunOrb = sphere(v3(0, -20, 0), v3(0, 0, 0), COL.sun, { glow: true, intensity: 3 })

  addHooks.hurt = (amount, from, knock, reason) => hurtPlayer(amount, from, knock, reason)
  stormHooks.hurt = (amount, from, knock, reason, dot) => hurtPlayer(amount, from, knock, reason, dot)
  stormHooks.parried = onParry
  climbHooks.hurt = (amount, from, knock, reason, dot) => hurtPlayer(amount, from, knock, reason, dot)
}

export function resetPlayer() {
  for (const b of bolts) {
    b.active = false
    hide(b.e)
  }
  hide(wardFx)
  hide(orb)
  hide(lanceBeam)
  hide(sunOrb)
  sun.t = -1
  air.peak = 0
  air.grounded = true
}

function fireBolt(origin: V3, dir: V3, dmg: number, target: Target) {
  const b = bolts.find((k) => !k.active)
  if (!b) return
  b.active = true
  b.pos = v3(origin.x, origin.y, origin.z)
  b.dir = dir
  b.travel = 0
  b.dmg = dmg
  b.target = target
  b.pierce = run.talents.piercing > 0 // Piercing Light: through Shardlings, on to the eye
  b.pierced = []
  const t = Transform.getMutable(b.e)
  t.position = b.pos
  const s = T.SPARK_SIZE
  t.scale = v3(s * 0.7, s * 0.7, s * 1.8)
  t.rotation = lookAt(b.pos, v3(b.pos.x + dir.x, b.pos.y + dir.y, b.pos.z + dir.z))
  run.stats.wispShots++
}

function updateBolts(dt: number) {
  for (const b of bolts) {
    if (!b.active) continue
    // Its Shardling is gone: a piercing bolt flies on to the eye, any other one flies straight.
    if (b.target && b.target.kind === 'shard' && (!b.target.shard || b.target.shard.state === 'off'))
      b.target = b.pierce && !eye.dead ? { kind: 'boss', point: eyePos() } : null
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
      // Cover works both ways: the shelters stop your spells too (Ruling K).
      if (segmentBlocked(prev, b.pos, BLOCKERS)) {
        emberBurst(b.pos, 2, 0.8)
        done = true
        break
      }
      for (const w of shardlings) {
        if (w.state === 'off' || w.state === 'emerge' || b.pierced.includes(w)) continue
        if (dist3(b.pos, shardCenter(w)) <= T.SHARD_HIT_RADIUS) {
          const crit = rollCrit()
          damageShard(w, b.dmg * (crit ? T.CRIT_MUL : 1), crit)
          if (crit) run.stats.crits++
          run.stats.wispHits++
          emberBurst(b.pos, 3, 1)
          sfx('hit')
          if (b.pierce) {
            // Piercing Light: keep flying; a bolt that was chasing this add goes on to the eye.
            b.pierced.push(w)
            if (b.target && b.target.shard === w) b.target = eye.dead ? null : { kind: 'boss', point: eyePos() }
            continue
          }
          done = true
          break
        }
      }
      if (done) break
      const hit = sentinelHit(prev, b.pos)
      if (hit !== 'none') {
        const weak = hit === 'core'
        const crit = weak || rollCrit()
        run.stats.wispHits++
        if (weak) run.stats.weakSpots++
        if (crit) run.stats.crits++
        playerHooks.damageBoss(b.dmg * (crit ? T.CRIT_MUL : 1), 'wisp', b.pos, crit, weak)
        // Soul Siphon: every wisp hit on the eye heals.
        if (run.talents.siphon > 0) heal(T.SIPHON_HEAL * run.talents.siphon, false)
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
      b.active = false
      hide(b.e)
      continue
    }
    const t = Transform.getMutable(b.e)
    t.position = b.pos
    t.rotation = lookAt(b.pos, v3(b.pos.x + b.dir.x, b.pos.y + b.dir.y, b.pos.z + b.dir.z))
  }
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

const ready = (id: AbilityId) => unlocked(id) && run.cooldowns[id] <= 0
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
  fireBolt(origin, first, dmg, target)
  // Forkspark: I adds a bolt on the right, II one on the left too. They home onto the same target.
  for (const sgn of [1, -1].slice(0, run.talents.splitspark)) {
    fireBolt(origin, yawDir(first, sgn * T.SPLIT_SPREAD_DEG), dmg * T.SPLIT_DAMAGE, target)
  }
  sfx('spark')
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
  sfx('charge')
}

function releaseLance() {
  const held = run.lanceCharge
  run.lanceCharge = -1
  hide(orb)
  if (held < T.LANCE_MIN_CHARGE) {
    say('Beacon Lance fizzled: hold 1 a little longer.')
    return
  }
  const k = clamp((held - T.LANCE_MIN_CHARGE) / (T.LANCE_MAX_CHARGE - T.LANCE_MIN_CHARGE), 0, 1)
  const dmg = (T.LANCE_DAMAGE[0] + (T.LANCE_DAMAGE[1] - T.LANCE_DAMAGE[0]) * k) * dmgMul()
  const aim = getAim()
  const target = lanceTarget(aim)
  let dir = aim.dir
  if (target) dir = norm(target.x - aim.origin.x, target.y - aim.origin.y, target.z - aim.origin.z)
  // March along the ray: pierce Shardlings, stop at a shelter, the eye, or inside a pad's slab.
  let end = v3(aim.origin.x + dir.x * T.LANCE_RANGE, aim.origin.y + dir.y * T.LANCE_RANGE, aim.origin.z + dir.z * T.LANCE_RANGE)
  const hitShards = new Set<Shardling>()
  let prev = v3(aim.origin.x, aim.origin.y, aim.origin.z)
  for (let s = 0; s <= T.LANCE_RANGE; s += 0.5) {
    const p = v3(aim.origin.x + dir.x * s, aim.origin.y + dir.y * s, aim.origin.z + dir.z * s)
    if (segmentBlocked(prev, p, BLOCKERS)) {
      end = p
      break
    }
    for (const w of aliveShards()) if (!hitShards.has(w) && dist3(p, shardCenter(w)) <= T.LANCE_WIDTH) hitShards.add(w)
    const hit = sentinelHit(prev, p)
    prev = p
    if (hit !== 'none') {
      end = p
      const weak = hit === 'core'
      const crit = weak || rollCrit()
      if (crit) run.stats.crits++
      if (weak) run.stats.weakSpots++
      run.stats.lanceHits++
      playerHooks.damageBoss(dmg * (crit ? T.CRIT_MUL : 1), 'lance', p, crit, weak)
      break
    }
    if (solidAt(p)) {
      end = p
      break
    }
  }
  for (const w of hitShards) {
    const crit = rollCrit()
    damageShard(w, dmg * 0.6 * (crit ? T.CRIT_MUL : 1), crit)
  }
  // Beam visual.
  const len = dist3(aim.origin, end)
  const th = 0.18 + 0.4 * k
  const t = Transform.getMutable(lanceBeam)
  t.position = v3((aim.origin.x + end.x) / 2, (aim.origin.y + end.y) / 2, (aim.origin.z + end.z) / 2)
  t.rotation = lookAt(aim.origin, end)
  t.scale = v3(th, th, len)
  lanceT = 0.3
  emberBurst(end, 8, 2.5)
  sfx('lance')
  run.stats.lances++
  spend('lance')
}
let lanceT = 0

function castDash() {
  const aim = getAim()
  const h = Math.hypot(aim.dir.x, aim.dir.z) || 1
  const d = v3((aim.dir.x / h) * T.DASH_IMPULSE, T.DASH_UP, (aim.dir.z / h) * T.DASH_IMPULSE)
  Physics.applyImpulseToPlayer(v3(d.x * tuning.push, d.y * tuning.push, d.z * tuning.push))
  run.iframes = Math.max(run.iframes, T.DASH_IFRAMES)
  const f = playerFeet()
  emberBurst(v3(f.x, f.y + 0.6, f.z), 8, 1.5)
  sfx('dash')
  run.stats.dashes++
  spend('dash')
}

function castSunflare() {
  sun.t = 0
  sfx('sunflare')
  run.stats.sunflares++
  spend('sunflare')
}

function updateSun(dt: number) {
  if (sun.t < 0) return
  sun.t += dt
  const k = Math.min(1, sun.t / T.SUNFLARE_WINDUP)
  const top = eyePos() // the sun falls on the eye (it holds its place while the sun falls, so it lands where it is)
  const s = 1 + 3 * (1 - k)
  const t = Transform.getMutable(sunOrb)
  t.position = v3(top.x, top.y + T.SUNFLARE_FROM * (1 - k * k), top.z)
  t.scale = v3(s, s, s)
  if (sun.t >= T.SUNFLARE_WINDUP) {
    sun.t = -1
    hide(sunOrb)
    pulse(v3(top.x, TIER_Y[climb.fightTier] + 0.1, top.z), 30, 0.6, 'sun')
    shardBurst(top, 14, 7)
    emberBurst(top, 12, 6)
    playerHooks.damageBoss(T.SUNFLARE_DAMAGE * dmgMul(), 'sunflare', top, true, false)
    for (const w of aliveShards()) damageShard(w, T.SUNFLARE_ADD_DAMAGE * dmgMul(), false)
  }
}

function drinkTonic() {
  if (run.tonics <= 0) {
    say('No tonics left. Shardlings sometimes drop them.')
    return
  }
  if (run.hp >= run.maxHp) {
    say('Already at full HP.')
    return
  }
  run.tonics--
  run.stats.tonics++
  heal(Math.round(run.maxHp * T.TONIC_HEAL), true)
  sfx('tonic')
  spend('tonic')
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
  if (run.god) return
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

/** The talent tray: tap E = next card, hold E for PICK_HOLD_SECONDS = take it. The fight keeps running. */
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
  if (lanceT > 0) {
    lanceT -= dt
    if (lanceT <= 0) hide(lanceBeam)
  }

  // Ward bubble follows you.
  const chest = playerChest()
  if (run.wardLeft > 0) {
    const t = Transform.getMutable(wardFx)
    const s = 2.6 + 0.4 * (run.wardLeft / wardWindow())
    t.position = v3(chest.x, chest.y + 0.1, chest.z)
    t.scale = v3(s, s, s)
  } else hide(wardFx)

  updateBolts(fdt)
  updateSun(fdt)
  updateStomp()

  // You can't shoot: Sunspark is the wisps' (companion.ts). Every ability needs a running fight.
  const act = playerHooks.canAct()
  if (!act) {
    if (run.lanceCharge >= 0) {
      run.lanceCharge = -1
      hide(orb)
    }
    return
  }
  // Every key press flashes its slot, even on cooldown, so each press is answered.
  for (const [a, id] of KEYS) if (pressed(a)) hud.slotFlash[id] = 0.1
  if (inputSystem.isTriggered(InputAction.IA_SECONDARY, PointerEventType.PET_DOWN)) {
    if (ready('ward')) castWard()
    else lockedOrCooling('ward')
  }
  // Beacon Lance: hold 1, release to fire.
  if (inputSystem.isTriggered(InputAction.IA_ACTION_3, PointerEventType.PET_DOWN)) {
    if (ready('lance') && run.lanceCharge < 0) startLance()
    else if (run.lanceCharge < 0) lockedOrCooling('lance')
  }
  if (run.lanceCharge >= 0) {
    run.lanceCharge += fdt
    const k = Math.min(1, run.lanceCharge / T.LANCE_MAX_CHARGE)
    const aim = getAim()
    const s = 0.15 + 0.45 * k
    const t = Transform.getMutable(orb)
    t.position = v3(aim.origin.x + aim.dir.x * 0.4, aim.origin.y + aim.dir.y * 0.4, aim.origin.z + aim.dir.z * 0.4)
    t.scale = v3(s, s, s)
    t.rotation = Quaternion.fromEulerDegrees(run.lanceCharge * 300, run.lanceCharge * 200, 0)
    const released = inputSystem.isTriggered(InputAction.IA_ACTION_3, PointerEventType.PET_UP) || !inputSystem.isPressed(InputAction.IA_ACTION_3)
    if (released || run.lanceCharge >= T.LANCE_AUTO_RELEASE) releaseLance()
  }
  if (inputSystem.isTriggered(InputAction.IA_ACTION_4, PointerEventType.PET_DOWN)) {
    if (ready('dash')) castDash()
    else lockedOrCooling('dash')
  }
  if (inputSystem.isTriggered(InputAction.IA_ACTION_5, PointerEventType.PET_DOWN)) {
    if (ready('sunflare')) castSunflare()
    else lockedOrCooling('sunflare')
  }
  if (inputSystem.isTriggered(InputAction.IA_ACTION_6, PointerEventType.PET_DOWN)) {
    if (ready('tonic')) drinkTonic()
    else lockedOrCooling('tonic')
  }
}

const KEYS: [InputAction, AbilityId][] = [
  [InputAction.IA_SECONDARY, 'ward'],
  [InputAction.IA_ACTION_3, 'lance'],
  [InputAction.IA_ACTION_4, 'dash'],
  [InputAction.IA_ACTION_5, 'sunflare'],
  [InputAction.IA_ACTION_6, 'tonic']
]

function lockedOrCooling(id: AbilityId) {
  const A = T.ABILITIES[id]
  if (!unlocked(id)) say(`${A.name} unlocks at level ${A.unlock}.`, 1.6)
  else say(`${A.name} is cooling down (${run.cooldowns[id].toFixed(1)} s).`, 1.2)
}
