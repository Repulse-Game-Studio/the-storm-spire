// Shared pieces for the Sentinel's attack modules (bolts, orb, rings, beams, gusts): the hooks into the
// fight, the current phase / fight tier, the shared "hold still" counter, the shelter rule and the pooled
// lightning + wind-streak visuals (ported from stormglass-sentinel/src/fx.ts). storm.ts re-exports the
// public parts. Every entity is pooled at setup.
import { EasingFunction, Entity, Transform, Tween } from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { BLOCKERS, CENTER, TIER_Y } from './layout'
import { after, box, hide, lookAt, playerChest, rand, rgb, v3, V3 } from './lib'
import { segmentBlocked } from './rules'
import { eye, eyePos, holdStill } from './sentinel'
import { run } from './state'
import { tele } from './stormrules'
import { StormPhase, T } from './tuning'

/** Callbacks into fight.ts / player.ts / adds.ts (set at startup by Task 8; avoids import cycles). */
export const stormHooks = {
  hurt: (_amount: number, _from: V3 | null, _knock: number, _reason: string, _dot?: boolean) => {},
  reflect: (_at: V3) => {}, // mirror reflection → fight.damageBoss(REFLECT_DAMAGE…, 'reflect')
  parry: (_at: V3) => {}, // parried orb reached the eye → damageBoss(PARRY_DAMAGE…, 'parry')
  spawnShards: (_n: number, _hp: number, _speed: number) => {}
}

// Local tuning for the attack modules (not yet in tuning.ts; move there in Task 8).
export const LOCAL = {
  VELOCITY_WINDOW: 0.3, // Stormglass: seconds of feet history for the bolt lead estimate
  BOLT_KNOCK: 6, // knockback impulse of a bolt strike (× Push via hurtPlayer)
  BOLT_JAG: 1.2, // Stormglass: metres a bolt's joints wander
  BOLT_SHOW_SECONDS: 0.3,
  CLAP_KNOCK: 8, // knockback impulse of a ring hit
  CASCADE_STEP: 0.6, // seconds between cascade rings (brief)
  CLAP_DIVE_ABOVE: 4, // the eye dives to this far above the clap centre (brief)
  REVERSE_WARN: 0.9, // Lighthouse REVERSE_WARN_SECONDS: brake to a stop before reversing
  REVERSE_RAMP: 0.6, // Lighthouse REVERSE_RAMP_SECONDS: back to full speed after
  REVERSE_EVERY: [1.6, 3.2] as [number, number], // random seconds between sweep reversals
  GUST_JITTER: 0.25, // Stormglass: ± fraction of randomness on the gap between gusts
  SHARD_FALLBACK: 1 // phase index whose shard numbers the debug button uses in phase 1 (which has none)
}

/** The current phase (T.STORM_PHASES; state.phaseDef() still points at Tallow's PHASES until Task 8). */
export const phase = (): StormPhase => T.STORM_PHASES[Math.max(0, Math.min(run.stage, T.STORM_PHASES.length - 1))]
/** The tier the fight is on (Ruling C: eye.tier; Task 8 may swap in climb.fightTier). */
export const fightTier = () => Math.max(0, Math.min(eye.tier, TIER_Y.length - 1))
/** A telegraph time for this phase: base × chargeMul, never below TELEGRAPH_MIN. */
export const teleT = (base: number) => tele(base, phase().chargeMul, T.TELEGRAPH_MIN)

/** The shelter rule: the eye can see your chest unless a shelter or the spire is in the way. */
export function eyeSeesPlayer(): boolean {
  return !segmentBlocked(eyePos(), playerChest(), BLOCKERS)
}

// ---------------- Hold still (several attacks can charge at once) ----------------

const holders = new Set<string>()
/** `key` starts or stops charging; the eye holds still while anyone is charging. */
export function hold(key: string, on: boolean) {
  if (on === holders.has(key)) return
  if (on) holders.add(key)
  else holders.delete(key)
  holdStill(holders.size > 0)
}
export function releaseAllHolds() {
  holders.clear()
  holdStill(false)
}

// ---------------- Around the spire centre ----------------

/** Point at angle `deg` (0 = east, 90 = north) and radius r around CENTER. */
export function spirePoint(deg: number, r: number, y = 0): V3 {
  const a = (deg * Math.PI) / 180
  return v3(CENTER.x + Math.cos(a) * r, y, CENTER.z + Math.sin(a) * r)
}
/** Angle (degrees) and radius of a point around CENTER. */
export function spirePolar(p: V3) {
  const dx = p.x - CENTER.x
  const dz = p.z - CENTER.z
  return { deg: (Math.atan2(dz, dx) * 180) / Math.PI, r: Math.hypot(dx, dz) }
}

// ---------------- Pooled visuals: jagged bolts and wind streaks ----------------

const COL = {
  bolt: rgb(1, 0.95, 0.75),
  boltHot: rgb(0.55, 0.95, 1),
  streak: rgb(0.8, 0.9, 1, 0.55)
}

type Pool = { list: Entity[]; gen: number[]; next: number }
let bolts: Pool
let boltsHot: Pool
let streaks: Pool
let jitter = 0

function makePool(n: number, color: Color4, intensity: number): Pool {
  const list: Entity[] = []
  for (let i = 0; i < n; i++) list.push(box(v3(0, -20, 0), v3(0, 0, 0), color, { glow: true, intensity }))
  return { list, gen: list.map(() => 0), next: 0 }
}

function take(p: Pool) {
  const i = p.next
  p.next = (p.next + 1) % p.list.length
  p.gen[i]++
  return { e: p.list[i], gen: p.gen[i], i }
}

function releaseLater(p: Pool, i: number, gen: number, seconds: number) {
  after(seconds, () => {
    if (p.gen[i] !== gen) return
    Tween.deleteFrom(p.list[i])
    hide(p.list[i])
  })
}

export function setupStormFx() {
  bolts = makePool(30, COL.bolt, 4)
  boltsHot = makePool(12, COL.boltHot, 5)
  streaks = makePool(18, COL.streak, 1.2)
}

export function resetStormFx() {
  for (const p of [bolts, boltsHot, streaks]) {
    if (!p) continue
    p.list.forEach((e, i) => {
      p.gen[i]++
      Tween.deleteFrom(e)
      hide(e)
    })
  }
}

/** A jagged lightning bolt from `from` to `to` (`segments` boxes). `hot` = the pale-blue reflection pool. */
export function boltFx(from: V3, to: V3, thickness: number, seconds = LOCAL.BOLT_SHOW_SECONDS, segments = 3, hot = false) {
  const pool = hot ? boltsHot : bolts
  const pts: V3[] = [from]
  for (let k = 1; k < segments; k++) {
    const m = Vector3.lerp(v3(from.x, from.y, from.z), v3(to.x, to.y, to.z), k / segments)
    pts.push(v3(m.x + rand(-1, 1) * LOCAL.BOLT_JAG, m.y + rand(-0.5, 0.5) * LOCAL.BOLT_JAG, m.z + rand(-1, 1) * LOCAL.BOLT_JAG))
  }
  pts.push(to)
  for (let k = 0; k < pts.length - 1; k++) {
    const a = pts[k]
    const b = pts[k + 1]
    const { e, gen, i } = take(pool)
    Tween.deleteFrom(e)
    const t = Transform.getMutable(e)
    t.position = Vector3.lerp(v3(a.x, a.y, a.z), v3(b.x, b.y, b.z), 0.5)
    t.rotation = lookAt(a, b)
    t.scale = v3(thickness, thickness, Vector3.distance(v3(a.x, a.y, a.z), v3(b.x, b.y, b.z)) + thickness)
    releaseLater(pool, i, gen, seconds)
  }
}

/** A wind streak: a thin bar that flies along `dir` (unit, horizontal) for `dist` metres. */
export function streakFx(from: V3, dir: { x: number; z: number }, dist: number, seconds: number) {
  const { e, gen, i } = take(streaks)
  jitter = (jitter + 0.0007) % 0.01 // a reused tween always gets different values, so it restarts
  const start = v3(from.x + jitter, from.y, from.z)
  const to = v3(from.x + dir.x * dist, from.y, from.z + dir.z * dist)
  const t = Transform.getMutable(e)
  t.position = start
  t.scale = v3(0.07, 0.07, rand(2, 3.5))
  t.rotation = lookAt(start, to)
  Tween.setMove(e, start, to, seconds * 1000, EasingFunction.EF_LINEAR)
  releaseLater(streaks, i, gen, seconds)
}

/** Yaw that points local +Z along the radius at angle `deg` around CENTER (Tallow's yaw(90 - deg)). */
export const radialYaw = (deg: number) => Quaternion.fromEulerDegrees(0, 90 - deg, 0)
