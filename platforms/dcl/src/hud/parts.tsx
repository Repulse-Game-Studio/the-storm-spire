// HUD building blocks: text (with the hard shadow faked by a second Label), slanted slabs and their fills, the
// upright rimmed box, glyphs from the atlas, key caps and images. Every textured part falls back to a plain colour
// while its file isn't in the scene (art.ts).
import ReactEcs, { Label, UiEntity } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import { cellUvs } from '@shared/spire/uiatlas'
import { FontName, fontSrc, ui } from './art'
import metrics from './metrics.generated.json'
import { BRUSH, SHADOW, SLABS, STROKE, SLANT, Slab, SlabName, slabGeom } from './shapes'
import { C, clamp01, hex } from './theme'

type Kids = ReactEcs.JSX.Element | (ReactEcs.JSX.Element | null)[] | null
type Pos = { top?: number; left?: number; right?: number; bottom?: number }
type Align = 'middle-left' | 'middle-center' | 'middle-right' | 'top-left' | 'top-center' | 'top-right'
export type Face = FontName | 'sans' | 'mono'

const ADV = metrics as Record<FontName, Record<string, number>>

/** Width in px of `v` at `size` in `face` (the custom faces are measured; the built-ins estimated). */
export function textW(v: string, size: number, face: Face): number {
  if (face === 'sans') return v.length * size * 0.56
  if (face === 'mono') return v.length * size * 0.6
  const t = ADV[face]
  let w = 0
  for (const ch of v) w += t[ch] ?? 0.6
  return w * size
}
/** The largest size up to `max` (and at least `min`) at which `v` fits `w` px. */
export const fitSize = (v: string, max: number, w: number, face: Face, min = 12) =>
  Math.max(min, Math.min(max, Math.floor((max * w) / Math.max(1, textW(v, max, face)))))

/** A label with a fixed box, single line unless `wrap`. `shadow` = a hard shadow `d` px right and down; `outline`
 * = four copies `o` px out on the diagonals (only for the big phase name: every copy is a node). */
export function Txt(props: {
  key?: string | number
  v: string
  size: number
  w: number
  h: number
  face?: Face
  color?: Color4
  align?: Align
  wrap?: boolean
  shadow?: number
  shadowColor?: Color4
  outline?: number
  abs?: Pos
  opacity?: number
}) {
  const face = props.face ?? 'sans'
  const src = face === 'archivo' || face === 'anton' ? fontSrc(face) : undefined
  const base = face === 'mono' ? ('monospace' as const) : ('sans-serif' as const)
  const fontProps = src ? { font: base, fontSrc: src } : { font: base }
  const label = (key: string, color: Color4, dx: number, dy: number) => (
    <Label
      key={key}
      value={props.v}
      fontSize={props.size}
      color={color}
      textAlign={props.align ?? 'middle-center'}
      textWrap={props.wrap ? 'wrap' : 'nowrap'}
      {...fontProps}
      uiTransform={{ positionType: 'absolute', position: { top: dy, left: dx }, width: props.w, height: props.h }}
    />
  )
  const ink = props.shadowColor ?? C.ink
  const layers: ReactEcs.JSX.Element[] = []
  if (props.outline) {
    const o = props.outline
    for (const [dx, dy] of [[-o, -o], [o, -o], [-o, o], [o, o]]) layers.push(label(`o${dx}${dy}`, ink, dx, dy))
  }
  if (props.shadow) layers.push(label('s', ink, props.shadow, props.shadow))
  layers.push(label('m', props.color ?? C.white, 0, 0))
  const t = props.abs
    ? { positionType: 'absolute' as const, position: props.abs, width: props.w, height: props.h, opacity: props.opacity ?? 1 }
    : { width: props.w, height: props.h, flexShrink: 0, opacity: props.opacity ?? 1 }
  return <UiEntity uiTransform={t}>{layers}</UiEntity>
}

const FILL = { positionType: 'absolute' as const, position: { top: 0, left: 0 }, width: '100%' as const, height: '100%' as const }

/** Element height of a slab (its body plus the shadow). */
export const slabH = (name: SlabName) => slabGeom(SLABS[name]).boxH
/** Element width of a slab whose body (before the lean) is `bodyW` px. */
export const slabBoxW = (name: SlabName, bodyW: number) => {
  const g = slabGeom(SLABS[name])
  return Math.round(bodyW + g.slant + g.shadow)
}

function slabBg(name: SlabName, w: number, tint?: Color4) {
  const s: Slab = SLABS[name]
  const g = slabGeom(s)
  const tex = ui(`slab_${name}`)
  if (!tex) return { color: tint ?? hex(s.fill) }
  // Narrower than its two end columns: stretch (a squashed sliver) instead of nine-slicing.
  if (w < g.L + g.R) return { textureMode: 'stretch' as const, texture: { src: tex }, color: tint ?? C.white }
  return { textureMode: 'nine-slices' as const, texture: { src: tex }, textureSlices: g.slices, color: tint ?? C.white }
}

/**
 * A slanted slab `w` px wide (the element box: body + lean + shadow). Children sit centred in the body's middle
 * band (left = half the lean, width = the body before the lean), so text never touches a slanted edge.
 */
export function SlabBox(props: {
  key?: string | number
  name: SlabName
  w: number
  tint?: Color4
  abs?: Pos
  opacity?: number
  margin?: Pos
  justify?: 'center' | 'flex-start' | 'flex-end'
  padX?: number
  onClick?: () => void
  children?: Kids
}) {
  const g = slabGeom(SLABS[props.name])
  const h = g.boxH
  const t = props.abs
    ? { positionType: 'absolute' as const, position: props.abs, width: props.w, height: h, opacity: props.opacity ?? 1 }
    : { width: props.w, height: h, flexShrink: 0, opacity: props.opacity ?? 1, margin: props.margin ?? 0 }
  const listen = props.onClick ? { onMouseDown: props.onClick } : {}
  const bodyW = props.w - g.slant - g.shadow
  const pad = props.padX ?? 0
  return (
    <UiEntity uiTransform={t} uiBackground={slabBg(props.name, props.w, props.tint)} {...listen}>
      {props.children ? (
        <UiEntity
          uiTransform={{
            positionType: 'absolute',
            position: { top: 0, left: g.slant / 2 + pad },
            width: Math.max(0, bodyW - pad * 2),
            height: SLABS[props.name].h,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: props.justify ?? 'center'
          }}
        >
          {props.children}
        </UiEntity>
      ) : null}
    </UiEntity>
  )
}

/**
 * The inner fill of a rimmed bar slab, from fraction `from` to `to` of the inner width: a white fill slab tinted
 * `color`, leaning with the bar so its ends stay parallel to the bar's.
 */
export function BarFill(props: { key?: string | number; bar: SlabName; fill: SlabName; w: number; from?: number; to: number; color: Color4 }) {
  const bar = SLABS[props.bar]
  const g = slabGeom(bar)
  const r = g.rimW
  const hf = SLABS[props.fill].h
  const inner = props.w - g.slant - g.shadow - 2 * r
  const a = clamp01(props.from ?? 0)
  const b = clamp01(props.to)
  if (b - a <= 0.001) return null
  const left = r * (1 + SLANT) + a * inner
  const w = (b - a) * inner + hf * SLANT
  return (
    <UiEntity
      uiTransform={{ positionType: 'absolute', position: { top: r + (bar.h - 2 * r - hf) / 2, left }, width: w, height: hf }}
      uiBackground={slabBg(props.fill, w, props.color)}
    />
  )
}

/** The x of fraction `f` of a bar's inner width, at the bar's mid-height (where a marker sits on the lean). */
export function barX(barName: SlabName, w: number, f: number) {
  const bar = SLABS[barName]
  const g = slabGeom(bar)
  const r = g.rimW
  const inner = w - g.slant - g.shadow - 2 * r
  return r + f * inner + SLANT * (bar.h / 2)
}

/** An upright box: `fill` with a `rimW` px `rim` border and the hard shadow (5 px). */
export function Box(props: {
  key?: string | number
  w: number
  h: number
  fill: Color4
  rim?: Color4
  rimW?: number
  shadow?: boolean
  abs?: Pos
  opacity?: number
  children?: Kids
  column?: boolean
  align?: 'center' | 'flex-start' | 'flex-end'
  justify?: 'center' | 'flex-start' | 'flex-end' | 'space-between'
  pad?: number
}) {
  const sh = props.shadow === false ? 0 : SHADOW
  const t = props.abs
    ? { positionType: 'absolute' as const, position: props.abs, width: props.w + sh, height: props.h + sh, opacity: props.opacity ?? 1 }
    : { width: props.w + sh, height: props.h + sh, flexShrink: 0, opacity: props.opacity ?? 1 }
  return (
    <UiEntity uiTransform={t}>
      {sh ? <UiEntity uiTransform={{ positionType: 'absolute', position: { top: sh, left: sh }, width: props.w, height: props.h }} uiBackground={{ color: C.ink }} /> : null}
      <UiEntity
        uiTransform={{
          positionType: 'absolute',
          position: { top: 0, left: 0 },
          width: props.w,
          height: props.h,
          borderWidth: props.rim ? props.rimW ?? 3 : 0,
          borderColor: props.rim ?? C.clear,
          flexDirection: props.column ? 'column' : 'row',
          alignItems: props.align ?? 'center',
          justifyContent: props.justify ?? 'center',
          padding: props.pad ?? 0
        }}
        uiBackground={{ color: props.fill }}
      >
        {props.children ?? null}
      </UiEntity>
    </UiEntity>
  )
}

/** A stretched image (white art is tinted with `color`). `fallback` is drawn while the file isn't there. */
export function Img(props: {
  key?: string | number
  name: string
  w: number | `${number}%`
  h: number | `${number}%`
  color?: Color4
  fallback?: Color4
  abs?: { top?: number | `${number}%`; left?: number | `${number}%`; right?: number; bottom?: number }
  opacity?: number
  uvs?: number[]
}) {
  const tex = ui(props.name)
  const t = props.abs
    ? { width: props.w, height: props.h, positionType: 'absolute' as const, position: props.abs, opacity: props.opacity ?? 1 }
    : { width: props.w, height: props.h, flexShrink: 0, opacity: props.opacity ?? 1 }
  if (!tex) return <UiEntity uiTransform={t} uiBackground={props.fallback ? { color: props.fallback } : undefined} />
  const bg = props.uvs
    ? { textureMode: 'stretch' as const, texture: { src: tex }, uvs: props.uvs, color: props.color ?? C.white }
    : { textureMode: 'stretch' as const, texture: { src: tex }, color: props.color ?? C.white }
  return <UiEntity uiTransform={t} uiBackground={bg} />
}

/** An ink icon from the colour atlas (abilities, talents). `color` multiplies it: white is full colour, low alpha dims it. */
export const Glyph = (props: { key?: string | number; id: string; size: number; color: Color4; abs?: Pos }) => (
  <Img name="glyphs_c" w={props.size} h={props.size} uvs={cellUvs(props.id) ?? undefined} color={props.color} abs={props.abs} />
)

/** A rank pip: a small diamond. */
export const Pip = (props: { key?: string | number; size: number; color: Color4 }) => (
  <Img name="pip" w={props.size} h={props.size} color={props.color} fallback={props.color} />
)

/** A slanted key cap: white with the key in near-black, or (`cd`) violet with a cyan rim and cyan text. */
export function KeyCap(props: { key?: string | number; k: string; cd?: boolean; size?: number }) {
  const size = props.size ?? 22
  const name: SlabName = props.cd ? 'keyCd' : 'key'
  const body = Math.max(40, Math.ceil(textW(props.k, size, 'archivo') + 20))
  const w = slabBoxW(name, body)
  return (
    <SlabBox name={name} w={w}>
      <Txt v={props.k} size={size} w={body} h={SLABS[name].h} face="archivo" color={props.cd ? C.cyan : C.ink} />
    </SlabBox>
  )
}

/** A full-width row at an absolute top / bottom that centres its children. */
export function CenterRow(props: { top?: number; bottom?: number; children?: Kids; opacity?: number }) {
  const position = props.top !== undefined ? { top: props.top, left: 0 } : { bottom: props.bottom ?? 0, left: 0 }
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position, width: '100%', flexDirection: 'row', justifyContent: 'center', opacity: props.opacity ?? 1 }}>
      {props.children ?? null}
    </UiEntity>
  )
}

export { FILL }

/** The fill slab inside each brush-stroke bar (its slab's height minus both rims). */
const BAR_FILL = { hp: 'fill22', xp: 'fill8', boss: 'fill24', cast: 'fill22' } as const

/** A brush-stroke bar (BRUSH): the ink under layer, the skewed fill(s), then the rough ink edge over them, `w` px wide. */
export function BrushBar(props: { bar: keyof typeof BAR_FILL; fills: { from?: number; to: number; color: Color4 }[]; w?: number }) {
  const B = BRUSH[props.bar]
  const slab = SLABS[B.slab]
  // `w` stretches the bar (the art stretches with it); the default is the bar's own width.
  const w = props.w ?? slabBoxW(B.slab, B.body)
  const m = BRUSH.margin
  const art = { w: w + m * 2 + BRUSH.shadow, h: slab.h + m * 2 + BRUSH.shadow }
  const fill = BAR_FILL[props.bar]
  return (
    <UiEntity uiTransform={{ width: w, height: slab.h, flexShrink: 0 }}>
      <Img name={`brush_${props.bar}`} w={art.w} h={art.h} abs={{ top: -m, left: -m }} fallback={C.violet} />
      {props.fills.map((f, i) => (
        <BarFill key={i} bar={B.slab} fill={fill} w={w} from={f.from} to={f.to} color={f.color} />
      ))}
      <Img name={`brush_${props.bar}_edge`} w={art.w} h={art.h} abs={{ top: -m, left: -m }} />
    </UiEntity>
  )
}

/**
 * A brush stroke (STROKE art: white, tinted `tint`; its ink shadow stays dark) stretched to a `w` x `h` body, with
 * children centred on it. Used for the phase under the clock and the cast / warning tip.
 */
export function StrokeBox(props: { key?: string | number; w: number; h: number; tint: Color4; abs?: Pos; opacity?: number; drop?: number; children?: Kids }) {
  const kx = props.w / STROKE.w
  const ky = props.h / STROKE.h
  const art = { w: Math.round((STROKE.w + STROKE.pad * 2 + STROKE.shadow) * kx), h: Math.round((STROKE.h + STROKE.pad * 2 + STROKE.shadow) * ky) }
  const t = props.abs
    ? { positionType: 'absolute' as const, position: props.abs, width: props.w, height: props.h, opacity: props.opacity ?? 1 }
    : { width: props.w, height: props.h, flexShrink: 0, opacity: props.opacity ?? 1 }
  return (
    <UiEntity uiTransform={t}>
      <Img name="stroke" w={art.w} h={art.h} color={props.tint} abs={{ top: -Math.round(STROKE.pad * ky), left: -Math.round(STROKE.pad * kx) }} fallback={props.tint} />
      {/* The stroke's painted band sits a little low (its top edge dips in, the ink shadow adds weight below): one
          line of text drops by a tenth of the height to sit in its middle (`drop`; less for a taller, wrapped box). */}
      <UiEntity uiTransform={{ positionType: 'absolute', position: { top: Math.round(props.h * (props.drop ?? 0.1)), left: 0 }, width: props.w, height: props.h, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
        {props.children ?? null}
      </UiEntity>
    </UiEntity>
  )
}
