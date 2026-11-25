// The flat HUD shapes of the approved mock (docs/hud-moodboard/final.html in the design repo): slanted slabs, fills,
// the cut-corner card, the tape, the bolt, the wisp badge and the seam. tools/make-hud.mjs draws every shape into
// assets/ui/<name>.png from these numbers, and the HUD reads the same numbers to place text on the shapes, so the two
// can't drift. Pure data and maths: no imports (node loads this file directly).
// Units are the HUD's virtual pixels (1920 x 1080), the mock's `--u`.

export const COL = {
  violet: '#170a38',
  rim: '#9378ff',
  ink: '#07050f',
  yel: '#ffe14d',
  cyan: '#73f2ff',
  magenta: '#ff33d9',
  green: '#5cf07a',
  gone: '#120a26',
  goneRim: '#4a3d80',
  spent: '#5b5f6b',
  slotOff: '#3b3166',
  white: '#ffffff'
} as const

/** Every slanted shape leans like the mock's skewX(-14deg). */
export const SLANT = Math.tan((14 * Math.PI) / 180)
/** The hard near-black shadow, offset right and down. */
export const SHADOW = 5

/** A slanted slab: a parallelogram `h` tall with an optional rim (border) and the hard shadow. */
export type Slab = { h: number; fill: string; rim?: string; rimW?: number; shadow?: boolean }

const V = { fill: COL.violet, rim: COL.rim, rimW: 3, shadow: true }

export const SLABS = {
  seg: { h: 26, ...V }, // a boss phase segment
  segGone: { h: 26, fill: COL.gone, rim: COL.goneRim, rimW: 3, shadow: true },
  conn: { h: 30, ...V }, // the connected boss bar
  hp: { h: 24, ...V },
  thin: { h: 8, fill: COL.violet }, // XP, the cast drain line, the lance charge
  fill20: { h: 20, fill: COL.white }, // fills, tinted in the client: inside seg (26 - 2 x 3)
  fill24: { h: 24, fill: COL.white }, // inside conn
  fill18: { h: 18, fill: COL.white }, // inside hp
  fill8: { h: 8, fill: COL.white }, // inside thin
  clock: { h: 60, ...V },
  castDo: { h: 72, ...V },
  castName: { h: 72, fill: COL.white, shadow: true }, // tinted: magenta for a cast, the warning's colour for a warning
  chip: { h: 32, fill: COL.white }, // the phase chip (tinted yellow) and the boss state chips (tinted cyan)
  lvl: { h: 90, fill: COL.yel, rim: COL.ink, rimW: 5, shadow: true },
  key: { h: 40, fill: COL.white },
  keyCd: { h: 40, fill: COL.violet, rim: COL.cyan, rimW: 2 },
  sub: { h: 46, fill: COL.yel, shadow: true }, // the phase-change subtitle
  btn: { h: 56, fill: COL.yel, shadow: true }, // end screen buttons
  btnV: { h: 56, ...V }
} satisfies Record<string, Slab>
export type SlabName = keyof typeof SLABS

const pot = (n: number) => {
  let p = 16
  while (p < n) p *= 2
  return p
}

/**
 * Where a slab's art sits. The element box is `w` x `boxH`: the body parallelogram leans `slant` px over its height
 * and the shadow adds `shadow` px right and below. The texture is cut with a horizontal-only nine-slice: the left
 * and right columns (`L`, `R` px, drawn 1:1) hold the slanted ends, the middle column stretches. The texture is
 * `texH` tall for a `boxH` box (power of two), so the art is drawn squashed by texH / boxH and stretched back.
 */
export function slabGeom(s: Slab) {
  const slant = s.h * SLANT
  const shadow = s.shadow ? SHADOW : 0
  const rimW = s.rimW ?? 0
  const L = Math.ceil(slant + Math.max(shadow, rimW) + 1)
  const R = Math.ceil(slant + rimW + shadow + 1)
  const boxH = s.h + shadow
  const texW = L + R + 8 <= 64 ? 64 : 128
  const texH = pot(boxH)
  return { slant, shadow, rimW, L, R, boxH, texW, texH, slices: { left: L / texW, right: R / texW, top: 0, bottom: 0 } }
}

/** Element width for a slab whose body is `bodyW` px wide (unslanted width). */
export const slabW = (s: Slab, bodyW: number) => Math.round(bodyW + s.h * SLANT + (s.shadow ? SHADOW : 0))

/** The cut-corner level-up card: violet with the rim, the bottom-right corner cut. Nine-slice on both axes. */
export const CARD = { tex: 128, corner: 32, cut: 26, rimW: 3 }
/** The lobby tape: a yellow strip with a V notch cut into both ends. */
export const TAPE = { h: 50, notch: 22, texW: 64, texH: 64 }
/** The phase-boundary bolt (the mock's g-bolt symbol, 26 x 40), drawn centred in a square box. */
export const BOLT = { box: 70, w: 42, tex: 128 }
/** The wisp's round badge (86 + the shadow) and its firing ring. */
export const BADGE = { d: 86, tex: 128 }
/** The phase-change seam: the mock's 1920 x 300 polyline, drawn as two 960 x 480 halves (seam centred vertically). */
export const SEAM = {
  w: 1920,
  h: 300,
  halfW: 960,
  halfH: 480,
  tex: [1024, 512] as [number, number],
  points: [
    [0, 70], [240, 40], [330, 110], [520, 60], [640, 150], [820, 90], [960, 170],
    [1130, 80], [1260, 140], [1450, 50], [1600, 120], [1780, 60], [1920, 90]
  ] as [number, number][]
}
