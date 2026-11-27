// The Storm Spire level runtime: pads (arcs built from box segments) around an open centre, shelters,
// vents, runes, the Terrace gate, night sky + fog and distant lightning. Pure rules live in rules.ts, data in layout.ts.
// Art: the look (looks.ts: decoration, clouds, textured pad faces, sky) is built by ./looks.ts. Gameplay pieces stay
// primitives: the pads (they recolour when a tier charges), vents, runes and shelter roofs. Where a model dresses a
// shelter or the gate, the primitive underneath is an invisible collider, so cover and collisions are unchanged.
// Box yaw convention (layout.ts): local +X = world (cos yaw, sin yaw). SDK Quaternion.fromEulerDegrees(0, a, 0)
// maps local +X to (cos a, -sin a), so the SDK angle is -yaw (see `rot`).
import { Animator, CameraModeArea, CameraType, ColliderLayer, engine, EnvironmentFog, Entity, GltfNodeModifiers, MeshCollider, Physics, SkyboxTime, Transform } from '@dcl/sdk/ecs'
import { padBoxes, shelterParts, SLAB } from '@shared/spire/arena'
import { Color3, Color4, Quaternion } from '@dcl/sdk/math'
import { glassBurst, shardBurst } from './fx'
import {
  BLOCKERS, CENTER, GATE, PADS, RIM_WALL_H, RUNE_SPOTS, SCENE_MIN_Z, SCENE_SIZE, SHELTERS, TIER_Y, VENT_LIDS, VENTS, ventLanding
} from '@shared/spire/layout'
import type { Pad } from '@shared/spire/layout'
import { box, cylinder, hide, isMe, model, paint, place, playerChest, playerFeet, rand, rgb, shuffle, tuning, v3, V3, zone } from './lib'
import * as R from '@shared/spire/rules'
import type { TierCharge } from '@shared/spire/rules'
import { alpha, HUE } from './palette'
import { sfx } from './sfx'
import { applyLook, lookState, lookTargets, setupLookSpin, tintTier } from './looks'
import { setWindTunnel, windTunnel } from './updraft'
import { T } from '@shared/spire/tuning'
import { World } from '@shared'

// ---------------- Colours ----------------

// See palette.ts: mint updrafts, gold runes, an orange crackle that turns red once charged,
// dim steel trim (decoration only).
const COLORS = {
  stone: rgb(0.27, 0.32, 0.4),
  stoneDark: rgb(0.17, 0.2, 0.26),
  trim: HUE.steel,
  crackleA: rgb(0.85, 0.42, 0.1),
  crackleB: rgb(0.45, 0.22, 0.08),
  chargedA: HUE.charged,
  chargedB: rgb(0.6, 0.08, 0.06),
  rune: HUE.you,
  runeCore: rgb(1, 1, 0.85),
  beacon: alpha(HUE.you, 0.3),
  flash: rgb(0.8, 0.9, 1, 0.5),
  fog: rgb(0.12, 0.15, 0.22),
  ground: rgb(0.1, 0.12, 0.16),
  cliff: rgb(0.11, 0.13, 0.19) // the edge wall behind the crags: close to the fog so its flat face reads as distance
}

// Level-local constants (visuals only; gameplay numbers are in tuning.ts).
export { SLAB } // pad slab thickness (decor.ts; solidAt and the wisp's line-of-fire check use it too)
const NIGHT = 22 * 3600
const FOG_DENSITY = 0.008
const FLASH_GAP: [number, number] = [4, 9]
const RUNE_POOL = 5
const CLOUD_SPIN = 1.2 // deg/s, the storm-cloud ring turning over the spire

const rot = (yawDeg: number) => Quaternion.fromEulerDegrees(0, -yawDeg, 0)

// ---------------- State ----------------

const tierPads: Entity[][] = [[], [], [], []]
const lookCache: string[] = ['', '', '', '']
const gateListeners: (() => void)[] = []

// ---------------- Setup ----------------

export function setupLevel() {
  setupSky()
  setupDecor()
  PADS.forEach(buildPad)
  SHELTERS.forEach(buildShelter)
  setupVents()
  setupGate()
  setupRunes()
  setupCamera()
  applyLook(lookState.key)
  resetLevel()
}

/**
 * Third person only, everywhere in the scene: first person hides your avatar, the rings you jump and the discs under
 * your feet. (The cinematics' virtual camera still takes over while a video plays.)
 */
function setupCamera() {
  const e = engine.addEntity()
  const depth = SCENE_SIZE - SCENE_MIN_Z
  place(e, v3(SCENE_SIZE / 2, 50, SCENE_MIN_Z + depth / 2), v3(1, 1, 1))
  CameraModeArea.create(e, { area: v3(SCENE_SIZE, 100, depth), mode: CameraType.CT_THIRD_PERSON })
}

function buildPad(p: Pad) {
  for (const b of padBoxes(p, CENTER)) {
    const e = box(v3(b.x, b.y, b.z), v3(b.w, b.h, b.d), COLORS.stone, { collider: true, rotation: rot(b.yaw) })
    if (p.tier >= 0) {
      tierPads[p.tier].push(e)
      lookTargets.bodies[p.tier].push(e)
    } else lookTargets.approach.push(e)
  }
}

function buildShelter(s: (typeof SHELTERS)[number]) {
  const k = s.shape
  if (k.kind === 'cyl') {
    const h = k.y1 - k.y0
    cylinder(v3(k.x, k.y0 + h / 2, k.z), v3(k.r * 2, h, k.r * 2), COLORS.stoneDark, { collider: true })
    return
  }
  for (const b of shelterParts(s, TIER_Y)) {
    const at = v3(b.x, b.y, b.z), size = v3(b.w, b.h, b.d), rotation = rot(b.yaw)
    if (b.part === 'roof') lookTargets.roofs.push(box(at, size, s.look === 'slab' ? COLORS.stone : COLORS.stoneDark, { collider: true, rotation }))
    // Dim steel trim along the top so shelters read in the dark (decoration: it mustn't look like a gameplay colour).
    else if (b.part === 'trim') lookTargets.trims.push(box(at, size, COLORS.trim, { glow: true, intensity: 0.5, rotation }))
    // Pillars, back walls and walls are dressed with models (decor.ts): their boxes are invisible colliders.
    else box(at, size, COLORS.stoneDark, { collider: true, hidden: true, rotation })
  }
}

// ---------------- Queries ----------------

export function surfaceAt(x: number, z: number, fromY?: number): number {
  return R.surfaceAt(PADS, x, z, fromY)
}
export function solidAt(p: V3): boolean {
  return R.solidAt(PADS, p, SLAB)
}
export function padUnderPlayer(): Pad | null {
  return R.padUnder(PADS, playerFeet(), T.GROUND_EPS)
}
export { BLOCKERS }

// ---------------- Tier look ----------------

export function setTierLook(tier: number, c: TierCharge, flick: boolean) {
  const key = c === 'safe' ? 'safe' : `${c}${flick ? 1 : 0}`
  if (lookCache[tier] === key) return
  lookCache[tier] = key
  // The pad boxes and the look's textured faces (looks.ts) take the charge colours.
  tintTier(tier, c, flick, COLORS)
}

// ---------------- Feet calibration ----------------

const cal = { y: NaN, still: 0, last: NaN }

/**
 * Real time, every frame. Standing still on a pad, the chest's height above it is the chest → feet offset
 * (rules.feetOffsetFrom). The first value needs two agreeing readings; then only small corrections are taken.
 */
export function updateFeetCalibration(dt: number) {
  if (tuning.feetManual) return
  const c = playerChest()
  if (!(Math.abs(c.y - cal.y) <= T.FEET_CAL_STILL)) {
    cal.y = c.y
    cal.still = 0
    return
  }
  cal.still += dt
  if (cal.still < T.FEET_CAL_SECONDS) return
  cal.still = 0 // another reading after another FEET_CAL_SECONDS of standing
  const d = R.feetOffsetFrom(PADS, c, T.FEET_CAL_RANGE[0], T.FEET_CAL_RANGE[1])
  if (d === null) return
  if (tuning.feetMeasured) {
    if (Math.abs(d - tuning.feet) <= T.FEET_CAL_DRIFT) tuning.feet = d
    return
  }
  if (Math.abs(d - cal.last) <= T.FEET_CAL_AGREE) {
    tuning.feet = d
    tuning.feetMeasured = true
    console.log(`[storm-spire] feet offset measured: ${d.toFixed(3)} m (guess was ${T.FEET_OFFSET})`)
  }
  cal.last = d
}

// ---------------- Vents ----------------

/** Set by companion.ts: you started riding a live updraft (Updraft Rider's free volley). */
export const ventHooks = { ride: () => {} }

type VentRt = { base: Entity; wind: number; trigger: Entity; to: number; x: number; z: number; y: number; h: number; r: number; active: boolean; inside: boolean; land: ReturnType<typeof ventLanding> }
const vents: VentRt[] = []

function setupVents() {
  for (const d of VENTS) {
    const h = TIER_Y[d.to] - d.y + 2
    // The model (docs/concepts/props/vent/) is unit radius; updraft.ts draws what rises out of it while it's on.
    const m = d.r * T.VENT_WIND.MODEL_SCALE
    // LIFT: just above the look's floor planes, which would otherwise slice through its glass. The grate turns (the
    // model's `spin` clip, tools/models.recipes.mjs).
    const base = model('vent', v3(d.x, d.y + T.VENT_WIND.LIFT, d.z), v3(m, m, m), { rotation: Quaternion.fromEulerDegrees(0, (vents.length * 47) % 360, 0) })
    Animator.create(base, { states: [{ clip: 'spin', playing: true, loop: true, speed: T.VENT_WIND.SPIN_SPEED, shouldReset: false }] })
    const wind = windTunnel(d.x, d.y, d.z, h, d.r)
    const vent = { base, wind, trigger: base, to: d.to, x: d.x, z: d.z, y: d.y, h, r: d.r, active: false, inside: false, land: ventLanding(d) } as VentRt
    // Its lid (layout.ts VENT_LIDS): a collider only while you ride this vent, so the lift can't overshoot your tier.
    const L = VENT_LIDS[vents.length]
    const lid = engine.addEntity()
    place(lid, v3(L.x, L.y, L.z), v3(L.r * 2, 0.4, L.r * 2))
    lids.push({ e: lid, left: 0 })
    vent.trigger = zone(v3(d.x, d.y + h / 2, d.z), v3(d.r * 2, h, d.r * 2), {
      enter: (who) => {
        if (!isMe(who)) return
        vent.inside = true
        if (vent.active) {
          armLid(vents.indexOf(vent), Infinity)
          pushVent(vent, true)
        }
      },
      exit: (who) => {
        if (!isMe(who)) return
        vent.inside = false
        Physics.removeForceFromPlayer(vent.trigger)
        armLid(vents.indexOf(vent), LID_HOLD) // still rising: keep the lid a moment longer
        // Out of the top of a live lift: toss outward onto the next tier (the vent sits mid-platform, 5-7 m short).
        if (vent.active && playerFeet().y >= vent.y + vent.h - T.VENT_TOSS.TOP_BAND) tossVent(vent)
      }
    })
    vents.push(vent)
  }
  engine.addSystem(updateLids)
  // Debug (world.json debug.ventsOn): every vent on, outside the fight too, to try the lifts and their tosses.
  if (VENTS_ON) for (const v of vents) setVent(v, true)
}

// ---------------- Vent lids ----------------

/** Seconds a lid stays solid after you leave its vent's lift (you're still rising, then you land). */
const LID_HOLD = 3
const lids: { e: Entity; left: number }[] = []

/** Make lid `i` solid for `seconds` (Infinity: until you leave the vent). */
function armLid(i: number, seconds: number) {
  const l = lids[i]
  if (!l) return
  if (l.left <= 0) MeshCollider.setCylinder(l.e, 0.5, 0.5, ColliderLayer.CL_PHYSICS)
  l.left = seconds
}

function updateLids(dt: number) {
  for (const l of lids) {
    if (l.left <= 0 || l.left === Infinity) continue
    l.left -= dt
    if (l.left <= 0) MeshCollider.deleteFrom(l.e)
  }
}

function pushVent(v: VentRt, kick: boolean) {
  if (kick) {
    Physics.applyImpulseToPlayer(v3(0, 1, 0), T.VENT_IMPULSE * tuning.push)
    ventHooks.ride()
  }
  Physics.applyForceToPlayer(v.trigger, v3(0, 1, 0), T.VENT_FORCE * tuning.push)
}

/** The toss at the top of a lift: outward (from CENTER through the vent) toward its ventLanding spot, and a little up. */
function tossVent(v: VentRt) {
  const out = T.VENT_TOSS.OUT_PER_M * v.land.dist
  const dir = v3(v.land.dir.x * out, T.VENT_TOSS.UP, v.land.dir.z * out)
  const mag = Math.hypot(dir.x, dir.y, dir.z)
  Physics.applyImpulseToPlayer(v3(dir.x / mag, dir.y / mag, dir.z / mag), mag * tuning.push)
  console.log(`[vent] toss to tier ${v.to}: ${v.land.dist.toFixed(1)} m out, impulse ${mag.toFixed(1)} (feet y ${playerFeet().y.toFixed(1)})`)
}

/** Debug (world.json debug.ventsOn): every vent stays on whatever the fight asks. */
const VENTS_ON = !!(World.debug as { ventsOn?: boolean }).ventsOn

function setVent(v: VentRt, on: boolean) {
  if (VENTS_ON) on = true
  if (v.active === on) return
  v.active = on
  if (on) sfx('vent')
  ventGlow(v.base, on)
  setWindTunnel(v.wind, on)
  if (v.inside) {
    if (on) pushVent(v, true)
    else Physics.removeForceFromPlayer(v.trigger)
  }
}

/** The vent model's grate glows mint while it's on; off, it shows its baked dim teal (no modifier). */
function ventGlow(e: Entity, on: boolean) {
  if (!on) return GltfNodeModifiers.deleteFrom(e)
  const c = HUE.updraft
  GltfNodeModifiers.createOrReplace(e, {
    modifiers: [{
      path: 'vent/glow',
      material: {
        material: {
          $case: 'pbr' as const,
          pbr: { albedoColor: Color4.create(c.r, c.g, c.b, 1), emissiveColor: Color3.create(c.r, c.g, c.b), emissiveIntensity: T.VENT_WIND.GLOW_ON, metallic: 0, roughness: 0.4 }
        }
      }
    }]
  })
}

/** Vent positions and live state for the world guidance (guide.ts): same order as layout.VENTS. */
export function ventStates(): { tier: number; to: number; x: number; y: number; z: number; h: number; active: boolean }[] {
  return vents.map((v, i) => ({ tier: VENTS[i].tier, to: v.to, x: v.x, y: v.y, z: v.z, h: v.h, active: v.active }))
}

/** Every vent that lifts to `tier`. */
/** Debug: every updraft on (or off) at once, in or out of the fight. */
export function setAllVents(on: boolean) {
  for (const v of vents) setVent(v, on)
}
export const anyVentOn = () => vents.some((v) => v.active)

export function setVentsTo(tier: number, on: boolean) {
  for (const v of vents) if (v.to === tier) setVent(v, on)
}

// ---------------- Gate ----------------

function setupGate() {
  const y = GATE.y
  // The stone arch (decor.ts) is the gate's look; these posts keep its old collision.
  for (const side of [-1, 1]) box(v3(GATE.x + side * (GATE.w / 2), y + 1.75, GATE.z), v3(0.6, 3.5, 0.6), COLORS.stoneDark, { collider: true, hidden: true })
  zone(v3(GATE.x, y + 2, GATE.z), v3(GATE.w, 4, GATE.d), {
    enter: (who) => {
      if (isMe(who)) for (const fn of gateListeners) fn()
    }
  })
}

export function onGateEnter(fn: () => void) {
  gateListeners.push(fn)
}

// ---------------- Runes (stomp weak points) ----------------

export type Rune = { pad: Entity; core: Entity; active: boolean; x: number; y: number; z: number; left: number }
export const runes: Rune[] = []
const beacons: Entity[] = []

function setupRunes() {
  for (let i = 0; i < RUNE_POOL; i++) {
    runes.push({
      pad: cylinder(v3(0, -20, 0), v3(0, 0, 0), COLORS.rune, { glow: true, intensity: 1.6 }),
      core: cylinder(v3(0, -20, 0), v3(0, 0, 0), COLORS.runeCore, { glow: true, intensity: 1.4 }),
      active: false,
      x: 0,
      y: 0,
      z: 0,
      left: 0
    })
    beacons.push(box(v3(0, -20, 0), v3(0, 0, 0), COLORS.beacon, { glow: true, intensity: 1 }))
  }
}

/** Show up to `n` runes on `tier` (from RUNE_SPOTS, the free ones nearest you) for `seconds`. */
export function spawnRunes(tier: number, n: number, seconds: number) {
  const f = playerFeet()
  const far = (s: { x: number; z: number }) => Math.hypot(s.x - f.x, s.z - f.z)
  const free = shuffle(RUNE_SPOTS.filter((s) => s.tier === tier && !runes.some((r) => r.active && Math.hypot(r.x - s.x, r.z - s.z) < 1))).sort((a, b) => far(a) - far(b))
  const y = TIER_Y[tier]
  const D = T.RUNE_RADIUS * 2
  let made = 0
  runes.forEach((r, i) => {
    if (made >= n || r.active || made >= free.length) return
    const s = free[made]
    r.active = true
    r.x = s.x
    r.y = y
    r.z = s.z
    r.left = seconds
    const pad = Transform.getMutable(r.pad)
    pad.position = v3(s.x, y + 0.06, s.z)
    pad.scale = v3(D, 0.1, D)
    const core = Transform.getMutable(r.core)
    core.position = v3(s.x, y + 0.12, s.z)
    core.scale = v3(D * 0.45, 0.06, D * 0.45)
    const b = Transform.getMutable(beacons[i])
    b.position = v3(s.x, y + 4, s.z)
    b.scale = v3(0.25, 8, 0.25)
    glassBurst(v3(s.x, y + 0.3, s.z), 5)
    made++
  })
}

export function clearRune(r: Rune, cracked: boolean) {
  if (!r.active) return
  r.active = false
  if (cracked) {
    shardBurst(v3(r.x, r.y + 0.4, r.z), 12, 4)
    sfx('stomp')
  } else glassBurst(v3(r.x, r.y + 0.2, r.z), 3, 1)
  hide(r.pad)
  hide(r.core)
  hide(beacons[runes.indexOf(r)])
}

export function clearRunes() {
  for (const r of runes) clearRune(r, false)
}

/** Count down rune lifetimes (fight time) and pulse the cores. */
export function updateRunes(dt: number, clock: number) {
  const D = T.RUNE_RADIUS * 2
  for (const r of runes) {
    if (!r.active) continue
    r.left -= dt
    if (r.left <= 0) {
      clearRune(r, false)
      continue
    }
    const k = 0.45 + 0.12 * Math.sin(clock * 8)
    const blink = r.left < 1.5 && Math.floor(clock * 6) % 2 === 0 ? 0.2 : 1
    Transform.getMutable(r.core).scale = v3(D * k * blink, 0.06, D * k * blink)
  }
}

// ---------------- Decoration ----------------

function setupDecor() {
  // Dark stone over the parcels' default grass (visual only: the parcel floor is still what you stand on).
  const depth = SCENE_SIZE - SCENE_MIN_Z
  // 5 cm thick so its top stays clear of the parcel's own floor at y 0 (2 cm flickered at a distance).
  lookTargets.ground.push(box(v3(CENTER.x, 0.025, SCENE_MIN_Z + depth / 2), v3(SCENE_SIZE, 0.05, depth), COLORS.ground))
  // The scene edge: a dark cliff wall RIM_WALL_H tall (the crags of the rim stand in front of it and hide its flat
  // face; it closes their gaps so the client's terrain and trees outside never show), and an invisible collider above
  // it to 90 m so nobody walks, jumps or glides out.
  const H = 90
  for (const [x, z, w, d] of [
    [CENTER.x, SCENE_MIN_Z + 0.25, SCENE_SIZE, 0.5],
    [CENTER.x, SCENE_SIZE - 0.25, SCENE_SIZE, 0.5],
    [0.25, SCENE_MIN_Z + depth / 2, 0.5, depth],
    [SCENE_SIZE - 0.25, SCENE_MIN_Z + depth / 2, 0.5, depth]
  ]) {
    lookTargets.cliffs.push(box(v3(x, RIM_WALL_H / 2, z), v3(w, RIM_WALL_H, d), COLORS.cliff))
    box(v3(x, H / 2, z), v3(w, H, d), COLORS.ground, { collider: true, hidden: true })
  }
  // The rim's crags are models without colliders, so a knockback could throw you through them into the dead strip
  // behind. An invisible fence FENCE_IN m inside each edge (behind the slim crags' centres, just outside the Crown's
  // outer rim at 4 m; nothing you play on is nearer the edge than 7 m), FENCE_T m thick so a fast throw can't pass.
  const FENCE_IN = 3.5
  const FENCE_T = 1
  const at = FENCE_IN + FENCE_T / 2
  const len = SCENE_SIZE - FENCE_IN * 2
  const zLen = depth - FENCE_IN * 2
  for (const [x, z, w, d] of [
    [CENTER.x, SCENE_MIN_Z + at, len, FENCE_T],
    [CENTER.x, SCENE_SIZE - at, len, FENCE_T],
    [at, SCENE_MIN_Z + depth / 2, FENCE_T, zLen],
    [SCENE_SIZE - at, SCENE_MIN_Z + depth / 2, FENCE_T, zLen]
  ]) {
    box(v3(x, H / 2, z), v3(w, H, d), COLORS.ground, { collider: true, hidden: true })
  }
  // The decoration, the clouds and the textured pad faces are the look's (looks.ts applyLook, from setupLevel).
  setupLookSpin(CLOUD_SPIN)
}

// ---------------- Sky, fog, distant lightning ----------------

function setupSky() {
  SkyboxTime.createOrReplace(engine.RootEntity, { fixedTime: NIGHT })
  EnvironmentFog.createOrReplace(engine.RootEntity, { color: { keys: [{ time: 0.9, color: COLORS.fog }] }, density: FOG_DENSITY })
  // Two faint sheet-lightning panels at the north and east scene edges, shown for a split second.
  const panels = [
    box(v3(CENTER.x, 60, SCENE_SIZE - 0.5), v3(0, 0, 0), COLORS.flash, { glow: true, intensity: 3 }),
    box(v3(SCENE_SIZE - 0.5, 60, CENTER.z), v3(0, 0, 0), COLORS.flash, { glow: true, intensity: 3 })
  ]
  const sizes = [v3(SCENE_SIZE, 40, 0.1), v3(0.1, 40, SCENE_SIZE)]
  // pattern: on 0.08, off 0.08, on 0.14
  let wait = rand(FLASH_GAP[0], FLASH_GAP[1])
  let t = -1
  let which = 0
  engine.addSystem((dt) => {
    if (t < 0) {
      wait -= dt
      if (wait > 0) return
      t = 0
      which = Math.floor(Math.random() * panels.length)
    }
    t += dt
    const on = t < 0.08 || (t >= 0.16 && t < 0.3)
    Transform.getMutable(panels[which]).scale = on ? sizes[which] : v3(0, 0, 0)
    if (t >= 0.3) {
      t = -1
      wait = rand(FLASH_GAP[0], FLASH_GAP[1])
    }
  })
}

// ---------------- Reset ----------------

export function resetLevel() {
  for (let t = 0; t < 4; t++) {
    lookCache[t] = ''
    setTierLook(t, 'safe', false)
  }
  for (const v of vents) {
    v.inside = false
    Physics.removeForceFromPlayer(v.trigger)
    v.active = true // force a full repaint and rescale below
    setVent(v, false)
  }
  for (const l of lids) {
    if (l.left > 0) MeshCollider.deleteFrom(l.e)
    l.left = 0
  }
  clearRunes()
}
