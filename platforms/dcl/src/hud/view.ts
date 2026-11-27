// The HUD's canvas: its size follows the screen (shared/src/spire/screenfit.ts), and every piece is laid out against
// `view` (the area inside the safe-area insets) instead of a fixed 1920 x 1080. On a phone (or with world.json
// debug.mobile, to try the phone layout on a desktop) the canvas is shorter, so the HUD draws bigger, and `touch`
// switches the kit to on-screen buttons and the text to no keys.
import { engine, UiCanvasInformation } from '@dcl/sdk/ecs'
import { isMobile } from '@dcl/sdk/platform'
import { World } from '@shared'
import { DESIGN, fitCanvas } from '@shared/spire/screenfit'

const FORCE_MOBILE = !!(World.debug as { mobile?: boolean }).mobile

export const view = { w: DESIGN.w, h: DESIGN.h, touch: FORCE_MOBILE }

let last = ''

/** Updates `view` from the screen. Returns the renderer's new virtual size when it changed, else null. */
export function tickView(): { virtualWidth: number; virtualHeight: number } | null {
  const mobile = FORCE_MOBILE || isMobile()
  const info = UiCanvasInformation.getOrNull(engine.RootEntity)
  const f = fitCanvas(info?.width ?? 0, info?.height ?? 0, info?.screenInsetArea, mobile)
  view.w = f.view.w
  view.h = f.view.h
  view.touch = mobile
  const sig = `${f.virtualWidth}x${f.virtualHeight}`
  if (sig === last) return null
  last = sig
  return { virtualWidth: f.virtualWidth, virtualHeight: f.virtualHeight }
}

/** A height on the design canvas (1080 tall) moved to the same share of this one: for pieces placed around the
 * middle of the screen (over the avatar's head). */
export const vy = (y: number) => Math.round((y * view.h) / DESIGN.h)
/** A canvas too short for the design's tall screens (the level-up, the end screen): they tighten up. */
export const isShort = () => view.h < 1000
