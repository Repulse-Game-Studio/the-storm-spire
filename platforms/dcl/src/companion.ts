// The wisps: little warm-gold companions that float at your shoulders and are your ONLY Sunspark. You can't shoot;
// the wisp fires on its own every wispGap() seconds during the fight (fight time: nothing fires while the talent
// picker has time frozen), through player.fireSunspark (bolts, homing, crits, pupil weak spot, Forkspark, Piercing
// Light, Soul Siphon). It starts weak (WISP_DAMAGE every WISP_INTERVAL); levels and the wisp talents make it strong.
// Twin Wisp adds a second one on your left shoulder that fires on its own timer at TWIN_WISP_DAMAGE.
//
// Target: the nearest Shardling within COMPANION_ADD_RANGE of you, else the eye; only when it's within SPARK_RANGE of
// the wisp and nothing (a shelter or a pad slab) is in the way. They follow you everywhere (the lobby too) but only
// fire in a running fight. Everything is pooled at setup.
import { engine, Entity, Transform } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'
import { aliveShards, shardCenter } from './adds'
import { BLOCKERS, PADS } from '@shared/spire/layout'
import { SLAB } from './level'
import { dist3, hide, lerp, norm, playerChest, playerFeet, rgb, sphere, v3, V3 } from './lib'
import { fireSunspark, playerHooks, SparkTarget } from './player'
import { wispDmg, wispGap } from './progression'
import { lineClear, pickWispTarget, wispAnchor, WispOffset } from '@shared/spire/rules'
import { eye, eyePos } from './sentinel'
import { run } from './state'
import { T } from '@shared/spire/tuning'

// Visual constants (gameplay numbers are in tuning.ts).
const COL = { core: rgb(1, 0.82, 0.35), halo: rgb(1, 0.75, 0.3, 0.22) }
const CORE_D = 0.24
const HALO_D = 0.6
const TWIN_SCALE = 0.8 // the twin is a little smaller
const POP_SECONDS = 0.15 // the halo swells when it fires
const POP_SCALE = 1.7

type Wisp = {
  core: Entity
  halo: Entity
  off: WispOffset
  dmgMul: number
  size: number
  pos: V3
  t: number // bob phase
  cd: number // seconds until it may fire (fight time)
  pop: number
  target: string
  shown: boolean
}
const wisps: Wisp[] = []
let blocked = 0 // fight seconds the main wisp has had nothing in the clear to shoot

/** For the "Out of sight?" hint (onboarding): how long the main wisp has been waiting with no target in the clear. */
export const wispBlockedFor = () => blocked

/** Debug readout: what each wisp last aimed at ('eye', 'shard', 'none', or '-' when not firing). */
export const companionTarget = () => (run.wisp ? wisps.filter((w) => w.shown).map((w) => w.target).join('/') : 'off')

/** Where a wisp wants to float: beside your shoulder, relative to the avatar's facing. */
function anchor(off: WispOffset): V3 {
  const pt = Transform.getOrNull(engine.PlayerEntity)
  const f = Vector3.rotate(v3(0, 0, 1), pt ? pt.rotation : Quaternion.Identity())
  const a = wispAnchor(playerFeet(), { x: f.x, z: f.z }, off)
  return v3(a.x, a.y, a.z)
}

function makeWisp(off: WispOffset, dmgMul: number, size: number): Wisp {
  const a = anchor(off)
  const h = HALO_D * size, c = CORE_D * size
  return {
    halo: sphere(a, v3(h, h, h), COL.halo, { glow: true, intensity: 1.2 }),
    core: sphere(a, v3(c, c, c), COL.core, { glow: true, intensity: 4 }),
    off,
    dmgMul,
    size,
    pos: a,
    t: 0,
    cd: 0,
    pop: 0,
    target: '-',
    shown: true
  }
}

export function setupCompanion() {
  wisps.push(makeWisp(T.COMPANION_OFFSET, 1, 1))
  wisps.push(makeWisp(T.TWIN_OFFSET, T.TWIN_WISP_DAMAGE, TWIN_SCALE)) // shown only with Twin Wisp
  resetCompanion()
}

/** Restart / retry: snap to your shoulders, timers clear, no pop, no target. */
export function resetCompanion() {
  blocked = 0
  wisps.forEach((w, i) => {
    w.pos = anchor(w.off)
    w.t = i * 1.7 // the two bob out of step
    w.cd = i * 0.5 // and the twin fires between the main wisp's shots
    w.pop = 0
    w.target = '-'
    w.shown = i === 0
    if (w.shown) render(w, w.pos)
    else {
      hide(w.core)
      hide(w.halo)
    }
  })
}

function render(w: Wisp, at: V3) {
  const k = 1 + (POP_SCALE - 1) * (w.pop / POP_SECONDS)
  const c = Transform.getMutable(w.core)
  c.position = v3(at.x, at.y, at.z)
  const cd = CORE_D * w.size
  c.scale = v3(cd, cd, cd)
  const h = Transform.getMutable(w.halo)
  h.position = v3(at.x, at.y, at.z)
  const hd = HALO_D * w.size * k
  h.scale = v3(hd, hd, hd)
}

/** Per frame. `dt` real time (follow, bob), `fdt` fight time (0 while the talent picker freezes it): the fire timer. */
export function updateCompanion(dt: number, fdt: number) {
  wisps.forEach((w, i) => {
    const want = i === 0 || run.talents.twinwisp > 0
    if (!want) {
      if (w.shown) {
        w.shown = false
        hide(w.core)
        hide(w.halo)
      }
      return
    }
    w.t += dt
    // Eased follow, so it trails a little; a teleport (restart, wash-back, debug phase jump) or a new twin snaps it.
    const a = anchor(w.off)
    if (!w.shown || dist3(a, w.pos) > T.COMPANION_SNAP) {
      w.pos = a
      w.shown = true
    } else {
      const k = 1 - Math.exp(-dt * T.COMPANION_FOLLOW)
      w.pos = v3(lerp(w.pos.x, a.x, k), lerp(w.pos.y, a.y, k), lerp(w.pos.z, a.z, k))
    }
    const bob = Math.sin(w.t * T.COMPANION_BOB.hz * Math.PI * 2) * T.COMPANION_BOB.amp
    const at = v3(w.pos.x, w.pos.y + bob, w.pos.z)
    if (w.pop > 0) w.pop = Math.max(0, w.pop - dt)
    render(w, at)
    if (w.cd > 0) w.cd = Math.max(0, w.cd - fdt)
    tryFire(w, at)
    if (i === 0) blocked = w.target === 'none' ? blocked + fdt : 0
  })
}

function tryFire(w: Wisp, at: V3) {
  // A running, unfrozen fight only (canAct).
  if (!run.wisp || !playerHooks.canAct()) {
    w.target = '-'
    return
  }
  if (w.cd > 0) return
  const shards = aliveShards().filter((s) => s.state !== 'emerge') // rising Shardlings can't be hit yet
  const centres = shards.map(shardCenter)
  const eyeAt = eye.dead ? null : eyePos()
  const clear = (p: V3, q: V3) => lineClear(p, q, BLOCKERS, PADS, SLAB)
  const pick = pickWispTarget(playerChest(), at, centres, eyeAt, T.COMPANION_ADD_RANGE, T.SPARK_RANGE, clear)
  let target: SparkTarget = null
  if (pick === 'eye' && eyeAt) target = { kind: 'boss', point: eyeAt }
  else if (typeof pick === 'number') target = { kind: 'shard', point: centres[pick], shard: shards[pick] }
  if (!target) {
    w.target = 'none' // waits (cooldown stays at 0) and fires the moment something is in the clear
    return
  }
  w.target = target.kind === 'boss' ? 'eye' : 'shard'
  const p = target.point
  fireSunspark(at, target, norm(p.x - at.x, p.y - at.y, p.z - at.z), wispDmg() * w.dmgMul)
  w.cd = wispGap()
  w.pop = POP_SECONDS
}
