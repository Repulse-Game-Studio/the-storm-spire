// Tiny PNG reader/writer and image helpers for the asset tools (no dependencies, like glb.mjs).
//
//   readPng(buf)            -> { w, h, data: Float32Array RGBA 0..1 }   (8-bit greyscale/RGB/palette/GA/RGBA, non-interlaced)
//   writePng(file, img)     -> writes an 8-bit RGBA PNG
//   image(w, h)             -> a blank RGBA image
//   resize(img, w, h)       -> area-averaged (box filter) resample, good for downscaling
//   fit(img, size)          -> the image scaled to fit a size x size square, centred, transparent padding
//   blit(dst, src, x, y)    -> copies src into dst at (x, y)
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { deflateSync, inflateSync } from 'node:zlib'

const CRC_TABLE = new Uint32Array(256).map((_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
function crc32(buf) {
  let c = 0xffffffff
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}

export const image = (w, h) => ({ w, h, data: new Float32Array(w * h * 4) })

export function readPng(buf) {
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error('not a PNG')
  let off = 8
  let w = 0, h = 0, depth = 0, type = 0, interlace = 0
  let palette = null, trns = null
  const idat = []
  while (off < buf.length) {
    const len = buf.readUInt32BE(off)
    const t = buf.toString('ascii', off + 4, off + 8)
    const d = buf.subarray(off + 8, off + 8 + len)
    if (t === 'IHDR') {
      w = d.readUInt32BE(0)
      h = d.readUInt32BE(4)
      depth = d[8]
      type = d[9]
      interlace = d[12]
    } else if (t === 'PLTE') palette = d
    else if (t === 'tRNS') trns = d
    else if (t === 'IDAT') idat.push(d)
    else if (t === 'IEND') break
    off += 12 + len
  }
  if (depth !== 8) throw new Error(`PNG bit depth ${depth} not supported`)
  if (interlace) throw new Error('interlaced PNG not supported')
  const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type]
  if (!ch) throw new Error(`PNG colour type ${type} not supported`)
  const raw = inflateSync(Buffer.concat(idat))
  const stride = w * ch
  const px = Buffer.alloc(stride * h)
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)]
    const src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1))
    const row = px.subarray(y * stride, (y + 1) * stride)
    const prev = y ? px.subarray((y - 1) * stride, y * stride) : null
    for (let i = 0; i < stride; i++) {
      const a = i >= ch ? row[i - ch] : 0
      const b = prev ? prev[i] : 0
      const c = prev && i >= ch ? prev[i - ch] : 0
      let v = src[i]
      if (f === 1) v += a
      else if (f === 2) v += b
      else if (f === 3) v += (a + b) >> 1
      else if (f === 4) {
        const p = a + b - c
        const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c)
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c
      }
      row[i] = v & 0xff
    }
  }
  const img = image(w, h)
  for (let i = 0; i < w * h; i++) {
    let r, g, b, al = 255
    const s = i * ch
    if (type === 0) {
      r = g = b = px[s]
    } else if (type === 2) {
      r = px[s]; g = px[s + 1]; b = px[s + 2]
    } else if (type === 3) {
      const k = px[s]
      r = palette[k * 3]; g = palette[k * 3 + 1]; b = palette[k * 3 + 2]
      if (trns && k < trns.length) al = trns[k]
    } else if (type === 4) {
      r = g = b = px[s]; al = px[s + 1]
    } else {
      r = px[s]; g = px[s + 1]; b = px[s + 2]; al = px[s + 3]
    }
    img.data.set([r / 255, g / 255, b / 255, al / 255], i * 4)
  }
  return img
}

export function writePng(file, img) {
  const { w, h, data } = img
  const raw = Buffer.alloc((w * 4 + 1) * h)
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0
    for (let x = 0; x < w * 4; x++) {
      const v = data[y * w * 4 + x]
      raw[y * (w * 4 + 1) + 1 + x] = Math.round(Math.min(1, Math.max(0, v)) * 255)
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8
  ihdr[9] = 6 // RGBA
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ])
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, png)
}

/** Area-averaged resample (each output pixel averages the source pixels it covers). */
export function resize(img, w, h) {
  const out = image(w, h)
  const sx = img.w / w, sy = img.h / h
  for (let y = 0; y < h; y++) {
    const y0 = y * sy, y1 = y0 + sy
    for (let x = 0; x < w; x++) {
      const x0 = x * sx, x1 = x0 + sx
      const acc = [0, 0, 0, 0]
      let wsum = 0
      for (let yy = Math.floor(y0); yy < Math.min(img.h, Math.ceil(y1)); yy++) {
        const wy = Math.min(y1, yy + 1) - Math.max(y0, yy)
        for (let xx = Math.floor(x0); xx < Math.min(img.w, Math.ceil(x1)); xx++) {
          const wt = wy * (Math.min(x1, xx + 1) - Math.max(x0, xx))
          const o = (yy * img.w + xx) * 4
          for (let c = 0; c < 4; c++) acc[c] += img.data[o + c] * wt
          wsum += wt
        }
      }
      out.data.set(acc.map((v) => v / wsum), (y * w + x) * 4)
    }
  }
  return out
}

export function blit(dst, src, ox, oy) {
  for (let y = 0; y < src.h; y++) {
    const dy = y + oy
    if (dy < 0 || dy >= dst.h) continue
    for (let x = 0; x < src.w; x++) {
      const dx = x + ox
      if (dx < 0 || dx >= dst.w) continue
      for (let c = 0; c < 4; c++) dst.data[(dy * dst.w + dx) * 4 + c] = src.data[(y * src.w + x) * 4 + c]
    }
  }
}

/** Scale to fit inside a size x size square (keeping the aspect), centred on a transparent background. */
export function fit(img, size) {
  const k = size / Math.max(img.w, img.h)
  const w = Math.max(1, Math.round(img.w * k)), h = Math.max(1, Math.round(img.h * k))
  const out = image(size, size)
  blit(out, resize(img, w, h), Math.floor((size - w) / 2), Math.floor((size - h) / 2))
  return out
}
