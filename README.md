# The Storm Spire

A five-minute boss fight for Decentraland. Climb the Bowl, a ruined garden arena of stone stands around an open
sky, while your sunfire wisp shoots the **Tempest Titan**, a storm giant hovering over the centre. Turn its own
attacks against it, level up and pick talents as you go, and bring it down before the storm breaks at 0:00.

Made by **Repulse Game Studio** for
[Game Over 2026: The Final Boss Fight](https://itch.io/jam/game-over-2026), a game jam hosted by Decentraland
Regenesis Labs.

## Play it

- **Decentraland World:** `rgl3.dcl.eth`. In the [Decentraland client](https://decentraland.org/download/),
  type `/goto rgl3.dcl.eth` in the chat.
- You spawn in the camp south of the arena. **Walk through the Terrace gate** to start the fight and the
  5:00 clock.

## How to play

Your wisp attacks on its own. Your job is to move, dodge and turn the Titan's attacks back on it.

| Key | What it does |
|---|---|
| WASD, Space | Move, jump, double jump, glide (hold Space in the air): the normal Decentraland avatar |
| **F** | **Grounding Ward**: raise it as a Storm Orb reaches you to parry the orb back at the Titan; other hits under it do half damage |
| **1** | **Gale Dash**: a dash along the camera; you can't be hit while it lasts |
| **2** (hold, release) | **Beacon Lance**: charge a beam, release it at the Titan's eye |
| **E** | Talents: tap for the next card, hold to take it |

The fight goes like this:

- **Every attack is announced** on a cast bar: its name, what to do, and how long you have. Step off the red
  discs, jump the Thunderclap rings (they go out and come back), leave Skyfall's circles, and ward the orbs.
- **Four phases, four tiers.** Between phases the Titan Overloads: it is immune to everything except
  **rune stomps** (jump and land on the glowing runes). Then it rises a tier, the updraft vents switch on, and
  the stone below starts to charge, so climb with it.
- **Level up during the run.** At level 2 your wisp takes a path (Sunfire, Prism or Swarm), and at level 3 the
  Lance takes a form (Stormpiercer, Fork Lance or Quickdraw). Every level offers a talent.
- At the end you get a style score and a rank, from D to SSS.

The design, the numbers and every attack are in **[docs/GAME.md](docs/GAME.md)**.

## Build it

Requires **Node.js 22.18** or later.

```bash
npm run setup     # once: installs everything and fetches the Creator Hub assets (not in the repo, see NOTICE.md)
npm run dcl       # Decentraland preview; opens the desktop client
npm test          # rules, layout, balance and art-placement tests, plus the model contract checks
npm run typecheck # type checks for shared (no DOM/Node), web and Decentraland
npm run build     # builds both
```

On Linux, with the Windows Decentraland client running under Proton, run
`npm run dcl -- --no-client --port 8000` and then `npm run dcl:proton`. Set your paths in `.env.local` first,
using `.env.example` as a template.

## What's in the repo

```
assets/      models, sounds, effect textures, HUD images, fonts and the cinematics (CREDITS.md lists every source)
shared/      engine-free code: the game's rules and data (src/spire/), world.json, the Platform interface
platforms/
  dcl/       Decentraland SDK7 scene: the full fight and the HUD
  dcl-fxlab/ a test scene, never shipped, that shows every particle effect
  web/       three.js build: walks the arena (the fight isn't ported to it)
tools/       model, sound, effect-texture and HUD builders, asset sync, previews, Proton launcher
docs/        GAME.md (design), UI-DESIGN.md (HUD), SOUND-SOURCES.md, and concepts/ (Blender scripts and concept art)
```

Everything that doesn't need an engine lives in `shared/`: the level layout, the rules, every tuning number, the
balance model, onboarding text, the style score and where each decoration goes. Both builds read the same files.
The Decentraland build runs the fight directly on the ECS. [AGENTS.md](AGENTS.md) is the contributor guide. It
covers where code goes, coordinate systems, the assets pipeline and the commands.

## Credits

- **Tempest Titan, Shardling, wisps and vent:** our own models, built in Blender from scripts in
  `docs/concepts/`.
- **Arena art:** CC0, by [Quaternius](https://quaternius.com) (via poly.pizza), plus Decentraland's Creator Hub
  Fantasy pack, which is fetched at build time.
- **Effect textures:** CC0, by [Kenney](https://kenney.nl).
- **Music:** *Final Stand*, by iamoneabe (CC0, OpenGameArt).
- **Sound effects:** synthesised by `tools/make-sfx.mjs`, with no samples.
- **Fonts:** Archivo and Anton (SIL OFL 1.1).

Every shipped asset, with its source and licence, is in **[assets/CREDITS.md](assets/CREDITS.md)**.

## AI use

We used AI tools for this game, and we list where:

- **Code:** written with AI coding assistants (mainly Claude Code), directed, reviewed and playtested by the
  team.
- **Cinematics:** the intro and outro videos were made with an AI video model. The itch.io cover, banner and
  stills come from their frames.
- **2D art:** the logo, the ability and talent icons, the rank letters and the ink strokes on the HUD were
  generated with OpenAI's image model (via Codex), then cropped and resized. The concept sheets in
  `docs/concepts/` are AI images, too.
- **3D models:** the Titan, the Shardling, the wisps and the vent are built in Blender by Python scripts written
  with AI assistance, from the AI concept sheets.

The arena models, effect textures, music and fonts are human-made CC0 or OFL assets. The sound effects are
synthesised by our own code. [assets/CREDITS.md](assets/CREDITS.md) marks each AI-made file.

## Licence

The code and the team's own assets are under the [MIT licence](LICENSE). Third-party assets keep their own
licences (CC0 and SIL OFL 1.1), and the Decentraland Creator Hub assets are not in the repo or covered by MIT.
See [NOTICE.md](NOTICE.md).
