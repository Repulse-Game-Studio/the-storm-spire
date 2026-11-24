// The Storm Spire level runtime: spire, pads (arcs built from box segments), shelters, mirrors, vents, runes,
// the Terrace gate, night sky + fog and distant lightning. Pure rules live in rules.ts, data in layout.ts.
// Box yaw convention (layout.ts): local +X = world (cos yaw, sin yaw). SDK Quaternion.fromEulerDegrees(0, a, 0)
// maps local +X to (cos a, -sin a), so the SDK angle is -yaw (see `rot`).
import { engine, EnvironmentFog, Entity, Physics, SkyboxTime, Transform } from '@dcl/sdk/ecs'
import { Quaternion } from '@dcl/sdk/math'
import { glassBurst, shardBurst } from './fx'
import {
  BLOCKERS, CENTER, GATE, MIRRORS, PADS, RUNE_SPOTS, SHELTERS, SPIRE, TIER_Y, VENTS
} from './layout'
import type { Pad } from './layout'
import { box, cylinder, hide, isMe, paint, playerFeet, rand, rgb, shuffle, tuning, v3, V3, zone } from './lib'
import * as R from './rules'
import type { TierCharge } from './rules'
import { sfx } from './sfx'
import { T } from './tuning'

// ---------------- Colours ----------------

const COLORS = {
  stone: rgb(0.27, 0.32, 0.4),
  stoneDark: rgb(0.17, 0.2, 0.26),
  spire: rgb(0.14, 0.17, 0.23),
  trim: rgb(0.35, 0.8, 1),
  glass: rgb(0.45, 0.95, 1),
  crackleA: rgb(0.3, 0.5, 0.8),
  crackleB: rgb(0.22, 0.34, 0.58),
  chargedA: rgb(0.78, 0.9, 1),
  chargedB: rgb(0.45, 0.65, 1),
  ventOff: rgb(0.2, 0.26, 0.32),
  ventOn: rgb(0.5, 0.95, 1),
  air: rgb(0.5, 0.9, 1, 0.22),
  rune: rgb(0.6, 0.9, 1),
  runeCore: rgb(1, 1, 1),
  beacon: rgb(0.6, 0.9, 1, 0.3),
  flash: rgb(0.8, 0.9, 1, 0.5),
  fog: rgb(0.12, 0.15, 0.22)
}

// Level-local constants (visuals only; gameplay numbers are in tuning.ts).
const SLAB = 1 // pad slab thickness (matches solidAt thickness)
const ARC_STEP = 12 // degrees per arc segment
const NIGHT = 22 * 3600
const FOG_DENSITY = 0.008
const FLASH_GAP: [number, number] = [4, 9]
const RUNE_POOL = 5

const rot = (yawDeg: number) => Quaternion.fromEulerDegrees(0, -yawDeg, 0)
const rad = (d: number) => (d * Math.PI) / 180

// ---------------- State ----------------

const tierPads: Entity[][] = [[], [], [], []]
const lookCache: string[] = ['', '', '', '']
const mirrorEnts: Entity[] = []
export const usedMirrors = new Set<number>()
const gateListeners: (() => void)[] = []

// ---------------- Setup ----------------

export function setupLevel() {
  setupSky()
  setupSpire()
  PADS.forEach(buildPad)
  SHELTERS.forEach(buildShelter)
  MIRRORS.forEach((m, i) => {
    mirrorEnts[i] = cylinder(v3(m.x, m.y + 0.04, m.z), v3(m.r * 2, 0.06, m.r * 2), COLORS.glass, { glow: true, intensity: 1.8 })
  })
  setupVents()
  setupGate()
  setupRunes()
  resetLevel()
}

function setupSpire() {
  cylinder(v3(CENTER.x, SPIRE.top / 2, CENTER.z), v3(SPIRE.r * 2, SPIRE.top, SPIRE.r * 2), COLORS.spire, { collider: true })
  for (const y of [8, 16, 24]) cylinder(v3(CENTER.x, y, CENTER.z), v3(SPIRE.r * 2 + 0.3, 0.25, SPIRE.r * 2 + 0.3), COLORS.trim, { glow: true, intensity: 1.2 })
  cylinder(v3(CENTER.x, SPIRE.top + 0.2, CENTER.z), v3(SPIRE.r * 2 + 0.8, 0.4, SPIRE.r * 2 + 0.8), COLORS.stone, { collider: true })
}

function buildPad(p: Pad) {
  const add = (x: number, z: number, w: number, d: number, yawDeg: number) => {
    const e = box(v3(x, p.y - SLAB / 2, z), v3(w, SLAB, d), COLORS.stone, { collider: true, rotation: rot(yawDeg) })
    if (p.tier >= 0) tierPads[p.tier].push(e)
  }
  if (p.kind === 'box') {
    add(p.x, p.z, p.w, p.d, p.yawDeg)
    return
  }
  const span = Math.min(360, p.a1 - p.a0)
  const n = Math.max(1, Math.ceil(span / ARC_STEP))
  const step = span / n
  const rm = (p.rIn + p.rOut) / 2
  for (let i = 0; i < n; i++) {
    const a = p.a0 + step * (i + 0.5)
    const w = 2 * p.rOut * Math.sin(rad(step) / 2) + 0.06
    add(CENTER.x + rm * Math.cos(rad(a)), CENTER.z + rm * Math.sin(rad(a)), w, p.rOut - p.rIn, a + 90)
  }
}

function buildShelter(s: (typeof SHELTERS)[number]) {
  const k = s.shape
  const h = k.y1 - k.y0
  if (k.kind === 'cyl') {
    cylinder(v3(k.x, k.y0 + h / 2, k.z), v3(k.r * 2, h, k.r * 2), COLORS.stoneDark, { collider: true })
    return
  }
  const c = Math.cos(rad(k.yawDeg)), sn = Math.sin(rad(k.yawDeg))
  box(v3(k.x, k.y0 + h / 2, k.z), v3(k.w, h, k.d), s.look === 'slab' ? COLORS.stone : COLORS.stoneDark, { collider: true, rotation: rot(k.yawDeg) })
  if (s.look === 'arch' || s.look === 'slab') {
    // Roof shelters stand on two end pillars.
    const base = TIER_Y[s.tier]
    const ph = k.y0 - base
    for (const side of [-1, 1]) {
      const off = side * (k.w / 2 - 0.3)
      box(v3(k.x + off * c, base + ph / 2, k.z + off * sn), v3(0.6, ph, Math.max(0.6, k.d - 0.4)), COLORS.stoneDark, { collider: true, rotation: rot(k.yawDeg) })
    }
  }
  // Glass-cyan trim along the top so shelters read in the dark.
  box(v3(k.x, k.y1 + 0.03, k.z), v3(k.w, 0.06, k.d), COLORS.trim, { glow: true, intensity: 0.8, rotation: rot(k.yawDeg) })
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
  for (const e of tierPads[tier]) {
    if (c === 'safe') paint(e, COLORS.stone)
    else if (c === 'crackle') paint(e, flick ? COLORS.crackleA : COLORS.crackleB, true, flick ? 0.9 : 0.4)
    else paint(e, flick ? COLORS.chargedA : COLORS.chargedB, true, flick ? 2.2 : 1.3)
  }
}

// ---------------- Mirrors ----------------

export function mirrorUnderPlayer(): number {
  return R.mirrorAt(MIRRORS, playerFeet(), 0.4, usedMirrors)
}

export function shatterMirror(i: number) {
  if (usedMirrors.has(i)) return
  usedMirrors.add(i)
  const m = MIRRORS[i]
  shardBurst(v3(m.x, m.y + 0.5, m.z), 12, 3)
  sfx('shatter')
  hide(mirrorEnts[i])
}

function restoreMirrors() {
  MIRRORS.forEach((m, i) => {
    const t = Transform.getMutable(mirrorEnts[i])
    t.position = v3(m.x, m.y + 0.04, m.z)
    t.scale = v3(m.r * 2, 0.06, m.r * 2)
  })
  usedMirrors.clear()
}

// ---------------- Vents ----------------

type VentRt = { base: Entity; column: Entity; trigger: Entity; to: number; x: number; z: number; y: number; h: number; r: number; active: boolean; inside: boolean }
const vents: VentRt[] = []

function setupVents() {
  for (const d of VENTS) {
    const h = TIER_Y[d.to] - d.y + 2
    const base = cylinder(v3(d.x, d.y + 0.05, d.z), v3(d.r * 2, 0.1, d.r * 2), COLORS.ventOff)
    const column = cylinder(v3(d.x, d.y + h / 2, d.z), v3(0, 0, 0), COLORS.air)
    const vent = { base, column, trigger: base, to: d.to, x: d.x, z: d.z, y: d.y, h, r: d.r, active: false, inside: false } as VentRt
    vent.trigger = zone(v3(d.x, d.y + h / 2, d.z), v3(d.r * 2, h, d.r * 2), {
      enter: (who) => {
        if (!isMe(who)) return
        vent.inside = true
        if (vent.active) pushVent(vent, true)
      },
      exit: (who) => {
        if (!isMe(who)) return
        vent.inside = false
        Physics.removeForceFromPlayer(vent.trigger)
      }
    })
    vents.push(vent)
  }
}

function pushVent(v: VentRt, kick: boolean) {
  if (kick) Physics.applyImpulseToPlayer(v3(0, 1, 0), T.VENT_IMPULSE * tuning.push)
  Physics.applyForceToPlayer(v.trigger, v3(0, 1, 0), T.VENT_FORCE * tuning.push)
}

function setVent(v: VentRt, on: boolean) {
  if (v.active === on) return
  v.active = on
  if (on) {
    paint(v.base, COLORS.ventOn, true)
    sfx('vent')
  } else paint(v.base, COLORS.ventOff)
  Transform.getMutable(v.column).scale = on ? v3(v.r * 2, v.h, v.r * 2) : v3(0, 0, 0)
  if (v.inside) {
    if (on) pushVent(v, true)
    else Physics.removeForceFromPlayer(v.trigger)
  }
}

/** Every vent that lifts to `tier` (the approach vent lifts to tier 0). */
export function setVentsTo(tier: number, on: boolean) {
  for (const v of vents) if (v.to === tier) setVent(v, on)
}

// ---------------- Gate ----------------

function setupGate() {
  const y = GATE.y
  for (const side of [-1, 1]) box(v3(GATE.x + side * (GATE.w / 2), y + 1.75, GATE.z), v3(0.6, 3.5, 0.6), COLORS.stoneDark, { collider: true })
  box(v3(GATE.x, y + 3.65, GATE.z), v3(GATE.w + 0.6, 0.3, 0.6), COLORS.trim, { glow: true, intensity: 1.4 })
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

/** Show up to `n` runes on `tier` (from RUNE_SPOTS) for `seconds`. */
export function spawnRunes(tier: number, n: number, seconds: number) {
  const free = shuffle(RUNE_SPOTS.filter((s) => s.tier === tier && !runes.some((r) => r.active && Math.hypot(r.x - s.x, r.z - s.z) < 1)))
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

// ---------------- Sky, fog, distant lightning ----------------

function setupSky() {
  SkyboxTime.createOrReplace(engine.RootEntity, { fixedTime: NIGHT })
  EnvironmentFog.createOrReplace(engine.RootEntity, { color: { keys: [{ time: 0.9, color: COLORS.fog }] }, density: FOG_DENSITY })
  // Two faint sheet-lightning panels at the north and east scene edges, shown for a split second.
  const panels = [
    box(v3(32, 60, 63.5), v3(0, 0, 0), COLORS.flash, { glow: true, intensity: 3 }),
    box(v3(63.5, 60, 32), v3(0, 0, 0), COLORS.flash, { glow: true, intensity: 3 })
  ]
  const sizes = [v3(64, 40, 0.1), v3(0.1, 40, 64)]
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
  restoreMirrors()
  for (const v of vents) {
    v.inside = false
    Physics.removeForceFromPlayer(v.trigger)
    v.active = true // force a full repaint and rescale below
    setVent(v, false)
    if (v.y < TIER_Y[0]) setVent(v, true) // only the approach vent starts on
  }
  clearRunes()
}
