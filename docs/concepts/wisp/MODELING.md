# Wisp companion: modeling brief (round 1, three candidates)

We're modeling all three wisp concepts so the user can pick one from real renders. Each modeler builds ONE variant.
Concept sheets (AI images, use as reference, not blueprints) are next to this file:

| Variant | Sheet | Folder for your work |
|---|---|---|
| A, Lantern Moth | `variant-a-lantern-moth.png` | `a-lantern-moth/model/` |
| B, Astrolabe Lantern | `variant-b-astrolabe-lantern.png` | `b-astrolabe-lantern/model/` |
| C, Sun Sprite | `variant-c-sun-sprite.png` | `c-sun-sprite/model/` |

The design text for each is in `prompts/common.txt` and `prompts/A.txt`, `B.txt`, `C.txt`. The game's spec for the
wisp is in `docs/GAME.md` ("The wisp", "How the wisp looks") and `shared/src/spire/wisplook.ts` (colours per path).

## Tools

- Blender 5.2: `/home/kris/Applications/blender-5.2.4-linux-x64/blender` (not on PATH). Run headless:
  `"$BLENDER" -b --factory-startup --python-exit-code 1 --python build_<name>.py -- <args>`.
- Follow the house pattern in `docs/concepts/props/vent/build_vent.py` and
  `docs/concepts/shardling/titan-pup/model/build_shardling.py`: one Python script builds the model from scratch with
  bmesh, sets materials, exports the GLB, and optionally renders previews. The script is the source of truth; the
  `.blend` is saved for convenience.
- ffmpeg is installed; ImageMagick is NOT. Compose contact sheets inside Blender (render to images, then paste pixels
  with numpy, or render one wide frame with several copies side by side) or with ffmpeg `hstack`/`vstack`.

## What it is in the game

`platforms/dcl/src/companion.ts`. Today the wisp is a 0.24 m glowing core sphere inside a 0.6 m soft halo sphere. It
floats 0.9 m right of the player's shoulder, 1.5 m up, eases after you and bobs. It fires a bolt about once a second
(the halo "pops" to 1.7x for 0.15 s). The game keeps drawing the soft halo and the bolts itself, so **the model is only
the solid wisp**: no halo sphere, no bolt, no trail.

The third-person camera sees it **from behind and slightly above, 1 to 3 m away**. That view matters most.

## Hard requirements

- **Size**: the whole model fits in a 0.40 m box (wings, rings, rays included). The glowing core/body is about
  0.20 to 0.26 m across, like today's core.
- **Origin = the centre of the glowing core.** Metres, scale 1. Blender Z-up, export Y-up (glTF default).
- **Facing**: the wisp faces and fires along **Blender -Y**, which the glTF export turns into +Z forward (same as
  `build_shardling.py`). So the "back" is +Y in Blender.
- **Rigid parts, no skinning, no armature.** Each part that moves is its own object, pivot where it rotates
  (wing root, ring centre, hand centre). The game animates by turning/scaling nodes.
- **Low poly**: 200 to 600 triangles total, flat shaded facets.
- **Recolourable glow**: every glowing part uses a material whose name starts with `glow_` (e.g. `glow_core`,
  `glow_wing`). The game repaints those per path (Gold, Sunfire, Prism, Swarm). Non-glowing parts (brass, eyes) use
  plain materials. Default baked colour = the Gold path: core `#FFD159`, halo/edge `#FFBF4D`, strong emission.
- **Never red or orange.** Keep the gold pale and yellow, not amber.
- Node names: a root named `wisp`, children named by part (`core`, `wing_FL`, `ring_1`, `hand_L`, ...). Add an empty
  named `muzzle` where the bolt should leave.

## Renders (the user picks from these, so make them good and comparable)

Same setup for all three variants so they compare fairly:

- Engine EEVEE (Blender 5.2 name: `BLENDER_EEVEE`), 1280x960, world colour `#0b101b`, bloom via the compositor
  (Glare node, Bloom/Fog Glow) so emissive parts glow. Filmic/AgX view, no denoise needed.
- A key light from the upper left, cool blue (`#8cbfff`, like the storm), plus a faint cyan rim from behind-right
  (`#3fe0f5`), so the gold reads against cold light like in the game.
- Camera focal length 50 mm, aimed at the origin. Fit the 0.40 m box with some air.

Write these to your folder:

1. `hero.png`: 3/4 front view (camera azimuth 35° off the forward axis, elevation 12°). Firing pose if the variant has
   one (wings flared, rings aligned, hands forward).
2. `back.png`: the in-game view: from directly behind and 25° above, camera 1.6 m away (wider, so the wisp is small
   in frame, like in play).
3. `colourways.png`: four renders side by side (Gold, Sunfire, Prism, Swarm), 3/4 front, colours from
   `shared/src/spire/wisplook.ts` (`WISP_COLOURS`: core and halo values; Prism use its first cycle tint mixed in).
4. `turntable.mp4`: 4 s, 360° spin at elevation 12°, 30 fps, 640x480, with the idle animation playing (flutter, ring
   spin, flame flicker, bob). Encode with ffmpeg, H.264, yuv420p.
5. `<name>.glb` and `<name>.blend`.

Look at your own renders and fix anything that reads badly (wrong size, red/orange cast, parts floating loose,
unreadable from the back view) before you finish. Compare against the concept sheet.

Report: file list, triangle count, node tree, forward axis, and one line on how it reads from the back view.

## Round 2: one model per path (decided 2026-11-27)

The user kept all three. At level 2 the player picks the wisp's aspect, and the gold orb turns into that path's model:

| Path | Model | Folder | Shipped as |
|---|---|---|---|
| base (level 1) | none: the game keeps drawing today's gold orb | | |
| Sunfire | C, Sun Sprite | `c-sun-sprite/model/` | `assets/models/wisp_sunfire.glb` |
| Prism | B, Astrolabe Lantern | `b-astrolabe-lantern/model/` | `assets/models/wisp_prism.glb` |
| Swarm | A, Lantern Moth | `a-lantern-moth/model/` | `assets/models/wisp_swarm.glb` |

`tools/models.recipes.mjs` copies each GLB unchanged (a `copy` recipe, like the vent and the Shardling).

### What changes from round 1

- **Bake the path's own colours**, from `WISP_COLOURS` in `shared/src/spire/wisplook.ts` (Sunfire for C, Prism for B,
  Swarm for A). The game no longer recolours the model per path. Keep the `glow_` material prefix anyway: the game
  may flash the glow nodes white on a level-up.
- **Animation clips in the GLB.** Decentraland can't move a GLB's child nodes from code, so every part motion has to be
  a clip. Two clips, both on the part nodes only (never on the root `wisp`: the game moves, bobs, scales and turns the
  root itself):
  - `idle`: a seamless loop, 2.0 s (flutter, ring spin, flicker, hand drift; no bob, the game bobs).
  - `fire`: 0.35 s, one shot. It starts and ends on the idle clip's frame 0 pose, so the game can cross-fade
    `idle` → `fire` → `idle` (0.1 s fades) once a second without a pop. The peak (wings flared, rings aligned,
    hands forward) is at about 0.12 s.
  Bake them as glTF animations (NLA tracks or actions named exactly `idle` and `fire`, exported with
  `export_animation_mode='ACTIONS'` or equivalent). Sample rate 30 fps is fine. Check the exported GLB lists exactly
  those two animations, each touching only part nodes.
- **Facing**: unchanged (Blender -Y, glTF +Z). The game turns the root to face where the wisp fires.
- **Size**: the 0.40 m box stays, except the moth's wings may span up to 0.50 m.
- **Budget**: up to 600 triangles, GLB under 120 KB.
- Re-render `hero.png`, `back.png`, `turntable.mp4` with the new colours and clips (the turntable plays `idle`, with
  one `fire` at the 2 s mark). Drop `colourways.png`.

### Learned in the client (2026-11-27)

- **The Decentraland client ignores glTF `doubleSided`.** A mirrored part with a two-sided material lost its back
  faces (the moth's left wings vanished). Build real back faces and export single-sided (`build_lantern_moth.py`,
  `obj()`).
- **No halo sphere over a model.** The game's soft halo sphere reads as a tinted disc in front of the model, so the
  path models have none (`WISP_MODELS[...].haloAlpha = 0`); the gold orb keeps its halo.
- **Pale emissive colours wash out to cream** in the client, the same as the game's own glow planes. Saturated
  emission (or a darker base colour) is the lever if a path needs to read more strongly.
- In-game screenshots are in `ingame/`.

## Round 3: the level-1 form, the Ember Bud (decided 2026-11-27)

Before level 2 the wisp is one model, the **Ember Bud** (option B in `orb-options.png`, prompt `prompts/orb.txt`).
All three path models hatch out of it. Folder: `d-ember-bud/model/`, shipped as `assets/models/wisp_base.glb`.

- A faceted warm-gold core (`glow_core`, `#FFD159`, pale and yellow, never amber or orange) wrapped in **three
  closed petal-plates** (`petal_1..3`, `glow_petal`, `#FFBF4D`), each its own node pivoting at its base under the core.
  About 0.25 m across (smaller and simpler than the three paths), 100-250 triangles, origin at the core's centre.
- It must read from behind and above: the petal tips make the silhouette, so they don't all meet in one point.
- Same rules as rounds 1-2: root `wisp` never animated, faces Blender -Y, `glow_` materials, rigid parts, no
  `doubleSided` (build real back faces if a part needs both sides), Filmic renders.
- **Clips**: `idle` (2.0 s seamless loop: the petals breathe open a few degrees, the core turns slowly), `fire`
  (0.35 s: the petals flick open and back, peak at about 0.12 s, starting and ending on idle frame 0) and `open`
  (0.6 s, one shot, the level-2 hatch: the petals fold all the way open and the core swells; it starts on idle
  frame 0 and does NOT come back, the game swaps in the path model when it ends).
- Renders: `hero.png`, `back.png`, `turntable.mp4` (idle, one fire at 2 s), and `open.png` (a strip of 4 frames of
  the `open` clip).
