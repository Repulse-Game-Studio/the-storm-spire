# Boss VFX for the Tempest Titan: what's possible, where to get it, how to wire it in

Research note, 2026-11-25 (jam due 2026-12-01). Scope: the Decentraland build (`@dcl/sdk` 7.33.0, the Unity
explorer) first, with the three.js port in mind. No code was changed for this note.

Sources are cited inline. **[src]** means checked in the installed SDK under `platforms/dcl/node_modules/@dcl/`.
**[explorer]** means checked in the Unity explorer source (`github.com/decentraland/unity-explorer`, `main`, read
2026-11-25). **[docs]** means docs.decentraland.org. ⚠️ **UNVERIFIED** marks anything I couldn't confirm from a
primary source.

---

## TL;DR

- **There is a native `ParticleSystem` component in 7.33.0** (component id 1217), and the Unity explorer
  implements it with Unity's own particle system. It's the biggest win available: textured, additive,
  sprite-sheet-animated, burstable particles, at the cost of one entity per emitter. Today we fake particles with
  tweened boxes, so this is a straight upgrade.
  [src](../../platforms/dcl/node_modules/@dcl/protocol/proto/decentraland/sdk/components/particle_system.proto),
  [docs](https://docs.decentraland.org/creator/scenes-sdk7/3d-content-essentials/particle-system),
  [explorer](https://github.com/decentraland/unity-explorer/tree/main/Explorer/Assets/DCL/SDKComponents/ParticleSystem).
- **Hard budget: about 1000 rendered particles per scene.** Above that, the explorer scales down every emitter's
  `rate`. Plan for about 600 live particles at peak.
- **Other tools:** emissive PBR or unlit materials with alpha; texture offset and tiling tweens
  (`Tween.setTextureMove` and `setTextureMoveContinuous`) for scrolling energy; `TweenSequence`; `Billboard`
  (now with `targetEntity`); `LightSource` (very limited); GLB clips (skeletal, object or shape-key); and
  `GltfNodeModifiers`, which we already use.
- **Doesn't exist:** custom shaders, scene-controlled post-processing or bloom, decals, trail or line renderers,
  camera shake, distortion, vertex colours on GLBs, and UV or material animation inside GLBs.
- **Bloom is a player setting, not ours:** it's on in the Medium and High presets and off in Low. Effects must read
  without it.
- **Assets:** generate our own particle textures with a Node tool (cleanest licence, matches `make-sfx`), and top up
  with CC0 packs from **Kenney** (Particle Pack and Smoke Particles) and a handful of CC0 OpenGameArt sheets.
  Avoid EmberGen trial exports: the licence forbids commercial use of trial output.
- **Top picks for the remaining days, about 3.5 dev-days in total:**
  1. Particle impact bursts on every lightning strike.
  2. A charge-up "inhale" on the core during casts.
  3. A storm aura around the Titan.
  4. Textured, rotating telegraph circles.
  5. A Storm Orb trail.
  6. The Overload burst.
  7. A multi-stage death.

  See [§5](#5-prioritised-shortlist-titan-attacks-phases-death).

---

## 1. What the DCL SDK7 renderer supports for VFX (7.33.0, Unity explorer)

### 1.1 Feature table

| Feature | In 7.33.0? | Key facts | Source |
|---|---|---|---|
| **ParticleSystem** | **Yes** | Covered in detail in §1.2 | [src] `ecs/dist/components/extended/ParticleSystem.d.ts`, proto above; [docs](https://docs.decentraland.org/creator/scenes-sdk7/3d-content-essentials/particle-system); added in SDK **7.22.3 (Apr 8 2026)**, bursts updated in **7.22.4** ([release notes](https://docs.decentraland.org/creator/scenes-sdk7/api-reference/releases)) |
| **Material: PBR** | Yes | `albedoColor`, `emissiveColor`, **`emissiveIntensity` (default 2)**, `emissiveTexture`, `metallic`, `roughness`, `transparencyMode` (`MTM_OPAQUE`/`ALPHA_TEST`/`ALPHA_BLEND`/`ALPHA_TEST_AND_ALPHA_BLEND`/`AUTO`), `alphaTest` (default 0.5), `castShadows`. **The `emissive_texture` and `bump_texture` ignore tiling and offset** (proto comment). The docs say an `albedoColor` above 1 also reads as emissive. `MTM_AUTO` ignores texture alpha on desktop, so set the mode explicitly | [src] `protocol/proto/decentraland/sdk/components/material.proto`; [docs materials](https://docs.decentraland.org/creator/scenes-sdk7/3d-content-essentials/materials) |
| **Material: unlit (`setBasicMaterial`)** | Yes | `texture`, `diffuseColor`, `alphaTest`, `alphaTexture` (unlit only: "Alpha textures are no longer supported on PBRMaterial"), `castShadows`. Ignores lights, so it's the right choice for flat glowing FX quads | same |
| **Texture tiling and offset** | Yes, but desktop only | `Texture.offset` and `tiling` (`uv = offset + uv × tiling`), `wrapMode` (`TWM_REPEAT`/`CLAMP`/`MIRROR`; clamp ignores tiling), `filterMode`. The docs say these are "only supported in the DCL 2.0 desktop client". They only apply to the main `texture` | [src] `common/texture.proto`; [docs materials] |
| **Texture tweens** | Yes, but desktop only | `Tween.setTextureMove(e, start, end, ms, movementType?, easing?)` and `Tween.setTextureMoveContinuous(e, dir, speed, movementType?, ms?)`, with `TMT_OFFSET` or `TMT_TILING`. Works inside `TweenSequence`. **Durations are in ms** | [src] `ecs/dist/components/extended/Tween.d.ts:126,157`, `tween.proto`; [docs materials] |
| **Tween modes** | Yes | `Move`, `Rotate`, `Scale`, `TextureMove`, `RotateContinuous`, `MoveContinuous`, `TextureMoveContinuous`, `MoveRotateScale` (7.21.0). `TweenSequence` loops with `TL_RESTART` or `TL_YOYO`. 31 easing curves (back, elastic, bounce…) | [src] `tween.proto`, `tween_sequence.proto` |
| **GLB animation (`Animator`)** | Yes | Skeletal, object and shape-key (morph) animation; any number of clips; they must be embedded in the GLB. Per-state `weight` (marked @experimental), `speed`, `loop`, `shouldReset` | [src] `animator.proto`; [docs animations](https://docs.decentraland.org/creator/3d-modeling-and-animations/animations) |
| **GLB material features** | Partly | Supports Base Color, Metallic, Roughness, Specular, **Emissive, Emission Strength**, Alpha, Normal. "**Vertex painting … isn't currently supported**". Prefer alpha clip over alpha blend. Transparency is sorted per object only. Emissive gives "a blurred glow" but doesn't light nearby objects | [docs 3D materials](https://docs.decentraland.org/creator/3d-modeling-and-animations/materials) |
| **GltfNodeModifiers** | Yes | Overrides the `Material` (or `castShadows`) of one GLB node by path. An empty first path applies to all nodes. Already used for the Titan's glow | [src] `gltf_node_modifiers.proto` |
| **LightSource** | Yes, but tight | Point or spot. **Max 1 light per parcel**, with quality caps: **Low = no scene lights, Medium = 6, High = 10**. Over the cap, the lights nearest the player win. Only spot lights cast shadows, at most 3. Intensity is in candela (default 16000), with visible range of about `intensity^0.25`. Lights baked into a GLB are ignored. Lights only render while the player is in the scene | [src] `light_source.proto`; [docs lights](https://docs.decentraland.org/creator/scenes-sdk7/3d-content-essentials/lights) |
| **Billboard** | Yes | Modes `BM_NONE`/`X`/`Y`/`Z`/`ALL`. `targetEntity` (7.24.5) lets it face an entity instead of the camera | [src] `billboard.proto`; [docs positioning](https://docs.decentraland.org/creator/scenes-sdk7/3d-content-essentials/entity-positioning) |
| **VisibilityComponent** | Yes | `visible` and `propagateToChildren`: a cheaper hide than scaling to 0. ⚠️ We haven't compared the two in the client | [src] `visibility_component.proto` |
| **VirtualCamera / MainCamera** | Yes | A scene can take over the camera, but control returns to the player with "a fixed transition of 0.5 seconds", and a camera parented to the player locks its rotation. **Not usable for shake** (§2.6) | [src] `virtual_camera.proto`; [docs camera](https://docs.decentraland.org/creator/scenes-sdk7/3d-content-essentials/camera) |
| **VideoPlayer / VideoTexture** | Yes | A video can be used as a material texture. Too heavy and risky for FX; not planned. ⚠️ Video FX not tested | [src] `common/texture.proto` (`VideoTexture`) |
| **Bloom / post-processing** | **No scene control** | The explorer has a bloom pass in its URP post stack, but it's a **player quality toggle**: `bloomEnabled: 0` in `QualityPresetLow.asset` and `1` in the Medium and High presets, overridable in settings. No SDK component touches it | [explorer] `Explorer/Assets/DCL/Settings/Settings/QualityPreset*.asset`, `Quality/Runtime/URPSettingsApplier.cs` |
| **Custom shaders, decals, trail/line renderers, distortion, screen-space FX** | **No** | No such component in `ecs/dist/components/generated/` (full list checked) | [src] |
| **UV or material animation inside a GLB** (e.g. `KHR_animation_pointer`, `KHR_texture_transform`) | **Don't plan for it** | The animation docs list only object, skeletal and shape-key animation. ⚠️ Not explicitly ruled out, just not documented | [docs animations] |

### 1.2 ParticleSystem details (what matters for us)

Fields from the 7.33.0 proto [src]:

- **Emission:** `active`, `rate` (10/s), `maxParticles` (1000), `lifetime` (5 s), `bursts`
  (`{time, count, cycles, interval, probability}[]`).
- **Shape:** `Point`, `Sphere{radius}`, `Cone{angle, radius}` or `Box{size}`, through the `ParticleSystem.Shape.*`
  helpers.
- **Motion:** `gravity` (a multiplier on -9.81), `additionalForce`, `initialVelocitySpeed` (a range),
  `limitVelocity{speed, dampen}`.
- **Size, rotation and colour:** `initialSize` and `sizeOverTime` (ranges), `initialRotation` and
  `rotationOverTime`, `faceTravelDirection`, `initialColor` (a random range) and `colorOverTime` (lerped start → end).
- **Rendering:** `texture` (a `Texture` with `src`, `wrapMode`, `filterMode`), `blendMode` (`PSB_ALPHA`, `PSB_ADD`
  or `PSB_MULTIPLY`), `billboard` (default true), `spriteSheet{tilesX, tilesY, framesPerSecond}`.
- **Simulation:** `loop` (true), `prewarm`, `simulationSpace` (`PSS_LOCAL` or `PSS_WORLD`), `playbackState`
  (`PS_PLAYING`, `PS_PAUSED` or `PS_STOPPED`).

How the explorer behaves:

- **Scene budget.** The docs say: "The engine caps the number of maximum particles that are rendered at any given
  time to 1000." In code, `ParticleSystemBudgetSystem.cs` sums every system's live particles each frame. Over
  `MaxSceneParticles = 1000`, it sets `rateOverTimeMultiplier = rate × (1000/total − 0.2)`. In other words it only
  throttles `rate`; **bursts aren't scaled** (my reading of the source; a per-system `maxParticles` still caps
  them). [explorer] `SDKComponents/ParticleSystem/Systems/ParticleSystemBudgetSystem.cs`, `ParticleSystemPlugin.cs`.
- **Sprite sheets run at a fixed FPS**, not over the particle's lifetime: `timeMode = FPS`, `mode = Grid`. A
  12-frame sheet at 24 fps plays in 0.5 s whatever the lifetime is. You can't pick one cell of an atlas per
  emitter, so each particle kind needs its own texture. [explorer] `ParticleSystemApplyPropertiesSystem.cs:264-282`.
- **Playback only reacts to a changed component.** The state is read only when the component is dirty:
  - `PS_PLAYING` calls `Play()` only `if (!isPlaying)`.
  - `PS_STOPPED` calls `Stop(…StopEmittingAndClear)`.

  So a finished one-shot (`loop: false`) can be re-fired by writing `PS_PLAYING` again. To re-fire a burst that's
  still playing, write `PS_STOPPED` on frame N and `PS_PLAYING` on frame N+1. Both writes in the same frame
  collapse to the last value. [explorer] `ParticleSystemPlaybackSystem.cs`. ⚠️ **UNVERIFIED in the client:**
  inferred from the source, so test it first.
- **The emission cycle length isn't set by the SDK.** `ApplyMain` never sets Unity's `main.duration`, so burst
  `time`s are relative to the prefab's default cycle. ⚠️ **UNVERIFIED:** the prefab's value wasn't checked (Unity's
  default is 5 s). Keep burst `time` at 0.
- **Other rules from the docs:**
  - The Transform's scale doesn't scale particles.
  - Particles are only visible while the player is inside the scene.
  - `PSS_WORLD` is the documented way to leave a trail behind a moving emitter.
  - `billboard: true` rotates particles on one axis only.
  - `faceTravelDirection` overrides `billboard`.
- **Leaving the scene stops every system, and coming back re-plays those set to `PS_PLAYING`.** [explorer]
  `OnSceneIsCurrentChanged`.
- **Not documented:** texture size or format rules for particles. Use our asset rule: power-of-two PNG, at most
  1024 ([scene limitations](https://docs.decentraland.org/creator/scenes-sdk7/optimizing/scene-limitations)).
- ⚠️ **UNVERIFIED:**
  - Support in the browser (Bevy) explorer and on mobile. The docs list no platform exceptions.
  - Whether a negative `initialVelocitySpeed` pulls particles inward (Unity allows it, but the explorer path wasn't
    tested).

### 1.3 Scene limits for our World (36 parcels in `shared/world.json`)

From [scene limitations](https://docs.decentraland.org/creator/scenes-sdk7/optimizing/scene-limitations). In
Worlds, "All other limits in worlds are per parcel, including triangles, materials, etc." With n = 36:

| Limit | Formula | Our budget | Kind |
|---|---|---|---|
| Triangles | n × 10 000 | 360 000 | soft |
| Entities | n × 200 | 7 200 | soft |
| Bodies (meshes) | n × 300 | 10 800 | soft |
| **Materials** | log2(n+1) × 20 | **≈ 104** | soft |
| **Textures** | log2(n+1) × 10 | **≈ 52** | soft |
| Particles rendered | fixed | 1 000 | engine cap |
| Lights | 1 per parcel; 0 / 6 / 10 by quality | effectively **6** for most players, **0** on Low | engine cap |
| Texture size | power of two, ≤ 1024 | | rule |
| World storage | 100 MB per NAME (+100 MB per LAND, +100 MB per 2 000 MANA); 36 MB fixed for ENS-domain worlds | | hard |

Soft limits "mostly result in degraded performance rather than a hard failure", and "Only entities that are
currently being rendered in the scene are counted."

⚠️ **Watch materials, our tightest budget.** Each pooled FX box in `fx.ts`, `stormkit.ts`, `bolts.ts` and the
other attack files gets its own `Material.setPbrMaterial`, and repaints create more. Whether the explorer counts
identical primitive materials once or once per entity is **UNVERIFIED**. If it counts per entity, we may already be
over about 104. Moving particles to `ParticleSystem` (one material per emitter in the explorer) helps either way.

### 1.4 The SDK template's notes are stale in two places

The SDK scene template's `sdk7-examples.mdc` (once copied into `docs/dcl-sdk-reference/`, since removed from this
repo) has two examples that don't match 7.33.0:

- **LightSource:** the example uses `PBLightSource_ShadowType.ST_HARD`, but in 7.33.0 `shadow` is a plain `bool`
  and the proto has no ShadowType.
- **`setTextureMoveContinuous`:** the example shows `(entity, dir, 2000)`, but the real signature is
  `(entity, dir, speed, movementType?, duration?)`.

The note's own header says it's superseded by `decentraland/sdk-skills`. Trust the `.d.ts` files.

---

## 2. Techniques that fit these limits

| Technique | How in DCL | Cost | Looks like | three.js port |
|---|---|---|---|---|
| **2.1 Native particle bursts and loops** | One `ParticleSystem` entity per effect slot, created at setup, parked `PS_STOPPED`. To fire: move it, set colours, then `PS_PLAYING`. Use `PSB_ADD` with a soft-dot or spark texture for lightning | 1 entity and about 1 material each; particles count toward the 1000 cap | Real additive sparks with gravity, drag and fade. Far better than our tweened boxes | No built-in. A small `InstancedMesh` or `Points` emitter driven by the same shared recipe, or a library such as three.quarks (⚠️ licence not checked) |
| **2.2 Flipbook sprites** | **Preferred:** `ParticleSystem.spriteSheet` with `tilesX`/`tilesY`/`fps` and a burst of 1 for a single animated sprite (explosion, flare, ring). **Fallback:** a plane with an unlit material and `tiling = 1/cols, 1/rows`, stepping `offset` from a system at 12–20 fps. That rewrites the material every step (one CRDT message), so keep it to a few entities. `Tween.setTextureMove` interpolates smoothly, so on its own it can't step frames | Low | Classic 2D FX in 3D. Fine at night with additive blending | `SpriteMaterial` or `ShaderMaterial` with UV offset per frame |
| **2.3 Scrolling energy** | `Tween.setTextureMoveContinuous` on a box or plane with a tiling streak texture (`TWM_REPEAT`): aim beam, Prism Sweep, updraft columns, the core's swirl | 1 tween per entity, runs in the client | A "flowing" beam instead of a flat bar. Desktop client only | `texture.offset` += speed × dt |
| **2.4 Emissive shells and scale tweens** | A sphere or cylinder primitive with alpha-blend emissive PBR, then `Tween.setScale` or `TweenSequence` (yoyo) to pulse. Already used for pulses and discs | Cheap | Reads as glow. Gets a bloom halo on Medium and High | `MeshStandardMaterial` with emissive, or `MeshBasicMaterial` + additive |
| **2.5 Baked-animation GLB effects** | A Blender-built mesh (shockwave torus, lightning bolt, shatter shards, a ring of runes) animated by object, skeletal or shape-key clips, with an emissive material; play it through `Animator`. **No vertex colours** and no UV or material animation, so colour comes from materials and `GltfNodeModifiers` | One `GltfContainer` per instance; clip playback runs in the client. About 0.5–1 day each to author | The best "designed" shapes (forked bolts with branches, an exploding core). Needs the Blender loop we already have for the Titan | `GLTFLoader` + `AnimationMixer`: the same file and clips, so the port gets this for free |
| **2.6 Screen shake (not available)** | We can't move the player's camera: `VirtualCamera` takes control and returns over a fixed 0.5 s, which is far too slow for shake. Substitutes we already have or can add: the HUD screen flash (`state.ts flash()`), `Physics.applyKnockbackToPlayer`, `InputModifier` stun, low thunder sound, and big world-space effects near the camera (a ground-dust ring burst, a falling-debris particle box over the player's area) | Cheap | "Felt" impact without moving the camera | The web build can add real camera shake in `player.ts` |
| **2.7 Telegraph "decals"** | No decal component, so use a flat plane or a thin cylinder 2–7 cm above the floor (as now), with an **unlit, alpha-blend textured ring or rune circle**, `Tween.setRotateContinuous` for spin, and the existing scale fill. Alpha-blend surfaces sort per object only, so keep a few cm between layers | 1–3 entities per circle; 1 texture shared by all circles | Readable magic circles instead of flat discs; works on Low quality (no lights needed) | Same plane with `MeshBasicMaterial`, `polygonOffset` |
| **2.8 Trails** | No trail renderer. A `PSS_WORLD` emitter parented to the moving thing (Storm Orb, Sunsparks, the wisp) leaves particles behind (documented). A stretched box between the last two positions is the cheap alternative | 1 emitter per trail; keep `rate` × `lifetime` small | Glowing comet tails | Ribbon mesh or the same particle emitter |
| **2.9 Hit flashes** | Boss: `GltfNodeModifiers` seams to white (done), plus a small additive spark burst at the hit point. Player: the HUD flash (done), plus an avatar-height red burst. Short-lived `LightSource` flashes are possible but capped at about 6 and absent on Low, so use at most 1–2 pooled lights | Cheap | Crisp feedback | Same, plus `PointLight` |
| **2.10 Lightning bolts** | Today: 3–4 jagged boxes from a pool (`stormkit.boltFx`). Upgrades: (a) **branching** (add 1–2 side boxes per segment), (b) a **double flash** (show, hide for 50 ms, show), (c) an impact burst (2.1), (d) a scrolling streak texture on the segments (2.3) | Cheap, but watch entity and material counts | Much more "electric" for little work | Same geometry; additive `MeshBasicMaterial` |

---

## 3. Where to get assets (licences checked 2026-11-25)

Project rule (AGENTS.md "Licences"): free, usable in both builds with raw files downloadable; CC0 preferred; CC-BY
only with a credit in `assets/CREDITS.md`.

### 3.1 Recommended

| Source | Licence (from its own page) | Useful for the storm boss | Notes |
|---|---|---|---|
| **Our own generated textures** (a new `tools/make-fx.mjs`) | Own work | Soft glow dot, 4-point spark star, ring, shockwave band, a jagged lightning streak (midpoint displacement), a lightning flipbook (4×4 frames, each a new random bolt), a rune circle, a smoke puff | **Best fit:** no licence risk, same pattern as `make-sfx`, and it can reuse the dependency-free PNG writer in `tools/generate-placeholder-assets.mjs` (`node:zlib`). Needs an RGBA path, since that writer is RGB only |
| **Kenney – Particle Pack** ([page](https://kenney.nl/assets/particle-pack)) | "Creative Commons CC0". [Support page](https://kenney.nl/support): "all game assets on the asset pages are public domain licensed (CC0)… Attribution is not required" | 80 files at 512 × 512 (sparks, flares, stars, circles, magic, smoke, according to the preview) | Already the right size (≤ 1024, power of two). ⚠️ **File names and contents UNVERIFIED**: the download is behind a JS donation prompt, so check the zip and its licence file |
| **Kenney – Smoke Particles** ([page](https://kenney.nl/assets/smoke-particles)) | CC0 (same) | 70 files of smoke and explosion puffs | For death dust and the Overload blast |
| **OGA – Explosion particles sprite atlas** (TheJosh, [page](https://opengameart.org/content/explosion-particles-sprite-atlas)) | CC0 | A 3 × 3 explosion atlas at **512 × 512** (`explosion_atlas_512x512.png`), made from Kenney's smoke | **Drops straight into `spriteSheet{tilesX:3, tilesY:3}`** |
| **OGA – Radial lightning effect** (13rice, [page](https://opengameart.org/content/radial-lightning-effect)) | CC0 | A radial spark sprite sheet plus 2 glowing variants (`spark_02/03.png`, about 180 KB each) | Strike impacts and the core charge flare |
| **OGA – Animated Blue Ring Explosion** (Grahhhhh, [page](https://opengameart.org/content/animated-blue-ring-explosion)) | CC0: "No copyright, no need to credit." | A ring-burst animation (zip, 986 KB) | The Thunderclap origin and the Overload ring. Repack to a power-of-two sheet |
| **OGA – Magic Summoning Circle** (City Building, [page](https://opengameart.org/content/magic-summoning-circle)) | CC0 | A 768 × 512 transparent PNG plus the `.blend` | Telegraph circles. **Resize to 512 × 512 or 1024 × 512** (not a power of two as shipped) |
| **OGA – 4 summoning circles** (Luke.RUSTLTD, [page](https://opengameart.org/content/4-summoning-circles)) | CC0 | 4 circles with `.svg` and `.ai` sources | The SVGs rasterise cleanly to any power-of-two size |
| **OGA – teleport circle sprite sheet** (gfroad, [page](https://opengameart.org/content/teleport-circle-sprite-sheet)) | CC0 | An animated circle sheet (1.7 MB) | Too big as is; downscale |
| **OGA – 2D Spell Effects** (Mikodrak, [page](https://opengameart.org/content/2d-spell-effects)) | CC0 | 10 pixel-art spell effects (zip) | Pixel style; may clash with our look |
| **OGA – Spark effect** (kurohina, [page](https://opengameart.org/content/spark-effect)) | CC0 | 2 tiny 9-frame spark strips | Too small to be useful in 3D |

OpenGameArt's [FAQ](https://opengameart.org/content/faq) defines CC0 as follows: "Works released under this license
may be copied, modified, distributed… without asking, crediting or notifying the creating artist." It also warns
that **"previews … may not fall under the same license … assume the previews are 'All rights reserved'"**, so only
use the downloaded files. Its PD/CC0 approval is a best effort, so record the page URL in CREDITS anyway.

### 3.2 Avoid or check first

| Source | Why |
|---|---|
| OGA – 2DFX Impact spritesheets (Inguz Media) | **CC-BY / CC-BY-SA** (needs credit, and SA adds share-alike), and 8192 × 8192 atlases. Skip |
| OGA – Plasma Electric Effect Animations (Reactorcore) | Good content, but ⚠️ **licence not readable from the page markup**; check it by hand before use |
| **poly.pizza** in general | Licences are **per model**: our 19 sources say CC0 (spot-checked: [Crystal](https://poly.pizza/m/nBlnK8G6xw) links to CC0 1.0), but another Quaternius model, [cwYvO5UauX](https://poly.pizza/m/cwYvO5UauX), is **CC BY 3.0**. Check each new model page. quaternius.com itself says "free Low Poly 3D Models, using the CC0 License." There's little FX content there anyway |
| **ambientCG** ([licence](https://docs.ambientcg.com/license/)) and **Poly Haven** ([licence](https://polyhaven.com/license)) | Both CC0 and redistribution-safe ("You can include the raw files in your project, for example a video game"; "You do not need to give credit"), but they're PBR surfaces, models and HDRIs, not VFX. A storm HDRI or sky could come from Poly Haven |
| **EmberGen (JangaFX)** ([EULA](https://jangafx.com/legal/end-user-license-agreement)) | 30-day trial. EULA §2.4: "**Trial License exports may not be used commercially unless a License is purchased**", and "Upon expiration, exports will no longer be allowed." "Commercially" isn't defined, so a free jam entry is ambiguous. Indie is $300/yr ([pricing](https://jangafx.com/software/pricing)). **Don't use trial output** |
| **Blender** (baked sims to GLB, or rendered flipbooks) | Free and already in our pipeline (the Titan). ⚠️ The [blender.org licence page](https://www.blender.org/about/license/) returned 403, so the "your output is yours" statement couldn't be quoted. It's widely understood that the GPL doesn't cover artwork made with Blender, but confirm it in a browser |
| Unreal or Fab packs, ripped assets, anything from the DCL client | Forbidden by AGENTS.md |

---

## 4. Integration plan for this repo

### 4.1 Where each piece goes (per AGENTS.md "Where does new code go?")

| Piece | File | What |
|---|---|---|
| **Texture generator** | **new** `tools/make-fx.mjs` (+ `npm run fx` in `package.json`) | Writes `assets/textures/fx/*.png` (RGBA, power of two, ≤ 512). Recipes live inline or in `tools/fx.recipes.mjs`, mirroring `make-sfx`. Edit the recipe, never the output |
| **Downloaded CC0 textures** | `assets/textures/fx/` (+ `tools/fx.sources.mjs` if make-fx should fetch and resize them, like make-models does) | Each one gets a row in `assets/CREDITS.md` **in the same change** (file, URL, author, CC0) |
| **Asset manifest** | `shared/src/assets.ts` | `fx: (name: string) => \`textures/fx/${name}.png\`` next to `model` and `sfx`. Code never uses string paths |
| **Emitter recipes (shared data)** | **new** `shared/src/spire/fx.ts` | Pure data, one engine-neutral recipe per effect (`EmitterSpec`: texture name, blend `add`/`alpha`, `rate`, `burst`, `lifetime`, size and colour ranges, `speed`, `gravity`, `shape`, `sheet {x, y, fps}`, `world: boolean`). The DCL runtime maps it 1:1 to `PBParticleSystem`, and the web port maps it to its own emitter. **This is what makes the port cheap.** Use type-only imports, per the hard rules |
| **Numbers** | `shared/src/spire/tuning.ts` | Pool sizes (`FX_EMITTERS_IMPACT`, …), a peak particle budget (`FX_PARTICLE_BUDGET: 600`), and timings (death stages, flash lengths). Colours stay in `platforms/dcl/src/palette.ts` (HUE) as today; consider moving the hues to shared later for the port |
| **Runtime (DCL)** | `platforms/dcl/src/fx.ts` | A pooled emitter API, e.g. `emit(kind, at, opts?)` and `attach(kind, parent)`, built on the recipes; the existing box pools stay as a fallback |
| **Callers** | `bolts.ts`, `skyfall.ts`, `rings.ts`, `orb.ts`, `beams.ts`, `sentinel.ts` (`sentinelCast`, `sentinelFire`, `setSentinelStage`), `fight.ts` (`startOverload`, `endOverload`, `win`, `damageBoss`) | One-line calls into `fx.ts`; no FX logic in the attack files |
| **Tests** | `shared/test/fx.test.ts` | Every recipe's peak particles (`burst + rate × lifetime`, × pool size) sums to ≤ `FX_PARTICLE_BUDGET`, every texture name exists in `assets/textures/fx/`, and every sheet's tile count matches the PNG size |
| **GLB effects (optional)** | Blender script under `docs/concepts/fx/<name>/` → recipe in `tools/models.recipes.mjs` that copies it (like `tempest_titan`) → `Assets.model('fx_shockwave')` | Only for the death or Overload shapes, and only if time allows |
| **Docs** | `docs/GAME.md` ("Built-ins used": add `ParticleSystem`; "What to check in the client": the particle items below) | |

### 4.2 Pooling rules (extend what `fx.ts` already does)

1. **Create every emitter entity once in `setupFx()`.** Never add or remove `ParticleSystem` components during the
   fight; only mutate them.
2. **Park emitters `PS_STOPPED` at y = -20**, as the box pools do. To fire: set `Transform.position`, update
   colours if needed, set `playbackState = PS_PLAYING`. To re-fire a slot that's still playing, stop on this frame
   and play on the next (§1.2). Keep the generation counter, so a stale timer never stops a reused slot.
3. **Round-robin pools per effect kind**, sized from `tuning.ts`. Bursts never exceed each emitter's
   `maxParticles`.
4. **A budget of about 600 live particles at peak**, leaving headroom under the 1000 cap for the ambient loops.
   Short lifetimes (0.3–0.8 s) for impacts.
5. **One texture per particle kind**, ≤ 256 px where possible. Atlas cells can't be chosen per emitter (§1.2).
   About 8 new textures fit easily in the budget of about 52.
6. **`resetFx()` sets every emitter to `PS_STOPPED`** (restart, retry, win, death) and stops the attached loops.
   The talent picker's freeze should also set `PS_PAUSED` on the loops, since particles run on real time, not
   fight `dt`.
7. **No light per effect.** At most 1–2 pooled `LightSource` flashes for the biggest moments (Overload, death);
   everything must still read on Low quality, which has no lights and no bloom.
8. **Desktop-only features** (texture tiling, offset and tweens): treat them as polish, and make sure the effect
   still reads if they're ignored.

### 4.3 Mapping to the three.js port

- `shared/src/spire/fx.ts` recipes feed a `Platform.emit(kind, at)` and `Platform.attachEmitter(kind, entity)`
  method pair. Add them when porting, implement them in both adapters, and document them in AGENTS.md's Platform
  table.
- Web adapter: one `InstancedMesh` of camera-facing quads per recipe, with an additive `ShaderMaterial` using the
  same PNGs and sheet maths. Or a library such as three.quarks (⚠️ licence and version not checked).
- GLB effects and textures are shared unchanged. Scrolling textures map to `texture.offset`. The web build can add
  real camera shake and bloom (`UnrealBloomPass`) on top.

---

## 5. Prioritised shortlist: Titan attacks, phases, death

Effort is for one developer who knows the codebase, including a client check. The first item builds the shared
emitter plumbing, and the rest reuse it.

| # | Effect | Where it fires | Build | Effort |
|---|---|---|---|---|
| **0** | **Plumbing:** `make-fx.mjs` (glow dot, spark, ring, streak), `Assets.fx`, `spire/fx.ts` recipes, the pooled emitter API in `fx.ts`, the budget test, and a **first client test** of ParticleSystem (texture, additive, burst re-fire, stop→play) | — | — | **4–5 h** |
| **1** | **Lightning impact burst**: additive white-cyan sparks (gravity 1, 30–40 burst, 0.5 s) plus a radial-flare flipbook, on every bolt, fork, trailing bolt and Skyfall strike. It replaces `glintBurst` there | `bolts.ts release()`, `skyfall.ts strike()`, `beams.ts finaleStrike()` | 2.1 + 2.2 | **2 h** |
| **2** | **Core charge "inhale"**: a sphere-shell emitter at the core pulling particles in the attack's colour (`castHue`), plus a pulsing emissive shell scale tween; it ends in a flash burst on `fire` | `sentinel.ts sentinelCast()` / `sentinelFire()` / `sentinelCastOff()` | 2.1 (⚠️ the inward pull needs a negative speed, or emit from radius r with `limitVelocity`; test it) + 2.4 | **3 h** |
| **3** | **Storm aura**: a looping cone emitter under the Titan's funnel (swirling dust and sparks, `PSS_WORLD`, about 60 live) plus occasional arcs (`boltFx` between fist and core every 2–4 s). Its colour follows the phase seams (`TITAN_PHASE_SEAMS`) and turns white in phase 4 | `sentinel.ts setupSentinel()`, `setSentinelStage()` | 2.1 + 2.10 | **2–3 h** |
| **4** | **Rune-circle telegraphs**: an unlit textured rune ring (CC0 summoning circle or a generated one) on the bolt and Skyfall discs, slowly spinning, with the existing fill and white-hot flash kept. The cast reads at a glance from the tier above | `bolts.ts arm()`, `skyfall.ts startSkyfall()` | 2.7 | **3 h** |
| **5** | **Storm Orb trail and parry pop**: a `PSS_WORLD` magenta emitter parented to the orb; a parry gives a gold burst plus a hot bolt back to the boss (already there) | `orb.ts` | 2.8 + 2.1 | **1.5 h** |
| **6** | **Overload burst**: a big ring burst from the core (blue ring-explosion flipbook), falling glass shards (Kenney smoke and sparks, gravity 1.5), one pooled `LightSource` flash for 0.3 s, a HUD flash, and the seams dim (done) | `fight.ts startOverload()` | 2.1 + 2.2 + 2.9 | **2 h** |
| **7** | **Multi-stage death** (`death` clip 2.5 s, then shrink): (a) 0–1 s rising crackle with arcs over the body and spark loops; (b) 1.5 s a white core flare (a billboard flipbook grown by scale tween), a skyward bolt and thunder; (c) at the shrink, an explosion atlas plus a shard rain and a dust ring on the fight tier; (d) the storm clears: stop the aura and the cloud bolts | `fight.ts win()`, `sentinel.ts` death branch | 2.1 + 2.2 + 2.4 + 2.10 | **3–4 h** |
| 8 | *(stretch)* **Branching, double-flash lightning** in `stormkit.boltFx` plus scrolling streak textures on the aim beam and Prism Sweep | `stormkit.ts`, `bolts.ts drawBeam()`, `beams.ts` | 2.10 + 2.3 | 2–3 h |
| 9 | *(stretch)* **Blender GLB shockwave** for the Thunderclap origin and death (an object-animated torus with an emissive material) | `rings.ts startClap()` | 2.5 | 4–6 h |

**Suggested order:** 0 → 1 → 2 → 7 → 3 → 6 → 4 → 5. Each one is shippable alone. Everything in items 0–7 adds
about 25 entities, 8–10 textures and one material per emitter.

### What to check in the client (add these to GAME.md when building)

- Does a `ParticleSystem` with a texture and `PSB_ADD` render in the Proton Windows client? Does writing
  `PS_PLAYING` again re-fire a finished one-shot? Does stop on one frame and play on the next re-fire a live one?
- Does the sprite sheet animate at the given fps? Do particles sort sensibly against the alpha-blend discs and the
  Titan's glow?
- Watch the frame rate and the explorer's particle-count debug widget (`<n> / 1000`, from
  `ParticleSystemBudgetSystem`) during Skyfall (16 strikes, about 20 particles each = 320) plus the aura.
- Do the effects still read with bloom off (the Low preset)?
- The materials count with the new pools: does the Creator Hub or explorer warn?

---

## Sources

- SDK 7.33.0 (installed): `platforms/dcl/node_modules/@dcl/protocol/proto/decentraland/sdk/components/*.proto`
  (`particle_system`, `material`, `tween`, `tween_sequence`, `light_source`, `gltf_node_modifiers`, `billboard`,
  `animator`, `visibility_component`, `virtual_camera`), `…/common/texture.proto`,
  `@dcl/ecs/dist/components/extended/{ParticleSystem,Tween}.d.ts`, `@dcl/ecs/dist/components/generated/`.
- Unity explorer source: [SDKComponents/ParticleSystem](https://github.com/decentraland/unity-explorer/tree/main/Explorer/Assets/DCL/SDKComponents/ParticleSystem)
  (`ParticleSystemPlaybackSystem.cs`, `ParticleSystemBudgetSystem.cs`, `ParticleSystemApplyPropertiesSystem.cs`,
  `ParticleSystemPlugin.cs`); the quality presets in `Explorer/Assets/DCL/Settings/Settings/QualityPreset{Low,Medium,High}.asset`.
- Decentraland docs: [Particle System](https://docs.decentraland.org/creator/scenes-sdk7/3d-content-essentials/particle-system) ·
  [Release notes](https://docs.decentraland.org/creator/scenes-sdk7/api-reference/releases) ·
  [Scene limitations](https://docs.decentraland.org/creator/scenes-sdk7/optimizing/scene-limitations) ·
  [Lights](https://docs.decentraland.org/creator/scenes-sdk7/3d-content-essentials/lights) ·
  [Materials (SDK)](https://docs.decentraland.org/creator/scenes-sdk7/3d-content-essentials/materials) ·
  [Materials (3D)](https://docs.decentraland.org/creator/3d-modeling-and-animations/materials) ·
  [Animations](https://docs.decentraland.org/creator/3d-modeling-and-animations/animations) ·
  [Camera](https://docs.decentraland.org/creator/scenes-sdk7/3d-content-essentials/camera) ·
  [Entity positioning](https://docs.decentraland.org/creator/scenes-sdk7/3d-content-essentials/entity-positioning).
- Particle Lab world for trying settings: `ParticleLab.dcl.eth`; the test scene is
  [sdk7-test-scenes/0,7-particle-system](https://github.com/decentraland/sdk7-test-scenes/tree/main/scenes/0,7-particle-system).
- Licences: [Kenney support](https://kenney.nl/support) · [Kenney Particle Pack](https://kenney.nl/assets/particle-pack) ·
  [Kenney Smoke Particles](https://kenney.nl/assets/smoke-particles) · [OpenGameArt FAQ](https://opengameart.org/content/faq) ·
  [ambientCG](https://docs.ambientcg.com/license/) · [Poly Haven](https://polyhaven.com/license) ·
  [JangaFX EULA](https://jangafx.com/legal/end-user-license-agreement) · [JangaFX pricing](https://jangafx.com/software/pricing) ·
  the OGA pages linked in §3.1.
