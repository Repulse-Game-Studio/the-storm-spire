# The Storm Spire

Our entry for a **Decentraland game jam**: a boss fight in the Bowl, a ruined
garden arena of stone stands stacked around an open sky. Climb its four tiers
while your little sunfire wisp shoots the **Tempest Titan**, a storm giant
hovering over the open centre, and the day turns to night as you rise. Turn its own attacks
against it: parry its Storm Orb, stomp its runes, jump its Thunderclap rings
on the way out and on the way back, step out of Skyfall's circles. Level up
and pick talents during the run, and bring it down before the storm breaks
at 0:00.

## What's in the game

- **The wisp** does the shooting, on its own. At level 2 you choose its path
  (Sunfire, Prism or Swarm); talents and levels make it strong.
- **Three abilities from the start**: Grounding Ward (**F**, parries a Storm
  Orb back), Gale Dash (**1**) and Beacon Lance (**2**, hold to charge,
  release). At level 3 you choose the Lance's form (Stormpiercer, Fork Lance
  or Quickdraw). **E** picks talents (tap: next card, hold: take it).
- **Four phases, four tiers**: every move is announced on a cast bar. Between
  phases the Titan Overloads and only rune stomps hurt it; then the fight
  climbs a tier and the stone below charges.
- **Attacks**: forked lightning, Storm Orbs that splash where they land,
  Thunderclap rings that go out and come back, the Prism Sweep, Shardlings,
  gusts and Skyfall.
- **Intro and outro cinematics**, synth sound effects, fight-only music, and
  an end screen with a style score and a rank from D to SSS.

It ships as a **Decentraland World** (SDK7). A standalone **three.js web
game** built from the same rules, layout and assets comes after the jam.

**Jam:** [Game Over 2026: The Final Boss Fight](https://itch.io/jam/game-over-2026).
**Deadline: 2026-11-30 23:59 UTC.** **World:** `rgl3.dcl.eth`.

The design, every number, the art and the in-client checklist are in
**[docs/GAME.md](docs/GAME.md)**.

## Quick start

Requires **Node.js 22.18** or later.

```bash
npm run setup     # install everything (once); also fetches the Creator Hub assets, which aren't in the repo (see LICENSE)
npm run dcl       # play it: Decentraland preview (opens the desktop client)
npm run web       # three.js build: walk the arena (the fight isn't ported yet)
npm test          # rules, layout, balance and art-placement tests, plus the model contract checks
npm run typecheck # shared (no DOM/Node), web and Decentraland type checks
npm run build     # build both
```

On Linux with the Windows Decentraland client under Proton, run
`npm run dcl -- --no-client --port 8000` and then `npm run dcl:proton`. Set
your paths in `.env.local` first, using `.env.example` as a template.

## One game, two builds

```
assets/      shared models, sounds, effect textures, HUD images, fonts and the two cinematics (CREDITS.md lists every source)
shared/      engine-free code: the game's rules and data (src/spire/), world.json, the Platform interface
platforms/
  dcl/       Decentraland: the full Storm Spire runtime + HUD
  dcl-fxlab/ a test scene (never shipped) that shows every particle effect
  web/       three.js: adapter, third-person player, HUD (shows the arena so far)
tools/       model, sound, effect-texture and HUD builders, asset sync, previews, Proton launcher
docs/        GAME.md (the game), UI-DESIGN.md (the HUD), research notes, and concepts/ (the Blender scripts that build the boss and the Shardling)
```

Everything that doesn't need an engine is shared: the level layout, the rules
(surfaces, line of sight, tier charging, targeting), every tuning number, the
balance model, onboarding text, the style score, where each decoration goes,
the boss model's clips and glow plan, and every model and sound. Both builds read the same files.

The Decentraland build runs the fight directly on the ECS for now. It grew out
of a Decentraland-only prototype, and the jam comes first. The web build
already builds the same arena through the shared `Platform` interface. Porting
the fight means moving one mechanic at a time into `shared/src/mechanics/`
against `Platform`, so both builds run it:

```ts
// shared/src/game.ts: runs unchanged on both
export function startGame(p: Platform) {
  p.setEnvironment(World.environment)
  buildLevel(p)               // the arena, from shared/src/spire/ data and assets/
  p.addSystem((dt) => { /* ported mechanics */ })
}
```

See **[AGENTS.md](AGENTS.md)** for the full guide: where code goes,
coordinate systems, the assets pipeline, platform differences and commands.

## Credits

The boss (the Tempest Titan) and the Shardling are our own models. The arena
art is CC0 by [Quaternius](https://quaternius.com) (via poly.pizza), the
effect textures are CC0 by [Kenney](https://kenney.nl), the music is *Final
Stand* by iamoneabe (CC0, OpenGameArt), and the fonts are Archivo and Anton
(SIL OFL 1.1). Every shipped asset, with its source and licence, is listed in
**[assets/CREDITS.md](assets/CREDITS.md)**.

## Licence

The code and the team's own assets are [MIT](LICENSE). Third-party assets keep
their own licences (CC0, SIL OFL 1.1), listed in
[assets/CREDITS.md](assets/CREDITS.md).
