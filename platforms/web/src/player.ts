import {
  BoxGeometry,
  CapsuleGeometry,
  Group,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  Raycaster,
  Vector3
} from 'three'

/**
 * Third-person character controller for the web build. It's a stand-in
 * for Decentraland's built-in avatar and movement, tuned to feel roughly
 * similar. All numbers live in PLAYER so they're easy to tweak.
 * Works in three.js space (see coords.ts).
 */
export const PLAYER = {
  height: 1.8,
  radius: 0.3,
  jogSpeed: 6, // default speed (Decentraland's default is a jog)
  runSpeed: 10, // hold Shift
  walkSpeed: 2.5, // hold Alt
  jumpVelocity: 7,
  gravity: -20,
  stepHeight: 0.4, // ledges lower than this are climbed automatically
  turnSpeed: 12, // how quickly the avatar turns to face its movement
  pushDrag: 6, // how quickly knockback fades (per second)
  camera: { distance: 5, minDistance: 1.5, maxDistance: 12, headHeight: 1.6, sensitivity: 0.0025 }
}

const UP = new Vector3(0, 1, 0)

export type PlanarBounds = { minX: number; maxX: number; minZ: number; maxZ: number }

export class ThirdPersonPlayer {
  readonly feet = new Vector3()
  readonly avatar = new Group()
  locked = false
  /** Set by the game (Platform.setMovementLocked): ignore WASD and jump. Camera still works. */
  movementLocked = false

  private yaw = 0
  private pitch = 0.35
  private distance = PLAYER.camera.distance
  private velocityY = 0
  private grounded = false
  private keys = new Set<string>()
  private spawnPoint = new Vector3()
  private spawnYaw = 0
  private ray = new Raycaster()
  /** Forced movement (dodge roll): direction × speed for `left` more seconds. */
  private dash: { velocity: Vector3; left: number } | null = null
  /** Knockback velocity on the floor; fades with PLAYER.pushDrag. */
  private pushVelocity = new Vector3()

  constructor(
    private camera: PerspectiveCamera,
    private dom: HTMLElement,
    private colliders: Object3D[],
    private bounds: PlanarBounds
  ) {
    this.buildAvatar()
    this.bindInput()
  }

  /** Place the player at `feet`, facing `lookAt` (both three.js space). */
  spawn(feet: Vector3, lookAt: Vector3) {
    this.spawnPoint.copy(feet)
    const d = lookAt.clone().sub(feet)
    this.spawnYaw = Math.atan2(-d.x, -d.z)
    this.respawn()
  }

  /** Move the feet to `to` over `durationSec`, keeping the facing (Platform.movePlayerTo). */
  dashTo(to: Vector3, durationSec: number) {
    const d = to.clone().sub(this.feet).setY(0)
    if (durationSec <= 0) {
      this.feet.add(d)
      return
    }
    this.dash = { velocity: d.divideScalar(durationSec), left: durationSec }
  }

  /** Add a one-off velocity, e.g. knockback (Platform.pushPlayer). */
  push(v: Vector3) {
    this.pushVelocity.x += v.x
    this.pushVelocity.z += v.z
    if (v.y > 0) {
      this.velocityY += v.y
      this.grounded = false
    }
  }

  respawn() {
    this.feet.copy(this.spawnPoint)
    this.dash = null
    this.pushVelocity.set(0, 0, 0)
    this.velocityY = 0
    this.yaw = this.spawnYaw
    this.avatar.rotation.y = this.yaw + Math.PI
  }

  update(dt: number) {
    this.move(dt)
    this.avatar.position.copy(this.feet)
    this.updateCamera()
  }

  // ---------------------------------------------------------------- movement

  private move(dt: number) {
    const k = this.keys
    const f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0)
    const r = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0)

    if (this.dash) {
      this.slide(this.dash.velocity.clone().multiplyScalar(Math.min(dt, this.dash.left)))
      this.dash.left -= dt
      if (this.dash.left <= 0) this.dash = null
    } else if (!this.movementLocked && (f !== 0 || r !== 0)) {
      const forward = new Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw))
      const right = new Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw))
      const dir = forward.multiplyScalar(f).addScaledVector(right, r).normalize()
      const speed = k.has('ShiftLeft') || k.has('ShiftRight') ? PLAYER.runSpeed : k.has('AltLeft') ? PLAYER.walkSpeed : PLAYER.jogSpeed
      this.slide(dir.clone().multiplyScalar(speed * dt))

      // Turn the avatar to face where it's going.
      const target = Math.atan2(dir.x, dir.z)
      const delta = MathUtils.euclideanModulo(target - this.avatar.rotation.y + Math.PI, Math.PI * 2) - Math.PI
      this.avatar.rotation.y += delta * Math.min(1, PLAYER.turnSpeed * dt)
    }

    // Knockback.
    if (this.pushVelocity.lengthSq() > 1e-4) {
      this.slide(this.pushVelocity.clone().multiplyScalar(dt))
      this.pushVelocity.multiplyScalar(Math.exp(-PLAYER.pushDrag * dt))
    }

    // Gravity and ground.
    if (this.grounded && !this.movementLocked && k.has('Space')) {
      this.velocityY = PLAYER.jumpVelocity
      this.grounded = false
    }
    this.velocityY += PLAYER.gravity * dt
    const fall = this.velocityY * dt
    const ground = this.groundBelow(Math.max(0, -fall))
    if (this.velocityY <= 0 && ground !== null) {
      this.feet.y = ground
      this.velocityY = 0
      this.grounded = true
    } else {
      this.feet.y += fall
      this.grounded = false
    }

    // Stay inside the scene's parcels, like a Decentraland scene's limits.
    const R = PLAYER.radius
    this.feet.x = MathUtils.clamp(this.feet.x, this.bounds.minX + R, this.bounds.maxX - R)
    this.feet.z = MathUtils.clamp(this.feet.z, this.bounds.minZ + R, this.bounds.maxZ - R)
    if (this.feet.y < -30) this.respawn()
  }

  /** Move by `step`, sliding along walls on each axis when the full step is blocked. */
  private slide(step: Vector3) {
    if (!this.blocked(step)) this.feet.add(step)
    else {
      const sx = new Vector3(step.x, 0, 0)
      const sz = new Vector3(0, 0, step.z)
      if (!this.blocked(sx)) this.feet.add(sx)
      else if (!this.blocked(sz)) this.feet.add(sz)
    }
  }

  /** Would moving by `step` push the body into a collider? */
  private blocked(step: Vector3) {
    const len = step.length()
    if (len === 0) return false
    const dir = step.clone().divideScalar(len)
    for (const h of [PLAYER.stepHeight + 0.05, 1.0, PLAYER.height - 0.1]) {
      this.ray.set(this.feet.clone().addScaledVector(UP, h), dir)
      this.ray.far = len + PLAYER.radius
      if (this.ray.intersectObjects(this.colliders, false).length > 0) return true
    }
    return false
  }

  /** Height of the ground under the player within stepHeight above / `drop` below, or null. */
  private groundBelow(drop: number): number | null {
    this.ray.set(this.feet.clone().addScaledVector(UP, PLAYER.stepHeight), new Vector3(0, -1, 0))
    this.ray.far = PLAYER.stepHeight + drop + 0.05
    const hit = this.ray.intersectObjects(this.colliders, false)[0]
    return hit ? hit.point.y : null
  }

  // ------------------------------------------------------------------ camera

  private updateCamera() {
    const head = this.feet.clone().addScaledVector(UP, PLAYER.camera.headHeight)
    const offset = new Vector3(
      Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      Math.cos(this.yaw) * Math.cos(this.pitch)
    )
    // Pull the camera in if something is between it and the head.
    let dist = this.distance
    this.ray.set(head, offset)
    this.ray.far = dist
    const hit = this.ray.intersectObjects(this.colliders, false)[0]
    if (hit) dist = Math.max(0.3, hit.distance - 0.2)
    this.camera.position.copy(head).addScaledVector(offset, dist)
    this.camera.lookAt(head)
  }

  // ------------------------------------------------------------------- input

  private bindInput() {
    addEventListener('keydown', (e) => {
      this.keys.add(e.code)
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault()
    })
    addEventListener('keyup', (e) => this.keys.delete(e.code))
    addEventListener('blur', () => this.keys.clear())

    this.dom.addEventListener('click', () => {
      if (!this.locked) this.dom.requestPointerLock()
    })
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.dom
    })
    document.addEventListener('mousemove', (e) => {
      if (!this.locked) return
      this.yaw -= e.movementX * PLAYER.camera.sensitivity
      this.pitch = MathUtils.clamp(this.pitch + e.movementY * PLAYER.camera.sensitivity, -0.4, 1.3)
    })
    this.dom.addEventListener(
      'wheel',
      (e) => {
        this.distance = MathUtils.clamp(this.distance + e.deltaY * 0.005, PLAYER.camera.minDistance, PLAYER.camera.maxDistance)
        e.preventDefault()
      },
      { passive: false }
    )
  }

  private buildAvatar() {
    const body = new Mesh(
      new CapsuleGeometry(PLAYER.radius, PLAYER.height - PLAYER.radius * 2, 8, 16),
      new MeshStandardMaterial({ color: 0x6a5acd, roughness: 0.6 })
    )
    body.position.y = PLAYER.height / 2
    const visor = new Mesh(new BoxGeometry(0.4, 0.12, 0.15), new MeshStandardMaterial({ color: 0x222233 }))
    visor.position.set(0, PLAYER.height - 0.25, PLAYER.radius) // faces local +Z
    for (const m of [body, visor]) m.castShadow = true
    this.avatar.add(body, visor)
  }
}
