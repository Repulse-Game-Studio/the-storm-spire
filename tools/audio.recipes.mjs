// Every sound that ships, and where it comes from. tools/make-audio.mjs downloads the sources into
// tools/.cache/audio/, cuts and encodes them into assets/ and writes the credits. Edit this, not the output.
// History of the picks: docs/SOUND-SOURCES.md.
//
// A source is one of:
//   kenney:<pack>/<file>      a file inside a Kenney pack zip (kenney.nl/assets/<pack>, CC0)
//   freesound:<id>            a Freesound sound's HQ preview (no login needed; every id here is CC0)
//   oga:<page>/<file>         a file linked from an OpenGameArt page (opengameart.org/content/<page>)
//   lentikula:<element> <n>   one clip from lentikula's Basic Spell Impacts (itch.io, CC0)
// or `synth: true`: rendered by tools/make-sfx.mjs (the game's own voices).
//
// Options: trim [start, seconds] · peak: keep this many seconds from just before the loudest moment ·
// soften: a low-pass at this many Hz (takes the edge off the synth voices) ·
// loop: crossfade this many seconds of the end into the start so it repeats without a seam.

/**
 * Sound effects: assets/sfx/<name>.mp3, mono, peak -1 dBFS, leading silence cut. Names are sfx.ts's SOUNDS keys.
 * Every effect is the game's own synth voice (tools/make-sfx.mjs), softened with a gentle high cut, and played quieter
 * than before in sfx.ts. The recorded CC0 candidates were auditioned and tried in the client on 2026-11-25, then
 * dropped for these (docs/SOUND-SOURCES.md). A recorded source can still replace any one of them here.
 */
const SYNTH = { synth: true, soften: 5500 }
export const SFX = {
  // You and the wisp
  spark: SYNTH,
  hit: SYNTH,
  crit: SYNTH,
  ward: SYNTH,
  parry: SYNTH,
  dash: SYNTH,
  lance: SYNTH,
  hurt: SYNTH,
  stomp: SYNTH,
  tonic: SYNTH,
  // The Sentinel's attacks
  charge: SYNTH,
  thunder: SYNTH,
  warn: SYNTH,
  glob: SYNTH,
  hiss: SYNTH,
  clap: SYNTH,
  sweep: SYNTH,
  gust: SYNTH,
  skyfall: SYNTH,
  overload: SYNTH,
  phase: SYNTH,
  shatter: SYNTH,
  // Shardlings
  brood: SYNTH,
  chime: SYNTH,
  pop: SYNTH,
  // The tower
  vent: SYNTH,
  crackle: SYNTH,
  // HUD and stingers
  levelup: SYNTH,
  pick: SYNTH,
  tick: SYNTH,
  win: SYNTH,
  lose: SYNTH
}

/** Music: assets/music/<name>.ogg, stereo. Only the fight has music (base camp is quiet on purpose). */
export const MUSIC = {
  boss: { src: 'oga:final-stand/final_stand_0.mp3', loop: 0.5 }
}

/** Ambience: assets/ambience/<name>.ogg, stereo. None for now: the storm bed was cut after the first client test. */
export const AMBIENCE = {}

/** Credits for each source (the Freesound titles and authors are read from the sound's page when downloading). */
export const KENNEY_PACKS = {
  'sci-fi-sounds': 'Sci-fi Sounds',
  'impact-sounds': 'Impact Sounds',
  'interface-sounds': 'Interface Sounds',
  'music-jingles': 'Music Jingles',
  'digital-audio': 'Digital Audio'
}
export const OGA_PAGES = {
  'final-stand': { title: 'Final Stand', author: 'iamoneabe', licence: 'CC0' }
}
export const LENTIKULA = {
  page: 'https://lentikula.itch.io/freecc0-basic-spell-impacts-sfx',
  title: 'Basic Spell Impacts',
  author: 'lentikula',
  licence: 'CC0'
}
