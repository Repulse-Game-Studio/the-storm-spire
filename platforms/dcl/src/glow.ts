// Glowing textured planes: the boss-fight visuals that are a SHAPE rather than a cloud of particles (lightning bolts,
// the aim beam, the Prism Sweep, the Thunderclap rings, the orb, floor marks, the 0:00 sky). They use the effect
// textures from shared/src/spire/fx.ts (the FX_GAME_SET set) on an emissive, alpha-blended plane, like the floor decals
// in particles.ts.
//
//   glowPlane(tex, hue, opts)     a hidden plane (opts.billboard 'all': always faces the camera, e.g. the orb; 'y':
//                                 turns around its upright axis only, e.g. a pillar of light)
//   tint(e, hue, alpha?, glow?)   recolour it (the material is only rewritten when something changed)
//   ribbon(e, from, to, width)    stretch it from `from` to `to` (the texture's height runs along that line), turned
//                                 around the line to face the camera: a bolt or beam that reads from every side
//   flat(e, at, yawDeg, w, len, up?)  lay it flat (facing up, or down with up = false): ghost beams, rings, the sky
//
// A plane's visible face is the one a camera sees when it looks along the plane's +Z (as the floor decals and the
// Billboard markers already show), so every placement here points +Z away from the viewer.
import { Billboard, BillboardMode, engine, Entity, Material, MaterialTransparencyMode, MeshRenderer, Transform } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { FX_GAME_SET, FxTex } from '@shared/spire/fx'
import { hide, place, v3, V3 } from './lib'
import { texPath } from './particles'

type Look = { tex: FxTex; hue: Color4; alpha: number; glow: number; key: string }
const looks = new Map<Entity, Look>()

const keyOf = (h: Color4, alpha: number, glow: number) =>
  `${h.r.toFixed(3)},${h.g.toFixed(3)},${h.b.toFixed(3)},${alpha.toFixed(2)},${glow.toFixed(2)}`

function paintLook(e: Entity, l: Look) {
  const src = texPath(FX_GAME_SET, l.tex)
  const a = l.alpha
  Material.setPbrMaterial(e, {
    texture: Material.Texture.Common({ src }),
    emissiveTexture: Material.Texture.Common({ src }),
    albedoColor: Color4.create(l.hue.r, l.hue.g, l.hue.b, a),
    emissiveColor: Color3.create(l.hue.r * a, l.hue.g * a, l.hue.b * a),
    emissiveIntensity: l.glow,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND,
    castShadows: false,
    metallic: 0,
    roughness: 1
  })
}

/** A hidden glowing plane with an effect texture. */
export function glowPlane(tex: FxTex, hue: Color4, opts: { alpha?: number; glow?: number; billboard?: 'all' | 'y' } = {}): Entity {
  const e = engine.addEntity()
  place(e, v3(0, -20, 0), v3(0, 0, 0))
  MeshRenderer.setPlane(e)
  if (opts.billboard) Billboard.create(e, { billboardMode: opts.billboard === 'all' ? BillboardMode.BM_ALL : BillboardMode.BM_Y })
  const alpha = opts.alpha ?? 1
  const glow = opts.glow ?? 3
  const l: Look = { tex, hue, alpha, glow, key: keyOf(hue, alpha, glow) }
  looks.set(e, l)
  paintLook(e, l)
  return e
}

/** Recolour a glow plane; a no-op when nothing changed (no material rewrite). */
export function tint(e: Entity, hue: Color4, alpha?: number, glow?: number) {
  const l = looks.get(e)
  if (!l) return
  const a = alpha ?? l.alpha
  const g = glow ?? l.glow
  const key = keyOf(hue, a, g)
  if (key === l.key) return
  l.hue = hue
  l.alpha = a
  l.glow = g
  l.key = key
  paintLook(e, l)
}

/** Where the camera is (falls back to well above the arena centre before the camera has a Transform). */
export function cameraPos(): V3 {
  const c = Transform.getOrNull(engine.CameraEntity)
  return c ? c.position : v3(32, 60, 32)
}

/**
 * Rotation for a plane whose local +Y runs along `axis` (unit) and whose face is turned around that axis towards
 * `eye`. Pure maths, so it can be checked without the engine.
 */
export function ribbonRotation(mid: V3, axis: V3, eye: V3): Quaternion.MutableQuaternion {
  // +Z points away from the viewer, square to the axis.
  let fx = mid.x - eye.x, fy = mid.y - eye.y, fz = mid.z - eye.z
  const d = fx * axis.x + fy * axis.y + fz * axis.z
  fx -= d * axis.x
  fy -= d * axis.y
  fz -= d * axis.z
  if (Math.hypot(fx, fy, fz) < 1e-4) {
    // Looking straight down the line: any square direction will do.
    const alt = Math.abs(axis.y) < 0.9 ? v3(0, 1, 0) : v3(1, 0, 0)
    const k = alt.x * axis.x + alt.y * axis.y + alt.z * axis.z
    fx = alt.x - k * axis.x
    fy = alt.y - k * axis.y
    fz = alt.z - k * axis.z
  }
  return Quaternion.lookRotation(Vector3.create(fx, fy, fz), Vector3.create(axis.x, axis.y, axis.z))
}

/** Stretch a glow plane from `from` to `to`, `width` metres across, facing the camera around the line. */
export function ribbon(e: Entity, from: V3, to: V3, width: number, eye: V3 = cameraPos()) {
  const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z
  const len = Math.hypot(dx, dy, dz)
  if (len < 1e-4) return hide(e)
  const mid = v3((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2)
  const t = Transform.getMutable(e)
  t.position = mid
  t.rotation = ribbonRotation(mid, v3(dx / len, dy / len, dz / len), eye)
  t.scale = v3(width, len, 1)
}

/**
 * Lay a glow plane flat at `at`: `len` metres along the heading `yawDeg` (0 = +Z, 90 = +X), `w` across. Faces up
 * (seen from above) unless `up` is false (seen from below: the sky).
 */
export function flat(e: Entity, at: V3, yawDeg: number, w: number, len: number, up = true) {
  const a = (yawDeg * Math.PI) / 180
  const along = Vector3.create(Math.sin(a), 0, Math.cos(a))
  const t = Transform.getMutable(e)
  t.position = v3(at.x, at.y, at.z)
  t.rotation = Quaternion.lookRotation(Vector3.create(0, up ? -1 : 1, 0), along)
  t.scale = v3(w, len, 1)
}
