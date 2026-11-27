// Cinematics: the intro video (you step through the Terrace gate for the first time) and the outro video (the Titan
// falls). Decentraland's UI can't show a video, so a cinematic is a camera cut: a virtual camera high over the base-camp
// row looks at a screen that fills its view, with the video playing on it. The HUD is hidden meanwhile
// (ui.tsx shows only the overlay below), movement is locked and E skips.
//
//   playCinematic(clip, done)   fade to black, cut to the video, cut back when it ends (or on E, or if it never
//                               loads), then done(). One at a time; a second call while one plays is ignored.
//   stopCinematic()             cut back now without calling done (restart)
//
// Steps: 'in' (the screen fades to black over CINEMA.fadeIn) → 'load' (camera cut, screen up, video started; the HUD's
// black overlay covers it until the client reports it playing) → 'play' (the clip runs CINEMA.seconds[clip]) → cut back with the usual black fade-out
// (screen.fade). Both videos open and close on black, so the cuts are hidden in the black.
//
// The plane's visible face is the one a camera sees looking along the plane's +Z (glow.ts), so the camera faces +Z and
// the screen sits ahead of it with no rotation.
//
// The screen must be visible (non-zero scale, in front of the camera) BEFORE the video is asked to play: the client
// prioritises videos by what is on screen and won't start one it can't see. The black while it loads is UI.
import {
  engine,
  Entity,
  InputAction,
  inputSystem,
  InputModifier,
  MainCamera,
  Material,
  MeshRenderer,
  PointerEventType,
  Transform,
  VideoPlayer,
  VideoState,
  videoEventsSystem,
  VirtualCamera
} from '@dcl/sdk/ecs'
import { Color4 } from '@dcl/sdk/math'
import { Assets } from '@shared'
import { T } from '@shared/spire/tuning'
import { place, v3 } from './lib'
import { ASSET_ROOT } from './paths'
import { screen } from './state'
import { takeTouch } from './touch'

export type Clip = 'intro' | 'outro'
type Step = 'off' | 'in' | 'load' | 'play'

const C = T.CINEMA
/**
 * The camera: high over the base-camp row (scene x 0..96, z -16..96, height limit ~108 m), above everything the game
 * draws. The screen AND its backdrop (3x the screen) must stay inside the scene: the client hides a mesh that crosses
 * the scene's edge.
 */
const BOOTH = v3(30, 92, -12)
const SCREEN_DIST = 4
const SCREEN_H = 2 * SCREEN_DIST * Math.tan(((C.fov / 2) * Math.PI) / 180) * C.overscan
const SCREEN_W = (SCREEN_H * 16) / 9

/** Read by the HUD: what plays, the black overlay's alpha, and whether to show the skip hint. */
export const cinema = { step: 'off' as Step, clip: 'intro' as Clip, black: 0, t: 0 }
export const cinemaActive = () => cinema.step !== 'off'

const STATE_NAMES = ['none', 'error', 'loading', 'ready', 'playing', 'buffering', 'seeking', 'paused']
/** The debug readout under the skip hint: clip, step and the client's last reported video state. */
export function cinemaDebug() {
  const st = videos[cinema.clip] ? videoEventsSystem.getVideoState(videos[cinema.clip]) : undefined
  const name = st ? (STATE_NAMES[st.state] ?? `${st.state}`) : 'no events'
  return `${cinema.clip} ${cinema.step} ${cinema.t.toFixed(1)}s · video: ${name}${st ? ` @${st.currentOffset.toFixed(1)}/${st.videoLength.toFixed(1)}` : ''}`
}

let cam: Entity
let screenE: Entity
let back: Entity
const videos = {} as Record<Clip, Entity>
let done: (() => void) | null = null

export function setupCinema() {
  cam = engine.addEntity()
  place(cam, BOOTH, v3(1, 1, 1))
  VirtualCamera.create(cam, { fov: C.fov, defaultTransition: { transitionMode: VirtualCamera.Transition.Time(0) } })

  // A black backdrop a little behind the screen: what shows past the video's sides on a wider-than-16:9 window.
  // Both are hidden (scale 0) outside a cinematic: from the arena they would be a black panel in the sky.
  back = engine.addEntity()
  place(back, v3(BOOTH.x, BOOTH.y, BOOTH.z + SCREEN_DIST + 0.3), v3(0, 0, 0))
  MeshRenderer.setPlane(back)
  Material.setBasicMaterial(back, { diffuseColor: Color4.Black() })

  screenE = engine.addEntity()
  place(screenE, v3(BOOTH.x, BOOTH.y, BOOTH.z + SCREEN_DIST), v3(0, 0, 0)) // shown at the cut
  MeshRenderer.setPlane(screenE)

  // Both players exist from the start (paused) so the client can fetch the files before they are needed.
  for (const clip of ['intro', 'outro'] as Clip[]) {
    const e = engine.addEntity()
    VideoPlayer.create(e, { src: ASSET_ROOT + Assets.videos[clip], playing: false, loop: false, volume: C.volume })
    videoEventsSystem.registerVideoEventsEntity(e, (ev) => {
      console.log(`[cinema] ${clip} video ${STATE_NAMES[ev.state] ?? ev.state} at ${ev.currentOffset}/${ev.videoLength}`)
      if (cinema.step === 'off' || cinema.clip !== clip) return
      if (ev.state === VideoState.VS_PLAYING && cinema.step === 'load') startPlay()
      else if (ev.state === VideoState.VS_ERROR) finish(true)
    })
    videos[clip] = e
  }
  engine.addSystem(update)
}

/**
 * True once the client has said it can't play `clip` (VS_ERROR, which a client that can't decode the video reports as
 * soon as the player is created). Until it has said anything this is false: assume the video plays.
 */
export function videoUnsupported(clip: Clip): boolean {
  const v = videos[clip]
  const st = v ? videoEventsSystem.getVideoState(v) : undefined
  return !!st && st.state === VideoState.VS_ERROR
}

export function playCinematic(clip: Clip, onDone: () => void) {
  if (cinemaActive()) return
  // A client that can't decode the video reports VS_ERROR as soon as the player is created (the Explorer under
  // Proton on Linux: its player only decodes in D3D11 hardware, which Proton doesn't provide). No cut, no black:
  // straight on with the game.
  const st = videoEventsSystem.getVideoState(videos[clip])
  if (st && st.state === VideoState.VS_ERROR) {
    console.log(`[cinema] ${clip}: the client can't play this video, skipped`)
    onDone()
    return
  }
  cinema.clip = clip
  cinema.step = 'in'
  cinema.t = 0
  cinema.black = 0
  done = onDone
  InputModifier.createOrReplace(engine.PlayerEntity, { mode: InputModifier.Mode.Standard({ disableAll: true }) })
}

/** Cut back to the game now; `done` is not called. */
export function stopCinematic() {
  if (!cinemaActive()) return
  finish(false)
}

function cutIn() {
  cinema.step = 'load'
  cinema.t = 0
  cinema.black = 1
  Material.setBasicMaterial(screenE, { texture: Material.Texture.Video({ videoPlayerEntity: videos[cinema.clip] }) })
  const v = VideoPlayer.getMutable(videos[cinema.clip])
  v.position = 0
  v.playing = true
  Transform.getMutable(back).scale = v3(SCREEN_W * 3, SCREEN_H * 3, 1)
  Transform.getMutable(screenE).scale = v3(SCREEN_W, SCREEN_H, 1)
  MainCamera.createOrReplace(engine.CameraEntity, { virtualCameraEntity: cam })
}

function startPlay() {
  cinema.step = 'play'
  cinema.t = 0
  cinema.black = 0
}

function finish(callDone: boolean) {
  const e = videos[cinema.clip]
  VideoPlayer.getMutable(e).playing = false
  Transform.getMutable(screenE).scale = v3(0, 0, 0)
  Transform.getMutable(back).scale = v3(0, 0, 0)
  MainCamera.createOrReplace(engine.CameraEntity, {}) // back to the player's own camera
  InputModifier.deleteFrom(engine.PlayerEntity)
  cinema.step = 'off'
  cinema.black = 0
  screen.fade = 1 // fades back in over FADE_SECONDS
  const fn = done
  done = null
  if (callDone && fn) fn()
}

function update(dt: number) {
  if (cinema.step === 'off') return
  cinema.t += dt
  const skip = cinema.step !== 'in' && (inputSystem.isTriggered(InputAction.IA_PRIMARY, PointerEventType.PET_DOWN) || takeTouch('skip'))
  if (cinema.step === 'in') {
    cinema.black = Math.min(1, cinema.t / C.fadeIn)
    if (cinema.t >= C.fadeIn) cutIn()
  } else if (cinema.step === 'load') {
    // The event callback normally starts it; polling the last state catches an event that came in before the cut.
    // At loadTimeout: a client that sends no video events at all gets the benefit of the doubt (the overlay lifts and
    // the clip runs from now); one that reported an error, or is still loading, is skipped, straight on with the game.
    const st = videoEventsSystem.getVideoState(videos[cinema.clip])
    if (st && st.state === VideoState.VS_PLAYING) startPlay()
    else if (skip) finish(true)
    else if (cinema.t >= C.loadTimeout) {
      if (st) finish(true)
      else startPlay()
    }
  } else if (skip || cinema.t >= C.seconds[cinema.clip]) finish(true)
}
