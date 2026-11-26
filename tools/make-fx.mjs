#!/usr/bin/env node
// Builds the effect textures in assets/textures/fx/<set>/<name>.png, one set per FX_SETS entry in
// shared/src/spire/fx.ts, every set with the same names (FX_TEXTURES), sizes and pixel layout:
//
//   gen/     generated here from code (seeded, so every run gives the same pixels). Own work.
//   kenney/  imported from Kenney's CC0 "Particle Pack" and "Smoke Particles" (https://kenney.nl), converted to the
//            same layout. The zips are downloaded once into tools/.cache/kenney/.
//
// Pixel layout (so a texture works whatever colour the game tints it): greyscale only.
//   blend 'add'   -> RGB = intensity (black where empty), A = intensity
//   blend 'alpha' -> RGB = grey detail, A = coverage
// Sprite sheets (bolt, crackle) are a grid of equal cells, read left-to-right, top-to-bottom.
// Glow-plane textures (boltline, beam) run top to bottom: the runtime stretches them along their height.
//
// Usage: npm run fx            (both sets)
//        npm run fx -- gen     (one set)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { inflateRawSync } from 'node:zlib'
import { blit, fit, image, readPng, resize, writePng } from './png.mjs'
import { FX_SETS, FX_TEXTURES } from '../shared/src/spire/fx.ts'

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = join(REPO, 'assets/textures/fx')
const CACHE = join(REPO, 'tools/.cache/kenney')

// ---------------------------------------------------------------------------------------------- helpers
const clamp01 = (v) => Math.min(1, Math.max(0, v))
const smooth = (e0, e1, x) => {
  const t = clamp01((x - e0) / (e1 - e0))
  return t * t * (3 - 2 * t)
}
function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
/** Tileable-enough value noise + fbm, seeded. */
function noise2(seed) {
  const r = rng(seed)
  const G = 64
  const grid = Float32Array.from({ length: G * G }, () => r())
  const at = (x, y) => grid[(((y % G) + G) % G) * G + (((x % G) + G) % G)]
  const n = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y)
    const fx = x - xi, fy = y - yi
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy)
    const a = at(xi, yi), b = at(xi + 1, yi), c = at(xi, yi + 1), d = at(xi + 1, yi + 1)
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy
  }
  return (x, y, oct = 4) => {
    let s = 0, amp = 0.5, f = 1, norm = 0
    for (let i = 0; i < oct; i++) {
      s += n(x * f, y * f) * amp
      norm += amp
      amp *= 0.5
      f *= 2
    }
    return s / norm
  }
}

/** A field image: one channel `I` (and optional grey `L`) filled by f(u, v, r) with u, v in -1..1. */
function field(size, f) {
  const I = new Float32Array(size * size)
  const L = new Float32Array(size * size).fill(1)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const u = ((x + 0.5) / size) * 2 - 1
      const v = ((y + 0.5) / size) * 2 - 1
      const out = f(u, v, Math.hypot(u, v))
      const k = y * size + x
      if (typeof out === 'number') I[k] = clamp01(out)
      else {
        I[k] = clamp01(out[0])
        L[k] = clamp01(out[1])
      }
    }
  return { w: size, h: size, I, L }
}

/** Stamps a polyline (pixel coordinates) into a field with a sharp core and a soft glow. Max-blended. */
function stroke(fl, pts, core, glow, strength = 1) {
  const pad = glow * 3
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i]
    const [bx, by] = pts[i + 1]
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - pad)), x1 = Math.min(fl.w - 1, Math.ceil(Math.max(ax, bx) + pad))
    const y0 = Math.max(0, Math.floor(Math.min(ay, by) - pad)), y1 = Math.min(fl.h - 1, Math.ceil(Math.max(ay, by) + pad))
    const dx = bx - ax, dy = by - ay
    const len2 = dx * dx + dy * dy || 1
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const t = clamp01(((x - ax) * dx + (y - ay) * dy) / len2)
        const d = Math.hypot(x - (ax + t * dx), y - (ay + t * dy))
        const v = strength * Math.max(Math.exp(-((d / core) ** 2)), 0.4 * Math.exp(-((d / glow) ** 2)))
        const k = y * fl.w + x
        if (v > fl.I[k]) fl.I[k] = v
      }
  }
}

/** A jagged line from a to b by midpoint displacement (pixel coordinates). */
function jag(r, a, b, depth, rough) {
  let pts = [a, b]
  let amp = rough
  for (let d = 0; d < depth; d++) {
    const next = [pts[0]]
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, ay] = pts[i]
      const [bx, by] = pts[i + 1]
      const len = Math.hypot(bx - ax, by - ay)
      const nx = -(by - ay) / (len || 1), ny = (bx - ax) / (len || 1)
      const off = (r() * 2 - 1) * amp * len
      next.push([(ax + bx) / 2 + nx * off, (ay + by) / 2 + ny * off], pts[i + 1])
    }
    pts = next
    amp *= 0.62
  }
  return pts
}

/** Field (or RGBA image) -> final RGBA image in the texture's pixel layout. */
function finish(src, blend) {
  const img = image(src.w, src.h)
  for (let k = 0; k < src.w * src.h; k++) {
    const a = src.I[k]
    const g = blend === 'add' ? a * src.L[k] : src.L[k]
    img.data.set([g, g, g, a], k * 4)
  }
  return img
}

function sheet(size, grid, cell) {
  const s = image(size, size)
  const cw = size / grid.x
  for (let j = 0; j < grid.y; j++) for (let i = 0; i < grid.x; i++) blit(s, cell(j * grid.x + i, cw), i * cw, j * cw)
  return s
}

// ---------------------------------------------------------------------------------------------- generated set
const GEN = {
  glow: (n) => field(n, (u, v, r) => 0.8 * Math.exp(-((r / 0.16) ** 2)) + 0.7 * (1 - Math.min(1, r)) ** 2.6),
  spark: (n) =>
    field(n, (u, v, r) => {
      const ray = (a, b) => Math.exp(-((b / (0.018 + 0.03 * (1 - Math.abs(a)))) ** 2)) * Math.max(0, 1 - Math.abs(a)) ** 1.8
      const d1 = (u + v) / Math.SQRT2, d2 = (u - v) / Math.SQRT2
      return Math.exp(-((r / 0.11) ** 2)) + ray(u, v) + ray(v, u) + 0.35 * (ray(d1 * 1.6, d2) + ray(d2 * 1.6, d1)) + 0.25 * Math.max(0, 1 - r) ** 3
    }),
  streak: (n) =>
    field(n, (u, v) => {
      const along = Math.max(0, 1 - Math.abs(v))
      return Math.exp(-((u / 0.1) ** 2)) * along ** 1.6 * 0.6 + Math.exp(-((u / 0.03) ** 2)) * along ** 0.9
    }),
  flare: (n) => {
    const r = rng(11)
    const N = 20
    const rays = Array.from({ length: N }, (_, i) => ({
      a: ((i + (r() - 0.5) * 0.6) / N) * Math.PI * 2 - Math.PI,
      len: i % 2 ? 0.45 + r() * 0.25 : 0.75 + r() * 0.25,
      w: 0.012 + r() * 0.02,
      s: 0.5 + r() * 0.5
    }))
    return field(n, (u, v, rr) => {
      const ang = Math.atan2(v, u)
      let s = Math.exp(-((rr / 0.14) ** 2)) + 0.35 * Math.max(0, 1 - rr) ** 2.4
      for (const ray of rays) {
        if (rr > ray.len) continue
        let da = Math.abs(ang - ray.a) % (Math.PI * 2)
        if (da > Math.PI) da = Math.PI * 2 - da
        s += ray.s * Math.exp(-(((da * rr) / ray.w) ** 2)) * (1 - rr / ray.len) ** 1.4
      }
      return s
    })
  },
  twirl: (n) =>
    field(n, (u, v, r) => {
      const ang = Math.atan2(v, u)
      const arms = (Math.sin(3 * (ang + 2.6 * Math.log(r + 0.06))) + 1) / 2
      return arms ** 3 * smooth(0.05, 0.35, r) * (1 - smooth(0.55, 1, r)) * 0.95
    }),
  smoke: (n) => {
    const nz = noise2(5)
    return field(n, (u, v, r) => {
      const k = nz(u * 3 + 10, v * 3 + 10)
      const f = 1 - smooth(0.25, 1, r + 0.45 * (k - 0.5))
      return [f * 0.85, 0.65 + 0.35 * nz(u * 7 + 3, v * 7 + 3)]
    })
  },
  blast: (n) => {
    const nz = noise2(9)
    return field(n, (u, v, r) => {
      const k = nz(u * 2.6 + 4, v * 2.6 + 4)
      const f = 1 - smooth(0.15, 0.95, r + 0.5 * (k - 0.5))
      const detail = nz(u * 8 + 1, v * 8 + 1)
      return [f * 1.15, clamp01(1.05 - 0.6 * r + 0.35 * (detail - 0.5))]
    })
  },
  ring: (n) =>
    field(n, (u, v, r) => {
      const r0 = 0.86
      return Math.exp(-(((r - r0) / 0.028) ** 2)) + 0.35 * Math.exp(-(((r - r0) / 0.1) ** 2)) + (r < r0 ? 0.1 * (r / r0) ** 4 : 0)
    }),
  rune: (n) => {
    const fl = field(n, (u, v, r) => {
      const band = (r0, w) => Math.exp(-(((r - r0) / w) ** 2))
      // Area fill (the circle must read as "this is where it lands"), two outer rings, an inner ring.
      return (r < 0.95 ? 0.16 : 0) + band(0.95, 0.012) + band(0.82, 0.01) + 0.8 * band(0.36, 0.01)
    })
    const c = n / 2, R = (k) => k * (n / 2)
    const at = (rad, a) => [c + Math.cos(a) * R(rad), c + Math.sin(a) * R(rad)]
    // Ticks between the outer rings.
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2
      stroke(fl, [at(0.84, a), at(i % 4 === 0 ? 0.93 : 0.88, a)], 1.1, 3, 0.9)
    }
    // A hexagram inscribed in the inner ring band.
    for (const off of [0, Math.PI / 3]) {
      const tri = [0, 1, 2, 0].map((k) => at(0.8, off + (k * Math.PI * 2) / 3 - Math.PI / 2))
      stroke(fl, tri, 1.3, 4, 0.85)
    }
    // Six small glyphs where the hexagram's points meet the ring.
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6 - Math.PI / 2
      const p = at(0.62, a)
      const s = R(0.06)
      stroke(fl, [[p[0] - s, p[1] - s], [p[0] + s, p[1] - s], [p[0], p[1] + s], [p[0] - s, p[1] - s]], 1.1, 3, 0.9)
    }
    return fl
  },
  bolt: (n, tex) =>
    sheet(n, tex.sheet, (idx, cw) => {
      const r = rng(100 + idx)
      const fl = { w: cw, h: cw, I: new Float32Array(cw * cw), L: new Float32Array(cw * cw).fill(1) }
      const top = [cw * (0.5 + (r() - 0.5) * 0.2), cw * 0.02]
      const bot = [cw * (0.5 + (r() - 0.5) * 0.25), cw * 0.98]
      const main = jag(r, top, bot, 7, 0.16)
      stroke(fl, main, 1.4, 7)
      for (let b = 0; b < 2; b++) {
        const from = main[Math.floor(main.length * (0.2 + r() * 0.5))]
        const side = r() < 0.5 ? -1 : 1
        const to = [from[0] + side * cw * (0.15 + r() * 0.2), Math.min(cw * 0.95, from[1] + cw * (0.15 + r() * 0.25))]
        stroke(fl, jag(r, from, to, 5, 0.22), 1, 5, 0.75)
      }
      return finish(fl, 'add')
    }),
  crackle: (n, tex) =>
    sheet(n, tex.sheet, (idx, cw) => {
      const r = rng(200 + idx)
      const c = cw / 2
      const fl = field(cw, (u, v, rr) => 0.22 * Math.exp(-((rr / 0.3) ** 2)))
      const arcs = 3 + Math.floor(r() * 3)
      for (let k = 0; k < arcs; k++) {
        const a = r() * Math.PI * 2
        const r0 = 0.05 + r() * 0.15, r1 = 0.45 + r() * 0.45
        const from = [c + Math.cos(a) * r0 * c, c + Math.sin(a) * r0 * c]
        const a1 = a + (r() - 0.5) * 0.9
        const to = [c + Math.cos(a1) * r1 * c, c + Math.sin(a1) * r1 * c]
        stroke(fl, jag(r, from, to, 5, 0.25), 1, 4, 0.9)
      }
      return finish(fl, 'add')
    }),
  boltline: (n) => {
    const r = rng(300)
    const fl = { w: n, h: n, I: new Float32Array(n * n), L: new Float32Array(n * n).fill(1) }
    const main = jag(r, [n * 0.5, 0], [n * 0.5, n - 1], 8, 0.1)
    stroke(fl, main, 2.2, 10)
    for (let b = 0; b < 3; b++) {
      const from = main[Math.floor(main.length * (0.15 + r() * 0.7))]
      const side = r() < 0.5 ? -1 : 1
      const to = [from[0] + side * n * (0.1 + r() * 0.12), Math.min(n - 1, from[1] + n * (0.08 + r() * 0.12))]
      stroke(fl, jag(r, from, to, 5, 0.25), 1.2, 6, 0.7)
    }
    return fl
  },
  stroke: (n) =>
    // A crisp solid band across the width (constant down the height, so segments laid end to end join up), with a
    // faintly darker rim for the cel look.
    field(n, (u) => {
      const a = Math.abs(u)
      return [1 - smooth(0.62, 0.7, a), a > 0.52 ? 0.85 : 1]
    }),
  windlines: (n) => {
    // Thin streaks, fat in the middle and pointed at both ends, leaning LEAN across their length. Drawn with
    // wrap-around in both directions, so the texture tiles seamlessly when it scrolls up a cylinder.
    const r = rng(700)
    const I = new Float32Array(n * n), L = new Float32Array(n * n).fill(1)
    // few, fat and leaning hard, so at 20 m they read as swirl rather than rain
    const LEAN = 0.4
    const streaks = Array.from({ length: 6 }, () => ({ x: r(), y: r(), len: 0.3 + 0.4 * r(), w: 0.012 + 0.018 * r(), a: 0.6 + 0.4 * r() }))
    for (let py = 0; py < n; py++)
      for (let px = 0; px < n; px++) {
        const u = px / n, v = py / n
        let best = 0
        for (const s of streaks) {
          // position along the streak (0..1) and distance across it, both wrapped
          let t = (((v - s.y) % 1) + 1) % 1
          if (t > s.len) continue
          const f = t / s.len
          let dx = u - (s.x + LEAN * t)
          dx -= Math.round(dx)
          const w = s.w * Math.sin(Math.PI * f) ** 0.6
          const cover = 1 - smooth(w * 0.6, w, Math.abs(dx))
          best = Math.max(best, cover * s.a * Math.min(1, f * 6, (1 - f) * 2))
        }
        I[py * n + px] = best
      }
    return { w: n, h: n, I, L }
  },
  grit: (n, tex) => {
    // One angular rock chip (a jagged polygon with flat-shaded facets), drawn in four turns so the sheet playing
    // reads as tumbling. Lit from the top left.
    const r = rng(600)
    const K = 6
    const verts = Array.from({ length: K }, (_, i) => {
      const a = ((i + (r() - 0.5) * 0.5) / K) * Math.PI * 2
      const d = 0.4 + 0.5 * r()
      return [Math.cos(a) * d, Math.sin(a) * d]
    })
    const shade = verts.map(() => r())
    const nz = noise2(61)
    return sheet(n, tex.sheet, (idx, cw) => {
      const c = Math.cos((idx * Math.PI) / 2 + 0.3), s = Math.sin((idx * Math.PI) / 2 + 0.3)
      const P = verts.map(([x, y]) => [x * c - y * s, x * s + y * c])
      return finish(
        field(cw, (u, v) => {
          // inside the polygon: the sector the point is in, and whether it's inside that triangle's outer edge
          const ang = Math.atan2(v, u)
          for (let i = 0; i < K; i++) {
            const [ax, ay] = P[i], [bx, by] = P[(i + 1) % K]
            const ea = Math.atan2(ay, ax), eb = Math.atan2(by, bx)
            const span = (((eb - ea) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)
            const off = (((ang - ea) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)
            if (off > span) continue
            // signed distance to edge a-b (positive = inside, towards the centre)
            const ex = bx - ax, ey = by - ay, len = Math.hypot(ex, ey)
            const d = ((u - ax) * ey - (v - ay) * ex) / len
            const inside = -d
            const cover = smooth(-0.02, 0.02, inside)
            const facing = clamp01(0.5 + 0.5 * (-(ax + bx) - (ay + by)) * 0.6)
            const lit = 0.45 + 0.35 * facing + 0.15 * shade[(i + idx) % K] + 0.1 * (nz(u * 5, v * 5) - 0.5)
            return [cover, clamp01(lit)]
          }
          return 0
        }),
        'alpha'
      )
    })
  },
  beam: (n) => {
    // A soft band across the width (constant down the height) with a thin jagged core wandering along it.
    const r = rng(400)
    const fl = field(n, (u) => 0.5 * Math.exp(-((u / 0.32) ** 2)) + 0.35 * Math.exp(-((u / 0.1) ** 2)))
    stroke(fl, jag(r, [n * 0.5, 0], [n * 0.5, n - 1], 8, 0.035), 2, 8)
    return fl
  }
}

// ---------------------------------------------------------------------------------------------- kenney set
const KENNEY_PACKS = {
  particle: { slug: 'particle-pack', page: 'https://kenney.nl/assets/particle-pack' },
  smoke: { slug: 'smoke-particles', page: 'https://kenney.nl/assets/smoke-particles' }
}
// Which Kenney file each texture comes from. Particle Pack files are read from the black-background PNGs, where
// brightness is the shape (the transparent ones keep dark pixels inside rings, which read as black discs).
const KENNEY = {
  glow: ['particle', 'circle_05'],
  spark: ['particle', 'star_06'],
  streak: ['particle', 'trace_01'],
  flare: ['particle', 'star_09'],
  twirl: ['particle', 'twirl_01'],
  smoke: ['particle', 'smoke_04'],
  blast: ['smoke', 'PNG/Explosion/explosion04.png'],
  ring: ['particle', 'circle_02'],
  rune: ['particle', 'magic_02'],
  bolt: ['particle', ['spark_05', 'spark_06', 'spark_05!flip', 'spark_06!flip']],
  crackle: ['particle', ['spark_01', 'spark_02', 'spark_03', 'spark_04']],
  boltline: ['particle', 'spark_05'],
  beam: ['particle', 'spark_07'] // built by kenneyBeam: spark_07 turned upright over a band from circle_05
}

/** Reads every file of a zip into a Map(name -> Buffer). Stored and deflated entries only. */
function readZip(buf) {
  let eocd = buf.length - 22
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--
  if (eocd < 0) throw new Error('not a zip')
  const count = buf.readUInt16LE(eocd + 10)
  let p = buf.readUInt32LE(eocd + 16)
  const files = new Map()
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(p + 10)
    const size = buf.readUInt32LE(p + 20)
    const nameLen = buf.readUInt16LE(p + 28), extra = buf.readUInt16LE(p + 30), comment = buf.readUInt16LE(p + 32)
    const local = buf.readUInt32LE(p + 42)
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen)
    const data = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28)
    const raw = buf.subarray(data, data + size)
    if (!name.endsWith('/')) files.set(name, method === 8 ? inflateRawSync(raw) : Buffer.from(raw))
    p += 46 + nameLen + extra + comment
  }
  return files
}

async function kenneyZip(pack) {
  const { slug, page } = KENNEY_PACKS[pack]
  const file = join(CACHE, `${slug}.zip`)
  if (!existsSync(file)) {
    // The same request the page's "Continue without donating" link makes: a fresh signed link to the zip.
    const id = Buffer.from(`assets/${slug}`).toString('hex')
    const headers = { 'user-agent': 'Mozilla/5.0 (asset tool)', referer: page }
    const link = await (await fetch(`https://kenney.nl/download-link/${id}`, { headers })).json()
    if (!link.url) throw new Error(`No download link for ${page}. Download the zip by hand to ${file}`)
    const zip = Buffer.from(await (await fetch(link.url, { headers })).arrayBuffer())
    mkdirSync(CACHE, { recursive: true })
    writeFileSync(file, zip)
    console.log(`[make-fx] downloaded ${page} -> ${file}`)
  }
  return readZip(readFileSync(file))
}

/** A Kenney PNG as a greyscale field in the texture's layout. */
function kenneyImage(zip, pack, ref, blend) {
  const flip = ref.endsWith('!flip')
  const name = ref.replace('!flip', '')
  const path =
    pack === 'smoke'
      ? [...zip.keys()].find((k) => k.endsWith(name))
      : [...zip.keys()].find((k) => k.endsWith(`PNG (Black background)/${name}.png`))
  if (!path) throw new Error(`Kenney file not found: ${pack}/${ref}`)
  const img = readPng(zip.get(path))
  let max = 1e-6
  const lum = new Float32Array(img.w * img.h)
  for (let k = 0; k < lum.length; k++) {
    const [r, g, b] = img.data.subarray(k * 4, k * 4 + 3)
    lum[k] = 0.299 * r + 0.587 * g + 0.114 * b
    if (img.data[k * 4 + 3] > 0.05) max = Math.max(max, lum[k])
  }
  const out = image(img.w, img.h)
  for (let y = 0; y < img.h; y++)
    for (let x = 0; x < img.w; x++) {
      const k = y * img.w + (flip ? img.w - 1 - x : x)
      const o = (y * img.w + x) * 4
      const g = clamp01(lum[k] / max)
      if (pack === 'smoke') out.data.set([g, g, g, img.data[k * 4 + 3]], o) // real alpha, coloured: keep the shading
      else if (blend === 'add') out.data.set([g, g, g, g], o) // black background: brightness is everything
      else out.data.set([1, 1, 1, g], o)
    }
  return out
}

/** The beam: spark_07 (a horizontal crackling line) turned upright, over a soft band whose profile across the
 * width is circle_05's middle row (the soft glow dot, so it doesn't fade along the length). */
function kenneyBeam(zip, size) {
  const line = kenneyImage(zip, 'particle', 'spark_07', 'add')
  const band = kenneyImage(zip, 'particle', 'circle_05', 'add')
  const w = line.w
  const out = image(w, w)
  const mid = Math.floor(band.h / 2)
  for (let y = 0; y < w; y++)
    for (let x = 0; x < w; x++) {
      const crackle = line.data[(x * w + (w - 1 - y)) * 4] // rotated 90 degrees: the line runs top to bottom
      const soft = band.data[(mid * band.w + Math.floor((x / w) * band.w)) * 4]
      const g = Math.max(crackle, 0.6 * soft)
      out.data.set([g, g, g, g], (y * w + x) * 4)
    }
  return fit(out, size)
}

async function buildKenney(name, tex) {
  const [pack, ref] = KENNEY[name]
  const zip = await kenneyZip(pack)
  if (name === 'beam') return kenneyBeam(zip, tex.size)
  if (Array.isArray(ref)) {
    return sheet(tex.size, tex.sheet, (idx, cw) => fit(kenneyImage(zip, pack, ref[idx], tex.blend), cw))
  }
  return fit(kenneyImage(zip, pack, ref, tex.blend), tex.size)
}

// ---------------------------------------------------------------------------------------------- main
const only = process.argv.slice(2)
for (const set of FX_SETS) {
  if (only.length && !only.includes(set)) continue
  for (const [name, tex] of Object.entries(FX_TEXTURES)) {
    let img
    if (set === 'gen') {
      const out = GEN[name](tex.size, tex)
      img = out.data ? out : finish(out, tex.blend)
    } else if (set === 'kenney') {
      // Kenney has nothing like these two: the set uses the generated ones.
      if (KENNEY[name]) img = await buildKenney(name, tex)
      else {
        const out = GEN[name](tex.size, tex)
        img = out.data ? out : finish(out, tex.blend)
      }
    }
    else throw new Error(`No builder for set ${set}`)
    if (img.w !== tex.size || img.h !== tex.size) img = resize(img, tex.size, tex.size)
    writePng(join(OUT, set, `${name}.png`), img)
  }
  console.log(`[make-fx] wrote ${Object.keys(FX_TEXTURES).length} textures -> assets/textures/fx/${set}/`)
}
