import {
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
import { movePlayerTo } from '~system/RestrictedActions'
import { forwardFromYawDeg, yawDegFromQuat } from '@shared'
import type {
  Action,
  ClickOptions,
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
const ASSET_ROOT = 'assets/shared/'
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

/** Platform implementation for Decentraland SDK7. Keep it thin: translate, don't decide. */
export const dclPlatform: Platform = {
  kind: 'decentraland',

  spawnPrimitive(shape: PrimitiveShape, t: TransformSpec, mat: MaterialSpec, opts?: SpawnOptions) {
    const e = create(t)
    switch (shape) {
      case 'box':
        MeshRenderer.setBox(e)
        if (opts?.collider !== false) MeshCollider.setBox(e)
        break
      case 'sphere':
        MeshRenderer.setSphere(e)
        if (opts?.collider !== false) MeshCollider.setSphere(e)
        break
      case 'cylinder':
        MeshRenderer.setCylinder(e)
        if (opts?.collider !== false) MeshCollider.setCylinder(e)
        break
      case 'plane':
        MeshRenderer.setPlane(e)
        if (opts?.collider !== false) MeshCollider.setPlane(e)
        break
    }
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
    engine.removeEntity(toEntity(id))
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
    // Keep the avatar facing the way it faces now (a back-dodge shouldn't turn it around).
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
