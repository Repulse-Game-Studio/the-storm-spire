// Draws every HUD image of The Storm Spire into assets/ui/ from flat SVG (no painted or generated art), and measures
// the two HUD fonts. Shapes follow the approved mock: slanted violet slabs with a bright rim and a hard shadow, the
// cut-corner card, the tape, the lightning bolt and seam, the wisp badge, one-colour glyphs. Their numbers live in
// platforms/dcl/src/hud/shapes.ts (the HUD reads the same file) and the glyph cells in shared/src/spire/uiatlas.ts.
//
//   node tools/make-hud.mjs        (needs Google Chrome or Chromium: set CHROME=/path/to/chrome if it isn't found)
//
// Writes assets/ui/*.png and platforms/dcl/src/hud/metrics.generated.json (per-character advances of the fonts, so
// the HUD can size a slab to its text). Each SVG is rasterised by headless Chrome, then the colour of the edge pixels
// is bled into the transparent ones so the client's bilinear filtering doesn't draw dark fringes.
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { crc32, deflateSync, inflateSync } from 'node:zlib'
import { BADGE, BOLT, BRUSH, COL, INKCARD, INKCLOCK, INKTILE, LANCE_ART, LOBBYCLOCK, LOGO, STROKE, SEAM, SLABS, SLANT, slabGeom } from '../platforms/dcl/src/hud/shapes.ts'
import { ATLAS, ICON_CELL } from '../shared/src/spire/uiatlas.ts'
import { T } from '../shared/src/spire/tuning.ts'
import { LOBBY } from '../shared/src/spire/onboarding.ts'

const run = promisify(execFile)
const REPO = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(REPO, 'assets/ui')
const FONTS = join(REPO, 'assets/fonts')
const METRICS = join(REPO, 'platforms/dcl/src/hud/metrics.generated.json')
const TMP = mkdtempSync(join(tmpdir(), 'make-hud-'))
const CHROME = process.env.CHROME || ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'].find((c) => which(c))

function which(cmd) {
  return (process.env.PATH || '').split(':').some((d) => existsSync(join(d, cmd)))
}

// ---------------- PNG ----------------

function decodePng(buf) {
  let p = 8
  let w = 0, h = 0, type = 0
  const idat = []
  while (p < buf.length) {
    const len = buf.readUInt32BE(p)
    const name = buf.toString('latin1', p + 4, p + 8)
    const data = buf.subarray(p + 8, p + 8 + len)
    if (name === 'IHDR') {
      w = data.readUInt32BE(0)
      h = data.readUInt32BE(4)
      type = data[9]
      if (data[8] !== 8 || data[12] !== 0 || (type !== 6 && type !== 2)) throw new Error('unsupported PNG')
    } else if (name === 'IDAT') idat.push(data)
    p += 12 + len
  }
  const bpp = type === 6 ? 4 : 3
  const raw = inflateSync(Buffer.concat(idat))
  const stride = w * bpp
  const px = Buffer.alloc(w * h * 4)
  const prev = Buffer.alloc(stride)
  const cur = Buffer.alloc(stride)
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)]
    raw.copy(cur, 0, y * (stride + 1) + 1, (y + 1) * (stride + 1))
    for (let i = 0; i < stride; i++) {
      const a = i >= bpp ? cur[i - bpp] : 0
      const b = prev[i]
      const c = i >= bpp ? prev[i - bpp] : 0
      let v = cur[i]
      if (f === 1) v += a
      else if (f === 2) v += b
      else if (f === 3) v += (a + b) >> 1
      else if (f === 4) {
        const pp = a + b - c
        const pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c)
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c
      }
      cur[i] = v & 255
    }
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4
      px[o] = cur[x * bpp]
      px[o + 1] = cur[x * bpp + 1]
      px[o + 2] = cur[x * bpp + 2]
      px[o + 3] = bpp === 4 ? cur[x * bpp + 3] : 255
    }
    cur.copy(prev)
  }
  return { w, h, px }
}

function encodePng({ w, h, px }) {
  const raw = Buffer.alloc((w * 4 + 1) * h)
  for (let y = 0; y < h; y++) px.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4)
  const chunk = (name, data) => {
    const len = Buffer.alloc(4)
    len.writeUInt32BE(data.length)
    const body = Buffer.concat([Buffer.from(name, 'latin1'), data])
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(crc32(body) >>> 0)
    return Buffer.concat([len, body, crc])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr.set([8, 6, 0, 0, 0], 8)
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))])
}

/** Give fully transparent pixels the colour of their nearest visible neighbours (a few rings out). */
function bleed(img, rings = 4) {
  const { w, h, px } = img
  let known = new Uint8Array(w * h)
  for (let i = 0; i < w * h; i++) known[i] = px[i * 4 + 3] > 0 ? 1 : 0
  for (let r = 0; r < rings; r++) {
    const next = known.slice()
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x
        if (known[i]) continue
        let n = 0, sr = 0, sg = 0, sb = 0
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx, yy = y + dy
            if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue
            const j = yy * w + xx
            if (!known[j]) continue
            n++
            sr += px[j * 4]
            sg += px[j * 4 + 1]
            sb += px[j * 4 + 2]
          }
        if (!n) continue
        px[i * 4] = Math.round(sr / n)
        px[i * 4 + 1] = Math.round(sg / n)
        px[i * 4 + 2] = Math.round(sb / n)
        next[i] = 1
      }
    known = next
  }
  return img
}

// ---------------- Chrome ----------------

let seq = 0
async function rasterise(html, w, h) {
  const id = seq++
  const file = join(TMP, `a${id}.html`)
  const png = join(TMP, `a${id}.png`)
  writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:transparent;overflow:hidden}</style></head><body>${html}</body></html>`)
  await run(CHROME, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', '--default-background-color=00000000', '--allow-file-access-from-files',
    `--user-data-dir=${join(TMP, `profile${id}`)}`, `--window-size=${w},${h}`, `--screenshot=${png}`, pathToFileURL(file).href
  ])
  const img = decodePng(readFileSync(png))
  if (img.w !== w || img.h !== h) throw new Error(`chrome gave ${img.w}x${img.h}, wanted ${w}x${h}`)
  return img
}

const svg = (w, h, view, body, extra = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${view}" preserveAspectRatio="none" ${extra} style="display:block">${body}</svg>`

const written = []
async function emit(name, html, w, h, post = (img) => img) {
  const img = bleed(post(await rasterise(html, w, h)))
  writeFileSync(join(OUT, `${name}.png`), encodePng(img))
  written.push(`${name}.png`)
}

// ---------------- Shapes ----------------

const pts = (list) => list.map(([x, y]) => `${+x.toFixed(3)},${+y.toFixed(3)}`).join(' ')

function slabHtml(s) {
  const g = slabGeom(s)
  const h = s.h
  const W0 = g.texW - g.slant - g.shadow // body width before the lean
  const P = (x, y) => [x + SLANT * (h - y), y]
  const quad = (x0, y0, x1, y1, d = 0) => pts([P(x0, y0), P(x1, y0), P(x1, y1), P(x0, y1)].map(([x, y]) => [x + d, y + d]))
  let body = ''
  if (g.shadow) body += `<polygon points="${quad(0, 0, W0, h, g.shadow)}" fill="${COL.ink}"/>`
  if (s.rim) {
    body += `<polygon points="${quad(0, 0, W0, h)}" fill="${s.rim}"/>`
    body += `<polygon points="${quad(g.rimW, g.rimW, W0 - g.rimW, h - g.rimW)}" fill="${s.fill}"/>`
  } else body += `<polygon points="${quad(0, 0, W0, h)}" fill="${s.fill}"/>`
  return [svg(g.texW, g.texH, `0 0 ${g.texW} ${g.boxH}`, body), g.texW, g.texH]
}

const INK_FILTER = (id, freq, scale, seed) =>
  `<filter id="${id}" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="3" seed="${seed}"/><feDisplacementMap in="SourceGraphic" scale="${scale}"/></filter>`

/** The inked level-up card body: violet (or yellow and white-rimmed when highlighted), rough edges, offset shadow. */
function inkCardHtml(on) {
  const { w, h, inset: o, tex } = INKCARD
  const bw = w - o * 2 - 16, bh = h - o * 2 - 16
  const body = on ? COL.yel : COL.violet
  return svg(tex, tex, `0 0 ${w} ${h}`,
    `<defs>${INK_FILTER('i', 0.035, 9, 4)}</defs><g filter="url(#i)">` +
    `<rect x="${o + 14}" y="${o + 14}" width="${bw}" height="${bh}" fill="${COL.ink}"/>` +
    `<rect x="${o + 4}" y="${o + 4}" width="${bw}" height="${bh}" fill="${body}" stroke="${COL.ink}" stroke-width="7"/>` +
    (on ? `<rect x="${o - 4}" y="${o - 4}" width="${bw + 16}" height="${bh + 16}" fill="none" stroke="#fff" stroke-width="4"/>` : '') +
    `</g>`)
}

/** The ink medallion behind a card's icon (ink disc, violet face, a few flecks) and its ring (white, tinted). */
function medalHtml(ring) {
  const { medal: m, medalTex: tex } = INKCARD
  const c = m / 2
  const body = ring
    ? `<circle cx="${c}" cy="${c}" r="84" fill="none" stroke="#fff" stroke-width="5"/>`
    : `<circle cx="${c}" cy="${c}" r="96" fill="${COL.ink}"/><circle cx="${c}" cy="${c}" r="84" fill="#2a1760"/>` +
      `<circle cx="${c + 86}" cy="${c - 72}" r="8" fill="${COL.ink}"/><circle cx="${c - 92}" cy="${c + 70}" r="6" fill="${COL.ink}"/><circle cx="${c + 96}" cy="${c + 62}" r="4" fill="${COL.ink}"/>`
  return svg(tex, tex, `0 0 ${m} ${m}`, `<defs>${INK_FILTER('i', 0.035, 9, 4)}</defs><g filter="url(#i)">${body}</g>`)
}

/** One layer of a brush-stroke bar (see BRUSH): the under layer (shadow + face) or the edge layer (ink rim). */
function brushHtml(bar, edge) {
  const { slab, body, scale } = BRUSH[bar]
  const s = SLABS[slab]
  const m = BRUSH.margin, sh = BRUSH.shadow
  const lean = s.h * SLANT
  const w = body + lean + m * 2 + sh, h = s.h + m * 2 + sh
  const P = (d, grow = 0) => pts([[m + lean - grow + d, m - grow + d], [m + lean + body + grow + d, m - grow + d], [m + body + grow + d, m + s.h + grow + d], [m - grow + d, m + s.h + grow + d]])
  const flt = `<filter id="b" x="-5%" y="-60%" width="110%" height="220%"><feTurbulence type="fractalNoise" baseFrequency="0.012 0.3" numOctaves="3" seed="2"/><feDisplacementMap in="SourceGraphic" scale="${scale}"/></filter>`
  const art = edge
    ? `<polygon points="${P(0)}" fill="none" stroke="${COL.ink}" stroke-width="${s.rimW + 1}" stroke-linejoin="round"/>`
    : `<polygon points="${P(sh, 1)}" fill="${COL.ink}"/><polygon points="${P(0, 1)}" fill="#2a1760"/>`
  return [svg(pot2(w), pot2(h), `0 0 ${w} ${h}`, `<defs>${flt}</defs><g filter="url(#b)">${art}</g>`), w, h]
}
/** Levels the HUD can show (state.ts maxLevel). */
const LEVELS = T.XP_TO_NEXT.length + 1
const pot2 = (n) => { let p = 16; while (p < n) p *= 2; return p }


/**
 * The yellow ink splat with the level number inked into it (splat_<n>, one per level): the digits are knocked out
 * of the yellow in ink, with the same rough edge, so the number reads as part of the blot.
 */
function splatHtml(n, fill = COL.yel) {
  const S = BRUSH.splat
  const blob = 'M28 46 Q 70 4 122 34 Q 166 66 134 120 Q 104 166 50 146 Q 2 124 28 46 Z'
  const size = `${n}`.length > 1 ? 74 : 96
  return `<style>@font-face{font-family:ArchInk;src:url(${pathToFileURL(join(FONTS, 'Archivo-BlackItalic.ttf')).href})}</style>` + svg(256, 256, `-10 -10 ${S + 20} ${S + 20}`,
    `<defs><filter id="s" x="-30%" y="-30%" width="160%" height="160%"><feTurbulence type="fractalNoise" baseFrequency="0.06" numOctaves="4" seed="11"/><feDisplacementMap in="SourceGraphic" scale="20"/></filter>` +
    `<filter id="d" x="-20%" y="-20%" width="140%" height="140%"><feTurbulence type="fractalNoise" baseFrequency="0.09" numOctaves="3" seed="5"/><feDisplacementMap in="SourceGraphic" scale="5"/></filter></defs>` +
    `<g filter="url(#s)" transform="translate(-6 -10) scale(${S / 150})"><path d="${blob}" fill="${COL.ink}" transform="translate(7 7)"/><path d="${blob}" fill="${fill}"/></g>` +
    (n === '' ? '' : `<g filter="url(#d)"><text x="${S / 2 - 4}" y="${S / 2 + size * 0.36}" text-anchor="middle" font-family="ArchInk" font-size="${size}" fill="${COL.ink}">${n}</text></g>`))
}

/**
 * An inked box `w` x `h` (art inset `o`, hard shadow `sh`): the face (white, tinted in the client) with ink edge and
 * shadow, or only its rim (white, tinted). Ability slots (INKTILE) and the clock (INKCLOCK).
 */
function inkBoxHtml({ w, h, inset: o, shadow: sh, tex }, rim) {
  const [tw, th] = Array.isArray(tex) ? tex : [tex, tex]
  const body = rim
    ? `<rect x="${o + 3}" y="${o + 3}" width="${w - 6}" height="${h - 6}" fill="none" stroke="#fff" stroke-width="5"/>`
    : `<rect x="${o + sh}" y="${o + sh}" width="${w}" height="${h}" fill="${COL.ink}"/><rect x="${o}" y="${o}" width="${w}" height="${h}" fill="#fff" stroke="${COL.ink}" stroke-width="5"/>`
  return svg(tw, th, `0 0 ${w + o * 2 + sh} ${h + o * 2 + sh}`, `<defs>${INK_FILTER('i', 0.05, 6, 4)}</defs><g filter="url(#i)">${body}</g>`)
}
/** The phase stroke under the clock (STROKE): ink shadow, then the white stroke that the client tints. */
function strokeHtml() {
  const { w, h, pad: p, shadow: sh, tex } = STROKE
  const d = `M4 ${h * 0.2} C ${w * 0.3} 0, ${w * 0.7} ${h * 0.1}, ${w} ${h * 0.12} L ${w - 10} ${h * 0.92} C ${w * 0.6} ${h}, ${w * 0.3} ${h * 0.85}, 0 ${h * 0.95} Z`
  return svg(tex[0], tex[1], `${-p} ${-p} ${w + p * 2 + sh} ${h + p * 2 + sh}`,
    `<defs><filter id="b" x="-5%" y="-60%" width="110%" height="220%"><feTurbulence type="fractalNoise" baseFrequency="0.012 0.3" numOctaves="3" seed="2"/><feDisplacementMap in="SourceGraphic" scale="10"/></filter></defs>` +
    `<g filter="url(#b)"><path d="${d}" fill="${COL.ink}" transform="translate(${sh} ${sh})"/><path d="${d}" fill="#fff"/></g>`)
}
/**
 * The lobby's fight timer (LOBBYCLOCK): the painted clock badge with YOU HAVE and the fight length baked in (the client
 * can't turn text), turned `tilt` degrees, laid out in HUD px and scaled onto the texture.
 */
function lobbyClockHtml() {
  const { w, h, tilt, badge, label, time, tex, src } = LOBBYCLOCK
  const secs = T.FIGHT_SECONDS
  const clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`
  const ink = COL.ink
  const box = (b, extra) => `position:absolute;left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px;display:flex;align-items:center;justify-content:center;font:${b.size}px ArchInk;line-height:1;color:#fff;white-space:nowrap;${extra}`
  const outline = `text-shadow:-3px -3px 0 ${ink},3px -3px 0 ${ink},-3px 3px 0 ${ink},3px 3px 0 ${ink},0 -3px 0 ${ink},0 3px 0 ${ink},-3px 0 0 ${ink},3px 0 0 ${ink},6px 6px 0 ${ink}`
  return `<style>@font-face{font-family:ArchInk;src:url(${pathToFileURL(join(FONTS, 'Archivo-BlackItalic.ttf')).href})}</style>` +
    `<div style="position:relative;width:${tex[0]}px;height:${tex[1]}px;overflow:hidden"><div style="position:absolute;left:0;top:0;width:${w}px;height:${h}px;transform-origin:0 0;transform:scale(${tex[0] / w},${tex[1] / h})">` +
    `<div style="position:absolute;left:${(w - badge.w) / 2}px;top:${(h - badge.h) / 2}px;width:${badge.w}px;height:${badge.h}px;transform:rotate(${tilt}deg)">` +
    `<img src="${pathToFileURL(join(REPO, 'assets', src)).href}" style="position:absolute;left:0;top:0;width:${badge.w}px;height:${badge.h}px">` +
    `<div style="${box(label, '')}">${LOBBY.rule}</div>` +
    `<div style="${box(time, outline)}">${clock}</div>` +
    `</div></div></div>`
}
const tileBox = () => ({ ...INKTILE, w: INKTILE.sq, h: INKTILE.sq })



/** The bolt: the hand-inked source art scaled into the texture (greyed out for a passed phase). */
function boltHtml(spent) {
  const { box, h, tilt, tex, src } = BOLT
  const px = (h * tex) / box
  const filter = spent ? 'filter:grayscale(1) brightness(0.55) contrast(1.15);' : ''
  return `<div style="position:relative;width:${tex}px;height:${tex}px"><img src="${pathToFileURL(join(REPO, 'assets', src)).href}" style="position:absolute;left:50%;top:50%;height:${px}px;transform:translate(-50%,-50%) rotate(${tilt}deg);${filter}"></div>`
}

/** The lance art for the charge meter, stretched onto its texture (the client stretches it back to LANCE_ART). */
function lanceArtHtml() {
  const [tw, th] = LANCE_ART.tex
  return `<img src="${pathToFileURL(join(REPO, 'assets', LANCE_ART.src)).href}" style="display:block;width:${tw}px;height:${th}px">`
}

/** An inked wedge (white, tinted): down, or up (`up`). The pair pinch the lance at its minimum charge; the up one also marks YOU FELL HERE on the end screen. */
function notchHtml(up) {
  const d = up ? 'M16 6 L28 30 L4 30 Z' : 'M4 4 L28 4 L16 28 Z'
  return svg(32, 32, '-2 -2 36 36',
    `<defs>${INK_FILTER('n', 0.08, 2, 3)}</defs><g filter="url(#n)"><path d="${d}" fill="${COL.ink}" transform="translate(2.5 2.5)"/><path d="${d}" fill="#fff" stroke="${COL.ink}" stroke-width="3" stroke-linejoin="round"/></g>`)
}

/** The lobby logo (hand-lettered, the bolt as the I of SPIRE), stretched onto its texture. */
function logoHtml() {
  const [tw, th] = LOGO.tex
  return `<img src="${pathToFileURL(join(REPO, 'assets', LOGO.src)).href}" style="display:block;width:${tw}px;height:${th}px">`
}

/** One rank's custom lettering (assets/ui-src/ranks/rank_<letter>.png), fitted onto a square texture. */
const rankArtHtml = (file) => `<img src="${pathToFileURL(file).href}" style="display:block;width:512px;height:512px;object-fit:contain">`


function ringHtml() {
  const box = BADGE.d + 6
  return svg(BADGE.tex, BADGE.tex, `0 0 ${box} ${box}`, `<circle cx="${box / 2}" cy="${box / 2}" r="${box / 2 - 1.5}" fill="none" stroke="#fff" stroke-width="3"/>`)
}


/** One half of a painted strike (ink or tear): the source art squeezed to SEAM.artH px tall, centred on artMid. */
function seamArtHtml(style, half) {
  const [tw, th] = SEAM.tex
  const sx = tw / SEAM.halfW
  const sy = th / SEAM.halfH
  const h = SEAM.artH * sy
  const top = SEAM.artMid * sy - h / 2
  const src = pathToFileURL(join(REPO, 'assets', SEAM.art[style])).href
  return `<div style="position:relative;width:${tw}px;height:${th}px;overflow:hidden"><img src="${src}" style="position:absolute;top:${top}px;left:${-half * tw}px;width:${2 * SEAM.halfW * sx}px;height:${h}px"></div>`
}

function glowHtml() {
  return svg(256, 128, '0 0 256 128',
    `<defs><radialGradient id="g"><stop offset="0" stop-color="#fff" stop-opacity="1"/><stop offset="0.55" stop-color="#fff" stop-opacity="0.5"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs><ellipse cx="128" cy="64" rx="128" ry="64" fill="url(#g)"/>`)
}

const pipHtml = () => svg(32, 32, '0 0 32 32', `<polygon points="16,1 31,16 16,31 1,16" fill="#fff"/>`)

// ---------------- Glyphs (24 x 24, the mock's <symbol> style: flat white, round strokes) ----------------

const S = (d, w = 2.4) => `<path d="${d}" fill="none" stroke="#fff" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`
const F = (d, extra = '') => `<path d="${d}" fill="#fff" ${extra}/>`
const FLAME = 'M12 2c1.2 3.4 5.5 5.8 5.5 11a5.5 5.5 0 0 1-11 0c0-2.6 1.4-4.2 2.6-5.4.2 1.7.9 2.8 2 3.4-.4-3.2.1-6 .9-9Z'
const rays = () =>
  Array.from({ length: 8 }, (_x, i) => {
    const a = (i * Math.PI) / 4
    const p = (r) => `${(12 + r * Math.cos(a)).toFixed(2)} ${(12 + r * Math.sin(a)).toFixed(2)}`
    return `M${p(6.8)} L${p(9.8)}`
  }).join(' ')

const GLYPHS = {
  wisp: F(FLAME),
  ward: S('M4 18a8 8 0 0 1 16 0M2.5 18.5h19M12 10v4', 2.6),
  lance: S('M4 20 18 6', 2.6) + F('M20.5 3.5 21 9l-2.2-1.3L17 9.5l-1-1 1.8-1.8L16.5 4.5Z'),
  dash: S('M3 7h11M6 12h14M3 17h11', 2.6) + F('m17 9 5 3-5 3Z'),
  sunflare: `<circle cx="12" cy="12" r="4.3" fill="#fff"/>` + S(rays(), 2.2),
  tonic: S('M9.5 3h5M10.5 3v5L5.5 17a3 3 0 0 0 2.6 4.5h7.8a3 3 0 0 0 2.6-4.5l-5-9V3', 2.2) + F('M7.4 15h9.2l1.6 2.8a1.6 1.6 0 0 1-1.4 2.4H7.2a1.6 1.6 0 0 1-1.4-2.4Z'),
  wisphaste: F('M15 3c1 3 4.6 5 4.6 9.4a4.6 4.6 0 0 1-9.2 0c0-2.2 1.2-3.6 2.2-4.6.2 1.4.8 2.4 1.7 2.9-.3-2.7.1-5.1.7-7.7Z') + S('M2 10h6M3 14h5M2 18h7', 2.2),
  wispedge: F(FLAME, 'transform="translate(-1.5 4.2) scale(0.78)"') + S('M21.5 2.5 15.5 8.5', 2.4) + S('M13.6 6.6l3.8 3.8', 2.2),
  splitspark: S('M12 21.5V13M12 13 5 5.5M12 13l7-7.5M12 13V3', 2.4) + `<circle cx="12" cy="2.6" r="1.9" fill="#fff"/><circle cx="4.6" cy="5" r="1.9" fill="#fff"/><circle cx="19.4" cy="5" r="1.9" fill="#fff"/>`,
  keen: F('M12 2l2.2 7.8L22 12l-7.8 2.2L12 22l-2.2-7.8L2 12l7.8-2.2Z'),
  piercing: S('M12 6.5 16.5 12 12 17.5 7.5 12Z', 2) + S('M2 12h16', 2.4) + F('M22.5 12 17.5 8.8v6.4Z'),
  twinwisp: F(FLAME, 'transform="translate(-3.6 3.4) scale(0.72)"') + F(FLAME, 'transform="translate(9.2 3.4) scale(0.72)"'),
  siphon: F('M12 20.5s-7.5-4.4-7.5-10A4.3 4.3 0 0 1 12 8a4.3 4.3 0 0 1 7.5 2.5c0 5.6-7.5 10-7.5 10Z'),
  quickwick: `<circle cx="12" cy="14" r="7" fill="none" stroke="#fff" stroke-width="2.2"/>` + S('M10 2.8h4M12 2.8v4M12 14l3.4-3.4M18.5 5.5l1.5 1.5', 2.2),
  tallowskin: S('M12 2.5 20 5.5V11c0 5-3.5 8.5-8 10.5C7.5 19.5 4 16 4 11V5.5Z', 2.2) + S('M12 8v7.5M8.25 11.75h7.5', 2.4),
  perfectward: S('M4 19.5a8 8 0 0 1 16 0M2.5 20h19', 2.6) + F('M12 2l1.3 3.4 3.4 1.3-3.4 1.3L12 11.4l-1.3-3.4-3.4-1.3 3.4-1.3Z'),
  prismheart: S('M12 21 3.5 10.5 7 5h10l3.5 5.5Z', 2.2) + S('M3.5 10.5h17M9 5l3 16 3-16', 1.6),
  featherflame:
    `<defs><mask id="vein"><rect width="24" height="24" fill="#fff"/><path d="M18 6 8.5 15.5" stroke="#000" stroke-width="1.5" stroke-linecap="round"/></mask></defs>` +
    F('M20.5 3.5C13 3.5 6.5 8.5 6.5 16.5v1h1c8 0 13-6 13-14Z', 'mask="url(#vein)"') + S('M8.5 15.5 3.5 20.5', 2.2),
  secondwind: S('M3 9h10.5a3 3 0 1 0-3-3M3 14h15a3 3 0 1 1-3 3M3 19h6', 2.2),
  thunderstep: `<ellipse cx="12" cy="19.5" rx="9" ry="2.8" fill="none" stroke="#fff" stroke-width="2.2"/>` + F('M13.8 1.5 7.8 11h4.2l-2 6.8 7.2-10h-4.6l2.6-6.3Z'),
  satchel: S('M5 9.5h14l-1.4 11H6.4Z', 2.2) + S('M9 9.5V7a3 3 0 0 1 6 0v2.5', 2.2) + S('M12 12.6v5M9.5 15.1h5', 2),
  // The wisp's path
  sunfire: F(FLAME, 'transform="translate(3.6 4.6) scale(0.7)"') + S('M2.5 13.5h2.6M18.9 13.5h2.6M4.6 6.2l1.8 1.8M19.4 6.2l-1.8 1.8M12 1.2v1.6', 2),
  kindle: F(FLAME, 'transform="translate(6.6 -0.4) scale(0.45)"') + F(FLAME, 'transform="translate(1 10) scale(0.5)"') + F(FLAME, 'transform="translate(11 10) scale(0.5)"'),
  prism: S('M12 4.5 19.5 18h-15Z', 2.2) + S('M1.5 13.5h7', 2) + S('M16 11.5 22.5 8M16.8 14 23 15.5', 1.8),
  refract: S('M10 3.5 15.5 12 10 20.5 4.5 12Z', 2) + S('M1 12h3.5M15.5 12h7M14 7.5l6-3.5M14 16.5l6 3.5', 1.8),
  swarm: [[12, 5, 2.6], [5.5, 10, 2.2], [18.5, 10, 2.2], [8, 17.5, 2.4], [16, 17.5, 2.4], [12, 12, 1.6]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff"/>`).join(''),
  hive: S('M12 2.5l8.2 4.75v9.5L12 21.5l-8.2-4.75v-9.5Z', 2.2) + `<circle cx="12" cy="12" r="3.2" fill="#fff"/>`,
  // Evolutions
  chainspark: S('M3.5 18.5 8 11.5l3.5 3.5 4.5-8 4.5 3', 2.2) + `<circle cx="3.5" cy="19" r="2.2" fill="#fff"/><circle cx="20.5" cy="10" r="2.2" fill="#fff"/>` + F('M12 1.5l1 2.6 2.6 1-2.6 1-1 2.6-1-2.6-2.6-1 2.6-1Z'),
  constellation: S('M5 17.5 12 5.5l7 9.5Z', 1.4) + [[5, 17.5], [12, 5.5], [19, 15]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3" fill="#fff"/>`).join(''),
  // Ability and climbing upgrades
  slipstream: S('M2 7.5c4 0 5 3.5 9 3.5s5-3.5 9-3.5M2 14c4 0 5 3.5 9 3.5s5-3.5 9-3.5', 2.2) + F('m19 2.5 3.5 2.5L19 7.5Z'),
  shatterstep: S('M12 2.5 17 9.5 12 21.5 7 9.5Z', 2) + S('M9.5 11.5l2.5 2 2-3', 1.6) + S('M2 15.5l2.5-1M22 15.5l-2.5-1M3.5 20.5l2-2M20.5 20.5l-2-2', 1.8),
  lightningrod: S('M12 10v11.5M7.5 21.5h9', 2.4) + F('M14.5 1 9 7.2h3.4L10.6 11l5.6-6.2h-3.4Z'),
  updraftrider: S('M5 14.5l7-6 7 6M5 21l7-6 7 6', 2.4) + `<circle cx="12" cy="3.5" r="2.3" fill="#fff"/>`,
  grounded: S('M12 2.5v10M8 9l4 4 4-4', 2.4) + S('M3 17h18M6.5 20.8h11', 2.2),
  // Risky
  glasswisp:
    `<defs><mask id="crack"><rect width="24" height="24" fill="#fff"/><path d="M13.5 4 10.5 10l3.5 2.5-3 7" fill="none" stroke="#000" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></mask></defs>` +
    F(FLAME, 'mask="url(#crack)"'),
  stormbound: F('M7 15.5a4.3 4.3 0 0 1-.5-8.6A6 6 0 0 1 17.8 8.2a3.7 3.7 0 0 1-.3 7.3Z') + S('M8 19.5h8M10 22.5h4', 2.2),
  // The Beacon Lance's forms, their cards and the plain Lance upgrades (all built on the lance glyph's head)
  stormpiercer: S('M3 21 15.5 8.5', 3.6) + F('M22 2 20.6 10.6 17.9 7.9 16 9.8 14.2 8 16.1 6.1 13.4 3.4Z') + S('M4.5 13.5l3.5 1M10.5 19.5l-1-3.5', 2),
  overcharge: S('M4 20 16 8', 2.6) + F('M20.5 3.5 21 9l-2.2-1.3L17 9.5l-1-1 1.8-1.8L16.5 4.5Z') + F('M8.6 1.5 4.6 7.6h3l-1.8 5 4.6-6.3H7.5L9.6 1.5Z'),
  forklance: S('M2.5 21.5 10 14M10 14 21 14M10 14 17.5 3.5M10 14 18.5 21', 2.3) + [[21, 14], [17.5, 3.5], [18.5, 21]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.1" fill="#fff"/>`).join(''),
  branching: S('M3 21 11 13M11 13l9-9M11 13h9M11 13v8.5M15.5 8.5h4.5M15.5 8.5V4', 2) + [[20, 4], [20, 13], [11, 21.5]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2" fill="#fff"/>`).join(''),
  quickdraw: S('M8 16 17.5 6.5', 2.6) + F('M21.5 2.5 22 8l-2.2-1.3L18 8.5l-1-1 1.8-1.8L17.5 3.5Z') + S('M1.5 14h5M2.5 18h5M1.5 22h7', 2.2),
  rekindle: S('M19.5 13.5a7.5 7.5 0 1 1-2.2-6.8', 2.2) + F('m20.5 2.5.3 6.3-6.2-.8Z') + S('M8.5 15.5l6-6', 2.4),
  lancefocus: `<circle cx="12" cy="12" r="6.5" fill="none" stroke="#fff" stroke-width="2"/>` + S('M12 1.5v4.5M12 18v4.5M1.5 12H6M18 12h4.5', 2.2) + `<circle cx="12" cy="12" r="2.3" fill="#fff"/>`,
  lancehaste: S('M2.5 4.5l3.5 3.5-3.5 3.5M7.5 4.5 11 8l-3.5 3.5', 2.2) + S('M5 21 16.5 9.5', 2.6) + F('M20.5 5.5 21 11l-2.2-1.3L17 11.5l-1-1 1.8-1.8L16.5 6.5Z')
}


/** The full-colour ink icons (assets/ui-src/icons/<id>.png) on the same grid. Ids with no painting keep the vector glyph, in gold. */
function glyphsColorHtml() {
  const pad = 6
  const size = ATLAS.cell - pad * 2
  let body = ''
  for (const [id, [c, r]] of Object.entries(ICON_CELL)) {
    const file = join(REPO, 'assets', 'ui-src', 'icons', `${id}.png`)
    const pos = `position:absolute;left:${c * ATLAS.cell + pad}px;top:${r * ATLAS.cell + pad}px;width:${size}px;height:${size}px`
    body += existsSync(file)
      ? `<img src="${pathToFileURL(file).href}" style="${pos}">`
      : `<svg style="${pos};padding:10px;box-sizing:border-box" viewBox="0 0 24 24">${GLYPHS[id].replaceAll('#fff', COL.yel)}</svg>`
  }
  return `<div style="position:relative;width:${ATLAS.w}px;height:${ATLAS.h}px">${body}</div>`
}

/**
 * Turn painted yellow art white so the client can tint it any colour: each pixel's brightness is scaled so the
 * art's yellow becomes white; the black ink stays black, the alpha is kept.
 */
function whiten(img) {
  const lum = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b
  const y = lum(255, 225, 77)
  for (let i = 0; i < img.px.length; i += 4) {
    const v = Math.min(255, Math.round((lum(img.px[i], img.px[i + 1], img.px[i + 2]) * 255) / y))
    img.px[i] = img.px[i + 1] = img.px[i + 2] = v
  }
  return img
}

// ---------------- Strike frames (the phase-change bolt growing along its own shape) ----------------

const STRIKE_JSON = join(REPO, 'platforms/dcl/src/hud/strike.generated.json')
const strikeHeads = {}

/**
 * SEAM.frames frames of a painted strike, stacked in one atlas, each showing the bolt grown a little further from the
 * left edge. "Further" is the distance walked through the painted pixels, so the bolt draws along its zigzags and
 * branches instead of being wiped left to right. The leading edge of each frame is pushed to white (the hot tip);
 * the head point of each frame (in 1920 x 1080 HUD pixels, relative to the seam box) goes to strike.generated.json.
 */
async function strikeFrames(style) {
  const N = SEAM.frames
  const W = SEAM.frameW
  const k = W / SEAM.w
  const H = Math.round(SEAM.halfH * k)
  const src = pathToFileURL(join(REPO, 'assets', SEAM.art[style])).href
  const top = (SEAM.artMid - SEAM.artH / 2) * k
  const art = whiten(await rasterise(`<div style="position:relative;width:${W}px;height:${H}px"><img src="${src}" style="position:absolute;left:0;top:${top}px;width:${W}px;height:${SEAM.artH * k}px"></div>`, W, H))
  const solid = (i) => art.px[i * 4 + 3] > 40
  const dist = new Float32Array(W * H).fill(Infinity)
  const queue = new Int32Array(W * H)
  let qh = 0, qt = 0
  for (let y = 0; y < H; y++)
    for (let x = 0; x < 3; x++) {
      const i = y * W + x
      if (solid(i)) { dist[i] = 0; queue[qt++] = i }
    }
  while (qh < qt) {
    const i = queue[qh++]
    const x = i % W, y = (i / W) | 0
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy
        if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue
        const j = yy * W + xx
        if (dist[j] !== Infinity || !solid(j)) continue
        dist[j] = dist[i] + 1
        queue[qt++] = j
      }
  }
  let max = 0
  for (let i = 0; i < W * H; i++) if (dist[i] !== Infinity) max = Math.max(max, dist[i])
  // Specks the walk can't reach light up when the front passes their column.
  for (let i = 0; i < W * H; i++) if (dist[i] === Infinity && art.px[i * 4 + 3] > 0) dist[i] = (max * (i % W)) / W
  const band = max * 0.07
  const out = { w: W, h: H * N, px: Buffer.alloc(W * H * N * 4) }
  const heads = []
  for (let f = 0; f < N; f++) {
    const t = (max * (f + 1)) / N
    let hx = 0, hy = 0, hn = 0
    for (let i = 0; i < W * H; i++) {
      const d = dist[i]
      if (!(d <= t)) continue
      const o = i * 4, p = (f * W * H + i) * 4
      const hot = f < N - 1 && d > t - band ? 1 - (t - d) / band : 0
      for (let c = 0; c < 3; c++) out.px[p + c] = Math.round(art.px[o + c] + (255 - art.px[o + c]) * hot)
      out.px[p + 3] = art.px[o + 3]
      if (d > t - band * 0.4 && solid(i)) { hx += i % W; hy += (i / W) | 0; hn++ }
    }
    heads.push(hn ? [Math.round(hx / hn / k), Math.round(hy / hn / k)] : [SEAM.w, SEAM.artMid])
  }
  strikeHeads[style] = heads
  writeFileSync(join(OUT, `strike_${style}.png`), encodePng(bleed(out)))
  written.push(`strike_${style}.png`)
}

// ---------------- World markers (flat cues over the gate, updrafts, runes and shelters) ----------------

const GOLD = '#FFD159'
const MINT = '#33FFB3'
/** A chevron with a mitred centre and square tips; direction 1 points up, -1 down. */
function chevron(x, y, half, rise, stroke, color, dir = 1) {
  const len = Math.hypot(half, rise)
  const dx = (stroke * rise) / (2 * len)
  const dy = (stroke * half) / (2 * len)
  const m = (stroke * len) / (2 * half)
  const p = [[-half - dx, rise - dy], [0, -m], [half + dx, rise - dy], [half - dx, rise + dy], [0, m], [-half + dx, rise + dy]]
  return `<polygon points="${pts(p.map(([a, b]) => [x + a, y + dir * b]))}" fill="${color}"/>`
}
const MARKS = {
  mark_gate:
    chevron(128, 57, 39, 25, 22, GOLD, -1) + chevron(128, 102, 39, 25, 22, GOLD, -1) +
    `<path d="M71 176 A57 48 0 0 1 185 176" fill="none" stroke="${GOLD}" stroke-width="22"/>` +
    `<rect x="60" y="175" width="22" height="63" fill="${GOLD}"/><rect x="174" y="175" width="22" height="63" fill="${GOLD}"/>`,
  mark_updraft: chevron(128, 25, 79, 44, 26, '#B8FFE4') + chevron(128, 99, 79, 44, 26, MINT) + chevron(128, 173, 79, 44, 26, MINT),
  mark_stomp:
    chevron(128, 75, 59, 39, 24, GOLD, -1) + chevron(128, 135, 59, 39, 24, GOLD, -1) +
    `<ellipse cx="128" cy="198.5" rx="89" ry="30.5" fill="none" stroke="${GOLD}" stroke-width="24"/>`,
  mark_shelter:
    `<polygon points="35,84 213,28 221,53 43,109" fill="#fff"/><polygon points="63,97 89,89 89,229 63,229" fill="#fff"/>` +
    `<circle cx="156" cy="170" r="24" fill="#fff"/>`
}

// ---------------- Vignette (computed directly) ----------------

function vignette() {
  const n = 512
  const px = Buffer.alloc(n * n * 4)
  const smooth = (t) => {
    t = Math.min(1, Math.max(0, t))
    return t * t * (3 - 2 * t)
  }
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const ax = Math.abs((x - 255.5) / 255.5)
      const ay = Math.abs((y - 255.5) / 255.5)
      const r = Math.hypot(ax, ay)
      let a = 0
      if (r > 0.6) {
        const edge = r / Math.max(ax, ay)
        a = (0.55 + (0.15 * (edge - 1)) / (Math.SQRT2 - 1)) * smooth((r - 0.6) / (edge - 0.6))
      }
      px.set([255, 255, 255, Math.round(255 * a)], (y * n + x) * 4)
    }
  writeFileSync(join(OUT, 'vignette.png'), encodePng({ w: n, h: n, px }))
  written.push('vignette.png')
}

// ---------------- Font metrics ----------------

async function measureFonts() {
  const faces = { archivo: 'Archivo-BlackItalic.ttf', anton: 'Anton-Regular.ttf' }
  const chars = Array.from({ length: 95 }, (_x, i) => String.fromCharCode(32 + i)).join('') + '·'
  const file = join(TMP, 'metrics.html')
  const css = Object.entries(faces).map(([k, f]) => `@font-face{font-family:${k};src:url(${pathToFileURL(join(FONTS, f)).href})}`).join('')
  writeFileSync(file, `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body><pre id="out"></pre><script>
    const faces = ${JSON.stringify(Object.keys(faces))}; const chars = ${JSON.stringify(chars)};
    Promise.all(faces.map((f) => document.fonts.load('100px ' + f))).then(() => {
      const c = document.createElement('canvas').getContext('2d'); const out = {};
      for (const f of faces) { c.font = '100px ' + f; out[f] = {}; for (const ch of chars) out[f][ch] = Math.round(c.measureText(ch).width) / 100 }
      document.getElementById('out').textContent = JSON.stringify(out);
    });
  </script></body></html>`)
  const { stdout } = await run(CHROME, ['--headless=new', '--disable-gpu', '--virtual-time-budget=3000', `--user-data-dir=${join(TMP, 'profm')}`, '--allow-file-access-from-files', '--dump-dom', pathToFileURL(file).href], { maxBuffer: 1 << 22 })
  const m = stdout.match(/<pre id="out">([^<]+)<\/pre>/)
  if (!m) throw new Error('font metrics: chrome returned no result')
  const data = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'))
  if (data.archivo.W === data.anton.W) throw new Error('font metrics: the fonts did not load')
  writeFileSync(METRICS, JSON.stringify(data) + '\n')
  console.log('[make-hud] wrote', METRICS.replace(REPO + '/', ''))
}

// ---------------- Main ----------------

async function pool(jobs, n = 6) {
  const queue = jobs.slice()
  await Promise.all(Array.from({ length: n }, async () => {
    while (queue.length) await queue.shift()()
  }))
}

async function main() {
  if (!CHROME) throw new Error('make-hud needs Google Chrome or Chromium (set CHROME=/path/to/chrome)')
  mkdirSync(OUT, { recursive: true })
  const jobs = []
  for (const [name, s] of Object.entries(SLABS)) {
    if (name.endsWith('Ink')) continue // geometry only: the brush art draws these bars
    const [html, w, h] = slabHtml(s)
    jobs.push(() => emit(`slab_${name}`, html, w, h))
  }
  jobs.push(() => emit('inkcard', inkCardHtml(false), INKCARD.tex, INKCARD.tex))
  jobs.push(() => emit('inktile', inkBoxHtml(tileBox(), false), INKTILE.tex, INKTILE.tex))
  jobs.push(() => emit('inkclock', inkBoxHtml(INKCLOCK, false), ...INKCLOCK.tex))
  jobs.push(() => emit('inkclock_rim', inkBoxHtml(INKCLOCK, true), ...INKCLOCK.tex))
  jobs.push(() => emit('stroke', strokeHtml(), ...STROKE.tex))
  jobs.push(() => emit('lobbyclock', lobbyClockHtml(), ...LOBBYCLOCK.tex))
  for (const bar of ['hp', 'xp', 'boss', 'cast'])
    for (const edge of [false, true]) {
      const [html, w, h] = brushHtml(bar, edge)
      jobs.push(() => emit(`brush_${bar}${edge ? '_edge' : ''}`, html, pot2(w), pot2(h)))
    }
  for (let n = 1; n <= LEVELS; n++) jobs.push(() => emit(`splat_${n}`, splatHtml(n), 256, 256))
  jobs.push(() => emit('inktile_rim', inkBoxHtml(tileBox(), true), INKTILE.tex, INKTILE.tex))
  jobs.push(() => emit('inkcard_on', inkCardHtml(true), INKCARD.tex, INKCARD.tex))
  jobs.push(() => emit('medal', medalHtml(false), INKCARD.medalTex, INKCARD.medalTex))
  jobs.push(() => emit('medal_ring', medalHtml(true), INKCARD.medalTex, INKCARD.medalTex))
  jobs.push(() => emit('bolt', boltHtml(false), BOLT.tex, BOLT.tex))
  jobs.push(() => emit('lance_art', lanceArtHtml(), ...LANCE_ART.tex))
  jobs.push(() => emit('logo', logoHtml(), ...LOGO.tex))
  for (const r of ['d', 'c', 'b', 'a', 's', 'ss', 'sss']) {
    const file = join(REPO, 'assets', 'ui-src', 'ranks', `rank_${r}.png`)
    if (existsSync(file)) jobs.push(() => emit(`rank_${r}`, rankArtHtml(file), 512, 512))
  }
  jobs.push(() => emit('notch_down', notchHtml(false), 32, 32))
  jobs.push(() => emit('notch_up', notchHtml(true), 32, 32))
  jobs.push(() => emit('bolt_spent', boltHtml(true), BOLT.tex, BOLT.tex))
  jobs.push(() => emit('ring', ringHtml(), BADGE.tex, BADGE.tex))
  for (const [i, side] of ['l', 'r'].entries()) jobs.push(() => emit(`seam_ink_${side}`, seamArtHtml('ink', i), SEAM.tex[0], SEAM.tex[1], whiten))
  jobs.push(() => strikeFrames('ink'))
  jobs.push(() => emit('glow', glowHtml(), 256, 128))
  jobs.push(() => emit('pip', pipHtml(), 32, 32))
  jobs.push(() => emit('glyphs_c', glyphsColorHtml(), ATLAS.w, ATLAS.h))
  for (const [name, body] of Object.entries(MARKS)) jobs.push(() => emit(name, svg(256, 256, '0 0 256 256', body), 256, 256))
  jobs.push(async () => vignette())
  jobs.push(measureFonts)
  await pool(jobs)
  writeFileSync(STRIKE_JSON, JSON.stringify({ frames: SEAM.frames, heads: strikeHeads }) + '\n')
  console.log(`[make-hud] wrote ${written.length} images to assets/ui/`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => rmSync(TMP, { recursive: true, force: true }))
