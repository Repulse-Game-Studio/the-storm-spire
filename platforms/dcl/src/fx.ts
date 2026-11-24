// Pooled primitive effects: embers, glass splinters, light shards, heal motes, parry glints, pulse discs
// and floating damage numbers. Every pool is created once at startup and reused round-robin, so
// nothing is spawned per frame. Particles fly with Tween.setMove and are hidden again by a frame
// timer (with a generation check so a stale timer never hides a particle that has been reused).
import { Billboard, BillboardMode, EasingFunction, engine, Entity, TextShape, Transform, Tween } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion } from '@dcl/sdk/math'
import { after, box, cylinder, hide, place, rand, rgb, v3, V3 } from './lib'
import { T } from '@shared/spire/tuning'

export const FX_COLORS = {
  ember: rgb(1, 0.82, 0.35), // the player's effects: warm gold
  glass: rgb(0.55, 0.7, 1), // the Sentinel's glass (pale blue)
  shard: rgb(1, 0.82, 0.35),
  heal: rgb(0.35, 1, 0.5),
  glint: rgb(0.92, 0.95, 1), // sparkles: silver-white, so they never read as a clap ring
  pulseFire: rgb(1, 0.55, 0.15, 0.4),
  pulseSun: rgb(1, 0.95, 0.6, 0.45)
}

// Damage number colours (TextShape colours, not materials).
export const NUM = {
  normal: Color4.create(1, 1, 1, 1),
  crit: Color4.create(1, 0.85, 0.2, 1),
  weak: Color4.create(1, 0.5, 0.1, 1),
  parry: Color4.create(0.8, 0.88, 1, 1), // PARRY! / SHELTERED: silver
  heal: Color4.create(0.4, 1, 0.5, 1),
  hurt: Color4.create(1, 0.3, 0.25, 1),
  xp: Color4.create(0.8, 0.6, 1, 1)
}

type Pool = { list: Entity[]; gen: number[]; next: number }

function makePool(n: number, color: Color4): Pool {
  const list: Entity[] = []
  for (let i = 0; i < n; i++) list.push(box(v3(0, -20, 0), v3(0, 0, 0), color, { glow: true, intensity: 2 }))
  return { list, gen: list.map(() => 0), next: 0 }
}

function take(p: Pool): { e: Entity; gen: number; i: number } {
  const i = p.next
  p.next = (p.next + 1) % p.list.length
  p.gen[i]++
  return { e: p.list[i], gen: p.gen[i], i }
}

function release(p: Pool, i: number, gen: number, delay: number) {
  after(delay, () => {
    if (p.gen[i] !== gen) return
    Tween.deleteFrom(p.list[i])
    hide(p.list[i])
  })
}

let embers: Pool
let glass: Pool
let shards: Pool
let heal: Pool
let glint: Pool
let pulses: Pool
let pulseSun: Pool
let numbers: Pool
let jitter = 0

export function setupFx() {
  embers = makePool(T.FX_EMBERS, FX_COLORS.ember)
  glass = makePool(T.FX_GLASS, FX_COLORS.glass)
  shards = makePool(T.FX_SHARDS, FX_COLORS.shard)
  heal = makePool(10, FX_COLORS.heal)
  glint = makePool(10, FX_COLORS.glint)
  // Flat translucent discs that grow (Dawnbreak, Thunderstep, Shardling bursts).
  const discs = (n: number, c: Color4): Pool => {
    const list: Entity[] = []
    for (let i = 0; i < n; i++) list.push(cylinder(v3(0, -20, 0), v3(0, 0, 0), c, { glow: true, intensity: 1.2 }))
    return { list, gen: list.map(() => 0), next: 0 }
  }
  pulses = discs(4, FX_COLORS.pulseFire)
  pulseSun = discs(2, FX_COLORS.pulseSun)
  // Floating damage numbers.
  const nl: Entity[] = []
  for (let i = 0; i < T.FX_NUMBERS; i++) {
    const e = engine.addEntity()
    place(e, v3(0, -20, 0), v3(0, 0, 0))
    TextShape.create(e, { text: '', fontSize: 4, textColor: NUM.normal, outlineWidth: 0.2, outlineColor: Color3.Black() })
    Billboard.create(e, { billboardMode: BillboardMode.BM_ALL })
    nl.push(e)
  }
  numbers = { list: nl, gen: nl.map(() => 0), next: 0 }
}

/** Hide every pooled effect (restart). */
export function resetFx() {
  for (const p of [embers, glass, shards, heal, glint, pulses, pulseSun, numbers]) {
    p.list.forEach((e, i) => {
      p.gen[i]++
      Tween.deleteFrom(e)
      hide(e)
    })
  }
}

function fly(p: Pool, from: V3, to: V3, scale: V3, seconds: number, rot?: Quaternion) {
  const { e, gen, i } = take(p)
  jitter = (jitter + 0.0007) % 0.01 // a reused tween always gets different values, so it restarts
  const start = v3(from.x + jitter, from.y, from.z)
  const t = Transform.getMutable(e)
  t.position = start
  t.scale = v3(scale.x, scale.y, scale.z)
  t.rotation = rot ?? Quaternion.fromEulerDegrees(rand(0, 360), rand(0, 360), rand(0, 360))
  Tween.setMove(e, start, v3(to.x, to.y, to.z), seconds * 1000, EasingFunction.EF_EASEOUTQUAD)
  release(p, i, gen, seconds)
}

/** Burst of particles thrown outward (and a bit up) from `at`. */
function burst(p: Pool, at: V3, count: number, dist: number, up: number, size: number, seconds: number) {
  for (let k = 0; k < count; k++) {
    const a = rand(0, Math.PI * 2)
    const d = dist * rand(0.5, 1)
    const to = v3(at.x + Math.cos(a) * d, at.y + up * rand(0.3, 1), at.z + Math.sin(a) * d)
    const s = size * rand(0.7, 1.2)
    fly(p, at, to, v3(s, s, s), seconds * rand(0.7, 1))
  }
}

export const emberBurst = (at: V3, count = 6, dist = 2.5) => burst(embers, at, count, dist, 2, 0.2, 0.5)
export const glassBurst = (at: V3, count = 6, dist = 2.2) => burst(glass, at, count, dist, 1.2, 0.28, 0.6)
export const shardBurst = (at: V3, count = 8, dist = 3.5) => burst(shards, at, count, dist, 3, 0.3, 0.8)
export const glintBurst = (at: V3, count = 6, dist = 2.5) => burst(glint, at, count, dist, 2, 0.22, 0.5)

/** Motes rising around a point (level-up, heal). */
export function rise(at: V3, kind: 'heal' | 'shard', count = 8, height = 3) {
  const p = kind === 'heal' ? heal : shards
  for (let k = 0; k < count; k++) {
    const a = rand(0, Math.PI * 2)
    const r = rand(0.3, 0.9)
    const from = v3(at.x + Math.cos(a) * r, at.y + rand(-0.6, 0.2), at.z + Math.sin(a) * r)
    const s = rand(0.12, 0.22)
    fly(p, from, v3(from.x, from.y + height * rand(0.6, 1), from.z), v3(s, s, s), rand(0.7, 1.1))
  }
}

/** A flat disc that grows from `from` to `to` metres across (cosmetic). */
export function pulse(at: V3, to: number, seconds: number, kind: 'fire' | 'sun' = 'fire') {
  const p = kind === 'sun' ? pulseSun : pulses
  const { e, gen, i } = take(p)
  jitter = (jitter + 0.0007) % 0.01
  const t = Transform.getMutable(e)
  t.position = v3(at.x, at.y, at.z)
  t.rotation = Quaternion.Identity()
  const a = v3(0.3 + jitter, 0.08, 0.3)
  t.scale = a
  Tween.setScale(e, a, v3(to, 0.08, to), seconds * 1000, EasingFunction.EF_EASEOUTQUAD)
  release(p, i, gen, seconds)
}

/** A floating number (damage, heal, XP) that rises and vanishes. */
export function floatText(at: V3, text: string, color: Color4, size = 4) {
  const { e, gen, i } = take(numbers)
  jitter = (jitter + 0.0007) % 0.01
  const ts = TextShape.getMutable(e)
  ts.text = text
  ts.textColor = color
  ts.fontSize = size
  const start = v3(at.x + rand(-0.4, 0.4) + jitter, at.y, at.z + rand(-0.4, 0.4))
  const t = Transform.getMutable(e)
  t.position = start
  t.scale = v3(1, 1, 1)
  Tween.setMove(e, start, v3(start.x, start.y + T.NUMBER_RISE, start.z), T.NUMBER_SECONDS * 1000, EasingFunction.EF_EASEOUTQUAD)
  release(numbers, i, gen, T.NUMBER_SECONDS)
}
