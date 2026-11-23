// Static world: floor, arena ring, the hollow trunk with the bell, roots, the spiral of branch
// platforms, the glide perch and the canopy. Nothing here moves except the bell (see fight.ts).
import { AudioSource, engine, Entity, Transform } from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { box, COLORS, cylinder, label, sphere, v3, V3, yaw } from './lib'
import { CENTER, START, TUNING as T } from './tuning'

export const BELL_SOUND = 'assets/bell.wav'

export type Arena = {
  bellPivot: Entity // swings when the bell rings
  bell: Entity // repainted for the glow flash; plays the sound
  pulse: Entity // translucent sphere that grows on each toll
  rootTips: V3[]
  rootKnobs: Entity[]
}

/** Point at `radius` from the trunk centre, at compass angle `deg` (0 = north, 90 = east). */
export function around(deg: number, radius: number, y: number): V3 {
  const a = (deg * Math.PI) / 180
  return v3(CENTER.x + Math.sin(a) * radius, y, CENTER.z + Math.cos(a) * radius)
}

/** A static ring of thin boxes (used for the arena edge). */
function ring(radius: number, y: number, segments: number, color: Color4) {
  for (let i = 0; i < segments; i++) {
    const deg = (i * 360) / segments
    const len = ((2 * Math.PI * radius) / segments) * 1.05
    box(around(deg, radius, y), v3(len, 0.06, 0.25), color, { collider: false, glow: true, rotation: yaw(deg) })
  }
}

/** Box stretched between two points, its local Y along the segment. */
function beam(a: V3, b: V3, thickness: number, color: Color4) {
  const d = Vector3.subtract(b, a)
  const len = Vector3.length(d)
  const rot = Quaternion.fromToRotation(v3(0, 1, 0), Vector3.normalize(d))
  return box(Vector3.lerp(a, b, 0.5), v3(thickness, len, thickness), color, { collider: false, rotation: rot })
}

export function buildArena(): Arena {
  // Ground over all 16 parcels, and the arena disc.
  box(v3(32, -0.05, 32), v3(64, 0.1, 64), COLORS.ground)
  cylinder(v3(CENTER.x, 0.01, CENTER.z), v3(T.ARENA_RADIUS * 2, 0.02, T.ARENA_RADIUS * 2), COLORS.arena)
  ring(T.ARENA_RADIUS, 0.05, 48, COLORS.wave)

  // Start pad, south of the arena.
  box(v3(START.x, 0.05, START.z), v3(4, 0.1, 4), COLORS.start, { glow: true, collider: false })
  label('THE BELLROOT', v3(START.x, 4.2, START.z + 1), 3)
  label('Step into the ring to begin (or press Start)\nJump the shockwaves · grab a seed · climb · glide into the bell', v3(START.x, 2.6, START.z + 1), 1.2)

  // Hollow trunk: a ring of wall boxes, with a doorway at ground level on the south side
  // so you can walk out if you drop past the bell.
  const N = 14
  const wallR = (T.TRUNK_OUTER_RADIUS + T.TRUNK_INNER_RADIUS) / 2
  const thick = T.TRUNK_OUTER_RADIUS - T.TRUNK_INNER_RADIUS
  const width = ((2 * Math.PI * T.TRUNK_OUTER_RADIUS) / N) * 1.1
  for (let i = 0; i < N; i++) {
    const deg = (i * 360) / N
    const door = Math.abs(deg - 180) < 1
    const y0 = door ? 3 : 0
    const h = T.TRUNK_HEIGHT - y0
    box(around(deg, wallR, y0 + h / 2), v3(width, h, thick), COLORS.bark, { rotation: yaw(deg) })
  }
  label('door', around(180, T.TRUNK_OUTER_RADIUS + 0.5, 3.5), 1)

  // Upper limbs from the rim to the canopy (visual only).
  for (const deg of [45, 135, 225, 315]) {
    beam(around(deg, 3.5, T.TRUNK_HEIGHT - 1), around(deg, 9, 28), 1.4, COLORS.bark)
  }
  // Canopy: a ring of leaf blobs, open above the hollow.
  for (let i = 0; i < 6; i++) {
    const deg = i * 60 + 15
    sphere(around(deg, 10, 30 + (i % 2) * 2), v3(12, 7, 12), COLORS.leaves)
  }
  sphere(around(0, 0, 36), v3(10, 4, 10), COLORS.leaves)

  // Bell: hangs from a crossbeam just under the rim. The pivot sits at the beam so it swings.
  const beamY = T.TRUNK_HEIGHT - 0.5
  box(v3(CENTER.x, beamY, CENTER.z), v3(T.TRUNK_INNER_RADIUS * 2, 0.5, 0.5), COLORS.branch, { collider: false })
  const bellPivot = engine.addEntity()
  Transform.create(bellPivot, { position: v3(CENTER.x, beamY, CENTER.z) })
  const bellH = 4
  const bellTopLocal = T.BELL_TOP - beamY
  const bell = cylinder(v3(0, bellTopLocal - bellH / 2, 0), v3(1, bellH, 1), COLORS.bronze, {
    parent: bellPivot,
    collider: true,
    top: 2.5,
    bottom: 3.2
  })
  cylinder(v3(0, bellTopLocal - bellH, 0), v3(1, 0.4, 1), COLORS.bronze, { parent: bellPivot, top: 3.3, bottom: 3.4 })
  cylinder(v3(0, bellTopLocal / 2, 0), v3(0.25, -bellTopLocal, 0.25), COLORS.branch, { parent: bellPivot }) // chain
  AudioSource.create(bell, { audioClipUrl: BELL_SOUND, playing: false, loop: false, volume: 1, global: true })

  const pulse = sphere(v3(CENTER.x, T.BELL_TOP, CENTER.z), v3(0, 0, 0), COLORS.pulse, { glow: true })

  // Roots: low slabs out to a knob at each tip. Shockwaves start at the knobs.
  const rootTips: V3[] = []
  const rootKnobs: Entity[] = []
  for (let i = 0; i < T.ROOT_COUNT; i++) {
    const deg = 30 + (i * 360) / T.ROOT_COUNT
    const inner = T.TRUNK_OUTER_RADIUS - 0.5
    const len = T.ROOT_TIP_RADIUS - inner
    box(around(deg, inner + len / 2, 0.3), v3(1.3, 0.6, len), COLORS.bark, { collider: false, rotation: yaw(deg) })
    const tip = around(deg, T.ROOT_TIP_RADIUS, 0)
    rootTips.push(tip)
    rootKnobs.push(sphere(v3(tip.x, 0.4, tip.z), v3(1.8, 1.2, 1.8), COLORS.bark))
  }

  // Spiral of branch platforms around the trunk, each with a branch back to the bark.
  let last = v3(0, 0, 0)
  let lastDeg = 0
  for (let i = 0; i < T.SPIRAL_PLATFORMS; i++) {
    const deg = 200 + i * T.SPIRAL_STEP_DEG
    const y = T.SPIRAL_START_Y + i * T.SPIRAL_RISE
    const p = around(deg, T.SPIRAL_RADIUS, y)
    box(p, v3(3, 0.4, 3), COLORS.branch, { rotation: yaw(deg) })
    const bLen = T.SPIRAL_RADIUS - T.TRUNK_OUTER_RADIUS
    box(around(deg, T.TRUNK_OUTER_RADIUS + bLen / 2, y - 0.1), v3(0.7, 0.5, bLen), COLORS.bark, { rotation: yaw(deg) })
    last = p
    lastDeg = deg
  }
  // Glide perch, one jump out from the last branch.
  const perch = around(lastDeg, T.PERCH_RADIUS, last.y + T.SPIRAL_RISE)
  box(perch, v3(4, 0.4, 4), COLORS.perch, { glow: true, rotation: yaw(lastDeg) })
  box(around(lastDeg, (T.SPIRAL_RADIUS + T.PERCH_RADIUS) / 2, last.y - 0.1), v3(0.6, 0.4, T.PERCH_RADIUS - T.SPIRAL_RADIUS), COLORS.bark, {
    rotation: yaw(lastDeg),
    collider: false
  })
  label('PERCH: glide into the bell ↓', v3(perch.x, perch.y + 2.2, perch.z), 1.4, COLORS.perch)

  return { bellPivot, bell, pulse, rootTips, rootKnobs }
}
