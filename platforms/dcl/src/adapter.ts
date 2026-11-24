import {
  Animator,
  AvatarMask,
  ColliderLayer,
  engine,
  EnvironmentFog,
  GltfContainer,
  Material,
  MeshCollider,
  MeshRenderer,
  pointerEventsSystem,
  inputSystem,
  InputAction,
  InputModifier,
  Physics,
  PointerEventType,
  Skybox,
  SkyboxTime,
  Sun,
  Transform,
  type Entity
} from '@dcl/sdk/ecs'
import { Color3, Color4 } from '@dcl/sdk/math'
import { movePlayerTo, stopEmote, triggerSceneEmote } from '~system/RestrictedActions'
import { ASSET_ROOT } from './paths'
import { forwardFromYawDeg, resolveAnimationOptions, yawDegFromQuat } from '@shared'
import type {
  Action,
  AnimationOptions,
  ClickOptions,
  PlayerEmoteOptions,
  EntityId,
  EnvironmentSpec,
  HexColor,
  MaterialSpec,
  Platform,
  PrimitiveShape,
  ResolvedTransform,
  SpawnOptions,
  TransformSpec,
  Vec3
} from '@shared'

/** Shared assets are copied here by tools/sync-dcl.mjs. */
const asset = (path: string) => ASSET_ROOT + path

// EntityId is just the Decentraland entity number, typed so shared code can't misuse it.
const toEntity = (id: EntityId) => id as unknown as Entity
const toId = (e: Entity) => e as unknown as EntityId

const rgba = (hex: HexColor) => Color4.fromHexString(hex.length === 7 ? hex + 'ff' : hex)
const rgb = (hex: HexColor) => {
  const c = rgba(hex)
  return Color3.create(c.r, c.g, c.b)
}
const gradient = (hex: HexColor, intensity = 1) => {
  const c = rgba(hex)
  return { keys: [{ time: 0, color: Color4.create(c.r * intensity, c.g * intensity, c.b * intensity, 1) }] }
}

function applyTransform(e: Entity, t: TransformSpec) {
  const m = Transform.getMutable(e)
  if (t.position) m.position = { ...t.position }
  if (t.rotation) m.rotation = { ...t.rotation }
  if (t.scale) m.scale = { ...t.scale }
  if (t.parent !== undefined) m.parent = toEntity(t.parent)
}

function create(t: TransformSpec): Entity {
  const e = engine.addEntity()
  Transform.create(e)
  applyTransform(e, t)
  return e
}

/**
 * Decentraland impulses are in the client's own units. 1 = treat the
 * shared velocity (m/s) as the impulse; tune this in the client if pushes
 * feel too weak or too strong compared with the web build.
 */
const IMPULSE_PER_MPS = 1

const ACTIONS: Record<Action, InputAction> = {
  pointer: InputAction.IA_POINTER,
  primary: InputAction.IA_PRIMARY,
  secondary: InputAction.IA_SECONDARY
}

// ---------- Animation ----------
// Animator has no crossfade, so fades are done here by stepping each state's weight every frame.
// Restarting a clip that is already playing takes two frames: Decentraland only restarts a clip
// when `playing` goes false → true across frames (shouldReset rewinds it).

type Fade = { clip: string; from: number; to: number; elapsed: number; duration: number }
type AnimRuntime = { fades: Fade[]; restart: { clip: string; weight: number; frame: number } | null }

const anims = new Map<Entity, AnimRuntime>()
let frame = 0
let animationSystemAdded = false

function runtime(e: Entity): AnimRuntime {
  if (!animationSystemAdded) {
    engine.addSystem(animationSystem)
    animationSystemAdded = true
  }
  let r = anims.get(e)
  if (!r) {
    r = { fades: [], restart: null }
    anims.set(e, r)
  }
  return r
}

function animationSystem(dt: number) {
  frame++
  for (const [e, r] of anims) {
    if (!Animator.has(e)) {
      anims.delete(e)
      continue
    }
    if (r.restart && r.restart.frame < frame) {
      const st = Animator.getMutable(e).states.find((s) => s.clip === r.restart!.clip)
      if (st) {
        st.playing = true
        st.weight = r.restart.weight
      }
      r.restart = null
    }
    if (r.fades.length === 0) continue
    const states = Animator.getMutable(e).states
    r.fades = r.fades.filter((f) => {
      f.elapsed += dt
      const k = Math.min(1, f.elapsed / f.duration)
      const st = states.find((s) => s.clip === f.clip)
      if (!st) return false
      st.weight = f.from + (f.to - f.from) * k
      if (k < 1) return true
      if (f.to === 0) {
        st.playing = false
        st.shouldReset = true
      }
      return false
    })
  }
}

/** Platform implementation for Decentraland SDK7. Keep it thin: translate, don't decide. */
export const dclPlatform: Platform = {
  kind: 'decentraland',

  spawnPrimitive(shape: PrimitiveShape, t: TransformSpec, mat: MaterialSpec, opts?: SpawnOptions) {
    const e = create(t)
    const visible = opts?.visible !== false
    const collider = opts?.collider !== false
    switch (shape) {
      case 'box':
        if (visible) MeshRenderer.setBox(e)
        if (collider) MeshCollider.setBox(e)
        break
      case 'sphere':
        if (visible) MeshRenderer.setSphere(e)
        if (collider) MeshCollider.setSphere(e)
        break
      case 'cylinder':
        if (visible) MeshRenderer.setCylinder(e)
        if (collider) MeshCollider.setCylinder(e)
        break
      case 'plane':
        if (visible) MeshRenderer.setPlane(e)
        if (collider) MeshCollider.setPlane(e)
        break
    }
    if (!visible) return toId(e)
    Material.setPbrMaterial(e, {
      albedoColor: mat.color ? rgba(mat.color) : Color4.White(),
      texture: mat.texture ? Material.Texture.Common({ src: asset(mat.texture) }) : undefined,
      emissiveColor: mat.emissive ? rgb(mat.emissive) : undefined,
      emissiveIntensity: mat.emissiveIntensity,
      metallic: mat.metallic ?? 0,
      roughness: mat.roughness ?? 0.8
    })
    return toId(e)
  },

  spawnEmpty(t: TransformSpec) {
    return toId(create(t))
  },

  spawnModel(path: string, t: TransformSpec, opts?: SpawnOptions) {
    const e = create(t)
    const mask = opts?.collider === false ? ColliderLayer.CL_NONE : ColliderLayer.CL_POINTER | ColliderLayer.CL_PHYSICS
    GltfContainer.create(e, { src: asset(path), visibleMeshesCollisionMask: mask })
    // An Animator with no playing states stops Decentraland auto-playing the first clip, so models
    // stay still until playAnimation, as on web.
    Animator.create(e, { states: [] })
    return toId(e)
  },

  setTransform(id: EntityId, t: TransformSpec) {
    applyTransform(toEntity(id), t)
  },

  getTransform(id: EntityId): ResolvedTransform {
    const t = Transform.get(toEntity(id))
    return {
      position: { ...t.position },
      rotation: { ...t.rotation },
      scale: { ...t.scale }
    }
  },

  remove(id: EntityId) {
    anims.delete(toEntity(id))
    engine.removeEntity(toEntity(id))
  },

  playAnimation(id: EntityId, clip: string, opts?: AnimationOptions) {
    const e = toEntity(id)
    const o = resolveAnimationOptions(opts)
    const r = runtime(e)
    const animator = Animator.getMutableOrNull(e) ?? Animator.create(e, { states: [] })
    let st = animator.states.find((s) => s.clip === clip)
    if (!st) {
      animator.states.push({ clip, playing: false, weight: 0, speed: 1, loop: true, shouldReset: true })
      st = animator.states[animator.states.length - 1]
    }

    // Blend out everything else that is audible; anything already silent just stops.
    r.fades = []
    let fadingOut = false
    for (const other of animator.states) {
      if (other === st || !other.playing) continue
      const w = other.weight ?? 1
      if (o.fadeSeconds > 0 && w > 0) {
        r.fades.push({ clip: other.clip, from: w, to: 0, elapsed: 0, duration: o.fadeSeconds })
        fadingOut = true
      } else {
        other.playing = false
        other.shouldReset = true
      }
    }

    const startWeight = fadingOut ? 0 : 1
    if (fadingOut) r.fades.push({ clip, from: 0, to: 1, elapsed: 0, duration: o.fadeSeconds })
    st.loop = o.loop
    st.speed = o.speed
    st.shouldReset = true
    if (st.playing) {
      // Already playing (or fading out): stop now, start again next frame so it rewinds.
      st.playing = false
      r.restart = { clip, weight: startWeight, frame }
    } else {
      st.playing = true
      st.weight = startWeight
      r.restart = null
    }
  },

  stopAnimation(id: EntityId) {
    const e = toEntity(id)
    const r = anims.get(e)
    if (r) {
      r.fades = []
      r.restart = null
    }
    Animator.stopAllAnimations(e, true)
  },

  onClick(id: EntityId, opts: ClickOptions, cb: () => void) {
    pointerEventsSystem.onPointerDown(
      {
        entity: toEntity(id),
        opts: { button: InputAction.IA_POINTER, hoverText: opts.hoverText, maxDistance: opts.maxDistance ?? 10 }
      },
      cb
    )
  },

  offClick(id: EntityId) {
    pointerEventsSystem.removeOnPointerDown(toEntity(id))
  },

  setEnvironment(env: EnvironmentSpec) {
    const root = engine.RootEntity
    SkyboxTime.createOrReplace(root, { fixedTime: env.timeOfDaySeconds })
    Skybox.createOrReplace(root, { skyboxTexture: asset(env.skyTexture) })
    Sun.createOrReplace(root, {
      direction: env.sun.direction,
      intensity: env.sun.intensity,
      color: gradient(env.sun.color)
    })
    if (env.fog) {
      EnvironmentFog.createOrReplace(root, { color: gradient(env.fog.color), density: env.fog.density })
    }
    // env.ambient is web-only: Decentraland derives ambient light from its sky colours.
  },

  addSystem(fn: (dt: number) => void) {
    engine.addSystem(fn)
  },

  getPlayerPosition() {
    const t = Transform.getOrNull(engine.PlayerEntity)
    // PlayerEntity's position is the avatar's centre; shared code expects the feet.
    return t ? { x: t.position.x, y: Math.max(0, t.position.y - 0.88), z: t.position.z } : null
  },

  getPlayerYaw() {
    // PlayerEntity's rotation is the avatar body's (CameraEntity holds the camera's).
    const t = Transform.getOrNull(engine.PlayerEntity)
    return t ? yawDegFromQuat(t.rotation) : null
  },

  actionDown(action: Action) {
    return inputSystem.isPressed(ACTIONS[action])
  },

  actionPressed(action: Action) {
    // No entity = a global button press, wherever the player is pointing.
    return inputSystem.isTriggered(ACTIONS[action], PointerEventType.PET_DOWN)
  },

  movePlayerTo(to: Vec3, durationSec: number) {
    // Keep the avatar facing the way it faces now (moving backwards shouldn't turn it around).
    const t = Transform.getOrNull(engine.PlayerEntity)
    const f = forwardFromYawDeg(t ? yawDegFromQuat(t.rotation) : 0)
    void movePlayerTo({
      newRelativePosition: { ...to },
      avatarTarget: { x: to.x + f.x, y: to.y + 0.88, z: to.z + f.z },
      duration: durationSec
    })
  },

  pushPlayer(velocity: Vec3) {
    Physics.applyImpulseToPlayer({
      x: velocity.x * IMPULSE_PER_MPS,
      y: velocity.y * IMPULSE_PER_MPS,
      z: velocity.z * IMPULSE_PER_MPS
    })
  },

  playPlayerEmote(path: string, opts?: PlayerEmoteOptions) {
    void triggerSceneEmote({
      src: asset(path),
      loop: opts?.loop ?? false,
      mask: opts?.upperBody ? AvatarMask.AM_UPPER_BODY : undefined
    })
  },

  stopPlayerEmote() {
    void stopEmote({})
  },

  setMovementLocked(locked: boolean) {
    InputModifier.createOrReplace(engine.PlayerEntity, {
      mode: InputModifier.Mode.Standard({
        disableWalk: locked,
        disableJog: locked,
        disableRun: locked,
        disableJump: locked,
        disableDoubleJump: locked,
        disableGliding: locked
      })
    })
  }
}
