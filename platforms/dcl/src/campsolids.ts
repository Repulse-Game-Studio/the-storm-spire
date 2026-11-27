// Solid camp props: an invisible primitive collider on each banner pillar, the fountain, the barrel, the woodpile, the
// fire ring, the logs and stumps round it and the torches, read from the decoration as placed (after the Creator Hub
// edits), so a prop moved in the Hub takes its collider with it. The models themselves never collide (lookdecor.ts).
//
// Each shape is in the model's own frame at scale 1 (fantasyglb.ts sizes), then scaled and turned like the model: a box
// or an upright cylinder, `off` m along the model's +Z (the pillar's post stands off the centre of its bounds, which
// include the banner's arm). Like swampwalls.ts, the walking band (up to LOW m) has the default layers, which stop the
// avatar; anything above it is physics only, so the third-person camera isn't pushed about by a tall post. The avatar
// steps up onto anything about 0.5 m high, so the logs and stumps can be climbed on, like the real thing.
// The seats stay sittable: sitting puts you where a log's or stump's box would push you off it, so hearth.ts turns
// those boxes off while you sit (setSeatSolids) and back on once you've walked away.
import { ColliderLayer, engine, Entity, MeshCollider } from '@dcl/sdk/ecs'
import { Quaternion } from '@dcl/sdk/math'
import { decoYaw } from '@shared/spire/campfire'
import type { Deco } from '@shared/spire/decor'
import { place, v3 } from './lib'
import { placedDecor } from './looks'

type Shape = { kind: 'box' | 'cyl'; w: number; d: number; h: number; off?: number }

const SOLID: Record<string, Shape> = {
  banner_pillar: { kind: 'box', w: 0.9, d: 0.9, h: 3.2, off: 0.46 }, // the stone post, not the arm
  fairy_fountain: { kind: 'cyl', w: 1, d: 1, h: 0.9 },
  fairy_dust_barrel: { kind: 'cyl', w: 0.84, d: 0.84, h: 1.05 },
  woodpile: { kind: 'box', w: 2.9, d: 0.9, h: 0.56 },
  fire_ring: { kind: 'cyl', w: 1.9, d: 1.9, h: 1.2 }, // taller than the stones: a 0.5 m step you'd climb, into the fire
  medium_log: { kind: 'box', w: 3, d: 0.46, h: 0.5 },
  tree_stump: { kind: 'box', w: 0.6, d: 0.6, h: 0.48 }, // the trunk, not the roots
  magic_gemstone_torch: { kind: 'cyl', w: 0.34, d: 0.34, h: 1.18 }
}
const LOW = 1.8 // the walking band's top over the ground
const SEATS = new Set(['medium_log', 'tree_stump'])
const seatParts: { e: Entity; kind: Shape['kind'] }[] = []

function collide(e: Entity, kind: Shape['kind'], layers?: ColliderLayer) {
  if (kind === 'box') layers === undefined ? MeshCollider.setBox(e) : MeshCollider.setBox(e, layers)
  else layers === undefined ? MeshCollider.setCylinder(e) : MeshCollider.setCylinder(e, undefined, undefined, layers)
}

/** The logs' and stumps' colliders on or off (off while the player sits: hearth.ts). */
export function setSeatSolids(on: boolean) {
  for (const p of seatParts) on ? collide(p.e, p.kind) : MeshCollider.deleteFrom(p.e)
}

function part(d: Deco, s: Shape, yaw: number, y0: number, y1: number, layers?: ColliderLayer) {
  const rot = Quaternion.fromEulerDegrees(0, -yaw, 0)
  // The model's local +Z on the ground, at layout yaw `yaw`: (-sin, cos).
  const r = (yaw * Math.PI) / 180, off = (s.off ?? 0) * d.sz
  const e = engine.addEntity()
  place(e, v3(d.x - Math.sin(r) * off, (y0 + y1) / 2, d.z + Math.cos(r) * off), v3(s.w * d.sx, y1 - y0, s.d * d.sz), undefined, rot)
  collide(e, s.kind, layers)
  return e
}

export function setupCampSolids() {
  for (const d of placedDecor()) {
    const s = SOLID[d.m.split('/').pop() ?? '']
    if (!s || d.flip || d.y > 0.5) continue // (a torch up on a pillar: the pillar's collider has it)
    const yaw = decoYaw(d), top = d.y + s.h * d.sy
    const e = part(d, s, yaw, d.y, Math.min(top, d.y + LOW))
    if (SEATS.has(d.m.split('/').pop() ?? '')) seatParts.push({ e, kind: s.kind })
    if (top > d.y + LOW) part(d, s, yaw, d.y + LOW, top, ColliderLayer.CL_PHYSICS)
  }
}
