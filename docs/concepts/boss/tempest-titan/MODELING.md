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

## Parts (25 stone meshes + 8 glow meshes, rigid, no skinning)

Name them exactly like this so the code can find them:

`head`, `torso`, `core`, `shoulder_L`, `shoulder_R`, `upperarm_L`, `upperarm_R`, `fist_L`, `fist_R`,
`ring_1` … `ring_6` (top to bottom), `tip`, `cone`, `rock_1` … `rock_8`.

- `cone` is the solid inner cone of the funnel (a child of `funnel`, like the rings and the tip), so nobody sees
  through the ribbons. Each `rock_N` rides its own `orbit_N` empty under `TempestTitan`.

- Put each object's pivot where the parts sheet's cross is: for example the fist at the wrist, a ring at its centre on the funnel axis.
- The plate seams are **thin separate emissive strips** on torso, shoulders and arms.
- **Glow nodes.** Every emissive piece is its own child node with exactly one material, so the game can recolour it
  without touching the stone (`CONTRACT.md` has the table). No stone mesh uses `core`, `eyes` or `seam`.

  | Node | Parent | Material | Triangles | What |
  |---|---|---|---|---|
  | `core` | `body` | `core` | 36 | the chest crystal |
  | `eyes` | `head` | `eyes` | 20 | both eye slits |
  | `seams_torso` | `torso` | `seam` | 108 | the torso's seam strips |
  | `seams_shoulder_L` / `_R` | `shoulder_*` | `seam` | 47 / 50 | the cap's seams and the joint glow under it |
  | `seams_upperarm_L` / `_R` | `upperarm_*` | `seam` | 36 / 32 | the seams down the arm (there is no separate elbow glow) |
  | `seams_fist_L` / `_R` | `fist_*` | `seam` | 3 / 3 | the wrist glow, between forearm and hand |

  The forearm and the wrist glow are built once and mirrored (as the hand always was), so both wrists show the same
  glow from the front; before, the two forearms were the same stone turned differently and one hid its glow.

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

All seven materials are single-sided (backface culling on, `doubleSided: false` in the GLB); the review renders are
made with culling on and show no holes from the hidden-face removal, from any side or in the spread poses. The glow
materials' base colour is their emissive colour.

Every plate uses `stone_light`, so the body reads as one dark slate like the concept; `stone_dark` is only the
under-body, the neck, the palms and the recesses between plates. The inner `cone` also uses `stone_light`. The core's
emission is kept low on purpose: scene light still shades its facets, so it reads as a cut crystal in one material.

Attack colours for the core (the game sets these, no need to model them): red, orange, magenta, violet. Phase 4 is white.

## Budget and export

- About 2,560 triangles and 6,060 GPU vertices in total (limit 4,500 triangles), flat-shaded, Quaternius-style chunky
  facets. Count GPU vertices as well as triangles: flat shading gives every facet its own vertices.
- Plain glTF only (no Draco or meshopt compression).
- Export **one `.glb`**, all objects at their assembled positions (phase 1 pose).
  `tools/make-models.mjs` can then make the coloured copies, as it does for the current Sentinel.
- All 25 animation clips are in the GLB (below). The attack and phase colours are left to the game code.

## The built model (`model/`)

| File | What |
|---|---|
| `build_titan.py` | Builds the model from scratch in Blender (clears the scene first). Every size is a number in this file |
| `anim_titan.py` | Run after it: makes the 25 clips (one action per clip, one slot per animated object, a muted NLA track per clip). Every pose and timing is a number in this file |
| `check_titan.py` | Checks every clip for parts that run into each other and for the arena rule (below) |
| `export_titan.py` | Exports `tempest_titan.glb` with one glTF animation per clip, checks it against `CONTRACT.md` (stops with an error otherwise) and saves the `.blend` |
| `anim_render.py`, `anim_sheets.sh` | Review renders of any clip and frame; the sheets and GIFs in `anim_sheets/` |
| `review_render.py` | Rest-pose review renders (lights and camera in a `review` collection, left out of the export) |
| `tempest_titan.glb` / `.blend` | The result: 44 nodes, 33 meshes (25 stone + 8 glow), 2,561 triangles, 6,061 GPU vertices, 37 primitives (draw calls), 7 materials, 25 animations, 622 KB (241 KB of it mesh, the rest animation) |
| `preview_*.png`, `preview_idle.gif` | Hero, front and side renders, and the idle loop |
| `anim_sheets/<k>.png`, `.gif` | Per attack: wind-up end, charge, fire peak and fire end from the hero angle, and the whole wind-up, charge, fire sequence. Also `hit`, `overload`, `idle_enraged`, `death`, `idle` |
| `compare_concept.png`, `retopo_before_after.png` | From v5 (before the glow split): the render next to the concept, and v4 next to v5 |
| `v1` … `v5` | Earlier versions, kept for reference (v4 = before the retopology pass, v5 = before the glow nodes and the clips) |

To rebuild everything: run `build_titan.py`, `anim_titan.py`, `check_titan.py`, then `export_titan.py` (with `HERE`
set to this folder) in Blender, then `npm run models -- tempest_titan` in the repo root (copies the GLB to `assets/`
and runs the game's own check).

### Animation clips (30 fps, rigid node animation)

**Rest pose** = the model as built = frame 0 of `idle`. Clips chain without a pop: the export checks, on the GLB,
that every clip starts and ends on the pose the contract names, and that every loop is seamless.

| Clip | Length | Loop | From → to | What it does |
|---|---|---|---|---|
| `idle` | 4.0 s | yes | rest → rest | bobs 0.2 m, nods and looks round, arms swing out of step, fists curl, the core pulses twice |
| `idle_enraged` | 4.0 s | yes | rest → rest | hunched, shoulders up, fists raised and clenched, three heaves per loop, the head snaps side to side, everything shakes, funnel and rocks twice as fast. It passes through rest for an instant at the loop point |
| `windup_<k>` | 0.6 s | no | rest → pose | a short move the other way, then into the pose with a small overshoot |
| `charge_<k>` | 1.0 s | yes | pose → pose | holds the pose, trembling, the core pulsing |
| `fire_bolts` | 1.1 s | no | pose → rest | fists overhead, a last pull up, both slam down to the sides and front, the body drops 0.85 m |
| `fire_orb` | 1.0 s | no | pose → rest | fists flank the core, pull back, both arms thrust forward with a lunge, recoil |
| `fire_clap` | 1.1 s | no | pose → rest | arms open wide with bent elbows, fists smash together in front of the core; the rings are knocked down one after the other (the shockwave) |
| `fire_sweep` | 1.2 s | no | pose → rest | wound up to its left with the right fist across the chest; the torso unwinds and the right arm backhands flat out to its right at chest height, then back |
| `fire_shards` | 1.0 s | no | pose → rest | hunched and shaking; arms flung out and down, the rocks burst to twice their orbit and come back |
| `fire_skyfall` | 1.2 s | no | pose → rest | arms high and wide, head back; they drag down in front with folded elbows, the body drops 0.8 m and recovers |
| `hit` | 0.4 s | no | rest → rest | knocked back 0.5 m, head and arms thrown back, the funnel stalls for the length of the clip |
| `overload_in` | 0.8 s | no | rest → slumped | a jolt up, then it sags: head down, shoulders and arms hanging, the core shrinks, the funnel stops |
| `overload` | 2.0 s | yes | slumped → slumped | slumped, swaying slowly; the funnel only rocks to and fro |
| `overload_out` | 0.8 s | no | slumped → rest | heaves itself up, the funnel starts again |
| `death` | 2.5 s | no | rest → broken apart | 0.55 s of arching back and shaking, then the head, the shoulders (with the upper arms), the fists, the six rings and the rocks fly outwards and fall; the torso topples back, the core goes out. Pieces end up to 12.6 m out and the funnel 5.6 m lower (gravity is nested and light, 4.5 m/s2): hide the model when it ends |

`<k>` is `bolts`, `orb`, `clap`, `sweep`, `shards`, `skyfall`; the contract's table describes each pose.

- **Spins.** Rings, tip, inner cone, rock orbits and rock tumbles turn in every clip. Each clip turns each of them a
  whole number of times, so every clip starts and ends on the rest angles: idle → wind-up → charge → fire → idle has
  no jump in the funnel. Speeds (turns per second, rings 1 to 6): idle 0.25, 0.25, 0.5, 0.5, 0.75, 0.75; charging
  1, 1, 1, 2, 2, 2; charging skyfall and shards 2, 2, 2, 3, 3, 3 (rocks 2); enraged idle twice the idle speeds.
  Wind-ups speed up to the charge speed, fires slow down from it.
- **Every clip keys the same 55 channels** (37 animated nodes: `body`, `head`, `core`, `funnel`, the six arm parts,
  rings, `tip`, `cone`, orbits, rocks), also the ones it leaves at rest, so an engine that switches clips always puts
  every node back. `torso` and the glow nodes are never animated.
- **In the GLB** the clips are sampled at 30 fps with linear interpolation; keys that interpolation already gives
  (within 2 mm or 0.15 degrees) are left out, 20,518 of 52,030 kept.
- **No intersections.** `check_titan.py` samples every second frame of every clip but the death: no fist, arm,
  shoulder or head sinks more than 0.12 m deeper into another part than it does at rest (the neck may 0.5 m, an upper
  arm in the chest's side 0.4 m, the two fists 0.25 m when they clap).
- **Arena rule** (from the game: the Titan rises through the Crown tier's open centre). In model units, anything more
  than 1.1 m above the core stays within 4.9 m of the vertical axis through the core, in every clip but the death
  (largest: `fire_clap` 4.82 m). That is why the clap opens the arms with bent elbows and not straight out to the
  sides, the shards and sweep arms go out below chest height, and the arms go up and come down in front of the body
  for bolts and skyfall. Below 1.1 m the arms reach up to 6.8 m to the side (`fire_shards`). The raised fists reach
  7.0 m above the core (`skyfall`), 6.7 m (`bolts`); the orb throw and the shards reach 4.2 m in front.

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

| | v4 | v5 | now (glow nodes, mirrored forearms, 25 clips) |
|---|---|---|---|
| Triangles | 3,446 | 2,577 | 2,561 |
| GPU vertices | 8,502 | 6,107 | 6,061 |
| Primitives (draw calls) | 39 | 37 | 37 |
| GLB | 303 KB | 240 KB | 622 KB (mesh 241 KB) |
| Triangles with an angle under 5 degrees | 52 | 20 | |

The glow split costs no extra primitives: a seam used to be a second or third primitive of its stone mesh and is now
the only primitive of its glow node.

Things that were tried and dropped, or left alone on purpose:

- **One closed shell per part (boolean union).** The cut lines add more vertices than the hidden faces save: 5,175
  triangles and 12,781 GPU vertices. Collapsing edges afterwards still gave 3,787 triangles and lost the flat facets.
  So the parts are open skins: the holes are inside other stones, where no camera can look.
- **Faces hidden by another part** (a shoulder inside the torso, the head in the neck) stay. The parts move against
  each other in the clips, so those faces can come into view.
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

Not in the model: the core's attack colours, the phase colours and the white phase 4. Those are for the game code
to do, by recolouring the glow nodes. The game can't move nodes, so there is no phase spread; all motion is in the
clips. If the funnel is recoloured per phase, recolour `cone` with it or leave it stone.
