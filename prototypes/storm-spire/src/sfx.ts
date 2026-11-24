// Sound effects: generated .wav files (tools/make-sfx.mjs) on global AudioSources.
// Each sound gets a few "voices" (entities) used round-robin, and every voice is switched off when
// its clip ends, so the next play is a real playing:false → true change for the client.
import { AudioSource, engine, Entity } from '@dcl/sdk/ecs'
import { after, place, v3 } from './lib'
import { CENTER } from './layout'

// seconds must match (or exceed) the generated clip length in tools/make-sfx.mjs.
const SOUNDS = {
  spark: { seconds: 0.25, volume: 0.45, voices: 3 },
  hit: { seconds: 0.2, volume: 0.6, voices: 3 },
  crit: { seconds: 0.4, volume: 0.8, voices: 2 },
  nova: { seconds: 0.9, volume: 0.9, voices: 1 },
  ward: { seconds: 0.5, volume: 0.7, voices: 1 },
  parry: { seconds: 0.9, volume: 1, voices: 2 },
  charge: { seconds: 1.4, volume: 0.6, voices: 1 },
  lance: { seconds: 0.8, volume: 1, voices: 1 },
  dash: { seconds: 0.45, volume: 0.8, voices: 1 },
  sunflare: { seconds: 1.8, volume: 1, voices: 1 },
  warn: { seconds: 0.5, volume: 0.7, voices: 2 },
  glob: { seconds: 0.6, volume: 0.8, voices: 2 },
  sweep: { seconds: 2.2, volume: 0.9, voices: 1 },
  brood: { seconds: 0.8, volume: 0.7, voices: 1 },
  hiss: { seconds: 1.0, volume: 0.6, voices: 2 },
  pop: { seconds: 0.5, volume: 0.8, voices: 3 },
  slam: { seconds: 1.4, volume: 1, voices: 2 },
  hurt: { seconds: 0.4, volume: 1, voices: 1 },
  levelup: { seconds: 1.4, volume: 1, voices: 1 },
  pick: { seconds: 0.6, volume: 0.9, voices: 1 },
  phase: { seconds: 2.0, volume: 1, voices: 1 },
  overload: { seconds: 1.4, volume: 1, voices: 1 },
  stomp: { seconds: 0.8, volume: 1, voices: 2 },
  tonic: { seconds: 0.7, volume: 0.9, voices: 1 },
  loot: { seconds: 0.5, volume: 0.8, voices: 1 },
  tick: { seconds: 0.15, volume: 0.7, voices: 1 },
  win: { seconds: 2.6, volume: 1, voices: 1 },
  lose: { seconds: 1.8, volume: 1, voices: 1 },
  chime: { seconds: 0.6, volume: 0.7, voices: 2 },
  thunder: { seconds: 1.4, volume: 1, voices: 2 },
  reflect: { seconds: 0.6, volume: 0.9, voices: 2 },
  shatter: { seconds: 0.7, volume: 0.8, voices: 2 },
  clap: { seconds: 1.0, volume: 1, voices: 2 },
  skyfall: { seconds: 1.8, volume: 1, voices: 1 },
  gust: { seconds: 1.6, volume: 0.8, voices: 1 },
  vent: { seconds: 0.7, volume: 0.6, voices: 2 },
  crackle: { seconds: 0.9, volume: 0.6, voices: 1 }
}
export type Sound = keyof typeof SOUNDS

const voices = new Map<Sound, { list: Entity[]; next: number; gen: number[] }>()
export const sfxState = { muted: false }

export function setupSfx() {
  for (const name of Object.keys(SOUNDS) as Sound[]) {
    const def = SOUNDS[name]
    const list: Entity[] = []
    for (let i = 0; i < def.voices; i++) {
      const e = engine.addEntity()
      place(e, v3(CENTER.x, 2, CENTER.z), v3(1, 1, 1))
      AudioSource.create(e, { audioClipUrl: url(name), playing: false, loop: false, volume: def.volume, global: true })
      list.push(e)
    }
    voices.set(name, { list, next: 0, gen: list.map(() => 0) })
  }
}

const url = (name: Sound) => `assets/sfx/${name}.wav`

export function sfx(name: Sound) {
  if (sfxState.muted) return
  const v = voices.get(name)
  if (!v) return
  const i = v.next
  v.next = (v.next + 1) % v.list.length
  const e = v.list[i]
  const gen = ++v.gen[i]
  AudioSource.playSound(e, url(name), true)
  after(SOUNDS[name].seconds + 0.05, () => {
    if (v.gen[i] === gen) AudioSource.stopSound(e, true)
  })
}

export function stopSfx(name: Sound) {
  const v = voices.get(name)
  if (!v) return
  v.list.forEach((e, i) => {
    v.gen[i]++
    AudioSource.stopSound(e, true)
  })
}

export function stopAllSfx() {
  for (const name of voices.keys()) stopSfx(name)
}
