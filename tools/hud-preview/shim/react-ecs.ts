// A stand-in for @dcl/sdk/react-ecs that draws the HUD into the browser DOM, so the real hud/*.tsx code can run in
// a page with no scene around it. It covers only what the HUD uses: UiEntity, Label, Button, uiTransform (Yoga flex),
// uiBackground (colour, stretched or nine-sliced texture, atlas uvs, tint) and uiText. Yoga's defaults differ from
// CSS (row direction, no shrink, border-box), so every node gets them set explicitly.
import { tinted, texSize } from './tint'

type Color = { r: number; g: number; b: number; a: number }
type Node = { type: any; props: any; children: any[] }
type Kids = any

/** Scene paths (assets/shared/…) are served from the repo's assets/ folder. */
const assetUrl = (scenePath: string) => scenePath.replace(/^assets\/shared\//, '/assets/')

export function createElement(type: any, props: any, ...children: Kids[]): Node {
  return { type, props: props ?? {}, children }
}

const ReactEcs = { createElement }
export default ReactEcs
export { ReactEcs }
// ReactEcs.JSX.Element and friends are types only; esbuild erases them.

/** The renderer the scene registers; the page reads it back. */
export const ReactEcsRenderer = {
  root: null as null | (() => Node),
  setUiRenderer(fn: () => Node, _opts?: unknown) {
    ReactEcsRenderer.root = fn
  }
}

export function UiEntity(props: any): Node {
  return { type: 'entity', props, children: [] }
}
export function Label(props: any): Node {
  return { type: 'entity', props: { ...props, __label: true }, children: [] }
}
export function Button(props: any): Node {
  return { type: 'entity', props: { ...props, __label: true, uiBackground: props.uiBackground ?? { color: { r: 0.2, g: 0.2, b: 0.25, a: 1 } } }, children: [] }
}

const rgba = (c: Color | undefined, fallback = 'transparent') =>
  c ? `rgba(${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)},${c.a})` : fallback

const len = (v: unknown) => (v === undefined || v === null ? undefined : typeof v === 'number' ? `${v}px` : String(v))

function edges(style: CSSStyleDeclaration, prop: 'margin' | 'padding', v: any) {
  if (v === undefined) return
  if (typeof v === 'number' || typeof v === 'string') {
    style[prop] = len(v)!
    return
  }
  for (const side of ['top', 'right', 'bottom', 'left'] as const) if (v[side] !== undefined) (style as any)[prop + side[0].toUpperCase() + side.slice(1)] = len(v[side])
}

const ALIGN: Record<string, string> = { 'flex-start': 'flex-start', 'flex-end': 'flex-end', center: 'center', stretch: 'stretch', baseline: 'baseline', 'space-between': 'space-between', 'space-around': 'space-around', auto: 'auto' }

function applyTransform(el: HTMLElement, t: any = {}) {
  const s = el.style
  s.display = t.display === 'none' ? 'none' : 'flex'
  s.flexDirection = t.flexDirection ?? 'row'
  s.flexShrink = String(t.flexShrink ?? 0)
  s.flexGrow = String(t.flexGrow ?? 0)
  if (t.flexBasis !== undefined) s.flexBasis = len(t.flexBasis)!
  s.alignContent = 'flex-start'
  if (t.alignItems) s.alignItems = ALIGN[t.alignItems]
  if (t.alignSelf) s.alignSelf = ALIGN[t.alignSelf]
  if (t.justifyContent) s.justifyContent = t.justifyContent
  if (t.flexWrap) s.flexWrap = t.flexWrap
  s.position = t.positionType === 'absolute' ? 'absolute' : 'relative'
  if (t.position) for (const side of ['top', 'right', 'bottom', 'left'] as const) if (t.position[side] !== undefined) s[side] = len(t.position[side])!
  for (const k of ['width', 'height', 'minWidth', 'minHeight', 'maxWidth', 'maxHeight'] as const) if (t[k] !== undefined) s[k] = len(t[k])!
  edges(s, 'margin', t.margin)
  edges(s, 'padding', t.padding)
  if (t.borderWidth) {
    s.borderStyle = 'solid'
    s.borderWidth = len(t.borderWidth)!
    s.borderColor = rgba(t.borderColor)
  }
  if (t.overflow === 'hidden') s.overflow = 'hidden'
  if (t.opacity !== undefined) s.opacity = String(t.opacity)
  if (t.zIndex) s.zIndex = String(t.zIndex)
}

function applyBackground(el: HTMLElement, bg: any) {
  if (!bg) return
  const tex = bg.texture?.src as string | undefined
  if (!tex) {
    el.style.backgroundColor = rgba(bg.color)
    return
  }
  const src = assetUrl(tex)
  const color: Color = bg.color ?? { r: 1, g: 1, b: 1, a: 1 }
  const url = tinted(src, color)
  // The tint's alpha multiplies the texture: draw it on a layer so it doesn't fade the children.
  const layer = document.createElement('div')
  const ls = layer.style
  ls.position = 'absolute'
  ls.inset = '0'
  ls.pointerEvents = 'none'
  ls.opacity = String(color.a)
  if (bg.textureMode === 'nine-slices') {
    const [tw, th] = texSize(src)
    const sl = bg.textureSlices ?? { top: 1 / 3, bottom: 1 / 3, left: 1 / 3, right: 1 / 3 }
    const pct = (v: number) => `${v * 100}%`
    ls.borderStyle = 'solid'
    ls.borderWidth = '0'
    ls.borderImageSource = `url("${url}")`
    ls.borderImageSlice = `${pct(sl.top)} ${pct(sl.right)} ${pct(sl.bottom)} ${pct(sl.left)} fill`
    ls.borderImageWidth = `${sl.top * th}px ${sl.right * tw}px ${sl.bottom * th}px ${sl.left * tw}px`
    ls.borderImageRepeat = 'stretch'
  } else if (bg.uvs) {
    // [u0,v0, u0,v1, u1,v1, u1,v0]: bottom-left, top-left, top-right, bottom-right; v counts up from the bottom.
    const u = bg.uvs as number[]
    const u0 = u[0]
    const u1 = u[4]
    const vB = u[1]
    const vT = u[3]
    const w = el.style.width ? parseFloat(el.style.width) : 0
    const h = el.style.height ? parseFloat(el.style.height) : 0
    const bw = w / (u1 - u0)
    const bh = h / (vT - vB)
    ls.backgroundImage = `url("${url}")`
    ls.backgroundSize = `${bw}px ${bh}px`
    ls.backgroundPosition = `${-u0 * bw}px ${-(1 - vT) * bh}px`
    ls.backgroundRepeat = 'no-repeat'
  } else {
    ls.backgroundImage = `url("${url}")`
    ls.backgroundSize = '100% 100%'
    ls.backgroundRepeat = 'no-repeat'
  }
  el.appendChild(layer)
}

const TEXT_ALIGN: Record<string, [string, string]> = {
  'top-left': ['flex-start', 'flex-start'],
  'top-center': ['flex-start', 'center'],
  'top-right': ['flex-start', 'flex-end'],
  'middle-left': ['center', 'flex-start'],
  'middle-center': ['center', 'center'],
  'middle-right': ['center', 'flex-end'],
  'bottom-left': ['flex-end', 'flex-start'],
  'bottom-center': ['flex-end', 'center'],
  'bottom-right': ['flex-end', 'flex-end']
}
const FONT_FAMILY: Record<string, string> = {
  'Archivo-BlackItalic.ttf': 'HudArchivo',
  'Anton-Regular.ttf': 'HudAnton'
}

function applyText(el: HTMLElement, p: any) {
  const [v, h] = TEXT_ALIGN[p.textAlign ?? 'middle-center']
  const span = document.createElement('span')
  span.textContent = String(p.value ?? '')
  const s = span.style
  const file = typeof p.fontSrc === 'string' ? p.fontSrc.split('/').pop() : ''
  s.fontFamily = FONT_FAMILY[file] ?? (p.font === 'monospace' ? 'HudMono, monospace' : 'HudSans, sans-serif')
  s.fontSize = `${p.fontSize ?? 10}px`
  s.color = rgba(p.color ?? { r: 1, g: 1, b: 1, a: 1 })
  s.lineHeight = '1.15'
  s.whiteSpace = p.textWrap === 'wrap' ? 'normal' : 'pre'
  s.textAlign = h === 'flex-start' ? 'left' : h === 'flex-end' ? 'right' : 'center'
  s.position = 'relative'
  s.flexShrink = '0'
  if (p.textWrap === 'wrap') s.width = '100%'
  // Text overflows its box both ways when centred, like TextMeshPro.
  const box = document.createElement('div')
  const bs = box.style
  bs.position = 'absolute'
  bs.inset = '0'
  bs.display = 'flex'
  bs.alignItems = v
  bs.justifyContent = h
  bs.pointerEvents = 'none'
  box.appendChild(span)
  el.appendChild(box)
}

/** Render a node tree to DOM. Function components tag their first element with data-comp (for comments). */
function build(node: any, comp: string[]): Node[] | HTMLElement[] {
  if (node === null || node === undefined || node === false || node === true) return []
  if (Array.isArray(node)) return node.flatMap((n) => build(n, comp)) as HTMLElement[]
  if (typeof node.type === 'function') {
    const name = node.type.name || 'anon'
    const props = node.children.length ? { ...node.props, children: node.children.length === 1 ? node.children[0] : node.children } : node.props
    return build(node.type(props), [...comp, name]) as HTMLElement[]
  }
  const el = document.createElement('div')
  const p = node.props
  if (comp.length) el.dataset.comp = comp.join(' > ')
  applyTransform(el, p.uiTransform)
  el.style.boxSizing = 'border-box'
  el.style.minWidth = el.style.minWidth || '0'
  applyBackground(el, p.uiBackground)
  if (p.__label || p.uiText) applyText(el, p.uiText ?? p)
  if (p.onMouseDown) {
    el.dataset.click = '1'
    el.addEventListener('mousedown', (e) => {
      if ((window as any).__hudCommentMode) return
      e.stopPropagation()
      p.onMouseDown()
    })
  }
  // UiEntity is called as a component, so its JSX children arrive as props.children.
  const kids = node.children.length ? node.children : p.children
  for (const k of build(kids, []) as HTMLElement[]) el.appendChild(k)
  return [el]
}

export function renderInto(host: HTMLElement) {
  const fn = ReactEcsRenderer.root
  if (!fn) return
  const els = build(createElement(fn, null), []) as HTMLElement[]
  host.replaceChildren(...els)
}
