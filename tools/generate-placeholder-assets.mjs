#!/usr/bin/env node
// Generates the placeholder assets in assets/ (floor texture, sky, marker model,
// telegraph markers).
// Re-run with `npm run assets:placeholders`. Replace the files with real art
// whenever you like; keep the same paths or update shared/src/assets.ts.
import { Document, NodeIO } from '@gltf-transform/core'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateSync } from 'node:zlib'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets')

// ---------- PNG writer (RGB, no dependencies) ----------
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
function writePng(file, width, height, pixel) {
  const raw = Buffer.alloc((width * 3 + 1) * height)
  for (let y = 0; y < height; y++) {
    raw[y * (width * 3 + 1)] = 0
    for (let x = 0; x < width; x++) {
      const [r, g, b] = pixel(x, y)
      const o = y * (width * 3 + 1) + 1 + x * 3
      raw[o] = r
      raw[o + 1] = g
      raw[o + 2] = b
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 2 // RGB
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ])
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, png)
  console.log('wrote', file)
}

const lerp = (a, b, t) => a + (b - a) * t
const mix = (c1, c2, t) => c1.map((v, i) => Math.round(lerp(v, c2[i], Math.min(1, Math.max(0, t)))))

// ---------- Floor: 1024 px = one 16 m parcel, 1 m grid, 4 m major lines ----------
const FLOOR = 1024
const PX_PER_M = FLOOR / 16
writePng(join(ROOT, 'textures/floor.png'), FLOOR, FLOOR, (x, y) => {
  const base = [86, 104, 76]
  const n = ((x * 73856093) ^ (y * 19349663)) % 7 // cheap noise
  let c = base.map((v) => v + n - 3)
  const mx = x % PX_PER_M
  const my = y % PX_PER_M
  if (mx < 2 || my < 2) c = [70, 86, 62]
  if (x % (PX_PER_M * 4) < 4 || y % (PX_PER_M * 4) < 4) c = [58, 72, 52]
  if (x < 8 || y < 8 || x >= FLOOR - 8 || y >= FLOOR - 8) c = [200, 190, 120]
  return c
})

// ---------- Sky: 2048×1024 equirectangular gradient (top row = zenith) ----------
const ZENITH = [70, 130, 210]
const HORIZON = [200, 222, 245]
const GROUND = [110, 120, 110]
writePng(join(ROOT, 'sky/sky.png'), 2048, 1024, (_x, y) => {
  const v = y / 1023 // 0 = zenith, 0.5 = horizon, 1 = nadir
  if (v < 0.5) return mix(ZENITH, HORIZON, Math.pow(v / 0.5, 2.2))
  return mix(HORIZON, GROUND, (v - 0.5) / 0.1)
})

// ---------- Marker model: base + pole + yellow "nose" pointing along +Z ----------
const doc = new Document()
const buffer = doc.createBuffer()
const scene = doc.createScene('marker')
const root = doc.createNode('marker')
scene.addChild(root)

function material(name, rgb) {
  return doc.createMaterial(name).setBaseColorFactor([...rgb, 1]).setRoughnessFactor(0.6).setMetallicFactor(0)
}

function box(name, [sx, sy, sz], [cx, cy, cz], mat) {
  const faces = [
    [[1, 0, 0], [0, 0, -1], [0, 1, 0]],
    [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
    [[0, 1, 0], [1, 0, 0], [0, 0, -1]],
    [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]],
    [[0, 0, -1], [-1, 0, 0], [0, 1, 0]]
  ]
  const pos = []
  const nor = []
  const idx = []
  for (const [n, u, v] of faces) {
    const i0 = pos.length / 3
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      pos.push(
        cx + (n[0] + u[0] * a + v[0] * b) * sx * 0.5,
        cy + (n[1] + u[1] * a + v[1] * b) * sy * 0.5,
        cz + (n[2] + u[2] * a + v[2] * b) * sz * 0.5
      )
      nor.push(...n)
    }
    idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3)
  }
  const prim = doc
    .createPrimitive()
    .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(pos)).setBuffer(buffer))
    .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(new Float32Array(nor)).setBuffer(buffer))
    .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(idx)).setBuffer(buffer))
    .setMaterial(mat)
  root.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(prim)))
}

box('base', [0.8, 0.2, 0.8], [0, 0.1, 0], material('grey', [0.35, 0.35, 0.4]))
box('pole', [0.12, 1.4, 0.12], [0, 0.9, 0], material('white', [0.95, 0.95, 0.95]))
box('nose', [0.2, 0.2, 0.6], [0, 1.4, 0.36], material('yellow', [1, 0.8, 0.05]))

const glb = join(ROOT, 'models/marker.glb')
mkdirSync(dirname(glb), { recursive: true })
await new NodeIO().write(glb, doc)
console.log('wrote', glb)

// ---------- Telegraph markers: flat, unit radius, facing up, centred on the origin ----------
// One file per shape and look. Shared code scales them to the attack's size:
//   base  = the full danger area, dim
//   fill  = grows from the centre over the wind-up
//   flash = shown for a moment at impact
// The arc is a 120° slice centred on +Z (the model's forward).
const LOOKS = {
  base: { rgb: [0.55, 0.04, 0.02], alpha: 0.35 },
  fill: { rgb: [1.0, 0.25, 0.05], alpha: 0.55 },
  flash: { rgb: [1.0, 0.85, 0.4], alpha: 0.85 }
}

function fanGlb(name, fromDeg, toDeg, segments, look) {
  const d = new Document()
  const buf = d.createBuffer()
  const pos = [0, 0, 0]
  const nor = [0, 1, 0]
  const idx = []
  for (let i = 0; i <= segments; i++) {
    const a = ((fromDeg + ((toDeg - fromDeg) * i) / segments) * Math.PI) / 180
    pos.push(Math.sin(a), 0, Math.cos(a))
    nor.push(0, 1, 0)
    if (i > 0) idx.push(0, i, i + 1)
  }
  const mat = d
    .createMaterial(`telegraph-${look}`)
    .setBaseColorFactor([...LOOKS[look].rgb, LOOKS[look].alpha])
    .setEmissiveFactor(LOOKS[look].rgb)
    .setAlphaMode('BLEND')
    .setDoubleSided(true)
    .setRoughnessFactor(1)
    .setMetallicFactor(0)
  const prim = d
    .createPrimitive()
    .setAttribute('POSITION', d.createAccessor().setType('VEC3').setArray(new Float32Array(pos)).setBuffer(buf))
    .setAttribute('NORMAL', d.createAccessor().setType('VEC3').setArray(new Float32Array(nor)).setBuffer(buf))
    .setIndices(d.createAccessor().setType('SCALAR').setArray(new Uint16Array(idx)).setBuffer(buf))
    .setMaterial(mat)
  const node = d.createNode(name).setMesh(d.createMesh(name).addPrimitive(prim))
  d.createScene(name).addChild(node)
  return d
}

for (const look of Object.keys(LOOKS)) {
  for (const [shape, from, to, segs] of [
    ['disc', -180, 180, 48],
    ['arc120', -60, 60, 20]
  ]) {
    const file = join(ROOT, `models/telegraph/${shape}-${look}.glb`)
    mkdirSync(dirname(file), { recursive: true })
    await new NodeIO().write(file, fanGlb(`${shape}-${look}`, from, to, segs, look))
    console.log('wrote', file)
  }
}
