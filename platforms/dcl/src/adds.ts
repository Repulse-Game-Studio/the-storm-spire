// Adds: Shardlings (little stone cousins of the Tempest Titan that rise out of the fight tier, chase you and burst).
// Everything is pooled at startup and moved by our own code on fight time. Shardlings fly straight at you, hovering
// SHARD_HOVER above their tier's height: they need no floor (they cross gaps and the centre pit) but never change
// height, so they can't follow you to another tier.
// Art: the "Titan Pup" (assets/models/shardling.glb, one GltfContainer each; shared/src/spire/shardlook.ts and
// docs/concepts/shardling/titan-pup/CONTRACT.md). All its motion is in the clips: emerge -> chase (loops), a hit while
// chasing -> hit -> chase, in range -> fuse -> burst, shot dead -> burst. The game only places it on the surface, turns
// it to face you and recolours its glow nodes: white on a hit, red while the fuse burns and as it bursts.
// Healing comes from the potions on the tiers (potions.ts).
import { Animator, engine, Entity, GltfContainer, GltfNodeModifiers, Transform } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion } from '@dcl/sdk/math'
import type { EntityId } from '@shared'
import { Assets } from '@shared'
import { SHARD_CLIPS, SHARD_GLOW, ShardClip, ShardGlow, SHARDLING } from '@shared/spire/shardlook'
import { dclPlatform } from './adapter'
import { climb } from './climb'
import { glassBurst, glintBurst, pulse } from './fx'
import { PADS } from '@shared/spire/layout'
import { cylinder, dist2d, hide, place, playerFeet, v3, V3, wrapDeg, yawTo } from './lib'
import { ASSET_ROOT } from './paths'
import { grantXp } from './progression'
import { randomPointOnTier } from '@shared/spire/rules'
import { run } from './state'
import { sfx } from './sfx'
import { alpha, HUE } from './palette'
import { stormHooks } from './stormkit'
import { T } from '@shared/spire/tuning'

// Blue = Shardlings (their fuse turns red) (palette.ts).
const COL = {
  fuseDisc: alpha(HUE.lightning, 0.35)
}
const SPAWN_TRIES = 6
let bobClock = 0 // fight time, for the hover bob

// 'burst' = dead, playing its burst clip until it's hidden: no longer alive, can't be hit.
export type ShardState = 'off' | 'emerge' | 'walk' | 'fuse' | 'burst'
export type Shardling = {
  body: Entity
  disc: Entity
  state: ShardState
  x: number
  y: number // its tier's floor height: it hovers SHARD_HOVER above it and never leaves it
  z: number
  hp: number
  maxHp: number
  speed: number
  t: number
  flashT: number
  yaw: number // degrees, 0 = facing +Z
  bob: number // its hover bob's phase (radians), so they don't bob in step
  clip: ShardClip | ''
  clipT: number // seconds into `clip`
  glowKey: string
}
export const shardlings: Shardling[] = []

/** Hook: the player takes damage (set by player.ts to avoid an import cycle at load). */
export const addHooks = {
  hurt: (_amount: number, _from: V3, _knock: number, _reason: string) => {}
}

export function setupAdds() {
  for (let i = 0; i < T.SHARD_POOL; i++) {
    shardlings.push({
      body: makeBody(),
      disc: cylinder(v3(0, -20, 0), v3(0, 0, 0), COL.fuseDisc),
      state: 'off',
      x: 0,
      y: 0,
      z: 0,
      hp: 0,
      maxHp: 1,
      speed: 3,
      t: 0,
      flashT: 0,
      yaw: 0,
      bob: 0,
      clip: '',
      clipT: 0,
      glowKey: ''
    })
  }
  stormHooks.spawnShards = spawnShardlings
}

function makeBody() {
  const e = engine.addEntity()
  place(e, v3(0, -20, 0), v3(0, 0, 0))
  GltfContainer.create(e, { src: ASSET_ROOT + Assets.model(SHARDLING.model), visibleMeshesCollisionMask: 0, invisibleMeshesCollisionMask: 0 })
  // No playing states: nothing auto-plays; spawnShard starts emerge.
  Animator.create(e, { states: [] })
  return e
}

/** Alive = on the field and not bursting (adds still to deal with: the wisp, Thunderstep, the HUD count). */
export const aliveShards = () => shardlings.filter((s) => s.state !== 'off' && s.state !== 'burst')
/** Can a bolt hit it? Not while it rises out of the stone or once it's bursting. */
export const hittable = (s: Shardling) => s.state === 'walk' || s.state === 'fuse'
/** How high it floats above s.y now: it lifts off as it rises out of the stone, then bobs. */
const lift = (s: Shardling) =>
  s.state === 'emerge' ? T.SHARD_HOVER * Math.min(1, s.t / T.SHARD_EMERGE) : T.SHARD_HOVER + Math.sin(bobClock * 3 + s.bob) * T.SHARD_BOB
export const shardCenter = (s: Shardling): V3 => v3(s.x, s.y + lift(s) + SHARDLING.coreY, s.z)

function play(s: Shardling, clip: ShardClip) {
  s.clip = clip
  s.clipT = 0
  dclPlatform.playAnimation(s.body as unknown as EntityId, clip, { loop: SHARD_CLIPS[clip].loop, fadeSeconds: SHARDLING.fadeSeconds })
}

/** The glow it shows now; null = the model's own baked cyan. */
function glowFor(s: Shardling): ShardGlow | null {
  if (s.state === 'fuse' || s.state === 'burst') return SHARDLING.glow.fuse
  if (s.flashT > 0) return SHARDLING.glow.hit
  return null
}

/** Write GltfNodeModifiers on the glow nodes only when the look changes; none at all = the baked look. */
function syncGlow(s: Shardling) {
  const g = glowFor(s)
  const key = g ? JSON.stringify(g) : ''
  if (key === s.glowKey) return
  s.glowKey = key
  if (!g) {
    GltfNodeModifiers.deleteFrom(s.body)
    return
  }
  const [r, gr, b] = g.color
  GltfNodeModifiers.createOrReplace(s.body, {
    modifiers: SHARD_GLOW.map((n) => ({
      path: n.path,
      material: {
        material: {
          $case: 'pbr' as const,
          pbr: { albedoColor: Color4.create(r, gr, b, 1), emissiveColor: Color3.create(r, gr, b), emissiveIntensity: g.intensity, metallic: 0, roughness: 0.4 }
        }
      }
    }))
  })
}

/** `n` Shardlings rise at random points on the fight tier's pads, SHARD_SPAWN_CLEAR … SHARD_SPAWN_FAR from you. */
export function spawnShardlings(n: number, hp: number, speed: number) {
  const f = playerFeet()
  let made = 0
  for (let i = 0; i < n; i++) {
    let p = randomPointOnTier(PADS, climb.fightTier, Math.random)
    let best = p
    let bestD = Infinity
    for (let k = 0; k <= SPAWN_TRIES; k++) {
      if (k > 0) p = randomPointOnTier(PADS, climb.fightTier, Math.random)
      const d = Math.hypot(p.x - f.x, p.z - f.z)
      if (d < T.SHARD_SPAWN_CLEAR) continue
      if (d <= T.SHARD_SPAWN_FAR) {
        best = p
        break
      }
      if (d < bestD) {
        best = p
        bestD = d
      }
    }
    if (spawnShard(best.x, best.y, best.z, hp, speed)) made++
  }
  if (made > 0) sfx('chime')
}

/** Raise a Shardling out of the stone at (x, y, z). Returns false if the pool is full. */
export function spawnShard(x: number, y: number, z: number, hp: number, speed: number) {
  const s = shardlings.find((k) => k.state === 'off')
  if (!s) return false
  const f = playerFeet()
  Object.assign(s, { state: 'emerge', x, y, z, hp, maxHp: hp, speed, t: 0, flashT: 0, yaw: yawTo(v3(x, y, z), f), bob: Math.random() * Math.PI * 2 })
  const b = Transform.getMutable(s.body)
  b.position = v3(x, y, z)
  b.rotation = Quaternion.fromEulerDegrees(0, s.yaw, 0)
  b.scale = v3(1, 1, 1)
  play(s, 'emerge')
  syncGlow(s)
  hide(s.disc)
  glintBurst(v3(x, y + 0.2, z), 5, 1.2)
  return true
}

function remove(s: Shardling) {
  s.state = 'off'
  s.clip = ''
  dclPlatform.stopAnimation(s.body as unknown as EntityId)
  hide(s.body)
  hide(s.disc)
}

/** Dead: play the burst clip (red), then remove() when it ends (updateAdds). */
function burst(s: Shardling) {
  s.state = 'burst'
  s.t = 0
  hide(s.disc)
  play(s, 'burst')
  syncGlow(s)
}

/** Damage a Shardling. Returns true if it died. */
export function damageShard(s: Shardling, amount: number, crit: boolean): boolean {
  if (!hittable(s)) return false
  s.hp -= amount
  s.flashT = 0.08
  // A knock-back while it chases (the fuse clip keeps going: it's about to burst anyway).
  if (s.hp > 0 && s.state === 'walk' && s.clip !== 'hit') play(s, 'hit')
  syncGlow(s)
  if (s.hp > 0) return false
  // Shattered.
  const at = shardCenter(s)
  glassBurst(at, 8, 2)
  glintBurst(at, 4, 1.6)
  sfx('pop')
  run.stats.shardlings++
  grantXp(T.SHARD_XP, v3(s.x, s.y + 1.8, s.z))
  burst(s)
  return true
}


function explode(s: Shardling) {
  const at = shardCenter(s)
  glassBurst(at, 10, 3)
  pulse(v3(s.x, s.y + 0.1, s.z), T.SHARD_BLAST_RADIUS * 2, 0.35)
  sfx('pop')
  const f = playerFeet()
  const above = f.y - s.y
  if (dist2d(f, at) <= T.SHARD_BLAST_RADIUS && above <= T.SHARD_BLAST_MAX_FEET && above >= -1) {
    addHooks.hurt(T.SHARD_DAMAGE, at, T.SHARD_KNOCK, 'A Shardling burst in your face.')
  }
  burst(s)
}

/** Per frame (fight time). */
export function updateAdds(dt: number, _clock: number) {
  bobClock += dt
  const f = playerFeet()
  for (const s of shardlings) {
    if (s.state === 'off') continue
    s.t += dt
    s.clipT += dt
    if (s.flashT > 0) s.flashT -= dt
    if (s.state === 'burst') {
      if (s.t >= SHARD_CLIPS.burst.seconds) remove(s)
      else syncGlow(s)
      continue
    }
    if (s.state === 'emerge') {
      if (s.t >= T.SHARD_EMERGE) {
        s.state = 'walk'
        s.t = 0
        play(s, 'chase')
      }
    } else if (s.state === 'walk') {
      if (s.clip === 'hit' && s.clipT >= SHARD_CLIPS.hit.seconds) play(s, 'chase')
      const dx = f.x - s.x
      const dz = f.z - s.z
      const d = Math.hypot(dx, dz)
      if (d <= T.SHARD_FUSE_RANGE && Math.abs(f.y - s.y) < T.SHARD_FUSE_HEIGHT) {
        s.state = 'fuse'
        s.t = 0
        sfx('chime')
        play(s, 'fuse')
      } else if (d > 0.01) {
        const step = Math.min(d, s.speed * dt)
        s.x += (dx / d) * step
        s.z += (dz / d) * step
        // Keep a little apart from each other.
        for (const o of shardlings) {
          if (o === s || o.state === 'off') continue
          const ox = s.x - o.x
          const oz = s.z - o.z
          const od = Math.hypot(ox, oz)
          if (od > 0.01 && od < 1.1) {
            s.x += (ox / od) * (1.1 - od) * 0.5
            s.z += (oz / od) * (1.1 - od) * 0.5
          }
        }
      }
    } else if (s.state === 'fuse') {
      const k = Math.min(1, s.t / T.SHARD_FUSE)
      const D = T.SHARD_BLAST_RADIUS * 2 * k
      const dt2 = Transform.getMutable(s.disc)
      dt2.position = v3(s.x, s.y + 0.05, s.z)
      dt2.scale = v3(D, 0.04, D)
      if (s.t >= T.SHARD_FUSE) {
        explode(s)
        continue
      }
    }
    // Float it over its tier and turn it toward you (the hops, lean, swell and shaking are in the clips).
    const want = yawTo(v3(s.x, s.y, s.z), f)
    const turn = SHARDLING.turnDegPerSec * dt
    s.yaw = wrapDeg(s.yaw + Math.max(-turn, Math.min(turn, wrapDeg(want - s.yaw))))
    const b = Transform.getMutable(s.body)
    b.position = v3(s.x, s.y + lift(s), s.z)
    b.rotation = Quaternion.fromEulerDegrees(0, s.yaw, 0)
    syncGlow(s)
  }
}

/** Shatter every Shardling at once (the fight moves on: an Overload, or a debug phase jump). No XP. */
export function clearShardlings() {
  for (const s of shardlings) {
    if (s.state === 'off') continue
    if (s.state !== 'burst') glassBurst(shardCenter(s), 6, 1.6)
    remove(s)
  }
}

export function resetAdds() {
  for (const s of shardlings) remove(s)
}
