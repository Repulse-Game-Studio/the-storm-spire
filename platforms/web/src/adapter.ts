import {
  AnimationAction,
  AnimationClip,
  AnimationMixer,
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  EquirectangularReflectionMapping,
  FogExp2,
  Group,
  HemisphereLight,
  LoopOnce,
  LoopRepeat,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  Raycaster,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  Vector2,
  Vector3,
  type Camera
} from 'three'
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js'
import {
  resolveAnimationOptions,
  worldBounds,
  yawDegTowards,
  type Action,
  type AnimationOptions,
  type ClickOptions,
  type EntityId,
  type EnvironmentSpec,
  type MaterialSpec,
  type Platform,
  type PrimitiveShape,
  type ResolvedTransform,
  type SpawnOptions,
  type TransformSpec,
  type Vec3
} from '@shared'
import { applyYawFix, fromThreeQuat, fromThreeVec, SKY_ROTATION_Y_RAD, toThreeQuat, toThreeVec } from './coords'

/** Vite serves the repo's assets/ folder at the site root (see vite.config.ts). */
const asset = (path: string) => import.meta.env.BASE_URL + path

// Same unit sizes as Decentraland's MeshRenderer primitives.
const GEOMETRY: Record<PrimitiveShape, BufferGeometry> = {
  box: new BoxGeometry(1, 1, 1),
  sphere: new SphereGeometry(0.5, 32, 16),
  cylinder: new CylinderGeometry(0.5, 0.5, 1, 32),
  plane: new PlaneGeometry(1, 1)
}

type ClickHandler = { opts: ClickOptions; cb: () => void }

/** Per-model animation state. `pending` holds the last request made before the file loaded. */
type Animated = {
  mixer: AnimationMixer | null
  clips: AnimationClip[]
  pending: { clip: string; opts?: AnimationOptions } | 'stop' | null
}

export interface WebPlatform extends Platform {
  /** Meshes the player stands on, bumps into and can click. */
  readonly colliders: Object3D[]
  /** Run all registered systems, then forget this frame's button presses. Called once per frame by main.ts. */
  tick(dt: number): void
  /** Find the clickable entity under the screen centre, within its maxDistance of the player. */
  pick(camera: Camera): { hoverText: string; click: () => void } | null
}

/** What the adapter needs from the player controller (player.ts). */
export type PlayerView = {
  feet: Vector3
  /** The avatar object; its local +Z is the way it faces. */
  avatar: Object3D
  /** True while the mouse is captured (the game is being played). */
  locked: boolean
  movementLocked: boolean
  dashTo(to: Vector3, durationSec: number): void
  push(velocity: Vector3): void
}

// Decentraland's IA_PRIMARY / IA_SECONDARY default to E / F.
const KEY_ACTIONS: Record<string, Action> = { KeyE: 'primary', KeyF: 'secondary' }

export function createWebPlatform(scene: Scene, dom: HTMLElement, getPlayer: () => PlayerView | null): WebPlatform {
  const getPlayerFeet = () => getPlayer()?.feet ?? null
  const objects = new Map<number, Object3D>()
  const clickHandlers = new Map<Object3D, ClickHandler>()
  const colliders: Object3D[] = []
  const systems: ((dt: number) => void)[] = []
  const textures = new Map<string, Texture>()
  const textureLoader = new TextureLoader()
  const gltfLoader = new GLTFLoader()
  const raycaster = new Raycaster()
  const gltfCache = new Map<string, Promise<GLTF>>()
  const animated = new Map<number, Animated>()
  let nextId = 1

  // ---- Input: held buttons, and buttons that went down since the last tick.
  const held = new Set<Action>()
  const pressed = new Set<Action>()
  const press = (a: Action) => {
    if (!held.has(a)) pressed.add(a)
    held.add(a)
  }
  addEventListener('keydown', (e) => {
    const a = KEY_ACTIONS[e.code]
    if (a && !e.repeat) press(a)
  })
  addEventListener('keyup', (e) => {
    const a = KEY_ACTIONS[e.code]
    if (a) held.delete(a)
  })
  addEventListener('blur', () => held.clear())
  // Left mouse only counts while playing, so the click that captures the mouse doesn't count as an action.
  dom.addEventListener('mousedown', (e) => {
    if (e.button === 0 && getPlayer()?.locked) press('pointer')
  })
  addEventListener('mouseup', (e) => {
    if (e.button === 0) held.delete('pointer')
  })

  /** Load each model file once; every spawn gets its own clone (skeleton-safe). */
  function loadGltf(path: string) {
    let p = gltfCache.get(path)
    if (!p) {
      p = gltfLoader.loadAsync(asset(path))
      gltfCache.set(path, p)
    }
    return p
  }

  function animatedFor(id: EntityId): Animated {
    let a = animated.get(id)
    if (!a) {
      a = { mixer: null, clips: [], pending: null }
      animated.set(id, a)
    }
    return a
  }

  function play(a: Animated, clipName: string, opts: AnimationOptions | undefined, id: EntityId) {
    const clip = a.clips.find((c) => c.name === clipName)
    if (!clip || !a.mixer) {
      console.warn(`Entity ${id} has no animation clip '${clipName}'`)
      return
    }
    const o = resolveAnimationOptions(opts)
    const action: AnimationAction = a.mixer.clipAction(clip)
    const others = a.clips.map((c) => a.mixer!.existingAction(c)).filter((x): x is AnimationAction => !!x && x !== action && x.isRunning())
    action.reset()
    action.setLoop(o.loop ? LoopRepeat : LoopOnce, Infinity)
    action.clampWhenFinished = true // one-shots hold their last frame, like Decentraland
    action.timeScale = o.speed
    action.setEffectiveWeight(1)
    action.play()
    if (o.fadeSeconds > 0 && others.length > 0) {
      action.fadeIn(o.fadeSeconds)
      for (const other of others) other.fadeOut(o.fadeSeconds)
    } else {
      for (const other of others) other.stop()
    }
  }

  function texture(path: string) {
    let t = textures.get(path)
    if (!t) {
      t = textureLoader.load(asset(path))
      t.colorSpace = SRGBColorSpace
      t.anisotropy = 8
      textures.set(path, t)
    }
    return t
  }

  function register(obj: Object3D, t: TransformSpec): EntityId {
    const id = nextId++
    obj.userData.entityId = id
    objects.set(id, obj)
    applyTransform(obj, t)
    if (t.parent === undefined) scene.add(obj)
    return id as EntityId
  }

  function get(id: EntityId): Object3D {
    const obj = objects.get(id)
    if (!obj) throw new Error(`Unknown entity ${id}`)
    return obj
  }

  function applyTransform(obj: Object3D, t: TransformSpec) {
    if (t.position) toThreeVec(t.position, obj.position)
    if (t.rotation) toThreeQuat(t.rotation, obj.quaternion)
    if (t.scale) obj.scale.set(t.scale.x, t.scale.y, t.scale.z)
    if (t.parent !== undefined) get(t.parent).add(obj)
  }

  function addColliders(root: Object3D) {
    root.traverse((o) => {
      if ((o as Mesh).isMesh) colliders.push(o)
    })
  }

  function removeColliders(root: Object3D) {
    root.traverse((o) => {
      const i = colliders.indexOf(o)
      if (i >= 0) colliders.splice(i, 1)
    })
  }

  const platform: WebPlatform = {
    kind: 'web',
    colliders,

    spawnPrimitive(shape: PrimitiveShape, t: TransformSpec, mat: MaterialSpec, opts?: SpawnOptions) {
      const material = new MeshStandardMaterial({
        color: mat.color ? new Color(mat.color) : 0xffffff,
        map: mat.texture ? texture(mat.texture) : null,
        emissive: mat.emissive ? new Color(mat.emissive) : 0x000000,
        emissiveIntensity: mat.emissiveIntensity ?? 1,
        metalness: mat.metallic ?? 0,
        roughness: mat.roughness ?? 0.8,
        side: shape === 'plane' ? DoubleSide : undefined
      })
      const mesh = new Mesh(GEOMETRY[shape], material)
      // Invisible meshes still raycast, so they work as hidden colliders.
      mesh.visible = opts?.visible !== false
      mesh.castShadow = mesh.visible
      mesh.receiveShadow = true
      if (opts?.collider !== false) colliders.push(mesh)
      return register(mesh, t)
    },

    spawnEmpty(t: TransformSpec) {
      return register(new Group(), t)
    },

    spawnModel(path: string, t: TransformSpec, opts?: SpawnOptions) {
      // Return a holder right away so shared code can move it before the file loads.
      const holder = new Group()
      const id = register(holder, t)
      loadGltf(path).then(
        (gltf) => {
          if (!objects.has(id)) return // removed while loading
          const model = cloneSkinned(gltf.scene)
          applyYawFix(model)
          model.traverse((o) => {
            // See-through materials (e.g. ground markers) shouldn't throw solid shadows.
            const m = (o as Mesh).material as MeshStandardMaterial | undefined
            o.castShadow = !m?.transparent
            o.receiveShadow = true
          })
          holder.add(model)
          if (opts?.collider !== false) addColliders(model)
          if (gltf.animations.length > 0) {
            const a = animatedFor(id)
            a.mixer = new AnimationMixer(model)
            a.clips = gltf.animations
            const pending = a.pending
            a.pending = null
            if (pending && pending !== 'stop') play(a, pending.clip, pending.opts, id)
          } else if (animated.get(id)?.pending) {
            console.warn(`Model ${path} has no animation clips`)
          }
        },
        (err) => console.error(`Failed to load model ${path}`, err)
      )
      return id
    },

    setTransform(id: EntityId, t: TransformSpec) {
      applyTransform(get(id), t)
    },

    getTransform(id: EntityId): ResolvedTransform {
      const o = get(id)
      return {
        position: fromThreeVec(o.position),
        rotation: fromThreeQuat(o.quaternion),
        scale: { x: o.scale.x, y: o.scale.y, z: o.scale.z }
      }
    },

    remove(id: EntityId) {
      const obj = objects.get(id)
      if (!obj) return
      removeColliders(obj)
      clickHandlers.delete(obj)
      animated.get(id)?.mixer?.stopAllAction()
      animated.delete(id)
      obj.removeFromParent()
      objects.delete(id)
    },

    playAnimation(id: EntityId, clip: string, opts?: AnimationOptions) {
      get(id) // throws on an unknown entity, like the other methods
      const a = animatedFor(id)
      if (a.mixer) play(a, clip, opts, id)
      else a.pending = { clip, opts } // not loaded yet
    },

    stopAnimation(id: EntityId) {
      const a = animated.get(id)
      if (!a) return
      if (a.mixer) a.mixer.stopAllAction()
      else a.pending = 'stop'
    },

    onClick(id: EntityId, opts: ClickOptions, cb: () => void) {
      clickHandlers.set(get(id), { opts, cb })
    },

    offClick(id: EntityId) {
      clickHandlers.delete(get(id))
    },

    setEnvironment(env: EnvironmentSpec) {
      const sky = textureLoader.load(asset(env.skyTexture))
      sky.mapping = EquirectangularReflectionMapping
      sky.colorSpace = SRGBColorSpace
      scene.background = sky
      scene.backgroundRotation.set(0, SKY_ROTATION_Y_RAD, 0)
      scene.environment = sky
      scene.environmentRotation.set(0, SKY_ROTATION_Y_RAD, 0)
      scene.environmentIntensity = 0.35

      scene.add(new HemisphereLight(new Color(env.ambient.sky), new Color(env.ambient.ground), env.ambient.intensity))

      // Sun: `direction` is where the light travels, so the light sits opposite it.
      const b = worldBounds()
      const centre = toThreeVec({ x: (b.min.x + b.max.x) / 2, y: 0, z: (b.min.z + b.max.z) / 2 })
      const dir = toThreeVec(env.sun.direction).normalize()
      const sun = new DirectionalLight(new Color(env.sun.color), env.sun.intensity * 2.5)
      sun.position.copy(centre).addScaledVector(dir, -40)
      sun.target.position.copy(centre)
      sun.castShadow = true
      const half = Math.max(b.max.x - b.min.x, b.max.z - b.min.z) / 2 + 4
      Object.assign(sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 1, far: 100 })
      sun.shadow.mapSize.set(2048, 2048)
      sun.shadow.bias = -0.0005
      scene.add(sun, sun.target)

      if (env.fog) scene.fog = new FogExp2(new Color(env.fog.color), env.fog.density)
    },

    addSystem(fn: (dt: number) => void) {
      systems.push(fn)
    },

    getPlayerPosition(): Vec3 | null {
      const feet = getPlayerFeet()
      return feet ? fromThreeVec(feet) : null
    },

    getPlayerYaw(): number | null {
      const player = getPlayer()
      if (!player) return null
      const f = fromThreeVec(player.avatar.getWorldDirection(new Vector3()))
      return yawDegTowards({ x: 0, y: 0, z: 0 }, f)
    },

    actionDown(action: Action) {
      return held.has(action)
    },

    actionPressed(action: Action) {
      return pressed.has(action)
    },

    movePlayerTo(to: Vec3, durationSec: number) {
      getPlayer()?.dashTo(toThreeVec(to), durationSec)
    },

    pushPlayer(velocity: Vec3) {
      getPlayer()?.push(toThreeVec(velocity))
    },

    // No-op until the web stand-in avatar (T2.5) can play the same clips.
    playPlayerEmote() {},
    stopPlayerEmote() {},

    setMovementLocked(locked: boolean) {
      const player = getPlayer()
      if (player) player.movementLocked = locked
    },

    tick(dt: number) {
      for (const fn of systems) fn(dt)
      for (const a of animated.values()) a.mixer?.update(dt)
      pressed.clear()
    },

    pick(camera: Camera) {
      if (clickHandlers.size === 0) return null
      raycaster.setFromCamera(new Vector2(0, 0), camera)
      const hit = raycaster.intersectObjects(colliders, false)[0]
      if (!hit) return null
      // Walk up to the object that owns the click handler.
      let o: Object3D | null = hit.object
      while (o && !clickHandlers.has(o)) o = o.parent
      if (!o) return null
      const handler = clickHandlers.get(o)!
      const feet = getPlayerFeet()
      const maxDistance = handler.opts.maxDistance ?? 10
      if (feet && feet.distanceTo(hit.point) > maxDistance) return null
      return { hoverText: handler.opts.hoverText, click: handler.cb }
    }
  }

  return platform
}
