// Builds the static arena: sea, dock, sea-stack tower, the Warden, its beam, the three
// platform rings with braziers and canopies, and the (sunken) bridge stairs.
// Pure construction: no game logic here. fight.ts drives what this returns.
import { engine, Entity, Transform, VisibilityComponent } from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { box, COLORS, cylinder, label, polar, sphere, v3, V3, zone } from './lib'
import { BRIDGE, CENTER, DOCK, LANTERN_Y, RING1_START_DEG, RINGS, SEA_FLOOR_TOP, T, TOWER } from './tuning'

export type Brazier = {
  ring: number
  pos: V3 // plate centre, at the platform top
  plate: Entity
  flames: Entity[]
  lit: boolean
  progress: number
}
export type Shelter = { x: number; z: number; y0: number; y1: number; r: number }
export type BridgeStep = { root: Entity; target: V3 }
export type Bridge = { steps: BridgeStep[]; ledge: V3; raised: boolean }
export type Arena = {
  water: Entity
  wardenPivot: Entity
  beamCone: Entity
  lanternCore: Entity
  braziers: Brazier[]
  shelters: Shelter[]
  bridges: Bridge[] // bridges[i] leads from ring i to ring i+1
  ringStartDeg: number[] // yaw of platform 0 on each ring
  onVent: (cb: (ring: number) => void) => void
}

const SHELTER_R = 2

export function buildArena(): Arena {
  // ── Sea ──
  box(v3(32, SEA_FLOOR_TOP - 0.5, 32), v3(64, 1, 64), COLORS.seaFloor)
  const water = box(v3(32, T.SEA_LEVEL - 0.1, 32), v3(64, 0.2, 64), COLORS.sea, { collider: false, glow: 0.15 })

  // ── Dock (start) ──
  const dockLen = DOCK.z1 - DOCK.z0
  box(v3(DOCK.x, DOCK.top - 0.2, (DOCK.z0 + DOCK.z1) / 2), v3(DOCK.width, 0.4, dockLen), COLORS.wood)
  for (const sx of [-1, 1])
    for (const z of [1, 5, 9]) box(v3(DOCK.x + sx * (DOCK.width / 2 - 0.3), DOCK.top / 2 - 1.5, z), v3(0.4, DOCK.top + 3, 0.4), COLORS.wood)
  label('THE LIGHTHOUSE WARDEN', v3(DOCK.x, DOCK.top + 4.2, 3), 2.4, Color4.create(1, 0.85, 0.4, 1))
  label('Light every brazier. Stay out of the beam.\nWalk onto the rocks to begin.', v3(DOCK.x, DOCK.top + 2.8, 3), 1.2)

  // ── Sea-stack tower ──
  cylinder(v3(CENTER.x, 0, CENTER.z), v3(10, 6, 10), COLORS.darkRock, { top: 0.35, bottom: 0.5 })
  cylinder(v3(CENTER.x, (3 + TOWER.top) / 2, CENTER.z), v3(TOWER.radius * 2, TOWER.top - 3, TOWER.radius * 2), Color4.create(0.85, 0.84, 0.8, 1))
  for (const y of [8, 16, 24]) cylinder(v3(CENTER.x, y, CENTER.z), v3(TOWER.radius * 2 + 0.1, 2, TOWER.radius * 2 + 0.1), Color4.create(0.7, 0.15, 0.12, 1), { collider: false })
  cylinder(v3(CENTER.x, TOWER.top - 0.3, CENTER.z), v3(7, 0.6, 7), COLORS.darkRock)

  // ── The Warden (turns with its beam; +Z in the pivot is where it looks) ──
  const wardenPivot = engine.addEntity()
  Transform.create(wardenPivot, { position: v3(CENTER.x, TOWER.top, CENTER.z) })
  const p = { collider: false, parent: wardenPivot }
  cylinder(v3(0, 3, 0), v3(3.6, 6, 3.6), COLORS.warden, { ...p, top: 0.3 })
  box(v3(0, 7.4, 0), v3(3, 3.2, 2), COLORS.warden, p)
  box(v3(0, 9, 0), v3(5.2, 1, 2.2), COLORS.brass, p)
  for (const sx of [-1, 1]) {
    box(v3(sx * 2.7, 6.6, 0.3), v3(0.9, 5, 0.9), COLORS.warden, { ...p, rotation: Quaternion.fromEulerDegrees(-15, 0, sx * 12) })
    sphere(v3(sx * 3.2, 4, 1), v3(1.2, 1.2, 1.2), COLORS.brass, p)
  }
  cylinder(v3(0, 10, 0), v3(0.9, 1, 0.9), COLORS.brass, p)
  cylinder(v3(0, 10.7, 0), v3(3.2, 0.4, 3.2), COLORS.brass, p)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(v3(sx * 1.2, 12.2, sz * 1.2), v3(0.25, 2.8, 0.25), COLORS.brass, p)
  cylinder(v3(0, 14.3, 0), v3(3.6, 1.4, 3.6), COLORS.brass, { ...p, top: 0 })
  sphere(v3(0, 15.3, 0), v3(0.6, 0.6, 0.6), COLORS.lantern, { ...p, glow: 2 })
  const lanternCore = sphere(v3(0, LANTERN_Y - TOWER.top, 0), v3(2, 2, 2), COLORS.lantern, { ...p, glow: 4 })
  box(v3(0, LANTERN_Y - TOWER.top, 1.1), v3(1.6, 1.3, 0.2), COLORS.lantern, { ...p, glow: 5 })

  // ── Beam: an elliptical cone from the lantern, pitched down the ring "cone" ──
  const pitch = (T.BEAM_PITCH_DEG * Math.PI) / 180
  const dir = v3(0, -Math.sin(pitch), Math.cos(pitch))
  const L = T.BEAM_LENGTH
  const rLat = L * Math.cos(pitch) * Math.tan((T.BEAM_HALF_ARC_DEG * Math.PI) / 180)
  const rEl = L * Math.tan((T.BEAM_HALF_PITCH_DEG * Math.PI) / 180)
  const beamCone = cylinder(
    Vector3.add(v3(0, LANTERN_Y - TOWER.top, 0), Vector3.scale(dir, L / 2)),
    v3(rLat * 2, L, rEl * 2),
    COLORS.beam,
    { ...p, top: 0, bottom: 0.5, glow: 1.2, rotation: Quaternion.fromToRotation(Vector3.Down(), dir) }
  )
  VisibilityComponent.create(beamCone, { visible: true })

  // ── Rings ──
  const braziers: Brazier[] = []
  const shelters: Shelter[] = []
  const bridges: Bridge[] = []
  const ringStartDeg: number[] = []
  let startDeg = RING1_START_DEG
  const ventCallbacks: ((ring: number) => void)[] = []

  RINGS.forEach((ring, ri) => {
    ringStartDeg.push(startDeg)
    const step = 360 / ring.count
    for (let i = 0; i < ring.count; i++) {
      const yaw = startDeg + i * step
      const c = polar(CENTER.x, CENTER.z, ring.radius, yaw, ring.top)
      const d = ring.platformRadius * 2
      cylinder(v3(c.x, ring.top - 0.6, c.z), v3(d, 1.2, d), COLORS.rock, { bottom: 0.38 })
      cylinder(v3(c.x, ring.top - 1.8, c.z), v3(d * 0.75, 1.2, d * 0.75), COLORS.darkRock, { bottom: 0.1, top: 0.5, collider: false })

      if (ring.braziers.includes(i)) {
        const plate = cylinder(v3(c.x, ring.top + 0.06, c.z), v3(2.8, 0.12, 2.8), COLORS.coal, { collider: false })
        const flames: Entity[] = []
        for (let k = 0; k < 4; k++) {
          const f = polar(c.x, c.z, 1.55, yaw + 45 + k * 90, ring.top + 0.8)
          cylinder(v3(f.x, ring.top + 0.35, f.z), v3(0.5, 0.7, 0.5), COLORS.brass, { collider: false })
          const flame = cylinder(v3(f.x, ring.top + 1.25, f.z), v3(0.55, 1.1, 0.55), COLORS.fire, { collider: false, top: 0, glow: 4 })
          VisibilityComponent.create(flame, { visible: false })
          flames.push(flame)
        }
        braziers.push({ ring: ri, pos: c, plate, flames, lit: false, progress: 0 })
      }

      if (ring.shelters.includes(i)) {
        const post = polar(c.x, c.z, ring.platformRadius - 0.6, yaw, ring.top + 1.4)
        box(post, v3(0.35, 2.8, 0.35), COLORS.darkRock)
        cylinder(v3(c.x, ring.top + 2.95, c.z), v3(SHELTER_R * 2, 0.3, SHELTER_R * 2), COLORS.canopy)
        shelters.push({ x: c.x, z: c.z, y0: ring.top + 2.8, y1: ring.top + 3.1, r: SHELTER_R })
      }
    }

    // Bridge stairs from this ring up to a launch ledge outside the next ring.
    const next = RINGS[ri + 1]
    if (!next || ring.bridgeFrom === undefined) return
    const r = ring.radius + BRIDGE.out
    const fromDeg = startDeg + ring.bridgeFrom * step
    const ledgeY = next.top + BRIDGE.ledgeAboveNext
    const n = Math.ceil((ledgeY - ring.top) / BRIDGE.maxRise)
    const rise = (ledgeY - ring.top) / n
    const dDeg = (BRIDGE.chord / r) * (180 / Math.PI)
    const steps: BridgeStep[] = []
    let ledge = v3(0, 0, 0)
    for (let s = 1; s <= n; s++) {
      const isLedge = s === n
      const target = polar(CENTER.x, CENTER.z, r, fromDeg + s * dDeg, ring.top + s * rise)
      const root = engine.addEntity()
      Transform.create(root, { position: v3(target.x, BRIDGE.hiddenY, target.z) })
      const rad = isLedge ? BRIDGE.ledgeRadius : BRIDGE.stepRadius
      cylinder(v3(0, -0.3, 0), v3(rad * 2, 0.6, rad * 2), isLedge ? COLORS.rock : COLORS.step, { parent: root, bottom: 0.4 })
      if (isLedge) {
        ledge = target
        // Vent on the ledge's outer side: an optional upward impulse before you glide in.
        const outward = polar(0, 0, 1.1, fromDeg + s * dDeg, 0)
        cylinder(v3(outward.x, 0.05, outward.z), v3(1.2, 0.1, 1.2), COLORS.vent, { parent: root, collider: false, glow: 2 })
        const vent = zone(v3(outward.x, 0.8, outward.z), v3(1.2, 1.6, 1.2), {
          enter: () => ventCallbacks.forEach((cb) => cb(ri))
        })
        Transform.getMutable(vent).parent = root
      }
      steps.push({ root, target })
    }
    bridges.push({ steps, ledge, raised: false })
    // The next ring is rotated so its platform 0 sits straight inward from the ledge.
    startDeg = fromDeg + n * dDeg
  })

  return {
    water,
    wardenPivot,
    beamCone,
    lanternCore,
    braziers,
    shelters,
    bridges,
    ringStartDeg,
    onVent: (cb) => ventCallbacks.push(cb)
  }
}
