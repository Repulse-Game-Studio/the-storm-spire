// The practice crystals at the foot of the trail (layout.ts PRACTICE_CRYSTALS): on the way to the gate your wisp
// shoots the ones within PRACTICE_RANGE of you (companion.ts, lobby only). Each takes PRACTICE_HITS sparks, pops on a
// hit, then shatters for PRACTICE_XP (progression.grantXp: the XP carries into the fight). They come back when the run
// resets to the lobby. A teaching beat: "your wisp attacks, you dodge", shown before the fight starts.
import { engine, Entity, Transform } from '@dcl/sdk/ecs'
import { Quaternion } from '@dcl/sdk/math'
import { BLOCKERS, PADS, PRACTICE_CRYSTALS } from '@shared/spire/layout'
import { PRACTICE } from '@shared/spire/onboarding'
import { lineClear } from '@shared/spire/rules'
import { T } from '@shared/spire/tuning'
import { glassBurst, glintBurst } from './fx'
import { SLAB } from './level'
import { model, v3, V3 } from './lib'
import { SparkProp, sparkProps } from './player'
import { grantXp } from './progression'
import { sfx } from './sfx'
import { say } from './state'

/** The crystal model (Creator Hub Fantasy pack) and its height at scale 1 (fantasyglb.ts). */
const MODEL = 'fantasy/blue_crystal'
const MODEL_H = 1.838
const POP_SECONDS = 0.18

type Crystal = { e: Entity; x: number; z: number; yaw: number; hits: number; alive: boolean; pop: number; prop: SparkProp }
const crystals: Crystal[] = []

const centre = (c: Crystal): V3 => v3(c.x, T.PRACTICE_SIZE * 0.55, c.z)
const scaleOf = (c: Crystal) => (T.PRACTICE_SIZE / MODEL_H) * (1 + 0.18 * (c.pop / POP_SECONDS))

export function setupPractice() {
  PRACTICE_CRYSTALS.forEach((p, i) => {
    const yaw = 40 + i * 77
    const e = model(MODEL, v3(p.x, 0, p.z), v3(1, 1, 1), { rotation: Quaternion.fromEulerDegrees(0, yaw, 0) })
    const c: Crystal = { e, x: p.x, z: p.z, yaw, hits: 0, alive: true, pop: 0, prop: null as unknown as SparkProp }
    c.prop = { centre: () => centre(c), alive: () => c.alive, hit: () => hitCrystal(c) }
    sparkProps.push(c.prop)
    crystals.push(c)
  })
  resetPractice()
  engine.addSystem(updatePractice)
}

/** Every crystal back, whole (a new run in the lobby). */
export function resetPractice() {
  for (const c of crystals) {
    c.hits = 0
    c.alive = true
    c.pop = 0
    const s = scaleOf(c)
    const t = Transform.getMutable(c.e)
    t.position = v3(c.x, 0, c.z)
    t.scale = v3(s, s, s)
  }
}

/** The nearest whole crystal within PRACTICE_RANGE of `you` that the wisp at `from` can see, or null. */
export function practiceTarget(you: V3, from: V3): { point: V3; prop: SparkProp } | null {
  let best: { point: V3; prop: SparkProp; d: number } | null = null
  for (const c of crystals) {
    if (!c.alive) continue
    const d = Math.hypot(c.x - you.x, c.z - you.z)
    if (d > T.PRACTICE_RANGE || (best && d >= best.d)) continue
    const p = centre(c)
    if (!lineClear(from, p, BLOCKERS, PADS, SLAB)) continue
    best = { point: p, prop: c.prop, d }
  }
  return best ? { point: best.point, prop: best.prop } : null
}

function hitCrystal(c: Crystal) {
  if (!c.alive) return
  c.hits++
  c.pop = POP_SECONDS
  glintBurst(centre(c), 4, 1.2)
  sfx('hit')
  if (c.hits < T.PRACTICE_HITS) return
  c.alive = false
  const at = centre(c)
  glassBurst(at, 12, 2.6)
  sfx('shatter')
  grantXp(T.PRACTICE_XP, at)
  say(PRACTICE.shattered(T.PRACTICE_XP))
  const t = Transform.getMutable(c.e)
  t.scale = v3(0, 0, 0)
}

function updatePractice(dt: number) {
  for (const c of crystals) {
    if (!c.alive || c.pop <= 0) continue
    c.pop = Math.max(0, c.pop - dt)
    const s = scaleOf(c)
    Transform.getMutable(c.e).scale = v3(s, s, s)
  }
}
