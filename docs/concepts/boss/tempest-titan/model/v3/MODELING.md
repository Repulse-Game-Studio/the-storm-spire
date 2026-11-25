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
- Size as built (metres, scale it in `look.ts` if needed): core 1.64 m tall; 9.6 m wide from fist to fist; head top
  +3.3 m; funnel tip −7.4 m (10.7 m tall in all). The arms reach past the 2 m hit sphere, so only the torso area takes
  hits. That's fine.
- +Z forward (the face looks along +Z), Y up, metres. Apply all transforms before export.

## Parts (20 meshes, rigid, no skinning)

Name them exactly like this so the code can find them:

`head`, `torso`, `core`, `shoulder_L`, `shoulder_R`, `upperarm_L`, `upperarm_R`, `fist_L`, `fist_R`,
`ring_1` … `ring_6` (top to bottom), `tip`, `rock_1` … `rock_4`.

- Put each object's pivot where the parts sheet's cross is: for example the fist at the wrist, a ring at its centre on the funnel axis.
- Keep the plate seams as **thin separate emissive strips** (or part of the same mesh with the seam material) on
  torso, shoulders and arms.
- `core` must be its own object with its own material: the game recolours it per attack.

## Materials (flat colour, no textures)

| Material | Hex | Emissive |
|---|---|---|
| stone_dark | `#2E384A` | no |
| stone_light | `#6E82A5` | no |
| funnel | `#7C9AC3` | no |
| debris | `#7789AB` | no |
| core | `#1FFDFF` | yes |
| seam | `#65FCFD` | yes |
| eyes | `#65FCFD` | yes |

Attack colours for the core (the game sets these, no need to model them): red, orange, magenta, violet. Phase 4 is white.

## Budget and export

- About 3,000 triangles in total, flat-shaded, Quaternius-style chunky facets.
- Export **one `.glb`**, all objects at their assembled positions (phase 1 pose).
  `tools/make-models.mjs` can then make the coloured copies, as it does for the current Sentinel.
- The idle loop is baked into the GLB (below). The phase spread and attack colours are left to the game code.

## The built model (`model/`)

| File | What |
|---|---|
| `build_titan.py` | Builds the model and the idle loop from scratch in Blender (clears the scene first). Every size and motion is a number in this file |
| `export_titan.py` | Checks the loop is seamless, exports `tempest_titan.glb` (one animation, `idle`) and saves the `.blend` |
| `review_render.py` | Review renders (lights and camera in a `review` collection, left out of the export) |
| `tempest_titan.glb` / `.blend` | The result: 20 meshes, 2,984 triangles, 7 materials, 278 KB |
| `preview_*.png`, `preview_idle.gif` | Hero, front and side renders, and the idle loop |
| `fist_closeup.png` | The fist from the front, the side, 3/4 and below, next to the concept's fists |

**Idle** (4 s, loops, rigid object keys only): the body bobs 0.12 m and leans a little, the head nods and looks around,
the shoulders rise and fall, the arms swing and the fists curl (left and right out of step), the core pulses twice,
the funnel rings spin (lower rings faster: 1, 1, 2, 2, 3, 3 turns per loop, the tip 4), and the four rocks orbit and tumble.

Not in the model yet: the core's attack colours, the phase spread and the white phase 4. Those are for the game
code to do (recolour `core`, push `shoulder_*`, `ring_*` and `orbit_*` outwards).
