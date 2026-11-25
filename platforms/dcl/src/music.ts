// The fight music: one looping global AudioSource (tools/make-audio.mjs builds assets/music/boss.ogg as a seamless
// .ogg loop). It fades in when the fight starts, from the top each time, and fades out on a win or death so the
// stinger reads. Base camp is quiet on purpose. The numbers are AUDIO in shared/src/spire/tuning.ts.
import { Assets } from '@shared'
import { AUDIO } from '@shared/spire/tuning'
import { CENTER } from '@shared/spire/layout'
import { AudioSource, engine, Entity } from '@dcl/sdk/ecs'
import { ASSET_ROOT } from './paths'
import { place, v3 } from './lib'
import { run } from './state'
import { sfxState } from './sfx'

/** Debug panel: "Music: on/off". The "Sound" toggle (sfxState.muted) silences the music too. */
export const musicState = { muted: false }

const URL = ASSET_ROOT + Assets.music('boss')
let e: Entity
let vol = 0
let sent = 0
let playing = false

export function setupMusic() {
  e = engine.addEntity()
  place(e, v3(CENTER.x, 2, CENTER.z), v3(1, 1, 1))
  AudioSource.create(e, { audioClipUrl: URL, playing: false, loop: true, volume: 0, global: true })
  engine.addSystem(musicSystem)
}

function musicSystem(dt: number) {
  const target = !sfxState.muted && !musicState.muted && run.flow === 'fight' ? AUDIO.BOSS_VOLUME : 0
  if (target > 0 && !playing) {
    AudioSource.playSound(e, URL, true) // from the top: each fight starts the track at its intro
    playing = true
  }
  if (!playing) return
  vol += (target - vol) * Math.min(1, (dt * 3) / AUDIO.FADE_SECONDS) // ~95% of the way in FADE_SECONDS
  if (target === 0 && vol < 0.01) {
    vol = sent = 0
    playing = false
    AudioSource.stopSound(e, true)
    return
  }
  // Only send a volume change the client can hear (each one is a component update).
  if (Math.abs(vol - sent) > 0.004) {
    AudioSource.getMutable(e).volume = vol
    sent = vol
  }
}
