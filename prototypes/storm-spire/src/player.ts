// The player's side of the fight (the Beacon-keeper): input (free keys only), aim, the seven abilities,
// pooled Sunspark projectiles, damage taken (i-frames, ward block, Second Wind), healing and the rune stomp check.
// The Sentinel is a sphere (eyePos, EYE_RADIUS × eye.scale); its pupil (sentinelHit 'core') is the weak spot.
//
// Free inputs (Decentraland reserves WASD, Shift, Space and right mouse):
//   LMB  IA_POINTER   Sunspark (hold to keep firing)
//   E    IA_PRIMARY   Flare Nova
//   F    IA_SECONDARY Grounding Ward (parry)
//   1    IA_ACTION_3  Beacon Lance (hold to charge, release)    also: talent card 1
//   2    IA_ACTION_4  Gale Dash                                 also: talent card 2
//   3    IA_ACTION_5  Dawnbreak                                 also: talent card 3
//   4    IA_ACTION_6  Storm Tonic
import { engine, Entity, InputAction, inputSystem, Physics, PointerEventType, Transform } from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { addHooks, aliveShards, damageShard, shardCenter, Shardling, shardlings, shoveShard } from './adds'
import { climb, climbHooks } from './climb'
import { emberBurst, floatText, glintBurst, NUM, pulse, rise, shardBurst } from './fx'
import { BLOCKERS, TIER_Y } from './layout'
import { clearRune, Rune, runes, solidAt, surfaceAt } from './level'
import { segmentBlocked } from './rules'
import { eye, eyePos, sentinelHit } from './sentinel'
import { stormHooks } from './storm'
import { box, clamp, dist2d, dist3, hide, lookAt, norm, playerChest, playerFeet, rgb, sphere, tuning, v3, V3 } from './lib'
import {
  cdTotal,
  dmgMul,
  grantXp,
  novaDmg,
  novaRadius,
  pickTalent,
  rollCrit,
  stompMul,
  unlocked,
  wardWindow
} from './progression'
import { flash, run, say } from './state'
import { sfx } from './sfx'
import { AbilityId, T } from './tuning'

const COL = {
  spark: rgb(1, 0.85, 0.3),
  ward: rgb(0.45, 0.95, 1, 0.28),
  lance: rgb(1, 0.6, 0.2),
  orb: rgb(1, 0.8, 0.35),
  sun: rgb(1, 0.95, 0.6)
}

/** Hooks into fight.ts (set at startup). */
export const playerHooks = {
  damageBoss: (_amount: number, _kind: string, _at: V3, _crit: boolean, _weak: boolean) => {},
  die: (_reason: string) => {},
  canAct: () => false
}

// ---------------- Aim ----------------

export type Aim = { origin: V3; dir: V3 }
type Target = { kind: 'boss' | 'shard'; point: V3; shard?: Shardling } | null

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

/**
 * The assisted target for a shot, by the current aim mode.
 *  assist: the Shardling nearest the crosshair (within AIM_ASSIST_DEG) wins if it is within
 *          SHARD_PRIORITY_DEG of the eye's angle, so adds in the way get shot first;
 *          otherwise the eye if it's within the cone (measured to the edge of its sphere).
 *  lock:   same preference, but the eye is always the fallback, wherever you look.
 *  free:   no homing at all.
 */
function pickTarget(aim: Aim): Target {
  if (run.aim === 'free') return null
  let shard: Target = null
  let shardAng = T.AIM_ASSIST_DEG
  for (const w of aliveShards()) {
    if (w.state === 'emerge') continue
    const c = shardCenter(w)
    const to = norm(c.x - aim.origin.x, c.y - aim.origin.y, c.z - aim.origin.z)
    // Close Shardlings sit far below a third-person crosshair: judge them by yaw only.
    const near = Math.hypot(c.x - aim.origin.x, c.z - aim.origin.z) < T.SHARD_YAW_ONLY_RANGE
    const a = near ? angleBetween(norm(aim.dir.x, 0, aim.dir.z), norm(to.x, 0, to.z)) : angleBetween(aim.dir, to)
    if (a < shardAng && dist3(c, aim.origin) < T.SPARK_RANGE) {
      shardAng = a
      shard = { kind: 'shard', point: c, shard: w }
    }
  }
  let bossT: Target = null
  let bossAng = 999
  if (!eye.dead) {
    const bp = bossAimPoint(aim)
    const C = eyePos()
    const to = norm(C.x - aim.origin.x, C.y - aim.origin.y, C.z - aim.origin.z)
    // Measure against the edge of the eye's sphere, not its centre.
    const d = dist3(C, aim.origin)
    const slack = (Math.atan2(T.EYE_RADIUS * eye.scale, d) * 180) / Math.PI
    bossAng = Math.max(0, angleBetween(aim.dir, to) - slack)
    if (bossAng < T.AIM_ASSIST_DEG || run.aim === 'lock') bossT = { kind: 'boss', point: bp }
  }
  if (shard && (!bossT || shardAng <= bossAng + T.SHARD_PRIORITY_DEG)) return shard
  return bossT
}

// ---------------- Projectiles ----------------

type Bolt = { e: Entity; active: boolean; pos: V3; dir: V3; travel: number; dmg: number; target: Target }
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
      target: null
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

function fireBolt(aim: Aim, dir: V3, dmg: number, target: Target) {
  const b = bolts.find((k) => !k.active)
  if (!b) return
  b.active = true
  b.pos = v3(aim.origin.x, aim.origin.y, aim.origin.z)
  b.dir = dir
  b.travel = 0
  b.dmg = dmg
  b.target = target
  const t = Transform.getMutable(b.e)
  t.position = b.pos
  const s = T.SPARK_SIZE
  t.scale = v3(s * 0.7, s * 0.7, s * 1.8)
  t.rotation = lookAt(b.pos, v3(b.pos.x + dir.x, b.pos.y + dir.y, b.pos.z + dir.z))
  run.stats.casts++
}

function updateBolts(dt: number) {
  for (const b of bolts) {
    if (!b.active) continue
    if (b.target && b.target.kind === 'shard' && (!b.target.shard || b.target.shard.state === 'off')) b.target = null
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
      // Cover works both ways: the spire and the shelters stop your spells too (Ruling K).
      if (segmentBlocked(prev, b.pos, BLOCKERS)) {
        emberBurst(b.pos, 2, 0.8)
        done = true
        break
      }
      for (const w of shardlings) {
        if (w.state === 'off' || w.state === 'emerge') continue
        if (dist3(b.pos, shardCenter(w)) <= T.SHARD_HIT_RADIUS) {
          const crit = rollCrit()
          damageShard(w, b.dmg * (crit ? T.CRIT_MUL : 1), crit)
          if (crit) run.stats.crits++
          run.stats.castHits++
          emberBurst(b.pos, 3, 1)
          sfx('hit')
          done = true
          break
        }
      }
      if (done) break
      const hit = sentinelHit(prev, b.pos)
      if (hit !== 'none') {
        const weak = hit === 'core'
        const crit = weak || rollCrit()
        run.stats.castHits++
        if (weak) run.stats.weakSpots++
        if (crit) run.stats.crits++
        playerHooks.damageBoss(b.dmg * (crit ? T.CRIT_MUL : 1), 'spark', b.pos, crit, weak)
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

function castSpark() {
  const aim = getAim()
  const target = pickTarget(aim)
  const dmg = T.SPARK_DAMAGE * dmgMul()
  const first = target ? norm(target.point.x - aim.origin.x, target.point.y - aim.origin.y, target.point.z - aim.origin.z) : aim.dir
  // Straight at the assisted target (or along the crosshair), then keep homing.
  fireBolt(aim, first, dmg, target)
  // Forkspark: I adds a bolt on the right, II one on the left too. They home onto the same target.
  for (const sgn of [1, -1].slice(0, run.talents.splitspark)) {
    fireBolt(aim, yawDir(first, sgn * T.SPLIT_SPREAD_DEG), dmg * T.SPLIT_DAMAGE, target)
  }
  spend('spark')
  sfx('spark')
}

function castNova() {
  const f = playerFeet()
  const R = novaRadius()
  const dmg = novaDmg()
  pulse(v3(f.x, f.y + 0.1, f.z), R * 2, 0.4)
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2
    emberBurst(v3(f.x + Math.cos(a) * R * 0.6, f.y + 0.4, f.z + Math.sin(a) * R * 0.6), 1, R * 0.5)
  }
  sfx('nova')
  for (const w of aliveShards()) {
    if (dist2d(shardCenter(w), f) <= R && Math.abs(f.y - w.y) < 2) {
      const crit = rollCrit()
      if (crit) run.stats.crits++
      if (!damageShard(w, dmg * (crit ? T.CRIT_MUL : 1), crit)) shoveShard(w, f, T.NOVA_PUSH)
    }
  }
  // The eye: reachable when it hovers low (an Overload) or dives for a Thunderclap.
  const C = eyePos()
  if (!eye.dead && dist3(f, C) <= R + T.EYE_RADIUS) {
    const crit = rollCrit()
    if (crit) run.stats.crits++
    playerHooks.damageBoss(dmg * (crit ? T.CRIT_MUL : 1), 'nova', C, crit, false)
  }
  run.stats.novas++
  spend('nova')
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
  const target = pickTarget(aim)
  let dir = aim.dir
  if (target && target.kind === 'boss') dir = norm(target.point.x - aim.origin.x, target.point.y - aim.origin.y, target.point.z - aim.origin.z)
  // March along the ray: pierce Shardlings, stop at a shelter or the spire, the eye, or inside a pad's slab.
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
  run.hp += h
  if (show) {
    const f = playerFeet()
    rise(v3(f.x, f.y + 0.5, f.z), 'heal', 10, 2.5)
    floatText(v3(f.x, f.y + 2.3, f.z), `+${Math.round(h)}`, NUM.heal, 4)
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
  floatText(v3(f.x, f.y + 2.1, f.z), `-${dmg}`, NUM.hurt, dot ? 2.6 : 3.6)
  loseHp(dmg, reason)
}

/**
 * Fall damage (wash-back): a flat `amount`, no knockback, not a hit (no hitsTaken, no i-frames), and the ward
 * doesn't halve it. Second Wind still applies.
 */
export function fallDamage(amount: number, reason: string) {
  if (run.flow !== 'fight') return
  const f = playerFeet()
  const dmg = Math.round(amount)
  flash(Color4.create(1, 0.1, 0.05, 0.45))
  sfx('hurt')
  floatText(v3(f.x, f.y + 2.1, f.z), `-${dmg}`, NUM.hurt, 3.6)
  loseHp(dmg, reason)
}

function loseHp(dmg: number, reason: string) {
  const f = playerFeet()
  if (run.god) return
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
  floatText(v3(x, y + 2.2, z), 'STOMP!', NUM.crit, 5)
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

/** `dt` real time, `fdt` fight time (0 while frozen). */
export function updatePlayer(dt: number, fdt: number) {
  // Talent picker: keys 1/2/3 pick a card; abilities are off.
  if (run.picks.length > 0) {
    if (inputSystem.isTriggered(InputAction.IA_ACTION_3, PointerEventType.PET_DOWN)) pickTalent(0)
    else if (inputSystem.isTriggered(InputAction.IA_ACTION_4, PointerEventType.PET_DOWN)) pickTalent(1)
    else if (inputSystem.isTriggered(InputAction.IA_ACTION_5, PointerEventType.PET_DOWN)) pickTalent(2)
    if (run.lanceCharge >= 0) {
      run.lanceCharge = -1
      hide(orb)
    }
    return
  }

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

  const act = playerHooks.canAct()
  // Spark works in the lobby too (aim practice); everything else needs a running fight.
  const sparkOk = act || run.flow === 'lobby'
  if (sparkOk && ready('spark') && (inputSystem.isPressed(InputAction.IA_POINTER) || inputSystem.isTriggered(InputAction.IA_POINTER, PointerEventType.PET_DOWN))) castSpark()
  if (!act) {
    if (run.lanceCharge >= 0) {
      run.lanceCharge = -1
      hide(orb)
    }
    return
  }
  if (inputSystem.isTriggered(InputAction.IA_PRIMARY, PointerEventType.PET_DOWN)) {
    if (ready('nova')) castNova()
    else lockedOrCooling('nova')
  }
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

function lockedOrCooling(id: AbilityId) {
  const A = T.ABILITIES[id]
  if (!unlocked(id)) say(`${A.name} unlocks at level ${A.unlock}.`, 1.6)
  else say(`${A.name} is cooling down (${run.cooldowns[id].toFixed(1)} s).`, 1.2)
}
