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
  hurt: '#ff3b47', // the "just lost" part of an HP bar
  amber: '#ffb02e', // the WISP tag on level-up cards
  late: '#3a0a1e', // the clock's face in the last 30 s
  gone: '#120a26',
  goneRim: '#4a3d80',
  spent: '#5b5f6b',
  slotOff: '#3b3166',
  white: '#ffffff'
} as const

/**
 * One colour per storm phase (T.STORM_PHASES order) for the clock's rim, the phase stroke, the phase-change name and
 * its lightning strike: the storm heats up, white, yellow, orange, red.
 */
export const STAGE_COL = ['#ffffff', '#ffe14d', '#ff9a2e', '#ff3b47'] as const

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
  hpInk: { h: 30, fill: COL.violet, rim: COL.ink, rimW: 4 }, // the brush-stroke HP bar's geometry (art: BRUSH)
  fill22: { h: 22, fill: COL.white }, // inside hpInk
  xpInk: { h: 14, fill: COL.violet, rim: COL.ink, rimW: 3 }, // the brush-stroke XP bar's geometry (fill8 inside)
  bossInk: { h: 32, fill: COL.violet, rim: COL.ink, rimW: 4 }, // the brush-stroke boss bar's geometry (fill24 inside)
  castInk: { h: 30, fill: COL.violet, rim: COL.ink, rimW: 4 }, // the brush-stroke cast bar's geometry (fill22 inside)
  fill8: { h: 8, fill: COL.white }, // inside thin
  clock: { h: 60, ...V },
  castDo: { h: 44, ...V },
  castName: { h: 54, fill: COL.white, shadow: true }, // tinted: magenta for a cast, the warning's colour for a warning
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
/**
 * The inked level-up card (variant A): a rough-edged body with a hard offset shadow, drawn at its full size
 * (w x h, art inset `inset` px so the rough edge and the highlight rim fit) and stretched from a `tex` square.
 * The icon sits in an ink medallion (`medal` px, ring tinted by talent kind) centred `medalY` px down the box.
 */
/**
 * The brush-stroke bars (HP, XP, the boss): each is drawn over its slab's leaning box (`slab`, `body` px before the lean)
 * as two layers, `brush_<bar>` (ink shadow and dark face, under the fill) and `brush_<bar>_edge` (rough ink edges,
 * over the fill), each `margin` px bigger on every side plus `shadow` px of offset shadow. The fill is the slab's
 * skewed fill, so its end leans like the rest of the HUD. `splat` is the yellow ink blot under the level number.
 */
export const BRUSH = {
  hp: { slab: 'hpInk' as const, body: 400, scale: 5 },
  xp: { slab: 'xpInk' as const, body: 300, scale: 3 },
  cast: { slab: 'castInk' as const, body: 520 - Math.round(30 * Math.tan((14 * Math.PI) / 180)), scale: 5 },
  boss: { slab: 'bossInk' as const, body: 960 - Math.round(32 * Math.tan((14 * Math.PI) / 180)), scale: 6 },
  margin: 12,
  shadow: 6,
  splat: 140
}
/**
 * An ability slot: an inked square `sq` px a side (art inset `inset` px for the rough edge, hard shadow `shadow` px),
 * from a `tex` square. Two layers on the same geometry: `inktile` (white face, tinted; ink edge and shadow) and
 * `inktile_rim` (the white rim, tinted by state).
 */
export const INKTILE = { sq: 96, inset: 6, shadow: 8, tex: 128 }
/** The clock: an inked box like the ability slots, `w` x `h`, same two layers (`inkclock`, `inkclock_rim`). */
export const INKCLOCK = { w: 176, h: 86, inset: 6, shadow: 8, tex: [256, 128] as [number, number] }
/** The phase under the clock: a brush stroke (white, tinted; its ink shadow stays dark) `w` x `h` in a `tex` box. */
export const STROKE = { w: 200, h: 36, pad: 10, shadow: 5, tex: [256, 64] as [number, number] }
export const INKCARD = { w: 364, h: 496, inset: 8, tex: 512, medal: 200, medalY: 136, medalTex: 256 }
/** The lobby tape: a yellow strip with a V notch cut into both ends. */
export const TAPE = { h: 50, notch: 22, texW: 64, texH: 64 }
/** The phase-boundary bolt: the hand-inked bolt in assets/ui-src (`src`), `h` px tall, drawn centred in a square
 * `box` (room for its edges) on a `tex` px texture, turned `tilt` degrees to lean with the HUD. The spent one is the
 * same art greyed out. */
/**
 * The lobby logo (`src`: hand-lettered, the bolt as the I of SPIRE, 2:1), drawn `w` x `h` from a `tex` texture. Its
 * letters start `inkLeft` px in and run from `inkTop` to `inkBottom` (the lobby lines its text up with them).
 */
export const LOGO = { w: 900, h: 450, tex: [1024, 512] as [number, number], src: 'ui-src/logo.png', inkLeft: 59, inkTop: 53, inkBottom: 446 }
/** The Beacon Lance charge meter: the hand-inked lance (`src`: white, rough ink outline, 8:1), drawn `w` x `h`. */
export const LANCE_ART = { w: 520, h: 65, tex: [1024, 128] as [number, number], src: 'ui-src/lance_ink.png' }
export const BOLT = { box: 104, h: 66, tilt: 14, tex: 128, src: 'ui-src/bolt_ink.png' }
/** The wisp's round badge (86 + the shadow) and its firing ring. */
export const BADGE = { d: 86, tex: 128 }
/** The phase-change seam: the mock's 1920 x 300 polyline, drawn as two 960 x 480 halves (seam centred vertically). */
export const SEAM = {
  w: 1920,
  h: 300,
  halfW: 960,
  halfH: 480,
  tex: [1024, 512] as [number, number],
  /** The painted strikes (assets/ui-src), drawn `artH` px tall centred on `artMid` px down the half box. */
  art: { ink: 'ui-src/seam_ink.png', tear: 'ui-src/seam_tear.png' },
  artH: 320,
  artMid: 212,
  /** The strike grows along its shape over this many frames (one atlas, frameW px wide, stacked top to bottom). */
  frames: 8,
  frameW: 1024,
  points: [
    [0, 70], [240, 40], [330, 110], [520, 60], [640, 150], [820, 90], [960, 170],
    [1130, 80], [1260, 140], [1450, 50], [1600, 120], [1780, 60], [1920, 90]
  ] as [number, number][]
}
