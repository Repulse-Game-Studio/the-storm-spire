// The wisps: little warm-gold companions that float at your shoulders and are your ONLY Sunspark. You can't shoot;
// the wisp fires on its own every wispGap() seconds during the fight (fight time; it holds fire while the talent
// tray pauses the fight), through player.fireSunspark (bolts, homing, crits, pupil weak spot, Forkspark, Piercing
// Light, Soul Siphon). It starts weak (WISP_DAMAGE every WISP_INTERVAL); levels and the wisp talents make it strong.
// Twin Wisp adds a second one on your left shoulder that fires on its own timer at TWIN_WISP_DAMAGE; Constellation a third
// over your head (CONSTELLATION_DAMAGE). Updraft Rider: riding a live updraft fires a free volley from the main wisp.
//
// Target: the nearest Shardling within COMPANION_ADD_RANGE of you, else the eye; only when it's within SPARK_RANGE of
// the wisp and nothing (a shelter or a pad slab) is in the way. They follow you everywhere (the lobby too) but only
// fire in a running fight. Everything is pooled at setup.
//
// The look (shared/src/spire/wisplook.ts) follows the talents: the PATH chosen at level 2 sets the colours (gold →
// white-hot Sunfire, pearly drifting Prism, honey-lime Swarm with buzzing motes) with a swell and a flash when it
// changes; every couple of wisp-talent ranks it grows, glows brighter and gains an orbiting spark (up to 3), and each
// evolution adds a ring. Each look is a model (WISP_MODELS): the Ember Bud until level 2, then the path's (the Sun
// Sprite, the Astrolabe Lantern, the Lantern Moth), hatched out of the bud by its `open` clip. One pooled GLB per look
// per wisp, so a change never waits on a load. The models play `idle` and, on each shot, `fire`; the game moves,
// bobs, scales and turns them.
import { Animator, engine, Entity, GltfContainer, Transform } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'
import { aliveShards, shardCenter } from './adds'
import { BLOCKERS, PADS } from '@shared/spire/layout'
import { SLAB, ventHooks } from './level'
import { dist3, hide, lerp, norm, playerChest, playerFeet, rgb, v3, V3, wrapDeg, yaw, yawTo } from './lib'
import { glowPlane, tint } from './glow'
import { glintBurst, rise } from './fx'
import { sfx } from './sfx'
import type { EntityId } from '@shared'
import { Assets } from '@shared'
import { cycleTint, Rgb, WISP_CLIPS, WISP_COLOURS, WISP_FADE, WISP_LOOK as WL, WISP_HATCH, WISP_MODELS, wispEvolutions, wispPath, WispPath, wispTier } from '@shared/spire/wisplook'
import { dclPlatform } from './adapter'
import { ASSET_ROOT } from './paths'
import { fireFan, fireSunspark, playerHooks, SparkTarget } from './player'
import { wispDmg, wispGap } from './progression'
import { lineClear, pickWispTarget, wispAnchor, WispOffset } from '@shared/spire/rules'
import { eye, eyePos } from './sentinel'
import { practiceTarget } from './practice'
import { run } from './state'
import { T } from '@shared/spire/tuning'

// Visual constants (gameplay numbers are in tuning.ts, the look's in wisplook.ts).
const TWIN_SCALE = 0.8 // the twin is a little smaller
const AIM_HOLD = 1.2 // seconds a wisp keeps facing what it last shot at, then turns back to your facing
const TURN_RATE = 10 // how fast it turns towards that (1/s, eased)
const LOOKS = Object.keys(WISP_MODELS) as WispPath[]

type Wisp = {
  orbit: Entity[] // power sparks circling it (one per tier)
  rings: Entity[] // one per evolution
  buzz: Entity[] // Swarm's motes
  models: Record<WispPath, Entity> // one pooled GLB per look; only the current one shows
  showing: WispPath | null // which model is out (its idle or open clip is running)
  fireT: number // seconds left in its fire clip (then back to idle)
  aim: V3 | null // what it last fired at …
  aimT: number // … for this many more seconds
  heading: number // the yaw it faces (degrees, 0 = +Z)
  paintKey: string // what its sprites were last tinted with
  off: WispOffset
  dmgMul: number
  size: number
  pos: V3
  t: number // bob phase
  cd: number // seconds until it may fire (fight time)
  target: string
  shown: boolean
}
const wisps: Wisp[] = []
let rideCd = 0 // Updraft Rider: seconds until the next free volley may fire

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
  const base = WISP_COLOURS.base
  const spark = () => glowPlane('spark', hue(base.bolt), { glow: 4, billboard: 'all' })
  return {
    orbit: Array.from({ length: WL.TIER_MAX }, spark),
    rings: [0, 1].map(() => glowPlane('ring', hue(base.halo), { glow: 3, alpha: 0.8, billboard: 'all' })),
    buzz: Array.from({ length: 4 }, () => glowPlane('glow', hue(base.bolt), { glow: 3, billboard: 'all' })),
    models: Object.fromEntries(LOOKS.map((p) => [p, makeModel(WISP_MODELS[p].model)])) as Record<WispPath, Entity>,
    showing: null,
    fireT: 0,
    aim: null,
    aimT: 0,
    heading: 0,
    paintKey: '',
    off,
    dmgMul,
    size,
    pos: a,
    t: 0,
    cd: 0,
    target: '-',
    shown: true
  }
}

function makeModel(name: string): Entity {
  const e = engine.addEntity()
  Transform.create(e)
  hide(e)
  GltfContainer.create(e, { src: ASSET_ROOT + Assets.model(name), visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
  Animator.create(e, { states: [] }) // nothing plays until it's shown
  return e
}

const playClip = (e: Entity, clip: keyof typeof WISP_CLIPS, fade = WISP_FADE) =>
  dclPlatform.playAnimation(e as unknown as EntityId, clip, { loop: WISP_CLIPS[clip].loop, fadeSeconds: fade })
/** The bud's hatch (only the base model has `open`; it doesn't loop and isn't faded out). */
const playModelClip = (e: Entity, clip: 'open') =>
  dclPlatform.playAnimation(e as unknown as EntityId, clip, { loop: false, fadeSeconds: WISP_FADE })

export function setupCompanion() {
  wisps.push(makeWisp(T.COMPANION_OFFSET, 1, 1))
  wisps.push(makeWisp(T.TWIN_OFFSET, T.TWIN_WISP_DAMAGE, TWIN_SCALE)) // shown only with Twin Wisp
  wisps.push(makeWisp(T.CONSTELLATION_OFFSET, T.CONSTELLATION_DAMAGE, TWIN_SCALE)) // shown only with Constellation
  ventHooks.ride = rideVolley
  resetCompanion()
}

const hue = (c: Rgb, a = 1) => rgb(c[0], c[1], c[2], a)
const mixRgb = (a: Rgb, b: Rgb, k: number): Rgb => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]

/** The look every wisp shares this frame (from the talents, plus the path-change swell). */
const look = { path: 'base' as WispPath, shows: 'base' as WispPath, hatch: 0, tier: 0, evo: 0, change: 0, clock: 0 }
// path: the talents' path (colours, bolts). shows: the model on screen, which trails path by the bud's `open` clip
// (hatch: seconds of it left) when the aspect is picked in the fight.

/** The wisps' colours right now (Prism drifts). Also read by the HUD badge. */
export function wispHues(): { core: Rgb; halo: Rgb; bolt: Rgb } {
  const c = WISP_COLOURS[look.path]
  if (!c.cycle) return c
  const t = cycleTint(c.cycle, look.clock)
  return { core: mixRgb(c.core, t, 0.45), halo: t, bolt: c.bolt }
}

function hideWisp(w: Wisp) {
  for (const e of [...w.orbit, ...w.rings, ...w.buzz, ...Object.values(w.models)]) hide(e)
  if (w.showing) dclPlatform.stopAnimation(w.models[w.showing] as unknown as EntityId)
  w.showing = null
  w.fireT = 0
}

/** Re-read the talents: a new path hatches the bud (in the fight: its `open` clip, then the path's model with a swell
 *  and a flash; elsewhere at once), a tier or evolution resizes them. */
function updateLook(dt: number) {
  look.clock += dt
  if (look.change > 0) look.change = Math.max(0, look.change - dt)
  const path = wispPath(run.talents)
  if (path !== look.path) {
    look.path = path
    if (path !== 'base' && look.shows === 'base' && run.flow === 'fight') {
      look.hatch = WISP_HATCH
      for (const w of wisps) if (w.showing === 'base') playModelClip(w.models.base, 'open')
    } else look.shows = path
  }
  if (look.hatch > 0) {
    look.hatch = Math.max(0, look.hatch - dt)
    if (look.hatch === 0) {
      look.shows = look.path
      look.change = WL.CHANGE_SECONDS
      for (const w of wisps) if (w.shown) {
        glintBurst(w.pos, 12, 1.6)
        rise(w.pos, 'shard', 8, 1.5)
      }
      sfx('levelup')
    }
  }
  look.tier = wispTier(run.talents, T.TALENTS)
  look.evo = Math.min(2, wispEvolutions(run.talents, T.TALENTS))
}

/** Which wisps fly: the main one, the twin (Twin Wisp), the one over your head (Constellation). */
const wanted = (i: number) => i === 0 || (i === 1 && run.talents.twinwisp > 0) || (i === 2 && run.talents.constellation > 0)

/** Updraft Rider: riding a live updraft in the fight fires a free fan of full wisp bolts at the eye (homing). */
function rideVolley() {
  if (run.talents.updraftrider <= 0 || rideCd > 0 || !run.wisp || !playerHooks.canAct() || eye.dead) return
  rideCd = T.UPDRAFT_COOLDOWN
  const w = wisps[0]
  const p = eyePos()
  const dir = norm(p.x - w.pos.x, p.y - w.pos.y, p.z - w.pos.z)
  fireFan(w.pos, { kind: 'boss', point: p }, dir, T.UPDRAFT_VOLLEY, T.UPDRAFT_SPREAD_DEG, wispDmg())
  aimAt(w, p)
}

/** Restart / retry: snap to your shoulders, timers clear, no target. */
export function resetCompanion() {
  rideCd = 0
  wisps.forEach((w, i) => {
    w.pos = anchor(w.off)
    w.t = i * 1.7 // the two bob out of step
    w.cd = i * 0.35 // and the others fire between the main wisp's shots
    w.target = '-'
    w.aim = null
    w.aimT = 0
    w.shown = i === 0
    hideWisp(w)
    if (w.shown) render(w, w.pos)
  })
  look.change = 0
  look.hatch = 0
  look.path = look.shows = wispPath(run.talents)
}

const placeSprite = (e: Entity, at: V3, s: number) => {
  const t = Transform.getMutable(e)
  t.position = v3(at.x, at.y, at.z)
  t.scale = v3(s, s, 1)
}

function render(w: Wisp, at: V3) {
  const C = WISP_COLOURS[look.path]
  const cols = wispHues()
  // Repaint only when the look changed (Prism's drift steps a few times a second).
  const key = `${look.path}|${cols.core.map((x) => x.toFixed(3))}|${cols.halo.map((x) => x.toFixed(3))}|${look.tier}`
  if (key !== w.paintKey) {
    w.paintKey = key
    for (const e of [...w.orbit, ...w.buzz]) tint(e, hue(C.bolt))
    for (const e of w.rings) tint(e, hue(cols.halo))
  }
  const swell = look.change > 0 ? 1 + 0.8 * Math.sin((look.change / WL.CHANGE_SECONDS) * Math.PI) : 1
  const size = w.size * (1 + WL.TIER_SIZE * look.tier) * swell
  const mp = look.shows
  if (w.showing !== mp) {
    if (w.showing) {
      dclPlatform.stopAnimation(w.models[w.showing] as unknown as EntityId)
      hide(w.models[w.showing])
    }
    w.showing = mp
    w.fireT = 0
    playClip(w.models[mp], 'idle', 0)
  }
  const m = Transform.getMutable(w.models[mp])
  m.position = v3(at.x, at.y, at.z)
  const ms = size * WISP_MODELS[mp].scale
  m.scale = v3(ms, ms, ms)
  m.rotation = yaw(w.heading)
  // Power: orbiting sparks, one per tier, evenly spaced on a slightly tilted circle.
  const t = look.clock + w.t
  w.orbit.forEach((e, i) => {
    if (i >= look.tier) return hide(e)
    const a = t * WL.ORBIT_HZ * Math.PI * 2 + (i * Math.PI * 2) / look.tier
    const r = WL.ORBIT_R * size
    placeSprite(e, v3(at.x + Math.cos(a) * r, at.y + Math.sin(a * 2) * r * 0.25, at.z + Math.sin(a) * r), WL.ORBIT_SIZE * size * (1 + 0.2 * Math.sin(t * 9 + i)))
  })
  // Evolutions: a ring each, gently breathing.
  w.rings.forEach((e, i) => {
    if (i >= look.evo) return hide(e)
    placeSprite(e, at, WL.RING_SIZE * size * (1 + 0.3 * i) * (1 + 0.06 * Math.sin(t * 3 + i)))
  })
  // Swarm: tiny motes buzzing around it.
  const n = C.buzz ?? 0
  w.buzz.forEach((e, i) => {
    if (i >= n) return hide(e)
    const r = WL.BUZZ_R * size
    const p = v3(at.x + Math.sin(t * 5.1 + i * 1.7) * r, at.y + Math.sin(t * 6.3 + i * 2.9) * r * 0.7, at.z + Math.cos(t * 4.7 + i * 1.3) * r)
    placeSprite(e, p, WL.BUZZ_SIZE * size * 2)
  })
}

/** Per frame. `dt` real time (follow, bob), `fdt` fight time: the fire timer. */
export function updateCompanion(dt: number, fdt: number) {
  if (rideCd > 0) rideCd = Math.max(0, rideCd - fdt)
  updateLook(dt)
  wisps.forEach((w, i) => {
    if (!wanted(i)) {
      if (w.shown) {
        w.shown = false
        hideWisp(w)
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
    turn(w, at, dt)
    render(w, at)
    if (w.fireT > 0) {
      w.fireT = Math.max(0, w.fireT - dt)
      if (w.fireT === 0 && w.showing) playClip(w.models[w.showing], 'idle')
    }
    if (w.cd > 0) w.cd = Math.max(0, w.cd - fdt)
    tryFire(w, at)
  })
}

/** Face what it just shot at (for AIM_HOLD seconds), otherwise the way you face; eased. */
function turn(w: Wisp, at: V3, dt: number) {
  if (w.aimT > 0) w.aimT = Math.max(0, w.aimT - dt)
  let want: number
  if (w.aim && w.aimT > 0) want = yawTo(at, w.aim)
  else {
    const pt = Transform.getOrNull(engine.PlayerEntity)
    const f = Vector3.rotate(v3(0, 0, 1), pt ? pt.rotation : Quaternion.Identity())
    want = (Math.atan2(f.x, f.z) * 180) / Math.PI
  }
  w.heading = wrapDeg(w.heading + wrapDeg(want - w.heading) * (1 - Math.exp(-dt * TURN_RATE)))
}

function tryFire(w: Wisp, at: V3) {
  // In the lobby it shoots the practice crystals at the foot of the trail (practice.ts), and nothing else.
  if (run.flow === 'lobby' && run.wisp) {
    if (w.cd > 0) return
    const t = practiceTarget(playerChest(), at)
    if (!t) {
      w.target = 'none'
      return
    }
    w.target = 'prop'
    fireSunspark(at, { kind: 'prop', point: t.point, prop: t.prop }, norm(t.point.x - at.x, t.point.y - at.y, t.point.z - at.z), wispDmg() * w.dmgMul)
    w.cd = wispGap()
    aimAt(w, t.point)
    return
  }
  // A running fight only (canAct).
  if (!run.wisp || !playerHooks.canAct()) {
    w.target = '-'
    return
  }
  if (w.cd > 0) return
  const shards = aliveShards().filter((s) => s.state !== 'emerge') // rising Shardlings can't be hit yet
  const centres = shards.map(shardCenter)
  const eyeAt = eye.dead || run.overload > 0 ? null : eyePos() // stunned, it only takes stomps: the wisp holds fire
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
  aimAt(w, p)
}

/** It fired at `p`: turn towards it and play the fire clip (the model's, if a path has one). */
function aimAt(w: Wisp, p: V3) {
  w.aim = p
  w.aimT = AIM_HOLD
  if (!w.showing || look.hatch > 0) return // mid-hatch the bud keeps opening
  playClip(w.models[w.showing], 'fire')
  w.fireT = WISP_CLIPS.fire.seconds
}
