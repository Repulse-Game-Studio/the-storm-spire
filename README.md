# DCL + three.js Game

One game, two builds: a **Decentraland SDK7 scene** and a **standalone
three.js web game**. Both share the same mechanics, level, world settings and
assets. Only the thin engine layers in `platforms/` are separate.

```
assets/      shared models, textures, sky
shared/      shared game code + world.json (no engine imports)
platforms/
  dcl/       Decentraland adapter + HUD
  web/       three.js adapter, third-person player, HUD
tools/       asset sync, placeholder generator, Proton launcher
```

## Quick start

Requires Node.js 20 or later.

```bash
npm run setup     # install everything
npm run web       # three.js version → http://localhost:5173
npm run dcl       # Decentraland preview (opens the desktop client)
npm run build     # build both
```

On Linux with the Windows Decentraland client under Proton, run
`npm run dcl -- --no-client --port 8000` and then `npm run dcl:proton`. Set
your paths in `.env.local` first, using `.env.example` as a template.

## How it works

Shared code talks to the engine only through the `Platform` interface
(`shared/src/platform.ts`). Each platform implements it once:

```ts
// shared/src/game.ts: runs unchanged on both
export function startGame(p: Platform) {
  p.setEnvironment(World.environment)
  buildLevel(p)
  p.addSystem((dt) => { /* game logic */ })
}

// platforms/dcl/src/index.ts       // platforms/web/src/main.ts
startGame(dclPlatform)              startGame(createWebPlatform(scene, …))
```

See **[AGENTS.md](AGENTS.md)** for the full guide: where code goes,
coordinate systems, the assets pipeline, platform differences and commands.
