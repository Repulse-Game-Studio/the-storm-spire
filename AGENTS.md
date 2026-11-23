# AGENTS.md

Instructions for anyone (human or AI agent) working in this repo. Read this
before changing code.

## What this project is

One game with two builds:

1. **Decentraland**: an SDK7 scene (`platforms/dcl`), previewed in the
   Decentraland client and deployable to land or a World.
2. **Web**: a standalone three.js game (`platforms/web`), built with Vite and
   hostable on any static host.

**Core rule: share as much as possible.** Game rules, mechanics, level
layout, world settings, HUD data and assets live in `shared/` and `assets/`
and are used by both builds unchanged. A file goes under `platforms/` only
when it *must* talk to one engine's API.

The game is the **Harbinger boss fight** (design in `docs/superpowers/specs/`,
status in `docs/TASKS.md`). Right now it runs on a **placeholder** world and
boss: a 3×3-parcel floor, a primitive stand-in boss with swing and slam
attacks, ground telegraphs, player HP/stamina/attack/block/dodge rules, the
5:00 clock and a plain HUD. The arena, the boss model, player emotes and the
final UI replace the placeholders without changing the rules.

## Layout

```
assets/                 SHARED art: models (.glb), textures, sky, audio. Source of truth.
shared/
  world.json            SHARED world settings: title, parcels, spawn, environment, debug flags
  src/
    index.ts            Public API, imported as '@shared' by both platforms
    types.ts            Data types (Vec3, Quat, MaterialSpec, EnvironmentSpec, HudModel, …)
    platform.ts         The Platform interface, the ONLY bridge to an engine
    math.ts             Engine-free maths matching @dcl/sdk/math (quatFromEulerDeg, …)
    world.ts            Typed world.json + worldBounds()
    assets.ts           Asset manifest: every asset path, relative to assets/
    level.ts            Static level built through Platform (floor, debug markers)
    game.ts             startGame(platform): entry point for ALL game logic; HUD model
    mechanics/          One file per mechanic, written against Platform only:
      tuning.ts           EVERY gameplay number (damage, timings, radii, speeds)
      shapes.ts           Hit shapes (circle, arc, rect, ring) and point tests
      fight.ts            Fight flow: lobby → intro → combat → enrage → results, clock
      player-combat.ts    Player HP, stamina, combo, block, dodge (pure rules)
      player-motion.ts    Dodge target, knockback vector, velocity estimate (pure)
      boss.ts             Boss brain: choose → approach → windup → impact → recover (pure rules)
      telegraph.ts        Ground markers for wind-ups (view)
      boss-view.ts        Harbinger GLB + hidden collider; picks the clip from the brain's state (view)
      player-view.ts      Player emotes from the combat rules (view; cosmetic, timing stays in the rules)
      encounter.ts        Glue: input → rules → views → HUD
platforms/
  dcl/                  Decentraland SDK7 scene. Only engine glue lives here:
    src/index.ts          main(): startGame(dclPlatform) + setupUi()
    src/adapter.ts        Platform implemented with Decentraland ECS
    src/ui.tsx            React-ECS view of the shared HUD model
    scene.json            Partly GENERATED: title/parcels/spawn come from shared/world.json
    assets/scene/         Creator Hub composite (main.composite). Don't hand-edit
    assets/shared/        GENERATED copy of /assets (git-ignored). Never edit
  web/                  three.js + Vite. Only engine glue lives here:
    src/main.ts           renderer, camera, loop; calls startGame(webPlatform)
    src/adapter.ts        Platform implemented with three.js
    src/coords.ts         World space <-> three.js space conversion (see below)
    src/player.ts         Third-person controller (stand-in for Decentraland's avatar)
    src/ui.ts             HTML view of the shared HUD model
tools/
  sync-dcl.mjs          Copies assets/ into the scene and writes scene.json from world.json
  generate-placeholder-assets.mjs  Regenerates the placeholder floor/sky/marker
  build-harbinger.mjs   Builds assets/models/harbinger.glb from the Iragon library (+ retargeted CC0 clips)
  build-emotes.mjs      Builds the player's assets/emotes/*_emote.glb on the Decentraland avatar rig
  lib/retarget.mjs      Engine-free skeletal retargeting used by both builders
  launch-dcl-proton.sh  Opens the preview in a Windows DCL client under Proton (Linux)
docs/dcl-sdk-reference/ Offline Decentraland SDK7 reference notes (from the SDK template)
docs/TASKS.md           Project task breakdown and status (see Task tracking)
docs/superpowers/       specs/ (designs) and plans/ (per-milestone plans)
assets/CREDITS.md       Source and licence of every shipped asset
```

## Where does new code go?

| You are adding… | Put it in | Notes |
|---|---|---|
| A mechanic, rule, score, timer, spawner, AI | `shared/src/mechanics/*.ts`, called from `game.ts` | Use only `Platform` methods and plain TS |
| Level layout / props | `shared/src/level.ts` (or `shared/src/levels/`) | Positions in world space |
| A model, texture, sound | `assets/…` + an entry in `shared/src/assets.ts` | Reference via `Assets.*`, never a string literal |
| A world setting (spawn, parcels, sky, fog) | `shared/world.json` | Never edit `platforms/dcl/scene.json` for these |
| Data the HUD shows | `hud` in `shared/src/game.ts` (`HudModel`) | Both UIs render it |
| HUD *appearance* | `platforms/dcl/src/ui.tsx` **and** `platforms/web/src/ui.ts` | Keep them visually close |
| A new engine capability (sound, animation, tween, text, raycast…) | Add a method to `Platform` in `shared/src/platform.ts`, implement it in **both** adapters, document it below | Never call engine APIs from shared code |
| Player movement / camera feel (web only) | `platforms/web/src/player.ts` (`PLAYER` constants) | Decentraland's avatar is built in |

### Hard rules

- `shared/` must never import `@dcl/*`, `three`, DOM APIs or Node APIs.
  `npx tsc -p shared` checks shared code with no DOM or Node types, so a
  slip fails the type check. Also avoid `setTimeout`/`setInterval` in shared
  code: use `platform.addSystem` and count `dt` instead.
- Shared code holds only `EntityId` handles. Don't cast them to engine
  objects outside an adapter.
- Every `Platform` method must behave the same on both platforms. If true
  parity is impossible, document the difference in the table below.
- Adapters translate, they don't decide: no game logic in `platforms/`.
- Keep the Decentraland build within scene limits (see Decentraland notes
  below). The web build has no such limits, so design to Decentraland's.

## The Platform contract (`shared/src/platform.ts`)

| Method | Decentraland | Web (three.js) |
|---|---|---|
| `spawnPrimitive(shape, t, mat, {collider})` | `MeshRenderer` + `MeshCollider` + `Material.setPbrMaterial` | `Mesh` with the same unit geometry + `MeshStandardMaterial`; added to `colliders` |
| `spawnEmpty(t)` | Entity with only a `Transform` | Empty `Group` |
| `spawnModel(path, t, {collider})` | `GltfContainer` (collider → `CL_POINTER \| CL_PHYSICS` on visible meshes) | `GLTFLoader`, each file loaded once and cloned (`SkeletonUtils.clone`) into a holder `Group`. Meshes with transparent materials cast no shadows |
| `setTransform` / `getTransform` | `Transform` | `Object3D` via `coords.ts` |
| `remove` | `engine.removeEntity` | remove object + colliders + click handler |
| `onClick` / `offClick` | `pointerEventsSystem.onPointerDown` (`IA_POINTER`) | Raycast from the screen centre (crosshair) on left click while the mouse is locked |
| `setEnvironment` | `Skybox`, `SkyboxTime`, `Sun`, `EnvironmentFog` on `engine.RootEntity` | Equirect background + environment map, `HemisphereLight`, `DirectionalLight` with shadows, `FogExp2` |
| `addSystem(fn)` | `engine.addSystem` | Called every frame from `main.ts` |
| `getPlayerPosition()` | `PlayerEntity` transform minus 0.88 m (chest → feet) | Player controller's feet |
| `getPlayerYaw()` | `yawDegFromQuat` of the `PlayerEntity` rotation (the avatar body, not the camera) | Avatar's world facing via `coords.ts` |
| `actionDown(a)` / `actionPressed(a)` | `inputSystem.isPressed` / `isTriggered(…, PET_DOWN)` with no entity (global). `pointer` = `IA_POINTER`, `primary` = `IA_PRIMARY` (E), `secondary` = `IA_SECONDARY` (F) | Left mouse (only while the mouse is locked), E, F. Presses are kept until the end of `tick`, then cleared |
| `movePlayerTo(to, sec)` | `movePlayerTo({newRelativePosition, avatarTarget, duration})` from `~system/RestrictedActions`; `avatarTarget` keeps the current facing. Player input can interrupt it, so lock movement too | `ThirdPersonPlayer.dashTo`: forced movement over `sec` with the usual wall sliding |
| `pushPlayer(velocity)` | `Physics.applyImpulseToPlayer` × `IMPULSE_PER_MPS` (adapter constant, **to tune in the client**) | `ThirdPersonPlayer.push`: floor velocity fading with `PLAYER.pushDrag`, plus `y` as a jump |
| `setMovementLocked(on)` | `InputModifier` on `PlayerEntity`: walk, jog, run, jump, double jump and gliding off | `ThirdPersonPlayer.movementLocked`: WASD and jump ignored |
| `playAnimation(e, clip, {loop, speed, fadeSeconds})` | `Animator` state for the clip; the adapter steps state `weight`s each frame for the crossfade. Replaying the clip that is already playing restarts it on the next frame (Decentraland only rewinds on a stopped → playing change) | `AnimationMixer` per model; `fadeIn`/`fadeOut`; a request made before the GLB loads is kept and applied on load |
| `stopAnimation(e)` | `Animator.stopAllAnimations` | `mixer.stopAllAction()` |
| `playPlayerEmote(path, {loop, upperBody})` / `stopPlayerEmote()` | `triggerSceneEmote({src, loop, mask: AM_UPPER_BODY})` / `stopEmote` from `~system/RestrictedActions`. A full-body emote stops when the player moves | **No-op** until the web stand-in avatar (T2.5) |
| `spawnPrimitive(…, {visible: false})` | `MeshCollider` only, no `MeshRenderer`/`Material` | `mesh.visible = false` (still raycast, so it still collides) |

Yaw is in degrees around +Y: 0 faces +Z (north), +90 faces +X (east), the
same as `quatFromEulerDeg(0, yaw, 0)`. Helpers are in `math.ts`.

Animation notes: models don't animate until `playAnimation` (the Decentraland adapter gives every
model an empty `Animator` so the client doesn't auto-play the first clip). A one-shot
(`loop: false`) holds its last frame on both. Defaults live in `resolveAnimationOptions`
(`platform.ts`). The pose after `stopAnimation` isn't guaranteed to match, so play an idle clip
instead. Clip names come from the generated tables in `shared/src/generated/`.

Primitive sizes match Decentraland on both platforms: box 1×1×1, sphere
diameter 1, cylinder diameter 1 × height 1, plane 1×1 upright in XY.

## Coordinates

**World space = Decentraland space.** That means left-handed, +Y up, +X
east, +Z north, units in metres, and the origin at the **south-west corner of
the base parcel**. One parcel is 16 m × 16 m. Shared code always uses world
space. Rotations are quaternions: build them with `quatFromEulerDeg(x, y, z)`,
which matches `Quaternion.fromEulerDegrees` exactly.

three.js is right-handed, so `platforms/web/src/coords.ts` mirrors Z:
`(x, y, z) → (x, y, -z)` and quaternion `(x, y, z, w) → (-x, -y, z, w)`.
Never convert anywhere else.

Two corrections are based on reasoning and **haven't been checked side by
side yet**. They are in `coords.ts`:
- `GLTF_YAW_FIX_RAD = π`: Decentraland imports glTF by flipping X, so
  three.js turns models 180°.
- `SKY_ROTATION_Y_RAD = -π/2`: Decentraland centres the equirect sky at +Z,
  three.js at +X.

**How to check:** keep `debug.orientationMarkers: true` in `world.json` and
run both builds:
- A red cube should be east (+X) and a blue cube north (+Z).
- The yellow nose of `marker.glb` at the centre should point at the blue
  cube.
- The green slab is rotated 30° around Y and should lean the same way on
  both.

If a check fails, change only the constants in `coords.ts`. The placeholder
sky is a plain gradient, so checking the sky rotation needs a sky image that
isn't the same in every direction.

## Assets pipeline

- `assets/` is the single source of truth, so edit files there.
- **Web:** Vite serves `assets/` as `publicDir`, so `assets/models/x.glb` is at
  `/models/x.glb`.
- **Decentraland:** a scene can only load files inside its own folder.
  `tools/sync-dcl.mjs` copies `assets/` to `platforms/dcl/assets/shared/` and
  runs automatically before `start`, `build` and `deploy`. When you change
  assets while `npm run dcl` is running, run `npm run sync:dcl -- --watch` in
  another terminal, or re-run `npm run sync:dcl`.
- Paths in code are always relative to `assets/` and go through
  `shared/src/assets.ts`. Each adapter adds its own prefix.
- **Formats:**
  - **Models:** `.glb` (glTF 2.0) only.
  - **Textures:** PNG or JPG with power-of-two sizes, at most 1024 px for
    Decentraland.
  - **Sky:** an equirectangular image with a 2:1 aspect ratio. The top row is
    the zenith.
  - **Audio:** `.mp3` or `.ogg`.
- Colliders on models: in Decentraland, collision uses meshes named
  `*_collider` or the visible meshes, depending on the collision mask.
  three.js raycasts the visible meshes. Keep collision meshes simple.
- Placeholders come from `npm run assets:placeholders`. Replace them freely.
- **Built assets.** `npm run assets:harbinger` and `npm run assets:emotes` build the boss GLB and the
  player emotes from sources outside the repo (paths in `.env.local`, see `.env.example`). Each
  also writes a typed table in `shared/src/generated/` (clip names, durations, travel) that shared
  code uses instead of string literals, plus `docs/assets/harbinger-report.md` for the boss. The
  outputs are committed, so a normal build doesn't need the sources. Don't hand-edit them.
- **Retargeting.** `tools/lib/retarget.mjs` maps clips between humanoid skeletons by bone name
  (UE mannequin → the boss's UE4 skeleton, or → the Decentraland `Avatar_*` rig). It first turns
  the target into the source's rest pose (T-pose vs A-pose), then copies world-space rotation
  deltas, scales pelvis motion by hip height, and starts every clip over the origin. Check the
  result by eye: render the clips (e.g. a three.js page sampling a few frames per clip).
- Only use assets that meet the licence rules below.

## Licences

Every asset that ships (models, animations, textures, sky, audio, fonts)
must be **free** and licensed for use in **both** a Decentraland scene
and a public three.js web game. In both, players can download the raw
files.

- **OK:** CC0 (Quaternius, Kenney, Poly Haven, ambientCG), CC-BY (credit
  it), Mixamo (free for games; keep its clips merged into our own GLBs,
  never shipped as a standalone pack), and the team's own Iragon work
  (the Harbinger's mesh, textures, SFX and music, once confirmed in
  `docs/TASKS.md` T1.1).
- **Not OK:** Unreal Marketplace/Fab content that is limited to Unreal or
  forbids redistribution, even when it sits in the Iragon project (e.g.
  the Frank Slash Pack and MCO mocap clips). Also not OK: paid assets
  without a licence that allows this, ripped assets, and anything
  extracted from the Decentraland client.
- When in doubt, find a free replacement that fills the same role.
- Add every external asset to `assets/CREDITS.md` (file, source URL,
  author, licence) in the same change that adds it.

## Task tracking

`docs/TASKS.md` is the project breakdown and the one place that records
what's done. The design behind it is in `docs/superpowers/specs/`, and
detailed per-milestone plans are in `docs/superpowers/plans/`.

- Before you start a task, mark it `[~]` with who is on it. When its
  "Done when" is true, mark it `[x]`. Do this in the same change as the
  work.
- Don't tick a task that hasn't been verified on both builds (unless the
  task is single-platform).
- Tasks owned by `team` (Blender retargets, Decentraland client checks,
  asset picks, approvals, deploys) are done by people. An agent may
  prepare for them but doesn't tick them.
- New work goes into the right milestone as a new task with the next
  free ID. Never reuse an ID.

## Commands (run from the repo root)

| Command | What it does |
|---|---|
| `npm run setup` | Install root, `platforms/dcl` and `platforms/web` dependencies |
| `npm run web` | three.js dev server at http://localhost:5173 (hot reload) |
| `npm run dcl` | Decentraland preview on a free port (usually 8000); opens the desktop client by deep link |
| `npm run dcl -- --no-client --port 8000` | Preview server only (pair it with `npm run dcl:proton`) |
| `npm run dcl:web` | Decentraland preview in the browser (Bevy web) client |
| `npm run dcl:proton` | Launch a **Windows** Decentraland client under Proton pointed at the preview. Needs `.env.local` (copy `.env.example`); used on this Linux dev machine, where the client comes from the Epic launcher |
| `npm run build` | Build both (`build:dcl` = sdk-commands build with strict type check; `build:web` = tsc + vite build into `platforms/web/dist`) |
| `npm run typecheck` | Shared (no DOM/Node) + web + Decentraland type checks |
| `npm run sync:dcl` | Copy assets and regenerate `scene.json` fields manually |
| `npm run assets:placeholders` | Regenerate placeholder assets |
| `npm run assets:harbinger` | Rebuild `assets/models/harbinger.glb`, its clip table and report (needs the Iragon library and the Quaternius UAL packs) |
| `npm run assets:emotes` | Rebuild the player emotes and their table (needs the UAL packs and Decentraland's `Flag_Emote.glb` rig sample) |

`npm --prefix platforms/dcl run deploy` publishes to Decentraland. It needs
a wallet with rights to the parcels in `world.json`. Never run it without
the user's explicit approval.

CI (`.github/workflows/build.yml`) type-checks shared code and builds both
platforms on every push.

## Platform differences you can't remove

| Area | Decentraland | Web | What to do |
|---|---|---|---|
| Avatar and movement | Built into the client, can't be replaced (only hidden with `AvatarModifierArea` or constrained with `CameraMode`) | `player.ts`: capsule, jog/run/walk/jump, third-person camera | Tune `PLAYER` to feel close; don't design mechanics that need precise movement parity |
| Player emotes | Scene emotes on the real avatar | None yet: the capsule doesn't animate (T2.5 adds a stand-in avatar) | Keep gameplay timing in the rules (`player-combat.ts`), never in the emote |
| Ground outside the scene | Client terrain and neighbouring parcels (empty in a World) | Nothing; the player is clamped to `worldBounds()` | Cover all parcels with your own floor |
| Ambient light | Derived from sky colours; `env.ambient` ignored | `HemisphereLight` from `env.ambient` | Expect small brightness differences |
| Sun intensity, fog density | Client units | Approximated (`intensity × 2.5`, `FogExp2`) | Tweak the web adapter until it looks the same |
| Time of day | `SkyboxTime` fixes it | Ignored (static lighting) | |
| UI | React-ECS (`ui.tsx`) | HTML/CSS (`ui.ts`) | Share data through `hud`, not markup |
| Multiplayer | Other players visible; `syncEntity` from `@dcl/sdk/network` syncs state | Single player | Add a `Platform` method if shared mechanics need to sync |
| Scene limits | Triangles, entities, materials, textures and height scale with parcel count (height = log2(parcels+1) × 20 m) | None | Design to Decentraland's limits |
| Runtime | Sandboxed JS (no DOM, no `fetch` without a permission, no `setTimeout` guarantees) | Browser | Shared code already avoids these |

## Decentraland notes

- All Decentraland code must be reachable from `main()` in
  `platforms/dcl/src/index.ts`.
- SDK7 is an ECS: entities are IDs, components are data, systems run every
  frame. The adapter hides this from shared code.
- The SDK version is pinned in `platforms/dcl/package.json` (7.33.0). Upgrade
  with `npm --prefix platforms/dcl run upgrade-sdk`, then run `npm run build`.
- `@shared` resolves through `paths` in `platforms/dcl/tsconfig.json`, and
  the SDK's esbuild honours it. Shared JSON is bundled, so `resolveJsonModule`
  is on.
- Don't hand-edit `assets/scene/main.composite` or `main.crdt`. The Creator
  Hub (https://decentraland.org/download/creator-hub) can open
  `platforms/dcl` as a scene, but anything placed visually there is
  Decentraland-only. Prefer placing things in `shared/src/level.ts`.
- Official AI skills for SDK7: `npx skills add decentraland/sdk-skills --all`
  (they install into `.agents/`, `.claude/`, `agent/` and
  `skills-lock.json`; keep `agent/` and `skills-lock.json` in
  `platforms/dcl/.dclignore` if installed there). The offline reference is in
  `docs/dcl-sdk-reference/`, and the docs are at https://docs.decentraland.org.

## Web notes

- three.js 0.187 and Vite 8 are pinned in `platforms/web/package-lock.json`.
  Import addons from `three/addons/...`.
- `main.ts` order: renderer → scene → platform → player → `startGame` →
  animation loop (`player.update` → `platform.tick` → `pick` → `renderUi` →
  render).
- Colliders are a flat list of meshes used for ground, walls, the camera and
  clicks. If the levels get big, swap in a BVH (`three-mesh-bvh`) or a
  physics engine (Rapier) behind the same list.

## Verifying changes

1. `npm run typecheck`, then `npm run build`. Both must pass.
2. `npm run web`: click to lock the mouse, walk around, and check the HUD
   position updates.
3. Decentraland preview (`npm run dcl`, or `npm run dcl -- --no-client` +
   `npm run dcl:proton` on Linux/Proton): check the same scene looks and
   behaves the same.
4. When you touch rendering, transforms or assets, compare the orientation
   markers on both platforms.
