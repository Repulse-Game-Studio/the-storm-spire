// How big the HUD's virtual canvas is on a given screen. Pure maths, no engine (the Decentraland HUD runs it each
// frame from UiCanvasInformation; node tests it).
//
// The HUD is drawn for a 1920 x 1080 design canvas. Instead of a fixed 16:9 canvas letterboxed into the screen, the
// canvas takes the screen's own shape: its short side is the design's (1080 tall on a wide screen, 1920 wide on a
// narrow one) and its long side grows with the screen, so pieces anchored to an edge really sit on that edge. On a
// phone the design side is smaller (MOBILE_HEIGHT), which draws everything bigger.
//
// The screen's safe-area insets (a notch, rounded corners) come off the area the HUD lays out in: `view` is that
// area in virtual pixels.

export const DESIGN = { w: 1920, h: 1080 }
/** The canvas's short side on a phone: the HUD 1080 / 900 = 1.2x bigger than on a desktop. */
export const MOBILE_HEIGHT = 900

export type Inset = { top: number; left: number; right: number; bottom: number }
export type CanvasFit = {
  /** What to pass to setUiRenderer. */
  virtualWidth: number
  virtualHeight: number
  /** The area the HUD lays out in (inside the safe-area insets), in virtual pixels. */
  view: { w: number; h: number }
}

/**
 * The canvas for a `width` x `height` screen (canvas pixels) with these safe-area insets (canvas pixels).
 * Never exactly 16:9 on mobile: the SDK swaps a 16:9 canvas for its own 1600 x 720 there, which our layout
 * doesn't expect.
 */
export function fitCanvas(width: number, height: number, inset: Inset | undefined, mobile: boolean): CanvasFit {
  const baseH = mobile ? MOBILE_HEIGHT : DESIGN.h
  const baseW = (baseH * DESIGN.w) / DESIGN.h
  // No canvas info yet (the first frames): the design canvas, nudged off 16:9 on mobile.
  if (!(width > 0 && height > 0)) return { virtualWidth: DESIGN.w + (mobile ? 1 : 0), virtualHeight: DESIGN.h, view: { ...DESIGN } }
  let vh = baseH
  let vw = Math.round((baseH * width) / height)
  if (vw < baseW) {
    vw = Math.round(baseW)
    vh = Math.round((baseW * height) / width)
  }
  if (mobile && vw * 9 === vh * 16) vw += 1
  // The SDK scales by min(width / vw, height / vh): virtual px per canvas px is the inverse.
  const k = 1 / Math.min(width / vw, height / vh)
  const i = inset ?? { top: 0, left: 0, right: 0, bottom: 0 }
  return {
    virtualWidth: vw,
    virtualHeight: vh,
    view: {
      w: Math.floor(vw - (Math.max(0, i.left) + Math.max(0, i.right)) * k),
      h: Math.floor(vh - (Math.max(0, i.top) + Math.max(0, i.bottom)) * k)
    }
  }
}
