// Synthesises every sound effect into assets/sfx/*.wav (22.05 kHz mono 16-bit). No downloads.
// Run: npm --prefix prototypes/storm-spire run sfx
// Clip lengths must match (or stay under) the `seconds` in src/sfx.ts.
import { mkdirSync, writeFileSync } from 'node:fs'

const RATE = 22050
const TAU = Math.PI * 2

// Deterministic noise so re-running gives identical files.
let seed = 4242
const noise = () => {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff
  return (seed / 0x7fffffff) * 2 - 1
}

function render(seconds, fn) {
  const n = Math.floor(seconds * RATE)
  const out = new Float32Array(n)
  for (let i = 0; i < n; i++) out[i] = fn(i / RATE, i)
  return out
}

/** One-pole low-pass over a buffer, in place. `cut` 0..1 (higher = brighter). */
function lowpass(buf, cut) {
  let y = 0
  for (let i = 0; i < buf.length; i++) buf[i] = y += (buf[i] - y) * cut
  return buf
}

/** Crude high-pass (first difference). */
function highpass(buf) {
  let prev = 0
  for (let i = 0; i < buf.length; i++) {
    const v = buf[i]
    buf[i] = v - prev
    prev = v
  }
  return buf
}

function normalize(buf, peak = 0.85) {
  let m = 0
  for (const v of buf) m = Math.max(m, Math.abs(v))
  if (m > 0) for (let i = 0; i < buf.length; i++) buf[i] *= peak / m
  return buf
}

function fadeEdges(buf, inS = 0.003, outS = 0.03) {
  const a = Math.floor(inS * RATE)
  const b = Math.floor(outS * RATE)
  for (let i = 0; i < a && i < buf.length; i++) buf[i] *= i / a
  for (let i = 0; i < b && i < buf.length; i++) buf[buf.length - 1 - i] *= i / b
  return buf
}

const chime = (t, f, decay) =>
  (Math.sin(TAU * f * t) + 0.5 * Math.sin(TAU * f * 2.76 * t) + 0.3 * Math.sin(TAU * f * 5.4 * t)) * Math.exp(-t * decay)
const noiseBuf = (s) => render(s, () => noise())
const env = (t, a, d) => Math.min(1, t / a) * Math.exp(-t * d)

const sounds = {
  // Spark Bolt cast: short bright zip, falling.
  spark: () =>
    render(0.22, (t) => {
      const f = 1800 - 5000 * t
      return (Math.sin(TAU * f * t) * 0.6 + noise() * 0.25) * env(t, 0.003, 18)
    }),
  // Spark hitting something: soft fiery thump.
  hit: () => {
    const n = lowpass(noiseBuf(0.18), 0.25)
    return render(0.18, (t, i) => (n[i] * 1.5 + Math.sin(TAU * 140 * t) * 0.6) * env(t, 0.002, 22))
  },
  // Crit: thump plus a bright bell ping.
  crit: () => {
    const n = lowpass(noiseBuf(0.38), 0.3)
    return render(0.38, (t, i) => n[i] * env(t, 0.002, 18) * 1.2 + chime(t, 1560, 9) * 0.5 + Math.sin(TAU * 110 * t) * env(t, 0.002, 14) * 0.5)
  },
  // Kindle Nova: a whoomph of fire with a rising crackle.
  nova: () => {
    const n = lowpass(noiseBuf(0.85), 0.12)
    normalize(n, 1)
    return render(0.85, (t, i) => {
      const crack = Math.abs(noise()) > 0.985 ? noise() : 0
      return n[i] * env(t, 0.04, 3.5) + Math.sin(TAU * (70 + 60 * t) * t) * env(t, 0.01, 5) * 0.6 + crack * 0.6 * Math.exp(-t * 3)
    })
  },
  // Snuff Ward up: glassy shimmer.
  ward: () =>
    render(0.48, (t) => (chime(t, 880, 6) * 0.4 + chime(t, 1320, 7) * 0.3) * (1 + 0.3 * Math.sin(TAU * 24 * t)) * Math.min(1, t / 0.02)),
  // Parry: metallic clang + rising zap.
  parry: () =>
    render(0.88, (t) => {
      const zap = Math.sin(TAU * (500 + 2600 * t) * t) * Math.exp(-t * 7) * 0.4
      return chime(t, 660, 4) * 0.5 + chime(t, 1650, 5.5) * 0.4 + noise() * Math.exp(-t * 40) * 0.5 + zap
    }),
  // Flame Lance charging: rising hum.
  charge: () =>
    render(1.38, (t) => {
      const f = 120 + 420 * (t / 1.38) ** 1.4
      const saw = ((t * f) % 1) * 2 - 1
      return (saw * 0.4 + Math.sin(TAU * f * 2 * t) * 0.3 + noise() * 0.1) * Math.min(1, t / 0.05) * (0.3 + 0.7 * (t / 1.38))
    }),
  // Flame Lance release: roaring blast.
  lance: () => {
    const n = lowpass(noiseBuf(0.78), 0.2)
    normalize(n, 1)
    return render(0.78, (t, i) => n[i] * env(t, 0.005, 4) + Math.sin(TAU * (300 - 200 * t) * t) * env(t, 0.003, 6) * 0.6)
  },
  // Ember Dash: whoosh.
  dash: () => {
    const n = lowpass(noiseBuf(0.43), 0.15)
    normalize(n, 1)
    return render(0.43, (t, i) => n[i] * Math.sin(Math.PI * (t / 0.43)) ** 1.2)
  },
  // Sunflare: descending shimmer into a big boom.
  sunflare: () => {
    const boom = lowpass(noiseBuf(1.78), 0.05)
    normalize(boom, 1)
    return render(1.78, (t, i) => {
      const fall = t < 0.8 ? chime(t, 1800 - 1200 * t, 1.5) * 0.4 * (t / 0.8) : 0
      const b = t >= 0.8 ? boom[i] * Math.exp(-(t - 0.8) * 2.2) * 1.2 + Math.sin(TAU * 55 * t) * Math.exp(-(t - 0.8) * 3) * 0.8 : 0
      return fall + b
    })
  },
  // Generic telegraph: two quick warning tones.
  warn: () =>
    render(0.48, (t) => {
      const f = t < 0.2 ? 740 : 990
      const tt = t < 0.2 ? t : t - 0.24
      return tt >= 0 ? Math.sign(Math.sin(TAU * f * tt)) * 0.35 * Math.exp(-tt * 9) + Math.sin(TAU * f * tt) * 0.3 * Math.exp(-tt * 9) : 0
    }),
  // Glob thrown: low wobbling whoosh.
  glob: () => {
    const n = lowpass(noiseBuf(0.58), 0.08)
    normalize(n, 1)
    return render(0.58, (t, i) => (n[i] * 0.8 + Math.sin(TAU * (160 + 40 * Math.sin(TAU * 9 * t)) * t) * 0.4) * Math.sin(Math.PI * (t / 0.58)))
  },
  // Flame sweep: roaring fire (2.2 s, replayed while the beam turns).
  sweep: () => {
    const n = lowpass(noiseBuf(2.18), 0.1)
    normalize(n, 1)
    return render(2.18, (t, i) => {
      const crack = Math.abs(noise()) > 0.99 ? noise() * 0.5 : 0
      return (n[i] * (0.8 + 0.2 * Math.sin(TAU * 3 * t)) + crack) * Math.min(1, t / 0.1) * Math.min(1, (2.18 - t) / 0.15)
    })
  },
  // Wicklings climbing out: squeaky chirps.
  brood: () =>
    render(0.78, (t) => {
      let v = 0
      for (let k = 0; k < 3; k++) {
        const s = t - k * 0.18
        if (s > 0) v += Math.sin(TAU * (900 + 900 * s) * s) * Math.exp(-s * 14) * 0.5
      }
      return v
    }),
  // Fuse hiss.
  hiss: () => {
    const n = highpass(noiseBuf(0.98))
    return render(0.98, (t, i) => n[i] * Math.min(1, t / 0.05) * (0.6 + 0.4 * (t / 0.98)))
  },
  // Wickling pop / burst.
  pop: () => {
    const n = lowpass(noiseBuf(0.48), 0.3)
    return render(0.48, (t, i) => n[i] * env(t, 0.001, 12) * 1.3 + Math.sin(TAU * (400 - 600 * t) * t) * env(t, 0.001, 16) * 0.6)
  },
  // Slam: deep boom.
  slam: () => {
    const n = lowpass(noiseBuf(1.38), 0.04)
    normalize(n, 1)
    return render(1.38, (t, i) => n[i] * env(t, 0.005, 2.6) + Math.sin(TAU * (60 - 20 * t) * t) * env(t, 0.003, 3) * 0.9)
  },
  // You got hurt: buzzy square thud.
  hurt: () =>
    render(0.38, (t) => {
      const f = 120 - 70 * t
      return (Math.sign(Math.sin(TAU * f * t)) * 0.5 + noise() * 0.4) * Math.exp(-t * 8)
    }),
  // Level up: bright rising arpeggio.
  levelup: () =>
    render(1.38, (t) => {
      const notes = [523.3, 659.3, 784, 1046.5, 1318.5]
      let v = 0
      notes.forEach((f, k) => {
        const s = t - k * 0.09
        if (s > 0) v += chime(s, f, 3.2) * 0.32
      })
      return v
    }),
  // Talent picked: two-note confirm.
  pick: () => render(0.58, (t) => chime(t, 784, 6) * 0.45 + (t > 0.1 ? chime(t - 0.1, 1175, 6) * 0.45 : 0)),
  // Phase change: rumble + rising tone.
  phase: () => {
    const rumble = lowpass(noiseBuf(1.98), 0.03)
    normalize(rumble, 1)
    return render(1.98, (t, i) => {
      const tone = Math.sin(TAU * (90 + 70 * t) * t) * 0.5 + Math.sin(TAU * (180 + 140 * t) * t) * 0.2
      return (tone + rumble[i] * 0.6) * Math.min(1, t / 0.2) * Math.exp(-t * 0.9)
    })
  },
  // Overload: the eye stalls (falling whoosh + sizzle).
  overload: () => {
    const n = lowpass(noiseBuf(1.38), 0.12)
    normalize(n, 1)
    const h = highpass(noiseBuf(1.38))
    return render(1.38, (t, i) => n[i] * Math.exp(-t * 3) + h[i] * 0.4 * Math.exp(-t * 1.5) * Math.min(1, t / 0.2) + Math.sin(TAU * (300 - 200 * t) * t) * 0.3 * Math.exp(-t * 3))
  },
  // Stomp on a rune: heavy thud and a crack.
  stomp: () => {
    const n = lowpass(noiseBuf(0.78), 0.08)
    normalize(n, 1)
    const c = highpass(noiseBuf(0.78))
    return render(0.78, (t, i) => n[i] * env(t, 0.002, 6) + c[i] * env(t, 0.001, 25) * 0.8 + Math.sin(TAU * 70 * t) * env(t, 0.002, 7) * 0.8)
  },
  // Tonic drunk: glug + chime.
  tonic: () =>
    render(0.68, (t) => {
      let v = 0
      for (let k = 0; k < 3; k++) {
        const s = t - k * 0.11
        if (s > 0) v += Math.sin(TAU * (260 + 120 * k) * s) * Math.exp(-s * 18) * 0.5
      }
      return v + (t > 0.3 ? chime(t - 0.3, 1046.5, 6) * 0.35 : 0)
    }),
  // Loot dropped: sparkle.
  loot: () => render(0.48, (t) => chime(t, 1568, 8) * 0.4 + (t > 0.08 ? chime(t - 0.08, 2093, 9) * 0.35 : 0)),
  // Countdown tick (last 10 s).
  tick: () => render(0.14, (t) => Math.sin(TAU * 1200 * t) * Math.exp(-t * 30)),
  // Win: warm arpeggio up.
  win: () =>
    render(2.58, (t) => {
      const notes = [392, 493.9, 587.3, 784, 987.8, 1174.7]
      let v = 0
      notes.forEach((f, k) => {
        const s = t - k * 0.17
        if (s > 0) v += chime(s, f, 2) * 0.3
      })
      return v
    }),
  // Lose: slow descending tone with grit.
  lose: () =>
    render(1.78, (t) => {
      const f = 330 * Math.pow(0.35, t / 1.78)
      return (Math.sin(TAU * f * t) * 0.6 + Math.sin(TAU * f * 1.5 * t) * 0.25 + noise() * 0.08) * Math.exp(-t * 1.2)
    }),
  // Thunder: a sharp crack into a long low rumble.
  thunder: () => {
    const n = lowpass(noiseBuf(1.38), 0.05)
    normalize(n, 1)
    const c = highpass(noiseBuf(1.38))
    return render(1.38, (t, i) => c[i] * env(t, 0.001, 38) * 0.9 + n[i] * env(t, 0.03, 2.4) * 1.2 + Math.sin(TAU * (48 - 10 * t) * t) * env(t, 0.02, 2.8) * 0.7)
  },
  // Reflect: a bright metallic ping with a quick upward sweep.
  reflect: () => render(0.58, (t) => chime(t, 1320 + 900 * Math.min(t, 0.08) / 0.08, 6) * 0.45 + Math.sin(TAU * (700 + 5000 * t) * t) * env(t, 0.001, 30) * 0.3),
  // Shatter: glass breaking, a burst of bright noise plus falling chimes.
  shatter: () => {
    const n = highpass(noiseBuf(0.68))
    return render(0.68, (t, i) => {
      let v = n[i] * env(t, 0.001, 9) * 0.8
      for (let k = 0; k < 5; k++) {
        const s = t - k * 0.05
        if (s > 0) v += chime(s, 2200 + k * 530, 12) * 0.18
      }
      return v
    })
  },
  // Thunderclap: a flat crack and a boom.
  clap: () => {
    const n = lowpass(noiseBuf(0.98), 0.12)
    normalize(n, 1)
    const c = highpass(noiseBuf(0.98))
    return render(0.98, (t, i) => c[i] * env(t, 0.001, 30) * 0.9 + n[i] * env(t, 0.004, 4) * 1.1 + Math.sin(TAU * (90 - 50 * t) * t) * env(t, 0.003, 5) * 0.9)
  },
  // Skyfall: a rising whine with a growing shimmer.
  skyfall: () =>
    render(1.78, (t) => {
      const k = t / 1.78
      const f = 220 + 1500 * k * k
      return (Math.sin(TAU * f * t) * 0.5 + Math.sin(TAU * f * 1.5 * t) * 0.25 + noise() * 0.12 * k) * (0.15 + 0.85 * k)
    }),
  // Gust: wind, a swell of filtered noise.
  gust: () => {
    const n = lowpass(noiseBuf(1.58), 0.07)
    normalize(n, 1)
    return render(1.58, (t, i) => n[i] * Math.sin(Math.PI * (t / 1.58)) * (0.8 + 0.2 * Math.sin(TAU * 5 * t)))
  },
  // Vent: a short rising whoosh of air.
  vent: () => {
    const n = lowpass(noiseBuf(0.68), 0.12)
    normalize(n, 1)
    return render(0.68, (t, i) => n[i] * Math.sin(Math.PI * Math.pow(t / 0.68, 0.7)) * 0.9 + Math.sin(TAU * (180 + 500 * t) * t) * 0.15 * Math.sin(Math.PI * (t / 0.68)))
  },
  // Crackle: the tier charging, a patter of electric snaps over a hum.
  crackle: () =>
    render(0.88, (t) => {
      const snap = Math.abs(noise()) > 0.985 ? noise() : 0
      return snap * 0.9 + Math.sin(TAU * 110 * t) * 0.12 * Math.sin(Math.PI * (t / 0.88))
    }),
  // Shardling: a cluster of glassy chimes (spawn, fuse).
  chime: () => render(0.58, (t) => chime(t, 1568, 7) * 0.4 + (t > 0.06 ? chime(t - 0.06, 2093, 8) * 0.3 : 0) + (t > 0.13 ? chime(t - 0.13, 2637, 9) * 0.25 : 0))
}

function wav(samples) {
  const n = samples.length
  const buf = Buffer.alloc(44 + n * 2)
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8)
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22)
  buf.writeUInt32LE(RATE, 24); buf.writeUInt32LE(RATE * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34)
  buf.write('data', 36); buf.writeUInt32LE(n * 2, 40)
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), 44 + i * 2)
  return buf
}

const dir = new URL('../assets/sfx/', import.meta.url)
mkdirSync(dir, { recursive: true })
let total = 0
for (const [name, make] of Object.entries(sounds)) {
  const s = fadeEdges(normalize(make()))
  const b = wav(s)
  total += b.length
  writeFileSync(new URL(`${name}.wav`, dir), b)
  console.log(`assets/sfx/${name}.wav  ${(s.length / RATE).toFixed(2)} s  ${(b.length / 1024).toFixed(0)} KB`)
}
console.log(`total ${(total / 1024).toFixed(0)} KB`)
