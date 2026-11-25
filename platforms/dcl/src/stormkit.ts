// Shared pieces for the Sentinel's attack modules (bolts, orb, rings, beams, gusts): the hooks into the
// fight, the current phase / fight tier, the shared "hold still" counter, the shelter rule and the pooled
// lightning bolts (textured glow ribbons, glow.ts). storm.ts re-exports the
// public parts. Every entity is pooled at setup.
import { Entity } from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { BLOCKERS, CENTER, TIER_Y } from '@shared/spire/layout'
import { after, hide, playerChest, rand, rgb, v3, V3 } from './lib'
import { cameraPos, glowPlane, ribbon } from './glow'
import { climb } from './climb'
import { segmentBlocked } from '@shared/spire/rules'
import { eyePos, holdStill } from './sentinel'
import { run } from './state'
import { tele } from '@shared/spire/stormrules'
import { ClapPattern, StormAttack, StormPhase, T } from '@shared/spire/tuning'

/** Callbacks into fight.ts / player.ts / adds.ts (set at startup; avoids import cycles). */
export const stormHooks = {
  hurt: (_amount: number, _from: V3 | null, _knock: number, _reason: string, _dot?: boolean) => {},
  parried: () => {}, // the ward caught an orb (parry moment): stats, ward refund, XP (player.ts)
  parry: (_at: V3) => {}, // the parried orb reached the eye → damageBoss(PARRY_DAMAGE…, 'parry'), damage only
  spawnShards: (_n: number, _hp: number, _speed: number) => {},
  /** A lightning strike at `at` is about to hit you: true = Lightning Rod grounded it (no damage). player.ts */
  ground: (_at: V3): boolean => false
}

/** The current phase (T.STORM_PHASES[run.stage], clamped). */
export const phase = (): StormPhase => T.STORM_PHASES[Math.max(0, Math.min(run.stage, T.STORM_PHASES.length - 1))]
/** The tier the fight is on: climb.fightTier (advanceTo / setTierImmediate also move the eye there). */
export const fightTier = () => Math.max(0, Math.min(climb.fightTier, TIER_Y.length - 1))
/** A telegraph time for this phase: base × chargeMul, never below TELEGRAPH_MIN. */
export const teleT = (base: number) => tele(base, phase().chargeMul, T.TELEGRAPH_MIN)

/** The shelter rule: the eye can see your chest unless a shelter is in the way. */
export function eyeSeesPlayer(): boolean {
  return !segmentBlocked(eyePos(), playerChest(), BLOCKERS)
}

// ---------------- The cast bar (driven by storm.ts, drawn by ui.tsx) ----------------

/**
 * The move being cast. 'cast' = the bar fills (each attack's own telegraph starts at `startAt[i]`, so it fires as
 * the bar is full); 'live' = it fired and the bar stays up ("NOW") while the attack runs.
 */
export const cast = {
  state: 'off' as 'off' | 'cast' | 'live',
  t: 0,
  len: 0,
  liveT: 0,
  kinds: [] as StormAttack[],
  startAt: [] as number[],
  started: [] as boolean[],
  tele: [] as number[], // each attack's own telegraph length, as planned
  clap: 'single' as ClapPattern,
  name: '',
  key: '', // drawn in yellow before todo (the Ward's F), '' = none
  todo: '', // what to do (a few words; a combo joins both with ' / ')
  color: Color4.White(),
  hitsAtStart: 0, // run.stats.hitsTaken when it began: no new hit by the end = a clean dodge
  teach: '' // the tracker's first-time line during this cast ('' = none)
}
export const casting = () => cast.state !== 'off'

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

// ---------------- Around the arena centre ----------------

/** Point at angle `deg` (0 = east, 90 = north) and radius r around CENTER. */
export function centrePoint(deg: number, r: number, y = 0): V3 {
  const a = (deg * Math.PI) / 180
  return v3(CENTER.x + Math.cos(a) * r, y, CENTER.z + Math.sin(a) * r)
}
/** Angle (degrees) and radius of a point around CENTER. */
export function centrePolar(p: V3) {
  const dx = p.x - CENTER.x
  const dz = p.z - CENTER.z
  return { deg: (Math.atan2(dz, dx) * 180) / Math.PI, r: Math.hypot(dx, dz) }
}

// ---------------- Pooled visuals: jagged lightning bolts ----------------

const COL = {
  bolt: rgb(1, 0.95, 0.75),
  boltHot: rgb(0.55, 0.95, 1)
}

type Pool = { list: Entity[]; gen: number[]; next: number }
let bolts: Pool
let boltsHot: Pool

/** Glow planes with the lightning texture (glow.ts), one per bolt segment. */
function makePool(n: number, color: Color4, glow: number): Pool {
  const list: Entity[] = []
  for (let i = 0; i < n; i++) list.push(glowPlane('boltline', color, { glow }))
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
    hide(p.list[i])
  })
}

export function setupStormFx() {
  bolts = makePool(30, COL.bolt, 4)
  boltsHot = makePool(12, COL.boltHot, 5)
}

export function resetStormFx() {
  for (const p of [bolts, boltsHot]) {
    if (!p) continue
    p.list.forEach((e, i) => {
      p.gen[i]++
      hide(e)
    })
  }
}

/**
 * A jagged lightning bolt from `from` to `to`: `segments` lightning-textured ribbons between wandering joints, each
 * turned to face the camera. `thickness` is the old box size; the ribbon is BOLT_RIBBON_WIDTH times wider because the
 * texture's bolt only fills the middle of it. `hot` = the pale-blue pool (the 0:00 strike on you).
 */
export function boltFx(from: V3, to: V3, thickness: number, seconds = T.BOLT_SHOW_SECONDS, segments = 3, hot = false) {
  const pool = hot ? boltsHot : bolts
  const pts: V3[] = [from]
  for (let k = 1; k < segments; k++) {
    const m = Vector3.lerp(v3(from.x, from.y, from.z), v3(to.x, to.y, to.z), k / segments)
    pts.push(v3(m.x + rand(-1, 1) * T.BOLT_JAG, m.y + rand(-0.5, 0.5) * T.BOLT_JAG, m.z + rand(-1, 1) * T.BOLT_JAG))
  }
  pts.push(to)
  const eye = cameraPos()
  const w = thickness * T.BOLT_RIBBON_WIDTH
  for (let k = 0; k < pts.length - 1; k++) {
    const { e, gen, i } = take(pool)
    ribbon(e, pts[k], pts[k + 1], w, eye)
    releaseLater(pool, i, gen, seconds)
  }
}

/** Yaw that points local +Z along the radius at angle `deg` around CENTER (Tallow's yaw(90 - deg)). */
export const radialYaw = (deg: number) => Quaternion.fromEulerDegrees(0, 90 - deg, 0)
