// The player's side of the fight: input (free keys only), aim, the seven abilities, pooled spark
// projectiles, damage taken (i-frames, ward block, Second Wind), healing and the stomp check.
//
// Free inputs (Decentraland reserves WASD, Shift, Space and right mouse):
//   LMB  IA_POINTER   Spark Bolt (hold to keep firing)
//   E    IA_PRIMARY   Kindle Nova
//   F    IA_SECONDARY Snuff Ward (parry)
//   1    IA_ACTION_3  Flame Lance (hold to charge, release)     also: talent card 1
//   2    IA_ACTION_4  Ember Dash                                also: talent card 2
//   3    IA_ACTION_5  Sunflare                                  also: talent card 3
//   4    IA_ACTION_6  Wick Tonic
import { engine, Entity, InputAction, inputSystem, Physics, PointerEventType, Transform } from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { addHooks, aliveWicks, damageWick, shoveWick, Wick, wickCenter, wicks } from './adds'
import { clearSeal, seals, surfaceAt } from './arena'
import { atkHooks } from './attacks'
import { boss, flamePos } from './boss'
import { emberBurst, floatText, glintBurst, NUM, pulse, rise, shardBurst } from './fx'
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
type Target = { kind: 'boss' | 'wick'; point: V3; wick?: Wick } | null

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

/** Point on the Matriarch's axis closest to the aim ray (clamped to her body). */
function bossAimPoint(aim: Aim): V3 {
  const C = T.BOSS_POS
  // Height where the ray passes closest to the vertical axis through C.
  const dx = C.x - aim.origin.x
  const dz = C.z - aim.origin.z
  const h2 = aim.dir.x * aim.dir.x + aim.dir.z * aim.dir.z
  const s = h2 > 1e-4 ? Math.max(0, (dx * aim.dir.x + dz * aim.dir.z) / h2) : 0
  const y = clamp(aim.origin.y + aim.dir.y * s, T.BOSS_HIT_Y[0] + 1, 13.6 * boss.scale)
  return v3(C.x, y, C.z)
}

/**
 * The assisted target for a shot, by the current aim mode.
 *  assist: the wickling nearest the crosshair (within AIM_ASSIST_DEG) wins if it is within
 *          WICK_PRIORITY_DEG of the boss's angle, so adds standing in front of her get shot first;
 *          otherwise the boss if she's within the cone (measured to the edge of her body).
 *  lock:   same preference, but the boss is always the fallback, wherever you look.
 *  free:   no homing at all.
 */
function pickTarget(aim: Aim): Target {
  if (run.aim === 'free') return null
  let wick: Target = null
  let wickAng = T.AIM_ASSIST_DEG
  for (const w of aliveWicks()) {
    if (w.state === 'emerge') continue
    const c = wickCenter(w)
    const to = norm(c.x - aim.origin.x, c.y - aim.origin.y, c.z - aim.origin.z)
    // Close wicklings sit far below a third-person crosshair: judge them by yaw only.
    const near = Math.hypot(c.x - aim.origin.x, c.z - aim.origin.z) < T.WICK_YAW_ONLY_RANGE
    const a = near ? angleBetween(norm(aim.dir.x, 0, aim.dir.z), norm(to.x, 0, to.z)) : angleBetween(aim.dir, to)
    if (a < wickAng && dist3(c, aim.origin) < T.SPARK_RANGE) {
      wickAng = a
      wick = { kind: 'wick', point: c, wick: w }
    }
  }
  let bossT: Target = null
  let bossAng = 999
  if (!boss.dead) {
    const bp = bossAimPoint(aim)
    const to = norm(bp.x - aim.origin.x, bp.y - aim.origin.y, bp.z - aim.origin.z)
    // Her body is wide: measure against the nearest edge of the hit cylinder, not the axis.
    const d = dist3(bp, aim.origin)
    const slack = (Math.atan2(T.BOSS_HIT_RADIUS * boss.scale, d) * 180) / Math.PI
    bossAng = Math.max(0, angleBetween(aim.dir, to) - slack)
    if (bossAng < T.AIM_ASSIST_DEG || run.aim === 'lock') bossT = { kind: 'boss', point: bp }
  }
  if (wick && (!bossT || wickAng <= bossAng + T.WICK_PRIORITY_DEG)) return wick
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
  atkHooks.hurt = (amount, from, knock, reason, dot) => hurtPlayer(amount, from, knock, reason, dot)
  atkHooks.onParry = onParry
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

function inBoss(p: V3) {
  return !boss.dead && dist2d(p, v3(T.BOSS_POS.x, 0, T.BOSS_POS.z)) <= T.BOSS_HIT_RADIUS * boss.scale && p.y >= T.BOSS_HIT_Y[0] && p.y <= T.BOSS_HIT_Y[1] * boss.scale
}

function updateBolts(dt: number) {
  for (const b of bolts) {
    if (!b.active) continue
    if (b.target && b.target.kind === 'wick' && (!b.target.wick || b.target.wick.state === 'off')) b.target = null
    const step = T.SPARK_SPEED * dt
    // Sub-step so fast bolts don't tunnel through a wickling.
    const n = Math.max(1, Math.ceil(step / 0.6))
    let done = false
    for (let k = 0; k < n && !done; k++) {
      const s = step / n
      // Home in on the assisted target (if it still exists).
      if (b.target) {
        const tp = b.target.kind === 'wick' && b.target.wick ? wickCenter(b.target.wick) : b.target.point
        const want = norm(tp.x - b.pos.x, tp.y - b.pos.y, tp.z - b.pos.z)
        b.dir = turn(b.dir, want, (T.SPARK_TURN_DEG * Math.PI * (dt / n)) / 180)
      }
      b.pos = v3(b.pos.x + b.dir.x * s, b.pos.y + b.dir.y * s, b.pos.z + b.dir.z * s)
      b.travel += s
      for (const w of wicks) {
        if (w.state === 'off' || w.state === 'emerge') continue
        if (dist3(b.pos, wickCenter(w)) <= T.WICK_HIT_RADIUS) {
          const crit = rollCrit()
          damageWick(w, b.dmg * (crit ? T.CRIT_MUL : 1), crit)
          if (crit) run.stats.crits++
          run.stats.castHits++
          emberBurst(b.pos, 3, 1)
          sfx('hit')
          done = true
          break
        }
      }
      if (done) break
      if (inBoss(b.pos)) {
        const weak = b.pos.y >= T.BOSS_HEAD_Y * boss.scale
        const crit = weak || rollCrit()
        run.stats.castHits++
        if (weak) run.stats.weakSpots++
        if (crit) run.stats.crits++
        playerHooks.damageBoss(b.dmg * (crit ? T.CRIT_MUL : 1), 'spark', b.pos, crit, weak)
        if (run.talents.leech > 0) heal(T.LEECH_HEAL * run.talents.leech, false)
        emberBurst(b.pos, crit ? 5 : 3, 1.5)
        done = true
        break
      }
      if (b.pos.y <= surfaceAt(b.pos.x, b.pos.z) + 0.05 || b.travel >= T.SPARK_RANGE) {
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
  // Splitspark: I adds a bolt on the right, II one on the left too. They home onto the same target.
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
  for (const w of aliveWicks()) {
    if (dist2d(wickCenter(w), f) <= R && Math.abs(f.y - 0.7) < 4) {
      const crit = rollCrit()
      if (crit) run.stats.crits++
      if (!damageWick(w, dmg * (crit ? T.CRIT_MUL : 1), crit)) shoveWick(w, f, T.NOVA_PUSH)
    }
  }
  const C = v3(T.BOSS_POS.x, 0, T.BOSS_POS.z)
  if (dist2d(f, C) <= R + T.BOSS_HIT_RADIUS * boss.scale && f.y < 9) {
    const crit = rollCrit()
    if (crit) run.stats.crits++
    playerHooks.damageBoss(dmg * (crit ? T.CRIT_MUL : 1), 'nova', v3(C.x, Math.max(2, f.y + 1.5), C.z), crit, false)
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
    say('Flame Lance fizzled: hold 1 a little longer.')
    return
  }
  const k = clamp((held - T.LANCE_MIN_CHARGE) / (T.LANCE_MAX_CHARGE - T.LANCE_MIN_CHARGE), 0, 1)
  const dmg = (T.LANCE_DAMAGE[0] + (T.LANCE_DAMAGE[1] - T.LANCE_DAMAGE[0]) * k) * dmgMul()
  const aim = getAim()
  const target = pickTarget(aim)
  let dir = aim.dir
  if (target && target.kind === 'boss') dir = norm(target.point.x - aim.origin.x, target.point.y - aim.origin.y, target.point.z - aim.origin.z)
  // March along the ray: pierce wicklings, stop at the Matriarch.
  let end = v3(aim.origin.x + dir.x * T.LANCE_RANGE, aim.origin.y + dir.y * T.LANCE_RANGE, aim.origin.z + dir.z * T.LANCE_RANGE)
  const hitWicks = new Set<Wick>()
  for (let s = 0; s <= T.LANCE_RANGE; s += 0.5) {
    const p = v3(aim.origin.x + dir.x * s, aim.origin.y + dir.y * s, aim.origin.z + dir.z * s)
    for (const w of aliveWicks()) if (!hitWicks.has(w) && dist3(p, wickCenter(w)) <= T.LANCE_WIDTH) hitWicks.add(w)
    if (inBoss(p)) {
      end = p
      const weak = p.y >= T.BOSS_HEAD_Y * boss.scale
      const crit = weak || rollCrit()
      if (crit) run.stats.crits++
      if (weak) run.stats.weakSpots++
      playerHooks.damageBoss(dmg * (crit ? T.CRIT_MUL : 1), 'lance', p, crit, weak)
      break
    }
    if (p.y < surfaceAt(p.x, p.z)) {
      end = p
      break
    }
  }
  for (const w of hitWicks) {
    const crit = rollCrit()
    damageWick(w, dmg * 0.6 * (crit ? T.CRIT_MUL : 1), crit)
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
  const top = flamePos()
  const s = 1 + 3 * (1 - k)
  const t = Transform.getMutable(sunOrb)
  t.position = v3(top.x, top.y + 14 * (1 - k * k), top.z)
  t.scale = v3(s, s, s)
  if (sun.t >= T.SUNFLARE_WINDUP) {
    sun.t = -1
    hide(sunOrb)
    pulse(v3(T.BOSS_POS.x, 0.1, T.BOSS_POS.z), 30, 0.6, 'sun')
    shardBurst(top, 14, 7)
    emberBurst(top, 12, 6)
    playerHooks.damageBoss(T.SUNFLARE_DAMAGE * dmgMul(), 'sunflare', top, true, false)
    for (const w of aliveWicks()) damageWick(w, T.SUNFLARE_ADD_DAMAGE * dmgMul(), false)
  }
}

function drinkTonic() {
  if (run.tonics <= 0) {
    say('No tonics left. Wicklings sometimes drop them.')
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
  const g = surfaceAt(f.x, f.z)
  air.groundY = g
  const grounded = f.y - g < T.GROUND_EPS
  if (!grounded) {
    if (air.grounded) air.peak = f.y
    air.peak = Math.max(air.peak, f.y)
  } else if (!air.grounded) {
    // Landed. A seal under you + enough drop = stomp.
    const drop = air.peak - g
    if (drop >= T.STOMP_MIN_DROP) {
      for (const s of seals) {
        if (s.active && dist2d(f, v3(s.x, 0, s.z)) <= T.SEAL_RADIUS + 0.35 && g < 0.2) stomp(s.x, s.z, s)
      }
    }
  }
  air.grounded = grounded
}

function stomp(x: number, z: number, s: (typeof seals)[number]) {
  clearSeal(s, true)
  run.stats.stomps++
  const at = v3(x, 1.5, z)
  const crit = rollCrit()
  const dmg = T.SEAL_DAMAGE * dmgMul() * stompMul() * (crit ? T.CRIT_MUL : 1)
  // The seal is wired to her: the hit lands on the Matriarch.
  playerHooks.damageBoss(dmg, 'stomp', flamePos(), crit, false)
  floatText(v3(x, 2.2, z), 'STOMP!', NUM.crit, 5)
  grantXp(T.SEAL_XP, v3(x, 2.8, z))
  flash(Color4.create(1, 0.8, 0.3, 0.25))
  if (run.talents.heavyheel > 0) {
    pulse(v3(x, 0.1, z), T.HEAVYHEEL_RADIUS * 2, 0.4)
    for (const w of aliveWicks()) {
      if (dist2d(wickCenter(w), at) <= T.HEAVYHEEL_RADIUS) damageWick(w, T.HEAVYHEEL_ADD_DAMAGE * dmgMul() * run.talents.heavyheel, false)
    }
  }
}

/** Debug: stomp the nearest active seal (or report none). */
export function debugStomp() {
  const s = seals.find((k) => k.active)
  if (s) stomp(s.x, s.z, s)
  else say('No seals up. Use "Seals" first.')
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
  // Flame Lance: hold 1, release to fire.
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
