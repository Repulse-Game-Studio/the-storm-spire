// The field: floor, start pad, pillars (with mirrors) and updraft vents.
import {
  EasingFunction,
  engine,
  Entity,
  Physics,
  removeEntityWithChildren,
  Transform,
  Tween
} from '@dcl/sdk/ecs'
import { Color4 } from '@dcl/sdk/math'
import { after, box, cylinder, isMe, label, paint, playerFeet, rgb, tuning, v3, zone } from './lib'
import { T } from './tuning'

export const COLORS = {
  floor: rgb(0.18, 0.2, 0.26),
  stone: rgb(0.42, 0.42, 0.5),
  mirror: rgb(0.75, 0.95, 1),
  ventOff: rgb(0.25, 0.3, 0.35),
  ventOn: rgb(0.4, 1, 0.9),
  air: rgb(0.5, 1, 0.95, 0.22),
  start: rgb(0.3, 0.6, 1),
  line: rgb(1, 0.85, 0.3)
}

// ---------------- Static scenery ----------------

export function setupStatic() {
  const S = T.ARENA_SIZE
  box(v3(S / 2, -0.05, S / 2), v3(S, 0.1, S), COLORS.floor)
  box(v3(S / 2, 0.02, T.ARENA_ENTRY_Z), v3(S, 0.04, 0.3), COLORS.line, { collider: false, glow: true })
  box(v3(T.START_POS.x, 0.06, T.START_POS.z), v3(4, 0.12, 3), COLORS.start, { glow: true })
  label('THE STORMGLASS SENTINEL\nwalk north to begin', v3(T.START_POS.x, 3, T.START_POS.z + 1), 2, Color4.White())
}

// ---------------- Pillars ----------------

export type Pillar = {
  x: number
  z: number
  h: number
  root: Entity
  mirror: Entity | null
  standing: boolean
  alive: boolean // entities still exist (false once a crumble finished)
}

export const pillars: Pillar[] = []

export function buildPillars() {
  for (const p of pillars) {
    if (p.alive) removeEntityWithChildren(engine, p.root)
    p.alive = p.standing = false
  }
  pillars.length = 0
  const s = T.PILLAR_SIZE
  for (const d of T.PILLARS) {
    const root = engine.addEntity()
    Transform.create(root, { position: v3(d.x, 0, d.z) })
    // Slight random tint so the pillars read apart.
    const g = 0.36 + Math.random() * 0.12
    box(v3(0, d.h / 2, 0), v3(s, d.h, s), rgb(g, g, g + 0.08), { parent: root })
    let mirror: Entity | null = null
    if (d.m) {
      mirror = box(v3(0, d.h + 0.06, 0), v3(s * 0.85, 0.12, s * 0.85), COLORS.mirror, {
        parent: root,
        glow: true,
        collider: false
      })
    }
    pillars.push({ x: d.x, z: d.z, h: d.h, root, mirror, standing: true, alive: true })
  }
}

const inFootprint = (p: Pillar, x: number, z: number, margin = 0) =>
  Math.abs(x - p.x) <= T.PILLAR_SIZE / 2 + margin && Math.abs(z - p.z) <= T.PILLAR_SIZE / 2 + margin

/** Height of whatever the bolt would land on at (x, z): a pillar top or the floor. */
export function surfaceAt(x: number, z: number): number {
  let y = 0
  for (const p of pillars) if (p.standing && inFootprint(p, x, z) && p.h > y) y = p.h
  return y
}

/** The standing pillar with an intact mirror under the player's feet, if any. */
export function mirrorUnderPlayer(): Pillar | null {
  const f = playerFeet()
  for (const p of pillars) {
    if (!p.standing || !p.mirror || !inFootprint(p, f.x, f.z, 0.2)) continue
    if (f.y >= p.h - 0.6 && f.y <= p.h + T.MIRROR_ABOVE_TOP) return p
  }
  return null
}

export function pillarUnderPlayer(): Pillar | null {
  const f = playerFeet()
  for (const p of pillars) if (p.standing && inFootprint(p, f.x, f.z, 0.3) && f.y >= p.h - 0.6) return p
  return null
}

export function shatterMirror(p: Pillar) {
  if (!p.mirror) return
  engine.removeEntity(p.mirror)
  p.mirror = null
}

export function crumble(p: Pillar) {
  if (!p.standing) return
  p.standing = false
  Tween.setMove(p.root, v3(p.x, 0, p.z), v3(p.x, -p.h - 0.5, p.z), T.CRUMBLE_SECONDS, EasingFunction.EF_EASEINQUAD)
  after(T.CRUMBLE_SECONDS + 0.1, () => {
    if (!p.alive) return
    p.alive = false
    removeEntityWithChildren(engine, p.root)
  })
}

/** Crumble `count` random standing pillars, never ones with intact mirrors or the one you're on. */
export function crumbleRandom(count: number) {
  const under = pillarUnderPlayer()
  const pool = pillars.filter((p) => p.standing && !p.mirror && p !== under)
  for (let i = 0; i < count && pool.length; i++) {
    const pick = pool.splice(Math.floor(Math.random() * pool.length), 1)[0]
    crumble(pick)
  }
}

// ---------------- Updraft vents ----------------

type Vent = { x: number; z: number; base: Entity; column: Entity; trigger: Entity; active: boolean; inside: boolean }
const vents: Vent[] = []
let ventClock = 0

export function setupVents() {
  const r = T.VENT_RADIUS
  const H = T.VENT_HEIGHT
  for (const d of T.VENTS) {
    const base = cylinder(v3(d.x, 0.05, d.z), v3(r * 2, 0.1, r * 2), COLORS.ventOff)
    const column = cylinder(v3(d.x, H / 2, d.z), v3(0, 0, 0), COLORS.air)
    const vent: Vent = { x: d.x, z: d.z, base, column, trigger: base, active: false, inside: false }
    vent.trigger = zone(v3(d.x, H / 2, d.z), v3(r * 2, H, r * 2), {
      enter: (who) => {
        if (!isMe(who)) return
        vent.inside = true
        if (vent.active) push(vent, true)
      },
      exit: (who) => {
        if (!isMe(who)) return
        vent.inside = false
        Physics.removeForceFromPlayer(vent.trigger)
      }
    })
    vents.push(vent)
  }
  shuffleVents()
  engine.addSystem((dt) => {
    ventClock += dt
    if (ventClock >= T.VENT_SWITCH_SECONDS) {
      ventClock = 0
      shuffleVents()
    }
  })
}

function push(v: Vent, kick: boolean) {
  if (kick) Physics.applyImpulseToPlayer(v3(0, 1, 0), T.VENT_IMPULSE * tuning.push)
  Physics.applyForceToPlayer(v.trigger, v3(0, 1, 0), T.VENT_FORCE * tuning.push)
}

function setVent(v: Vent, on: boolean) {
  if (v.active === on) return
  v.active = on
  const r = T.VENT_RADIUS
  Transform.getMutable(v.column).scale = on ? v3(r * 2, T.VENT_HEIGHT, r * 2) : v3(0, 0, 0)
  paint(v.base, on ? COLORS.ventOn : COLORS.ventOff, on)
  if (v.inside) {
    if (on) push(v, true)
    else Physics.removeForceFromPlayer(v.trigger)
  }
}

export function shuffleVents() {
  const order = vents.map((_, i) => i).sort(() => Math.random() - 0.5)
  const on = new Set(order.slice(0, T.VENTS_ACTIVE))
  vents.forEach((v, i) => setVent(v, on.has(i)))
}

export function stopVentForces() {
  for (const v of vents) Physics.removeForceFromPlayer(v.trigger)
}

export function resetVents() {
  stopVentForces()
  ventClock = 0
  shuffleVents()
}
