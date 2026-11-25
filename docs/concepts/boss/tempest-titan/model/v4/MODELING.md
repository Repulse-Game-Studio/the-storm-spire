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

- About 3,500 triangles in total (limit 4,500), flat-shaded, Quaternius-style chunky facets.
- Export **one `.glb`**, all objects at their assembled positions (phase 1 pose).
  `tools/make-models.mjs` can then make the coloured copies, as it does for the current Sentinel.
- The idle loop is baked into the GLB (below). The phase spread and attack colours are left to the game code.

## The built model (`model/`)

| File | What |
|---|---|
| `build_titan.py` | Builds the model and the idle loop from scratch in Blender (clears the scene first). Every size and motion is a number in this file |
| `export_titan.py` | Checks the loop is seamless, exports `tempest_titan.glb` (one animation, `idle`) and saves the `.blend` |
| `review_render.py` | Review renders (lights and camera in a `review` collection, left out of the export) |
| `tempest_titan.glb` / `.blend` | The result: 25 meshes, 3,446 triangles, 7 materials, 303 KB |
| `preview_*.png`, `preview_idle.gif` | Hero, front and side renders, and the idle loop |
| `compare_concept.png` | The hero render next to `0-hero.png`, and the front and side next to the turnaround at the same scale |
| `v1`, `v2`, `v3` | Earlier versions, kept for reference |

**Idle** (4 s, loops, rigid object keys only): the body bobs 0.12 m and leans a little, the head nods and looks around,
the shoulders rise and fall, the arms swing and the fists curl (left and right out of step), the core pulses twice,
the funnel rings spin (lower rings faster: 1, 1, 2, 2, 3, 3 turns per loop, the tip 4, the inner cone 1), and the eight
rocks orbit (the small inner ones twice per loop) and tumble. No rock touches a fist, a ring or another rock at any frame.

Not in the model yet: the core's attack colours, the phase spread and the white phase 4. Those are for the game
code to do (recolour `core`, push `shoulder_*`, `ring_*` and `orbit_*` outwards). If the funnel is recoloured per phase, recolour `cone` with it or leave it stone.
