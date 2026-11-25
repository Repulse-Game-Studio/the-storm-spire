# Tempest Titan: modeling brief

The new look for the Sentinel boss. These sheets are AI concept images (Codex, `gpt-6-astra`) for modeling the boss in
Blender. Use them as reference; they are not exact blueprints.

| Sheet | Use it for |
|---|---|
| `0-hero.png` | The approved concept: mood, in-game lighting |
| `1-turnaround.png` | Front, side, back and 3/4 proportions (guide lines line up across the views) |
| `2-parts.png` | The separate meshes and where each pivot goes |
| `3-details.png` | Head, fist, chest core, funnel ring and plate-seam close-ups |
| `4-phases.png` | How the parts spread per phase, the material colours and the core's attack colours |

## Where the sheets disagree (decisions)

- **Funnel.** The turnaround and phase sheets draw one continuous corkscrew; the parts sheet draws 6 separate open
  C-rings. **Model it as 6 separate rings plus a tip**, so each ring can spin at its own speed and the rings can spread
  out per phase. Overlap them so the funnel still reads as one corkscrew.
- **Phase 4.** Its core and eyes are **white**, not violet (violet already means the tall Thunderclap).
- **Arms.** Use the turnaround's pose: arms hanging slightly out and forward, fists half closed. The open hand on the
  details sheet is an optional extra pose (a second fist mesh), not needed for the first build.

## Scale and origin

- **Origin = the centre of the chest core.** The game places the boss by that point, and the hit sphere (2 m radius,
  `T.EYE_RADIUS`) and the weak spot (0.7 m, `T.EYE_CORE_RADIUS`) are centred on it.
- Size as built (metres, scale it in `look.ts` if needed): core 1.79 m tall and 1.34 m wide; 8.9 m wide from fist
  to fist; head top +3.0 m; funnel tip −7.7 m (10.7 m tall in all); 3.9 m deep (core tip −0.4 m, back plate +3.3 m).
  These come from `1-turnaround.png` at 53.2 px per metre, measured from the core's centre. The arms reach past the 2 m hit sphere, so only the torso area takes
  hits. That's fine.
- +Z forward (the face looks along +Z), Y up, metres. Apply all transforms before export.

## Parts (25 meshes, rigid, no skinning)

Name them exactly like this so the code can find them:

`head`, `torso`, `core`, `shoulder_L`, `shoulder_R`, `upperarm_L`, `upperarm_R`, `fist_L`, `fist_R`,
`ring_1` … `ring_6` (top to bottom), `tip`, `cone`, `rock_1` … `rock_8`.

- `cone` is the solid inner cone of the funnel (a child of `funnel`, like the rings and the tip), so nobody sees
  through the ribbons. Each `rock_N` rides its own `orbit_N` empty under `TempestTitan`.

- Put each object's pivot where the parts sheet's cross is: for example the fist at the wrist, a ring at its centre on the funnel axis.
- Keep the plate seams as **thin separate emissive strips** (or part of the same mesh with the seam material) on
  torso, shoulders and arms.
- `core` must be its own object with its own material: the game recolours it per attack.

## Materials (flat colour, no textures)

| Material | Hex | Emissive |
|---|---|---|
| stone_dark | `#272E40` | no |
| stone_light | `#3C4662` | no |
| funnel | `#586993` | no |
| debris | `#414A60` | no |
| core | `#19C6DA` | yes (0.45) |
| seam | `#3FE0F5` | yes (1.2) |
| eyes | `#65FCFD` | yes (3.0) |

Every plate uses `stone_light`, so the body reads as one dark slate like the concept; `stone_dark` is only the
under-body, the neck, the palms and the recesses between plates. The inner `cone` also uses `stone_light`. The core's
emission is kept low on purpose: scene light still shades its facets, so it reads as a cut crystal in one material.

Attack colours for the core (the game sets these, no need to model them): red, orange, magenta, violet. Phase 4 is white.

## Budget and export

- About 2,600 triangles and 6,100 GPU vertices in total (limit 4,500 triangles), flat-shaded, Quaternius-style chunky
  facets. Count GPU vertices as well as triangles: flat shading gives every facet its own vertices.
- Plain glTF only (no Draco or meshopt compression).
- Export **one `.glb`**, all objects at their assembled positions (phase 1 pose).
  `tools/make-models.mjs` can then make the coloured copies, as it does for the current Sentinel.
- The idle loop is baked into the GLB (below). The phase spread and attack colours are left to the game code.

## The built model (`model/`)

| File | What |
|---|---|
| `build_titan.py` | Builds the model and the idle loop from scratch in Blender (clears the scene first). Every size and motion is a number in this file |
| `export_titan.py` | Checks the loop is seamless, exports `tempest_titan.glb` (one animation, `idle`) and saves the `.blend` |
| `review_render.py` | Review renders (lights and camera in a `review` collection, left out of the export) |
| `tempest_titan.glb` / `.blend` | The result: 25 meshes, 2,577 triangles, 6,107 GPU vertices, 37 primitives (draw calls), 7 materials, 240 KB |
| `preview_*.png`, `preview_idle.gif` | Hero, front and side renders, and the idle loop |
| `compare_concept.png` | The hero render next to `0-hero.png`, and the front and side next to the turnaround at the same scale |
| `retopo_before_after.png` | v4 next to the current model: the same four renders, and the wireframes |
| `v1` … `v4` | Earlier versions, kept for reference (v4 is the model before the retopology pass) |

**Idle** (4 s, loops, rigid object keys only): the body bobs 0.12 m and leans a little, the head nods and looks around,
the shoulders rise and fall, the arms swing and the fists curl (left and right out of step), the core pulses twice,
the funnel rings spin (lower rings faster: 1, 1, 2, 2, 3, 3 turns per loop, the tip 4, the inner cone 1), and the eight
rocks orbit (the small inner ones twice per loop) and tumble. No rock touches a fist, a ring or another rock at any frame
(the smallest gap over the loop is 0.19 m, between two rocks; 0.37 m to a fist).

### Retopology (in `build_titan.py`, runs for every part)

Each part is still built from overlapping convex stones. After a part's stones are made, the script:

1. **Drops hull points nobody needs** (`slim`): a point goes if the visible surface of its stone stays within 7 cm
   (and within 12% of the stone's thinnest side, so teeth and fingers keep their shape). 269 points.
2. **Deletes the faces inside other stones of the same part** (`skin`). This is exact: the face is clipped against
   the other stones' planes, and it goes only if less than 4 x 4 cm of it shows. With backface culling on, renders
   with and without this step differ in at most 13 of 921,600 pixels.
3. **Triangulates each facet with fat triangles** (`finish`), and gives all triangles of one facet the same normal,
   so the GPU shares their vertices. Facets less than 8 degrees apart also share a normal.

Also: seam strips drop the stations on straight runs, the small funnel rings have fewer segments (13, 13, 12, 10, 9,
8), the inner cone has 5 levels instead of 8, the four smallest rocks have 9 points instead of 12, and the dark elbow
ball moved from `upperarm_*` to `fist_*` (it sits on the fist's pivot, so it looks the same and the upper arm needs one
primitive fewer).

| | v4 | now | change |
|---|---|---|---|
| Triangles | 3,446 | 2,577 | -25% |
| GPU vertices | 8,502 | 6,107 | -28% |
| Primitives (draw calls) | 39 | 37 | -2 |
| GLB | 303 KB | 240 KB | -21% |
| Triangles with an angle under 5 degrees | 52 | 20 | |

Things that were tried and dropped, or left alone on purpose:

- **One closed shell per part (boolean union).** The cut lines add more vertices than the hidden faces save: 5,175
  triangles and 12,781 GPU vertices. Collapsing edges afterwards still gave 3,787 triangles and lost the flat facets.
  So the parts are open skins: the holes are inside other stones, where no camera can look.
- **Faces hidden by another part** (a shoulder inside the torso, the head in the neck) stay. The parts move against
  each other in the idle loop and spread per phase, so those faces can come into view.
- Do not triangulate a facet without giving its triangles the facet's normal: that alone raised the GPU vertices from
  8,502 to 9,522.

### Side view (against `1-turnaround.png` SIDE, funnel axis at Y 1.2)

Changed from v4: the whole face sits 0.3 m further back (brow at Y 0.44, was 0.14; concept 0.45), the pecs and abs
0.1 m further back with a dark socket behind the core, the fists 0.25 m further **forward** (knuckles at Y 0.07, was
0.31; concept 0.0), the trapezius hump 0.08 m lower, and the rock orbits are tighter (largest radius 2.25 m, was
2.6 m) and start with the wide ones at the sides.

The side view is still 11% deeper than the concept's (3.95 m against 3.57 m), and that cannot be fixed without
hurting the front view: the top funnel ring reaches 1.8 m in front of the axis, as the concept's FRONT view asks
(1.83 to 1.94 m), but the concept's SIDE view draws the same ring only about 1.2 m deep. The two views disagree; the
front view wins. The concept's SIDE view also draws the core twice as tall as its FRONT view does.

Not in the model yet: the core's attack colours, the phase spread and the white phase 4. Those are for the game
code to do (recolour `core`, push `shoulder_*`, `ring_*` and `orbit_*` outwards). If the funnel is recoloured per phase, recolour `cone` with it or leave it stone.
