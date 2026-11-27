#!/usr/bin/env node
// Builds the swamp water's two textures (looks.ts `water`, platforms/dcl/src/looks.ts): a scene can't have its own
// shader, so the water is the standard PBR material with these, scrolled slowly (Tween.setTextureMoveContinuous):
//
//   assets/textures/water/mud.png      Murky brown-green, in soft blotches: the water's colour (the material makes it
//                                      see-through, so the bed's depth gradient still shows under it).
//   assets/textures/water/ripples.png  A normal map of small, uneven ripples: the light glints off them as they drift.
//
// Both tile seamlessly: every wave in them has a whole number of periods across the tile.
// Run: npm run water (or node tools/make-water.mjs)
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { image, writePng } from './png.mjs'

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'textures', 'water')
const N = 256
const TAU = Math.PI * 2

// Deterministic waves: integer frequencies (fx, fy) keep the tile seamless.
let seed = 4242
const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff)
const waves = (count, fMin, fMax, ampFall) =>
  Array.from({ length: count }, () => {
    let fx = 0, fy = 0
    while (fx === 0 && fy === 0) {
      fx = Math.round((rnd() * 2 - 1) * fMax)
      fy = Math.round((rnd() * 2 - 1) * fMax)
    }
    const f = Math.hypot(fx, fy)
    if (f < fMin) fx = Math.sign(fx || 1) * fMin
    return { fx, fy, ph: rnd() * TAU, a: 1 / Math.pow(Math.max(1, Math.hypot(fx, fy)), ampFall) }
  })
const field = (ws) => (u, v) => ws.reduce((s, w) => s + w.a * Math.sin(TAU * (w.fx * u + w.fy * v) + w.ph), 0)

// ---- The colour: slow blotches between murky shades ----
const blot = field(waves(10, 1, 4, 0.8))
const mud = image(N, N)
const lo = [0x2a, 0x30, 0x1e], hi = [0x45, 0x42, 0x28] // dark olive-brown to a muddier, lighter brown
let bmin = Infinity, bmax = -Infinity
const bv = new Float32Array(N * N)
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
  const t = blot(x / N, y / N)
  bv[y * N + x] = t
  bmin = Math.min(bmin, t)
  bmax = Math.max(bmax, t)
}
for (let i = 0; i < N * N; i++) {
  const t = (bv[i] - bmin) / (bmax - bmin)
  const k = t * t * (3 - 2 * t) // soft, not banded
  mud.data.set([0, 1, 2].map((c) => (lo[c] + (hi[c] - lo[c]) * k) / 255).concat(1), i * 4)
}
writePng(join(OUT, 'mud.png'), mud)

// ---- The ripples: a height field of many small waves, turned into a normal map ----
const rip = field(waves(28, 3, 14, 1.15))
const h = new Float32Array(N * N)
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) h[y * N + x] = rip(x / N, y / N)
const at = (x, y) => h[((y + N) % N) * N + ((x + N) % N)]
let gmax = 0
const grad = []
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
  const dx = (at(x + 1, y) - at(x - 1, y)) / 2, dy = (at(x, y + 1) - at(x, y - 1)) / 2
  grad.push([dx, dy])
  gmax = Math.max(gmax, Math.hypot(dx, dy))
}
const STRENGTH = 0.55 // how steep the steepest ripple is (1 = 45 degrees): gentle, or the water reads as chrome
const nrm = image(N, N)
grad.forEach(([dx, dy], i) => {
  const nx = (-dx / gmax) * STRENGTH, ny = (-dy / gmax) * STRENGTH, l = Math.hypot(nx, ny, 1)
  nrm.data.set([(nx / l) * 0.5 + 0.5, (ny / l) * 0.5 + 0.5, (1 / l) * 0.5 + 0.5, 1], i * 4)
})
writePng(join(OUT, 'ripples.png'), nrm)
console.log(`water textures -> ${OUT} (mud.png, ripples.png, ${N}x${N}, seamless)`)
