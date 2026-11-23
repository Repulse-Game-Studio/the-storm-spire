// Shockwave rings. Each ring is a pooled set of thin boxes laid on a circle; every frame the
// boxes move out and stretch so the band grows. A ring hits you if your feet are below
// WAVE_HEIGHT while the band sweeps past you, so you jump it like a skipping rope.
import { engine, Entity, MeshRenderer, Transform } from '@dcl/sdk/ecs'
import { Quaternion } from '@dcl/sdk/math'
import { COLORS, paint, v3, V3, yaw } from './lib'
import { TUNING as T } from './tuning'

type Wave = { active: boolean; cx: number; cz: number; r: number; speed: number; segs: Entity[] }
type Slam = { root: number; t: number; speed: number }

const waves: Wave[] = []
const slams: Slam[] = []
const segRot: Quaternion[] = []
const segDir: { x: number; z: number }[] = []
let tips: V3[] = []
let knobs: Entity[] = []

const HIDDEN = v3(0, 0, 0)

export function setupWaves(rootTips: V3[], rootKnobs: Entity[]) {
  tips = rootTips
  knobs = rootKnobs
  for (let i = 0; i < T.RING_SEGMENTS; i++) {
    const deg = (i * 360) / T.RING_SEGMENTS
    segRot.push(yaw(deg))
    segDir.push({ x: Math.sin((deg * Math.PI) / 180), z: Math.cos((deg * Math.PI) / 180) })
  }
  for (let w = 0; w < T.MAX_WAVES; w++) {
    const segs: Entity[] = []
    for (let i = 0; i < T.RING_SEGMENTS; i++) {
      const e = engine.addEntity()
      Transform.create(e, { position: v3(32, -5, 32), scale: HIDDEN, rotation: segRot[i] })
      // Visual only: hits are tested by distance, so no collider (it would trip the avatar).
      MeshRenderer.setBox(e)
      paint(e, COLORS.wave, true, 2)
      segs.push(e)
    }
    waves.push({ active: false, cx: 0, cz: 0, r: 0, speed: 0, segs })
  }
}

/** Queue a slam: the root's knob glows for WAVE_TELEGRAPH_SECONDS, then a ring starts there. */
export function queueSlam(root: number, speed: number) {
  if (slams.some((s) => s.root === root)) return
  slams.push({ root, t: T.WAVE_TELEGRAPH_SECONDS, speed })
  paint(knobs[root], COLORS.telegraph, true, 3)
}

function spawnRing(at: V3, speed: number) {
  const w = waves.find((x) => !x.active)
  if (!w) return // pool full: skip this ring
  w.active = true
  w.cx = at.x
  w.cz = at.z
  w.r = 1.2
  w.speed = speed
}

function hide(w: Wave) {
  w.active = false
  for (const e of w.segs) {
    const t = Transform.getMutable(e)
    t.scale = HIDDEN
    t.position = v3(32, -5, 32)
  }
}

export function clearWaves() {
  for (const w of waves) if (w.active) hide(w)
  for (const s of slams) paint(knobs[s.root], COLORS.bark)
  slams.length = 0
}

export const activeWaves = () => waves.filter((w) => w.active).length

/**
 * Advance slams and rings by dt. `feet` is the player's feet position; returns the centre of the
 * ring that hit the player this frame (or null). `canHit` false = rings still move but never hit.
 */
export function updateWaves(dt: number, feet: V3, canHit: boolean): V3 | null {
  for (let i = slams.length - 1; i >= 0; i--) {
    const s = slams[i]
    s.t -= dt
    if (s.t <= 0) {
      spawnRing(tips[s.root], s.speed)
      paint(knobs[s.root], COLORS.bark)
      slams.splice(i, 1)
    }
  }

  let hit: V3 | null = null
  const reach = T.WAVE_THICKNESS / 2 + T.PLAYER_RADIUS
  const low = feet.y < T.WAVE_HEIGHT
  for (const w of waves) {
    if (!w.active) continue
    const prev = w.r
    w.r += w.speed * dt
    if (w.r > T.WAVE_MAX_RADIUS) {
      hide(w)
      continue
    }
    // Swept test: did the band pass over the player between last frame and this one?
    if (canHit && low && !hit) {
      const d = Math.hypot(feet.x - w.cx, feet.z - w.cz)
      if (d >= prev - reach && d <= w.r + reach) hit = v3(w.cx, 0, w.cz)
    }
    const len = ((2 * Math.PI * w.r) / T.RING_SEGMENTS) * 1.08
    for (let i = 0; i < w.segs.length; i++) {
      const t = Transform.getMutable(w.segs[i])
      t.position = v3(w.cx + segDir[i].x * w.r, T.WAVE_HEIGHT / 2, w.cz + segDir[i].z * w.r)
      t.scale = v3(len, T.WAVE_HEIGHT, T.WAVE_THICKNESS)
    }
  }
  return hit
}
