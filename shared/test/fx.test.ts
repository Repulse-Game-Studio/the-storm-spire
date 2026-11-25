// The effect recipes (fx.ts) against the explorer's limits and the textures make-fx builds.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { FX, FX_DECALS, FX_SETS, FX_TEXTURES, peakParticles } from '../src/spire/fx.ts'

const ASSETS = join(import.meta.dirname, '../../assets')
const pngSize = (file: string) => {
  const b = readFileSync(file)
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) }
}

test('fx: every texture exists in every set at its size (a power of two, at most 1024)', () => {
  for (const set of FX_SETS)
    for (const [name, tex] of Object.entries(FX_TEXTURES)) {
      const { w, h } = pngSize(join(ASSETS, 'textures/fx', set, `${name}.png`))
      assert.equal(w, tex.size, `${set}/${name} width`)
      assert.equal(h, tex.size, `${set}/${name} height`)
      assert.ok(tex.size <= 1024 && (tex.size & (tex.size - 1)) === 0, `${name}: power of two`)
      if ('sheet' in tex) assert.equal(tex.size % tex.sheet.x, 0, `${name}: sheet cells are whole pixels`)
    }
})

test('fx: one of every effect alive at once stays under the ~1000 particle scene cap with room to spare', () => {
  const peak = Object.values(FX).reduce((s, e) => s + peakParticles(e), 0)
  assert.ok(peak <= 600, `peak ${peak}`)
})

test('fx: recipes are sane (bursts or loops, positive lives and sizes, spins under 180 deg/s)', () => {
  for (const [name, e] of Object.entries(FX)) {
    const fx = e as (typeof FX)[keyof typeof FX] & { burst?: number; rate?: number; spin?: number }
    assert.ok((fx.burst !== undefined) !== (fx.rate !== undefined), `${name}: exactly one of burst / rate`)
    assert.ok(fx.life > 0 && fx.size[0] > 0 && fx.size[1] >= fx.size[0], `${name}: life and size`)
    assert.ok(peakParticles(fx) <= fx.max, `${name}: max`)
    assert.ok(Math.abs(fx.spin ?? 0) < 180, `${name}: spin`)
  }
  for (const [name, d] of Object.entries(FX_DECALS)) assert.ok(d.seconds > 0 && d.to > 0 && d.alpha <= 1, name)
})
