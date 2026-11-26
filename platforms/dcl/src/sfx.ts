// Sound effects: the game's synth voices, softened, which tools/make-audio.mjs builds into assets/sfx/*.mp3
// (tools/audio.recipes.mjs), on global AudioSources. Each sound gets a few "voices" (entities) used round-robin, and
// every voice is switched off when its clip ends (SFX_SECONDS), so the next play is a real playing:false → true change
// for the client.
import { Assets } from '@shared'
import { ASSET_ROOT } from './paths'
import { AudioSource, engine, Entity } from '@dcl/sdk/ecs'
import { after, place, v3 } from './lib'
import { CENTER } from '@shared/spire/layout'
import { SFX_SECONDS, SfxName } from '@shared/spire/audioclips'

// Every clip is peak-normalised to -1 dBFS, so volume here is the mix. voices = how many can overlap.
// SUBTLE scales every effect so they sit under the fight, not on top of it (0.3, after the 2026-11-25 client tests).
// MIX is the balance between them, unchanged from before.
const SUBTLE = 0.3
const MIX: Record<SfxName, { volume: number; voices: number }> = {
  spark: { volume: 0.45, voices: 3 },
  hit: { volume: 0.6, voices: 3 }, // wisp hits on Shardlings only (boss hits are silent unless big)
  crit: { volume: 0.8, voices: 2 },
  ward: { volume: 0.7, voices: 1 },
  parry: { volume: 1, voices: 2 },
  charge: { volume: 0.3, voices: 1 }, // the boss's wind-ups (charge, hiss, brood) sit lower than the rest
  dash: { volume: 0.8, voices: 1 },
  lance: { volume: 1, voices: 1 },
  warn: { volume: 0.7, voices: 2 },
  glob: { volume: 0.8, voices: 2 },
  sweep: { volume: 0.9, voices: 1 },
  brood: { volume: 0.35, voices: 1 },
  hiss: { volume: 0.3, voices: 2 },
  pop: { volume: 0.8, voices: 3 },
  hurt: { volume: 1, voices: 1 },
  levelup: { volume: 1, voices: 1 },
  pick: { volume: 0.9, voices: 1 },
  phase: { volume: 1, voices: 1 },
  overload: { volume: 1, voices: 1 },
  stomp: { volume: 1, voices: 2 },
  tonic: { volume: 0.9, voices: 1 },
  tick: { volume: 0.7, voices: 1 },
  win: { volume: 1, voices: 1 },
  lose: { volume: 1, voices: 1 },
  chime: { volume: 0.7, voices: 2 },
  thunder: { volume: 1, voices: 2 },
  shatter: { volume: 0.8, voices: 2 },
  clap: { volume: 1, voices: 2 },
  skyfall: { volume: 1, voices: 1 },
  gust: { volume: 0.8, voices: 1 },
  vent: { volume: 0.6, voices: 2 },
  crackle: { volume: 0.6, voices: 1 }
}
const SOUNDS = Object.fromEntries(
  Object.entries(MIX).map(([name, d]) => [name, { volume: d.volume * SUBTLE, voices: d.voices }])
) as Record<SfxName, { volume: number; voices: number }>
export type Sound = SfxName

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

const url = (name: Sound) => ASSET_ROOT + Assets.sfx(name)

export function sfx(name: Sound) {
  if (sfxState.muted) return
  const v = voices.get(name)
  if (!v) return
  const i = v.next
  v.next = (v.next + 1) % v.list.length
  const e = v.list[i]
  const gen = ++v.gen[i]
  AudioSource.playSound(e, url(name), true)
  after(SFX_SECONDS[name] + 0.05, () => {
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
