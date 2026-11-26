// What rises out of a live vent (T.VENT_WIND; the debug panel's Wind button cycles the presets):
//   debris   always: stones tumbling up the column, faster as they climb, with grit and dust particles (fx.ts
//            ventGrit, ventDust): you see the air by what it carries
//   sleeve   the windlines texture scrolling up open tubes of planes round the column: air rushing up and twisting.
//            Each tube is stacked in sections so its ends can fade (the moving texture can't carry a fixed fade)
//   strokes  hand-painted wind: white brush strokes that wrap round the column, draw on, curl at the head and whip
//            away (one pool shared by every live vent). With the sleeve they're only a short burst as a vent turns on
// Presets: 'sleeve' (debris + sleeve + a burst of strokes), 'sleeve+strokes' (strokes all the time too), 'strokes'
// (debris + strokes, no sleeve). level.ts makes one per vent and turns it on and off with the vent. Entities are made
// the first time they show; turning a vent off hides them and stops its particles.
import { engine, Entity, Material, MaterialTransparencyMode, MeshRenderer, TextureWrapMode, Transform, Tween } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector2, Vector3 } from '@dcl/sdk/math'
import { FX_GAME_SET } from '@shared/spire/fx'
import { T } from '@shared/spire/tuning'
import { glowPlane } from './glow'
import { hide, model, rand, v3, V3 } from './lib'
import { emitter, setPlaying, texPath } from './particles'

export const WIND_STYLES = ['sleeve', 'sleeve+strokes', 'strokes'] as const
export type WindStyle = (typeof WIND_STYLES)[number]
export const SLEEVE_MATERIALS = ['pbr', 'cutout', 'unlit'] as const
export const windState = { style: T.VENT_WIND.STYLE as WindStyle, material: T.VENT_WIND.SLEEVE.MATERIAL as (typeof SLEEVE_MATERIALS)[number] }

const W = T.VENT_WIND
const ROCK_MODELS = ['rock_a', 'rock_b', 'boulder']
const STROKE_HUE = Color4.create(0.93, 1, 0.97, 1) // white with a breath of the updraft's mint
const SLEEVE_HUE = Color4.create(0.72, 1, 0.88, 1) // pale mint

type Rock = { e: Entity; f: number; secs: number; size: number; spin: number; axis: V3; x: number; z: number; ph: number }
type Stroke = {
  segs: Entity[]; echo: Entity[]; k: Tunnel | null; t: number; life: number; y: number; rise: number
  a: number; spin: number; arc: number; r: number; curl: boolean; hasEcho: boolean
}
type Tunnel = {
  x: number; y: number; z: number; h: number; r: number; on: boolean; t: number; spawn: number
  rocks: Rock[] | null; dust: Entity[] | null; sleeve: Sleeve[] | null
}
/** One face of one section of a sleeve tube: a plane, where it stands, and which part of the look it takes. */
type Sleeve = { e: Entity; pos: V3; yaw: number; h: number; width: number; layer: number; section: number }
const tunnels: Tunnel[] = []
const pool: Stroke[] = [] // the strokes, shared by every live vent (made the first time strokes show)

/** Strokes run all the time ('always'), only as a burst when a vent turns on, or not at all. */
const strokeMode = () => (windState.style === 'sleeve' ? 'burst' : 'always')
const showsSleeve = () => windState.style !== 'strokes'

function newRock(k: Tunnel, rock: Rock) {
  const D = W.DEBRIS
  const a = rand(0, Math.PI * 2), d = Math.sqrt(Math.random()) * k.r * D.SPREAD
  rock.x = k.x + Math.cos(a) * d
  rock.z = k.z + Math.sin(a) * d
  rock.secs = rand(D.SECONDS[0], D.SECONDS[1])
  rock.size = rand(D.SIZE[0], D.SIZE[1])
  rock.spin = rand(D.SPIN[0], D.SPIN[1])
  const ax = v3(rand(-1, 1), rand(-1, 1), rand(-1, 1)), len = Math.hypot(ax.x, ax.y, ax.z) || 1
  rock.axis = v3(ax.x / len, ax.y / len, ax.z / len)
  rock.ph = rand(0, 6)
}

function makeDebris(k: Tunnel) {
  k.rocks = Array.from({ length: W.DEBRIS.ROCKS }, (_, i) => {
    const rock: Rock = { e: model(ROCK_MODELS[i % ROCK_MODELS.length], v3(k.x, -20, k.z), v3(0, 0, 0)), f: i / W.DEBRIS.ROCKS, secs: 1, size: 0, spin: 0, axis: v3(0, 1, 0), x: k.x, z: k.z, ph: 0 }
    newRock(k, rock)
    return rock
  })
  k.dust = (['ventGrit', 'ventDust'] as const).map((n) => emitter(n, FX_GAME_SET, v3(k.x, k.y + 0.2, k.z), { playing: false }))
}

// ---- The sleeve ----

function sleeveLook(sl: Sleeve) {
  const SL = W.SLEEVE
  const L = SL.LAYERS[sl.layer]
  const a = L.ALPHA * SL.SECTIONS[sl.section][1]
  // one colour all the way up: pale mint (plain white streaks read as rain)
  const c = SLEEVE_HUE
  // the plane's own coordinates pick its slice of the column; tiling repeats the streaks round and up it
  const texture = Material.Texture.Common({
    src: texPath(FX_GAME_SET, 'windlines'),
    wrapMode: TextureWrapMode.TWM_REPEAT,
    tiling: Vector2.create(L.TILING[0], L.TILING[1])
  })
  if (windState.material !== 'pbr') {
    const cut = windState.material === 'cutout'
    Material.setBasicMaterial(sl.e, { texture, diffuseColor: Color4.create(c.r, c.g, c.b, cut ? 1 : a), alphaTest: cut ? SL.CUTOUT : 0, castShadows: false })
  } else {
    Material.setPbrMaterial(sl.e, {
      texture,
      albedoColor: Color4.create(c.r, c.g, c.b, a),
      emissiveColor: Color3.create(c.r * a, c.g * a, c.b * a),
      emissiveIntensity: SL.GLOW,
      transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND,
      castShadows: false,
      metallic: 0,
      roughness: 1
    })
  }
}

function makeSleeve(k: Tunnel) {
  const SL = W.SLEEVE
  const n = SL.SECTIONS.length
  const H = k.h * SL.HEIGHT
  const F = SL.FACES
  const dir = SL.FLIP ? -1 : 1
  const list: Sleeve[] = []
  k.sleeve = list
  SL.LAYERS.forEach((L, layer) => {
    const sp = Math.hypot(L.SPEED[0], L.SPEED[1])
    for (let section = 0; section < n; section++) {
      // one radius for the whole tube: sections at different radii step like separate rings
      const r = (k.r * (L.R[0] + L.R[1])) / 2
      const [share] = SL.SECTIONS[section]
      const below = SL.SECTIONS.slice(0, section).reduce((sum, [f]) => sum + f, 0)
      const h = H * share
      const apothem = r * Math.cos(Math.PI / F)
      const width = 2 * r * Math.sin(Math.PI / F) + 0.02 // a hair wider, so the faces meet without a crack
      const v0 = below, v1 = below + share
      for (let j = 0; j < F; j++) {
        const th = ((j + 0.5) / F) * Math.PI * 2
        const e = engine.addEntity()
        Transform.create(e, { position: v3(k.x, -20, k.z), scale: v3(0, 0, 0), rotation: Quaternion.Identity() })
        // a plane's +X runs against the way the faces go round, so its slice of U runs backwards round the tube
        const u0 = 1 - (j + 1) / F, u1 = 1 - j / F
        // the client's plane corners run bottom-left, top-left, top-right, bottom-right (front face, then back)
        MeshRenderer.setPlane(e, [u0, v0, u0, v1, u1, v1, u1, v0, u0, v0, u0, v1, u1, v1, u1, v0])
        const sl: Sleeve = {
          e, layer, section, h, width,
          pos: v3(k.x + Math.cos(th) * apothem, k.y + H * (below + share / 2), k.z + Math.sin(th) * apothem),
          yaw: (Math.atan2(Math.cos(th), Math.sin(th)) * 180) / Math.PI
        }
        sleeveLook(sl)
        // the texture shows at uv * tiling + offset, so a growing offset slides the streaks the other way: move the
        // offset down to send them up
        Tween.setTextureMoveContinuous(e, Vector2.create(-L.SPEED[0] / sp, (-dir * L.SPEED[1]) / sp), sp)
        list.push(sl)
      }
    }
  })
}

function showSleeve(k: Tunnel, on: boolean) {
  for (const sl of k.sleeve ?? []) {
    const t = Transform.getMutable(sl.e)
    t.position = on ? sl.pos : v3(k.x, -20, k.z)
    t.rotation = Quaternion.fromEulerDegrees(0, sl.yaw, 0)
    t.scale = on ? v3(sl.width, sl.h, 1) : v3(0, 0, 0)
  }
}

/** Debug: draw the sleeve with the next material (in case one renders wrong in the client). */
export function toggleSleeveMaterial() {
  windState.material = SLEEVE_MATERIALS[(SLEEVE_MATERIALS.indexOf(windState.material) + 1) % SLEEVE_MATERIALS.length]
  for (const k of tunnels) for (const sl of k.sleeve ?? []) sleeveLook(sl)
}

// ---- The strokes ----

function makeStrokes() {
  if (pool.length) return
  const S = W.STROKES
  const plane = () => glowPlane('stroke', STROKE_HUE, { alpha: S.ALPHA, glow: S.GLOW })
  for (let i = 0; i < S.POOL; i++)
    pool.push({
      segs: Array.from({ length: S.SEGMENTS }, plane), echo: Array.from({ length: S.ECHO_SEGMENTS }, plane),
      k: null, t: 0, life: 1, y: 0, rise: 0, a: 0, spin: 0, arc: 0, r: 0, curl: false, hasEcho: false
    })
}

function release(s: Stroke) {
  s.k = null
  for (const e of s.segs) hide(e)
  for (const e of s.echo) hide(e)
}

function hideDebris(k: Tunnel) {
  for (const rock of k.rocks ?? []) hide(rock.e)
  for (const e of k.dust ?? []) setPlaying(e, false)
}
function hideStrokes(k: Tunnel) {
  for (const s of pool) if (s.k === k) release(s)
}

/** A hidden updraft effect for the vent at (x, y, z), `h` metres tall, `r` the vent's radius. Returns its index. */
export function windTunnel(x: number, y: number, z: number, h: number, r: number): number {
  tunnels.push({ x, y, z, h, r, on: false, t: 0, spawn: 0, rocks: null, dust: null, sleeve: null })
  return tunnels.length - 1
}

export function setWindTunnel(i: number, on: boolean) {
  const k = tunnels[i]
  if (!k || k.on === on) return
  k.on = on
  k.t = 0
  if (on) {
    showStyle(k)
    if (strokeMode() === 'burst') for (let i = 0; i < W.STROKES.BURST; i++) startStroke(k)
  } else {
    hideDebris(k)
    hideStrokes(k)
    showSleeve(k, false)
  }
}

function showStyle(k: Tunnel) {
  if (!k.rocks) makeDebris(k)
  for (const e of k.dust!) setPlaying(e, true)
  makeStrokes()
  if (showsSleeve()) {
    if (!k.sleeve) makeSleeve(k)
    showSleeve(k, true)
  } else showSleeve(k, false)
}

/** Debug: show every live vent in another style. */
export function setWindStyle(style: WindStyle) {
  windState.style = style
  for (const k of tunnels) if (k.on) showStyle(k)
}

function debris(k: Tunnel, dt: number) {
  const D = W.DEBRIS
  for (const rock of k.rocks!) {
    rock.f += dt / rock.secs
    if (rock.f >= 1) {
      rock.f -= 1
      newRock(k, rock)
    }
    // accelerating: slow off the grate, fast at the top; small at both ends so it never pops
    const u = rock.f * rock.f
    const s = rock.size * Math.min(1, rock.f / 0.08, (1 - rock.f) / 0.1)
    const tr = Transform.getMutable(rock.e)
    tr.position = v3(rock.x + Math.sin(k.t * 2 + rock.ph) * D.SWAY, k.y + 0.15 + u * (k.h - 0.3), rock.z + Math.cos(k.t * 1.7 + rock.ph) * D.SWAY)
    tr.scale = v3(s, s, s)
    tr.rotation = Quaternion.fromAngleAxis(k.t * rock.spin, rock.axis)
  }
}

function spawnStrokes(k: Tunnel, dt: number) {
  k.spawn += dt * W.STROKES.PER_SECOND
  if (k.spawn < 1) return
  k.spawn -= 1
  startStroke(k)
}

function startStroke(k: Tunnel) {
  const S = W.STROKES
  const c = Transform.getOrNull(engine.CameraEntity)?.position
  if (c && Math.hypot(c.x - k.x, c.y - (k.y + k.h / 2), c.z - k.z) > S.CULL) return
  const s = pool.find((x) => !x.k)
  if (!s) return
  s.k = k
  s.t = 0
  s.life = rand(S.LIFE[0], S.LIFE[1])
  s.rise = rand(S.RISE[0], S.RISE[1])
  s.y = k.y + rand(S.START[0], S.START[1])
  s.a = rand(0, Math.PI * 2)
  s.spin = (rand(S.SPIN[0], S.SPIN[1]) * Math.PI) / 180
  s.arc = (rand(S.ARC[0], S.ARC[1]) * Math.PI) / 180
  // a stroke winds either way round the column; it drifts the way it winds
  if (Math.random() < 0.5) {
    s.arc = -s.arc
    s.spin = -s.spin
  }
  s.r = k.r * rand(S.RADIUS[0], S.RADIUS[1])
  s.curl = Math.random() < S.CURL_CHANCE
  s.hasEcho = Math.random() < S.ECHO_CHANCE
}

/** A point on stroke `s` at u (0 tail .. 1 head), `lift` m above it and `dr` m further out. */
function strokeAt(k: Tunnel, s: Stroke, u: number, lift = 0, dr = 0): V3 {
  const S = W.STROKES
  const c = s.curl ? Math.max(0, (u - (1 - S.CURL)) / S.CURL) ** 2 : 0
  const a = s.a + u * s.arc + Math.sign(s.arc) * c * (S.CURL_TURN * Math.PI) / 180
  const r = (s.r + dr) * (1 + u * 0.2) * (1 - S.CURL_TIGHTEN * c)
  return v3(k.x + Math.cos(a) * r, s.y + u * S.CLIMB + c * S.CURL_LIFT + lift, k.z + Math.sin(a) * r)
}

/** Lay `segs` along the stroke from `tail` to `head`: a brush shape, pointed at the tail, fattest near the head. */
function brush(segs: Entity[], k: Tunnel, s: Stroke, tail: number, head: number, width: number, lift: number, dr: number) {
  const n = segs.length
  const span = head - tail
  if (span < 0.01) {
    for (const e of segs) hide(e)
    return
  }
  for (let i = 0; i < n; i++) {
    const v0 = i / n, v1 = (i + 1) / n, vm = (v0 + v1) / 2
    const u0 = tail + span * v0, u1 = tail + span * v1
    const profile = Math.sin(Math.PI * vm ** 0.75) ** 0.8
    const mid = strokeAt(k, s, (u0 + u1) / 2, lift, dr)
    const w = width * (0.12 + 0.88 * profile) * (isFar(mid, k) ? W.STROKES.BACK : 1)
    // each plane runs a little past the next one's start so the joins never gap
    onWall(segs[i], k, strokeAt(k, s, u0, lift, dr), strokeAt(k, s, Math.min(1, u1 + span * 0.04), lift, dr), w)
  }
}

function updateStrokes(dt: number) {
  const S = W.STROKES
  for (const s of pool) {
    const k = s.k
    if (!k) continue
    s.t += dt
    s.y += s.rise * dt
    s.a += s.spin * dt
    const f = s.t / s.life
    if (f >= 1 || s.y > k.y + k.h) {
      release(s)
      continue
    }
    // the head draws on over the first half, then the tail chases it off
    const head = Math.min(1, f * 2.2), tail = Math.max(0, f * 2.2 - 1.1)
    brush(s.segs, k, s, tail, head, S.WIDTH, 0, 0)
    if (s.hasEcho) brush(s.echo, k, s, Math.max(0, tail - 0.08), Math.max(0, head - 0.15), S.WIDTH * S.ECHO_WIDTH, S.ECHO_LIFT, 0.12)
  }
}

/**
 * Lay a stroke plane from `from` to `to` against the column's wall: it faces out from the vent's axis (not the camera),
 * so from the side it's a band curving round the column and from above a thin line hugging it. Its face is flipped to
 * whichever side the camera is on, so one plane reads from inside and outside.
 */
function onWall(e: Entity, k: Tunnel, from: V3, to: V3, width: number) {
  const ax = to.x - from.x, ay = to.y - from.y, az = to.z - from.z
  const len = Math.hypot(ax, ay, az)
  if (len < 1e-4) return hide(e)
  const axis = v3(ax / len, ay / len, az / len)
  const mid = v3((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2)
  // out from the axis, made square to the stroke's direction
  let nx = mid.x - k.x, ny = 0, nz = mid.z - k.z
  const d = nx * axis.x + nz * axis.z
  nx -= d * axis.x
  ny -= d * axis.y
  nz -= d * axis.z
  const nl = Math.hypot(nx, ny, nz) || 1
  nx /= nl
  ny /= nl
  nz /= nl
  // +Z points away from the viewer (glow.ts), so turn the normal to the camera's far side
  const c = Transform.getOrNull(engine.CameraEntity)?.position
  if (c && (mid.x - c.x) * nx + (mid.y - c.y) * ny + (mid.z - c.z) * nz < 0) {
    nx = -nx
    ny = -ny
    nz = -nz
  }
  const t = Transform.getMutable(e)
  t.position = mid
  t.rotation = Quaternion.lookRotation(Vector3.create(nx, ny, nz), Vector3.create(axis.x, axis.y, axis.z))
  t.scale = v3(width, len, 1)
}

/** On the half of the column facing away from the camera. */
function isFar(p: V3, k: Tunnel): boolean {
  const c = Transform.getOrNull(engine.CameraEntity)?.position
  if (!c) return false
  return (p.x - k.x) * (c.x - k.x) + (p.z - k.z) * (c.z - k.z) < 0
}

engine.addSystem((dt) => {
  for (const k of tunnels) {
    if (!k.on) continue
    k.t += dt
    if (k.rocks) debris(k, dt)
    if (strokeMode() === 'always' && pool.length) spawnStrokes(k, dt)
  }
  updateStrokes(dt)
})
