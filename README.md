# The Storm Spire

Our entry for a **Decentraland game jam**: a 5:00 boss fight on a ruined
mountain observatory in a thunderstorm. Climb four broken stone tiers while
your little sunfire wisp shoots the **Stormglass Sentinel**, a giant crystal
eye. Turn its own attacks against it: parry its Storm Orb, stomp its runes,
jump its thunderclap rings, hide from Skyfall. Level up and pick talents
during the run, and shatter it before the storm breaks at 0:00.

It ships as a **Decentraland World** (SDK7). A standalone **three.js web
game** built from the same rules, layout and assets comes after the jam.

**Jam:** [Game Over 2026: The Final Boss Fight](https://itch.io/jam/game-over-2026).
**Deadline: 2026-11-30 23:59 UTC.** **World:** `rgl3.dcl.eth`.

The design, every number, the art and the in-client checklist are in
**[docs/GAME.md](docs/GAME.md)**.

## Quick start

Requires **Node.js 22.18** or later.

```bash
npm run setup     # install everything (once)
npm run dcl       # play it: Decentraland preview (opens the desktop client)
npm run web       # three.js build: walk the arena (the fight isn't ported yet)
npm test          # rules, layout, balance and art-placement tests
npm run build     # build both
```

On Linux with the Windows Decentraland client under Proton, run
`npm run dcl -- --no-client --port 8000` and then `npm run dcl:proton`. Set
your paths in `.env.local` first, using `.env.example` as a template.

## One game, two builds

```
assets/      shared models (CC0 Quaternius, generated), sounds (generated), sky, textures
shared/      engine-free code: the game's rules and data (src/spire/), world.json, the Platform interface
platforms/
  dcl/       Decentraland: the full Storm Spire runtime + HUD
  web/       three.js: adapter, third-person player, HUD (shows the arena so far)
tools/       model and sound builders, asset sync, art preview, Proton launcher
docs/        GAME.md (the game) and the offline SDK7 reference
```

Everything that doesn't need an engine is shared: the level layout, the rules
(surfaces, line of sight, tier charging, targeting), every tuning number, the
balance model, onboarding text, where each decoration goes, how the Sentinel
is assembled, and every model and sound. Both builds read the same files.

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
