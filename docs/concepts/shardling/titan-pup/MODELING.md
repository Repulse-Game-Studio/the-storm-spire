# Shardling "Titan Pup": modeling brief

The new look for the Shardlings, the boss's adds: a small, simple cousin of the Tempest Titan
(`docs/concepts/boss/tempest-titan/`). The sheets are AI concept images (Codex, `gpt-6-astra`, with the Titan's hero
sheet attached as the style reference) for modeling it in Blender. Use them as reference; they are not exact
blueprints. The prompts are in `../prompts/`, and the three variants the user didn't pick are in `../`.

| Sheet | Use it for |
|---|---|
| `0-hero.png` | The approved concept (variant A): mood, in-game lighting, the fuse colours |
| `1-turnaround.png` | Front, side, back and 3/4 proportions (guide lines line up across the views) |
| `2-parts.png` | The separate meshes and where each pivot goes |
| `3-states.png` | Emerge, chase, hit, fuse and burst: the poses for the clips |

## What it is in the game

`platforms/dcl/src/adds.ts`. The boss spawns 3 to 8 of them at a time (at most 8 alive, `T.SHARD_POOL`). Each one
rises out of the stone floor in 0.7 s, glides after the player, stops 1.9 m away and burns a 1 s fuse (it glows
red), then bursts. The wisp can shoot them; they die in a few hits (white flash on each). They must read from
10 to 15 m away. Everything is ×8, so it has to be cheap.

## Scale and origin

- **Origin = the floor point under the funnel axis.** The game puts the root on the surface the Shardling stands on
  and only turns it (yaw) to face the player. +Z forward (the face looks along +Z), Y up, metres, scale 1 in game.
- Size (from `1-turnaround.png`, 272 px per metre, ground line = funnel tip):

  | | Height above the origin (m) |
  |---|---|
  | body top | 1.20 |
  | brow | 0.93 |
  | eyes | 0.86 |
  | core centre | 0.67 (the game's hit centre is `y + 0.7`, `shardCenter`) |
  | fist centres | 0.54, at x ±0.50 |
  | body bottom | about 0.46 |
  | ring 1 top | 0.39 |
  | funnel tip | 0.03 (it hovers just above the floor) |

  The body is about 0.90 m wide and 0.72 m deep; fist to fist about 1.2 m; each fist about 0.30 m. Ring 1 is about
  0.66 m across, ring 2 about 0.45 m, ring 3 about 0.30 m. The rock is about 0.10 m and orbits at about 0.45 m from
  the axis, at about 0.28 m height.

## Parts (rigid, no skinning)

Like the Titan, but far fewer: one body instead of head + torso + shoulders, floating fists with no arms, 3 funnel
rings instead of 6, one rock instead of 8.

- `body`: head and torso in one rounded chunk of chunky stone plates, a heavy two-lobed brow, no neck. A dark socket
  in the lower front holds the core. Use `stone_light` for the plates, `stone_dark` only for recesses (eye sockets,
  the core socket, the gaps between plates).
- `core`: the elongated cyan diamond crystal (an octahedron stretched in Y), about 0.22 m tall.
- `fist_L`, `fist_R`: blocky fists, 3 or 4 finger blocks and a knuckle plate, half closed, knuckles facing forward
  and slightly out. Pivot at the wrist (the inner side, towards the body).
- `ring_1`, `ring_2`, `ring_3`: flat twisted ribbon rings, open C-shapes that overlap so the funnel reads as one
  corkscrew (like the Titan's). Pivot at the ring's centre on the funnel axis.
- `tip`: the sharp stone point under ring 3.
- `rock`: one small faceted rock on an `orbit` empty.
- **Glow nodes** (one material each, so the game can recolour them): `glow_body` (the two eye slits and the seam lines
  running from the core between the plates, as thin flat strips), `glow_fist_L`, `glow_fist_R` (the band at each
  wrist). The core is its own node already.

## Materials (flat colour, no textures, all single-sided)

| Material | Hex | Emissive |
|---|---|---|
| stone_light | `#3C4662` | no |
| stone_dark | `#272E40` | no |
| funnel | `#586993` | no |
| debris | `#414A60` | no |
| core | `#19C6DA` | yes (0.45, like the Titan's: it reads as a cut crystal) |
| glow | `#3FE0F5` | yes (1.5) |

The game recolours `core` and `glow`: white on a hit, red during the fuse.

## Budget

At most 700 triangles, 1,600 GPU vertices and 13 primitives (draw calls), GLB at most 150 KB including the clips.
Flat-shaded, Quaternius-style chunky facets. Count GPU vertices as well as triangles: flat shading gives every facet
its own vertices. Plain glTF only (no Draco or meshopt). `CONTRACT.md` has the exact node, material and clip rules.

## The built model (`model/`)

Built the Tempest Titan's way, with its helpers copied into `build_shardling.py` and its tolerances scaled by 0.11
(1.2 m against 10.7 m): convex stone hulls, the slim / skin / finish retopology, flat facets that share one normal,
one action per clip with a muted NLA track each, and a contract check on the exported GLB.

| File | What |
|---|---|
| `build_shardling.py` | Builds the model from scratch in Blender (clears the scene first). Every size is a number in this file |
| `anim_shardling.py` | Run after it: makes the 5 clips (one action per clip, one slot per animated object, a muted NLA track per clip). Every pose and timing is a number in this file |
| `check_shardling.py` | Checks every frame of every clip but the burst: no part sinks more than 1.2 cm deeper into another than at rest, nothing goes under the floor, and everything is under it on frame 0 of `emerge` |
| `export_shardling.py` | Exports `shardling.glb` with one glTF animation per clip, checks it against `CONTRACT.md` (stops with an error otherwise) and saves `shardling.blend` |
| `review_render.py` | Rest-pose review renders, upright (lights and camera in a `review` collection, left out of the export). The lights turn with the camera, so the side and back views are lit like the hero view |
| `compare_render.py`, `compose_compare.py` | The comparison with the concept: front, side, back and 3/4 at the turnaround's scale, upright and in the rest pose, under the turnaround (`turn_cmp.jpg`), and the hero render next to `0-hero.png` (`hero_cmp.jpg`). Its lights turn with the camera too |
| `anim_render.py`, `anim_sheets.sh` | Review renders of any clip and frame; the sheets and GIFs in `anim_sheets/` |
| `shardling.glb` / `.blend` | The result (pass 2): 16 nodes, 12 meshes (8 stone + 4 glow), 661 triangles, 1,534 GPU vertices, 13 primitives, 6 materials, 5 animations, 100 KB (40 KB of it mesh, 23 KB animation keys, 37 KB JSON) |
| `preview_hero.png`, `preview_front.png`, `preview_side.png`, `preview_far.png` | Hero, front and side renders (upright), and the hero angle from 12 m |
| `compare_turnaround.jpg`, `compare_hero.jpg` | The model under the concept turnaround (row 1 the concept, row 2 upright, row 3 the rest pose, one scale) and next to `0-hero.png`. `compare_turnaround_v1.jpg`, `compare_hero_v1.jpg` and `compare_concept.png` are pass 1 |
| `v1/` | The pass 1 scripts and GLB |
| `anim_sheets/<clip>.png`, `.gif` | Six frames of each clip, and each clip as a GIF; `all.gif` plays emerge, chase, hit, chase, fuse, burst |

To rebuild everything (headless, no add-on needed):

```
blender -b --factory-startup --python-exit-code 1 --python build_shardling.py --python anim_shardling.py \
        --python check_shardling.py --python export_shardling.py
BLENDER=blender ./anim_sheets.sh
blender -b --factory-startup --python build_shardling.py --python review_render.py -- "$PWD/preview_" hero,front,side,far 900
blender -b shardling.blend --python compare_render.py -- <dir> && python3 compose_compare.py <dir>
```

then `npm run models -- shardling` in the repo root.

### Counts

| Node | Material | Triangles | GPU vertices |
|---|---|---|---|
| `body` | stone_light + stone_dark (2 primitives) | 343 | 752 |
| `core` | core | 8 | 24 |
| `glow_body` | glow | 16 | 36 |
| `fist_L`, `fist_R` | stone_light | 66 each | 176 each |
| `glow_fist_L`, `glow_fist_R` | glow | 16 each | 30 each |
| `ring_1`, `ring_2`, `ring_3` | funnel | 40, 36, 32 | 98, 78, 72 |
| `tip` | funnel | 8 | 20 |
| `rock` | debris | 14 | 42 |
| **Total** | | **661** (limit 700) | **1,534** (limit 1,600) |

13 primitives, not 12: the contract's tree has 11 mesh nodes, and `body` needs two materials. The contract's budget
was changed to 13 (`shared/src/spire/shardlook.ts` still says 12).

Size as built, upright: 1.20 m tall, 0.92 m wide (body), 1.20 m fist to fist, 0.74 m deep (0.71 m without the core);
brow lobes 0.90 to 1.05, eyes 0.83 to 0.92, core centre 0.67, fists 0.24 m across with their centres 0.54 up at
x ±0.485, body underside 0.49, ring 1's top edge 0.475 to 0.535 (0.60 m across), ring 2 0.39 m across, ring 3 0.23 m,
tip 0.135 down to 0.03, rock 0.10 m on a 0.45 m orbit at 0.28 m. The rest pose in the GLB leans 12 degrees, which
makes it 1.19 m tall with the core at 0.60 m and the tip 0.044 m above the floor.

### Pass 2: closer to the turnaround

Pass 1 is in `v1/` and in `compare_*_v1.jpg`. Pass 2 was fitted against `1-turnaround.png` view by view
(`compare_render.py`, and the silhouette's width measured row by row on the sheet). What changed:

- **No gap under the body.** Ring 1's top edge is now at 0.475 to 0.535 m (it was 0.35 to 0.40) and its lid is a
  dish 14 cm deep; the body's underside (0.49 m) sits in the dish. The four turnaround views show no clear space
  between body and funnel, upright or leaning. The body clears the ring at every angle
  the ring turns to (`check_shardling.py`: nothing touches at rest, and no clip sinks a part into another).
- **Funnel: a stepped corkscrew.** Measured on the sheet the funnel is a cone 0.56 m across under the body, 0.34 m at
  ring 2 and 0.18 m at ring 3 (the brief's 0.66 / 0.45 / 0.30 were too wide); as built it is 0.60 / 0.39 / 0.23 m,
  between the two. The bands lean in like the cone, each ring drops 6 to 7 cm round its turn (3 to 5 before) and
  ends in a blunt cut, each one overlaps the next, and the darker cone under each band shows between the bands.
  The tip is 10.5 cm long (6.5 before) and still ends 3 cm above the floor.
- **Fists: round boulders.** One 22-point boulder each (0.24 m), with three low plates that follow its curve: the
  curled fingers (the big square one in front), the knuckles above them and the thumb on the inner side. Pass 1
  stacked flat slabs on a block. The wrist band is a thinner drum (3 cm) without the end that is inside the fist.
- **Body: a round lump of fitted plates.** The plates are now the cells of a Voronoi diagram of 26 hand-placed
  points on the egg (19 plates; the cells of the face are left to the hand-made brow, muzzle and jaw plates), so
  they tile the body with narrow gaps and no holes. Each plate's face is a chord of the egg, so the silhouette is
  the egg's, with shallow notches. The egg is wider (0.85 m against 0.77 m) and taller. The points are not in rows, so
  the back shows no horizontal bands. The brow lobes are 2.5 cm thinner and sit 3 cm further back, so they no longer
  stick out of the dome like a visor; the eyes, the core and its socket are as in pass 1.
- **Seams** are now one flat quad a run (3 runs a side), pushed out just far enough to clear the plates under them:
  one clean zigzag from the core to the wrist. Pass 1 dropped every station onto the plates, which broke the line
  up on the new, rounder plates. They float up to 4 cm over the gaps they cross.
- **Clips.** The body rises a little inside the rig whenever it swells, squashes or tilts (`body.z`: 3 cm in the
  chase hops, 4 cm in the hit and at the end of the fuse, 2 to 2.5 cm in emerge), and it twists 3 degrees in the
  chase, not 5, so it stays clear of ring 1, which is now right under it. The funnel's pivot moved up with ring 1
  (0.36 to 0.52 m), so its stretch goes downwards only.
- **Review lights.** In `compare_render.py` all three suns shone from the front (the one called "back" as well), and
  in `review_render.py` three of the four did, so the side and back views were nearly black. The lights now turn
  with the camera in both. The materials are unchanged.

What still differs from the concept: the brow lobes are flat slabs, not the painted rounded boulders, and the face
under them is one flat dark block (kept from pass 1); the funnel is a solid stepped cone, where the hero image shows
loose open ribbons (open ribbons with an inner cone cost twice the triangles); seen level from the front, the
underside between the jaw plates and ring 1 is in the body's own shadow and reads as a dark band; the body has
fewer and bigger plates than the painting.

### Decisions

- **Body = plates on a dark egg.** A 20-point dark under-body carries 19 `stone_light` plates (Voronoi cells, see
  pass 2) and 6 hand-made face slabs: one flat many-sided face and chamfered sides each. A flat facet with five
  corners costs 5 GPU vertices for 3 triangles, so plates are far cheaper than the Titan's rounded boulders (the
  first try with boulders was 804 triangles and 1,893 vertices). The plates' back faces are deleted (they lie in the
  under-body). A plate's sides go on into the under-body past its cell, so two neighbours meet in a narrow V and
  the dark under-body shows only where three plates meet.
- **Face.** The two brow lobes are thick slabs facing forward and up, low at the middle, overhanging a flat dark face
  block by about 5 cm. The eyes are two flat four-cornered slits 4 mm in front of that face; two muzzle plates under
  them and two jaw plates leave a dark diamond round the core. The core is an 8-triangle octahedron, half sunk.
- **Seams** are flat strips (one quad a run, 3 cm wide: wide for the size so they show from 15 m), running from the
  core out to each wrist, each run pushed out until it clears the plates under it.
- **Fists.** A round boulder with three low plates (fingers, knuckles, thumb); built once and mirrored. The wrist
  band is a six-sided drum on the inner side, the pivot at its centre.
- **Funnel: solid ribbons, no inner cone.** The Titan's ribbons are thin bands round a separate cone. Here each ring
  is the band plus a lid and an underside that run to the axis (4 triangles a segment, not 8; 9, 8 and 7 segments).
  Nobody sees through the funnel, and the steep shadowed undersides read as the darker cone between the bands. Each
  ring drops 6 to 7 cm round its turn, which gives the corkscrew; ring 1's lid is a dish for the body's underside.
- **The lean is in the rest pose** (`rig` turned 12 degrees). `rig`'s pivot is on the funnel axis at the core's
  height, so the body stays over the origin and the funnel trails behind. `fuse` straightens up in its first 0.25 s.
- **Ring speeds** are 1, 2 and 3 turns per second in `chase` (the brief's 1.5 can't loop in 1.0 s).
- **Burst and the core.** `core` is a child of `body`, which shrinks to 0.01. The core shrinks with it and then, from
  0.2 s when the body's scale no longer changes, grows 100 times while it flies off (its keys are in the body's
  space: up to 100 for the scale and about 100 m for the position). Growing it while the body is still shrinking
  would show it many times too big between two keys, because an engine interpolates the two scales separately.
- **In the GLB** the clips are sampled at 30 fps with linear interpolation; keys that interpolation already gives
  (within 0.5 mm or 0.15 degrees) are left out, about 1,570 of 2,912 kept. Every clip keys the same 26 channels on the 12
  animated nodes. `hit` is 7.5 frames, so its last key sits at 0.25 s between two frames.

### Review (blender-asset-qa)

`qa_check.py` (game profile) on `shardling.blend`, pass 2: no z-fighting, no flipped or inconsistent normals, no
non-manifold or degenerate faces, no n-gons, scale 1 on every object. What it reports, all meant:

- the two eye slits as "floating" (its only errors): they sit 4 mm in front of the face and the check's contact
  tolerance is 2 mm; with `--tol 0.006` it passes;
- the rock as "enclosed, not touching": it orbits free;
- 2 touching face pairs between neighbouring rings: a ring's underside dips into the lid of the ring below. They spin
  at different speeds, so nothing can be deleted, and they face opposite ways, so they can't flicker;
- the lowest point is 3 to 4 cm above the floor: it hovers.

Its random-colour and wireframe sheets and the renders with backface culling on show no holes from any side.

Against the concept (`compare_turnaround.jpg`, `compare_hero.jpg`): the round body, the plate layout on the back, the
funnel tucked under the body, the stepped corkscrew, the long tip and the round fists match the turnaround in all
four views; the brow, the eye slits, the core, the seams, the wrist bands and the funnel read from 12 m
(`preview_far.png`). What still differs is listed under pass 2 above.
