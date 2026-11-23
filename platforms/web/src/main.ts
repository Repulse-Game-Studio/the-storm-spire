import { ACESFilmicToneMapping, Clock, PCFSoftShadowMap, PerspectiveCamera, Scene, SRGBColorSpace, WebGLRenderer } from 'three'
import { startGame, World, worldBounds } from '@shared'
import { createWebPlatform } from './adapter'
import { toThreeVec } from './coords'
import { ThirdPersonPlayer } from './player'
import { renderUi } from './ui'
import './style.css'

// Web entry point. Sets up three.js, then hands over to the shared game.

const renderer = new WebGLRenderer({ antialias: true })
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
renderer.setSize(innerWidth, innerHeight)
renderer.outputColorSpace = SRGBColorSpace
renderer.toneMapping = ACESFilmicToneMapping
renderer.shadowMap.enabled = true
renderer.shadowMap.type = PCFSoftShadowMap
document.getElementById('app')!.appendChild(renderer.domElement)

const scene = new Scene()
const camera = new PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 500)

let player: ThirdPersonPlayer | undefined
const platform = createWebPlatform(scene, renderer.domElement, () => player ?? null)

// World bounds converted to three.js space (z is mirrored, so min/max swap).
const b = worldBounds()
player = new ThirdPersonPlayer(camera, renderer.domElement, platform.colliders, {
  minX: b.min.x,
  maxX: b.max.x,
  minZ: -b.max.z,
  maxZ: -b.min.z
})
scene.add(player.avatar)
player.spawn(toThreeVec(World.spawn.position), toThreeVec(World.spawn.cameraTarget))

startGame(platform)

// Left click while playing = click what's under the crosshair (like Decentraland).
let hovered: ReturnType<typeof platform.pick> = null
renderer.domElement.addEventListener('mousedown', (e) => {
  if (e.button === 0 && player!.locked && hovered) hovered.click()
})

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(innerWidth, innerHeight)
})

const clock = new Clock()
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1)
  player!.update(dt)
  platform.tick(dt)
  hovered = player!.locked ? platform.pick(camera) : null
  renderUi({ locked: player!.locked, hoverText: hovered?.hoverText ?? null })
  renderer.render(scene, camera)
})
