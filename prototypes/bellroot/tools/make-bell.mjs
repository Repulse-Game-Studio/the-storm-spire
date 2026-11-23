// Synthesises assets/bell.wav: a 4.5 s bronze bell toll (inharmonic partials, long decay).
import { mkdirSync, writeFileSync } from 'node:fs'

const RATE = 22050
const SECONDS = 4.5
const n = Math.floor(SECONDS * RATE)
const out = new Float32Array(n)
const F = 196 // fundamental (G3)
// [ratio, amplitude, decay per second] — classic church-bell partials: hum, prime, tierce, quint, nominal…
const partials = [
  [0.5, 0.5, 0.6],
  [1, 0.6, 0.9],
  [1.183, 0.35, 1.2],
  [1.506, 0.25, 1.5],
  [2, 0.4, 1.8],
  [2.514, 0.18, 2.6],
  [2.662, 0.15, 3],
  [3.011, 0.12, 3.5],
  [4.166, 0.08, 5]
]
for (let i = 0; i < n; i++) {
  const t = i / RATE
  const strike = Math.min(1, t / 0.004)
  let v = 0
  for (const [r, a, d] of partials) v += Math.sin(2 * Math.PI * F * r * t + r) * a * Math.exp(-t * d)
  out[i] = v * strike * 0.45
}
const buf = Buffer.alloc(44 + n * 2)
buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8)
buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22)
buf.writeUInt32LE(RATE, 24); buf.writeUInt32LE(RATE * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34)
buf.write('data', 36); buf.writeUInt32LE(n * 2, 40)
for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, out[i])) * 32767), 44 + i * 2)
mkdirSync(new URL('../assets/', import.meta.url), { recursive: true })
writeFileSync(new URL('../assets/bell.wav', import.meta.url), buf)
console.log(`assets/bell.wav: ${SECONDS}s, ${(buf.length / 1024).toFixed(0)} KB`)
