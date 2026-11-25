# Sound sources (research, 2026-11-25)

Where to get real sound effects, storm ambience and music for the Storm Spire to
replace the synthesised clips from `tools/make-sfx.mjs`. Every licence below was
read on the source page. Our rule (AGENTS.md → Licences): CC0 or CC-BY only,
because players can download the raw files from both builds.

CC-BY is fine for raw files: the licence allows redistribution as long as the
credit goes with it (`assets/CREDITS.md` plus an in-game credits line).
**Avoid:** Sonniss GDC bundles (their EULA forbids supplying the sounds "as files"),
Pixabay and Mixkit (own licences, not CC), BBC Sound Effects (non-commercial),
and CC-BY-SA packs such as the OGA "Spell Sounds Starter Pack" (share-alike).

## What we picked

**Final outcome (2026-11-25, after the second client test): the recorded effects were dropped.** Every effect is
back to the game's own synth voices (`tools/make-sfx.mjs`), softened with a 5.5 kHz high cut and played at 0.3×
(`SUBTLE` in `platforms/dcl/src/sfx.ts`). Only the music below shipped. The picks are kept here in case a recorded clip
is wanted for one sound later; any recipe in `tools/audio.recipes.mjs` can point at one again.

Picked by ear on the audition page on 2026-11-25, then revised after the first client test the same day. Built by
`npm run audio` from `tools/audio.recipes.mjs`, which names the source of every clip. `assets/CREDITS.md` has the full
list.

- **Music:** *Final Stand* (iamoneabe) for the fight only. Base camp has no music.
- **Ambience:** none. *Dark Rainy Night* was tried and cut.
- **Cut entirely:** the bolt wind-up (`charge`) and the Thunderclap wind-up (`hiss`)
- **Turned down to about 0.6×:** hit, crit, ward, parry, thunder, clap, sweep, skyfall, shatter
- **Swapped after the test:** parry → Kenney force field 4, clap → lentikula lightning impact 5, overload → Kenney
  low explosion
- **Effects:** Kenney Impact, Sci-fi, Interface, Digital and Music Jingles, lentikula's lightning impacts, and
  Freesound CC0 clips: the Whoosh (qubodup), Glass Break (unfa), thunder by TRP and
  mrrap4food, the vent wind (giddster) and the sparks (Snoops_Audio1)
- **Still synthesised:** `glob` (the Storm Orb launch) and `win`, because no candidate fitted; `gust` was kept
  on purpose. These are worth a second round of candidates.

## Platform limits that shape the choice

- Decentraland recommends **.mp3**. .ogg and .wav work, but .wav is heavy. For
  **music and ambience loops, use .ogg**: .mp3 adds encoder padding, which leaves an
  audible gap at the loop point.
- `AudioSource` with `loop: true` is the way to play music. `AudioStream` is for live
  https radio streams.
- `global: true` (what `sfx.ts` uses) works only in the DCL 2.0 desktop client.
  Each entity plays one clip at a time (our round-robin voices already handle this).
- **Size:** a World on an ENS name is capped at **36 MB**. A World on a DCL NAME
  gets more, depending on the NAMEs, MANA and LAND you own. `assets/` is 5.8 MB
  today. A 3 min music loop is about 3 MB as 128 kbps .ogg, so music + ambience +
  effects fits within ~12 MB.
- ffmpeg comes from the `ffmpeg-static` dev dependency (no system install needed).

## Sound effects

| Source | Licence | What | Use it for |
|---|---|---|---|
| [Kenney Impact Sounds](https://kenney.nl/assets/impact-sounds) | CC0 | 130 impacts (glass, metal, stone, punch, foley) | hit, hurt, stomp, slam, shatter, pop |
| [Kenney Sci-fi Sounds](https://kenney.nl/assets/sci-fi-sounds) | CC0 | 70 lasers, zaps, energy, explosions | wisp shots (spark), lance, charge, overload, ward |
| [Kenney Interface Sounds](https://kenney.nl/assets/interface-sounds) | CC0 | 100 clicks, confirms, errors | pick, tick, talent tray |
| [Kenney UI Audio](https://kenney.nl/assets/ui-audio) / [Digital Audio](https://kenney.nl/assets/digital-audio) | CC0 | UI blips, digital tones | warn, chime (not opened yet) |
| [Kenney Music Jingles](https://kenney.nl/assets/music-jingles) | CC0 | 85 short jingles | levelup, win, lose stingers (listen first) |
| [lentikula: Basic Spell Impacts](https://lentikula.itch.io/freecc0-basic-spell-impacts-sfx) | CC0 | 20 impacts (5 each lightning, fire, ice, water), 48 kHz WAV, 13 MB | bolt strikes, crit, parry, clap rings |
| [Subspace Audio: 512 Sound Effects](https://opengameart.org/content/512-sound-effects-8-bit-style) | CC0 | 512 retro effects | only if we want a retro UI layer |
| Freesound, filtered to CC0 (below) | CC0 | real recordings | thunder, wind, gust, vent |

**Freesound CC0 picks** (licence filter applied; check each file page before
download, since a Freesound account is needed):

- Thunder cracks: [616992 "Thunder, crack, pretty close" (TRP)](https://freesound.org/s/616992/),
  [361772 "Thunder Crack" (kingsrow)](https://freesound.org/s/361772/),
  [693540 "LoudThunder with crack and Sizzle" (kvgarlic)](https://freesound.org/s/693540/).
  Use for thunder, skyfall and the phase change.
- Storm beds: [698811 "Heavy Thunderstorm with Rain" (Audeption)](https://freesound.org/s/698811/),
  [278867 "Thunderstorm 1" (Sandermotions)](https://freesound.org/s/278867/)
- Wind loops: [560554 "Seamless Windtunnel Loop" (BaDoink)](https://freesound.org/s/560554/),
  [591664 "Wind Strong Warehouse Loop" (Nox_Sound)](https://freesound.org/s/591664/).
  Use for the ambience, gust and vent.

## Storm ambience (new: the game has none)

- [Rain and Thunders: "Dark Rainy Night"](https://opengameart.org/content/rain-and-thunders) (kindland), **CC0**, .ogg
- [Rain and Thunder Loop](https://opengameart.org/content/rain-and-thunder-loop) (dokashiteru), CC-BY 3.0, a seamless loop, but it sounds heard from indoors
- Or build our own loop from the Freesound storm and wind beds above (crossfade the seam in ffmpeg).

## Music (new: the game has none)

All of these are **CC0** on OpenGameArt unless marked.

**Boss fight (intense, loopable):**

- [JRPG Epic Rock Battle Theme #1](https://opengameart.org/content/jrpg-epic-rock-battle-theme-1) (HydroGene). Ships **separate intro + loop** files, the best fit for a clean start.
- [Boss Battle #2 Symphonic Metal](https://opengameart.org/content/boss-battle-2-symphonic-metal) (nene). Intro + loop in a zip, but the file names inside are swapped.
- [Boss Battle Music](https://opengameart.org/content/boss-battle-music) (Subspace Audio). "God of War" style, loops seamlessly.
- [Energy Storm](https://opengameart.org/content/energy-storm) (iamoneabe). Epic and loopable, and the name fits the game.
- [Final Stand](https://opengameart.org/content/final-stand) (iamoneabe). Epic, about a 1 min loop at 120 BPM.
- [Heavy Boss Battle 1](https://opengameart.org/content/heavy-boss-battle-1) (MintoDog). Loopable at 200 BPM.
- [Boss Battle loop](https://opengameart.org/content/boss-battle-loop) (Pro Sensory). 2.5 MB mp3.
- [The Final Battle](https://opengameart.org/content/the-final-battle) (skrjablin). Orchestral, with a small pause at the loop.

**Orchestral / cinematic** (base camp, intro, or a phase-4 escalation):

- [Eclipse Legion](https://opengameart.org/content/eclipse-legion), [Corrupted Minds](https://opengameart.org/content/corrupted-minds), [Arcanum](https://opengameart.org/content/arcanum) (Vitalezzz). CC0, with WAV/FLAC masters.
- [Storm Chasers](https://opengameart.org/content/storm-chasers) (eldritch-grim), [Eye of the Storm](https://opengameart.org/content/eye-of-the-storm-0) (indieteur), [A Legend Will Rise](https://opengameart.org/content/a-legend-will-rise-orchestral) (codemanu)

**CC-BY (credit required):**

- [Kevin MacLeod / incompetech](https://incompetech.com/music/royalty-free/faq.html), CC BY 4.0. Credit format: `"Title" Kevin MacLeod (incompetech.com), Licensed under Creative Commons: By Attribution 4.0`
- [Scott Buckley](https://scottbuckley.com.au/library/licensing), CC BY 4.0. Games are explicitly allowed with credit ("Scott Buckley"). Strong cinematic ambient, ideal for base camp.

**Stingers:** Kenney Music Jingles (CC0) for win, lose and level-up.

## Done

1. The audition page: every candidate trimmed and level-matched, picks saved per sound.
2. `tools/make-audio.mjs` + `tools/audio.recipes.mjs` replace the synth-only `make-sfx.mjs` pipeline. ffmpeg comes
   from the `ffmpeg-static` dev dependency.
3. `platforms/dcl/src/music.ts`: the fight music, faded in and out. There is a Music toggle in the debug panel.
