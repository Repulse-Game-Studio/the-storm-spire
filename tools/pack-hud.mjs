// Packs the fight HUD's plain images (assets/ui/<name>.png, drawn by tools/make-hud.mjs) into ONE texture,
// assets/ui/hud_atlas.png, with each image's rectangle in platforms/dcl/src/hud/atlas.generated.json. The client counts
// every distinct image against the scene's texture limit (54 for our 42 parcels), and the fight's HUD alone showed ~23;
// hud/parts.tsx Img draws a packed image from the atlas through its UVs instead.
//
//   node tools/pack-hud.mjs      (make-hud runs it after drawing; run it alone after changing an image by hand)
//
// Left out on purpose: the slabs (nine-sliced: a slice can't be cut from part of a texture), the sprite sheets that
// already use UVs (glyphs_c, strike_ink), the 3D markers (guide.ts puts mark_* on planes in the world), the two
// full-width seam halves (too wide to share), and the lobby and end screens' big art (logo, lobbyclock, ranks).
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { decodePng, encodePng } from './hudpng.mjs'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..')
const UI = join(REPO, 'assets/ui')
const OUT_JSON = join(REPO, 'platforms/dcl/src/hud/atlas.generated.json')
export const HUD_ATLAS = 'hud_atlas'

const PACK = [
  'blade_clean', 'blade_cap_l', 'blade_cap_r', 'bolt', 'bolt_spent',
  ...['hp', 'xp', 'boss', 'cast'].flatMap((b) => [`brush_${b}`, `brush_${b}_edge`]),
  'inkclock', 'inkclock_rim', 'inktile', 'inktile_rim', 'inkcard', 'inkcard_on', 'medal', 'medal_ring',
  'lance_art', 'stroke', 'notch_up', 'notch_down', 'pip', 'ring', 'glow', 'vignette',
  ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `splat_${n}`)
]
const SIZE = 2048
const PAD = 4 // each image's edge pixels repeated this far out, so filtering never reads a neighbour

export function packHud() {
  const imgs = PACK.map((name) => ({ name, ...decodePng(readFileSync(join(UI, `${name}.png`))) }))
  // Shelves, tallest first: each row as tall as its first image, filled left to right.
  const order = [...imgs].sort((a, b) => b.h - a.h || b.w - a.w)
  const rects = {}
  let x = 0, y = 0, rowH = 0
  for (const im of order) {
    const w = im.w + 2 * PAD, h = im.h + 2 * PAD
    if (x + w > SIZE) {
      x = 0
      y += rowH
      rowH = 0
    }
    if (y + h > SIZE) throw new Error(`pack-hud: ${im.name} doesn't fit the ${SIZE} px atlas`)
    rects[im.name] = [x + PAD, y + PAD, im.w, im.h]
    x += w
    rowH = Math.max(rowH, h)
  }
  const H = 1 << Math.ceil(Math.log2(y + rowH)) // trim unused rows (power of two)
  const px = Buffer.alloc(SIZE * H * 4)
  for (const im of imgs) {
    const [rx, ry] = rects[im.name]
    for (let dy = -PAD; dy < im.h + PAD; dy++)
      for (let dx = -PAD; dx < im.w + PAD; dx++) {
        const sx = Math.min(im.w - 1, Math.max(0, dx)), sy = Math.min(im.h - 1, Math.max(0, dy))
        im.px.copy(px, ((ry + dy) * SIZE + rx + dx) * 4, (sy * im.w + sx) * 4, (sy * im.w + sx) * 4 + 4)
      }
  }
  writeFileSync(join(UI, `${HUD_ATLAS}.png`), encodePng({ w: SIZE, h: H, px }))
  writeFileSync(OUT_JSON, JSON.stringify({ file: HUD_ATLAS, size: [SIZE, H], rects }, null, 1) + '\n')
  console.log(`[pack-hud] ${imgs.length} images -> assets/ui/${HUD_ATLAS}.png (${SIZE} x ${H})`)
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) packHud()
