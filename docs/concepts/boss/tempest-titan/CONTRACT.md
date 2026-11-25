# Tempest Titan: model ↔ game contract

The Blender side (`model/`) and the game side (`platforms/dcl/src/sentinel.ts` and friends) both work against this
file. If one side needs to change it, update this file and say so in the report.

## The file

- One GLB: `model/tempest_titan.glb`, built by `model/build_titan.py` + `model/export_titan.py`.
  The asset pipeline copies it unchanged to `assets/models/tempest_titan.glb` (no recolour, no variants).
- Origin = centre of the chest core. glTF axes: +Y up, the Titan faces +Z. Metres, about 10.7 m tall at scale 1
  (head top about +3 m, funnel tip about −7.7 m). The game scales the whole model with one number.
- Plain glTF: no Draco/meshopt. `KHR_materials_emissive_strength` is allowed.
- Materials single-sided (`doubleSided: false`) unless a part really needs both sides.

## Nodes (glTF node names, unique, stable)

Existing (unchanged): `TempestTitan` (root), `body`, `torso`, `core`, `head`, `shoulder_L`, `shoulder_R`,
`upperarm_L`, `upperarm_R`, `fist_L`, `fist_R`, `funnel`, `ring_1`…`ring_6`, `tip`, `cone`, `orbit_1`…`orbit_8`,
`rock_1`…`rock_8`.

New **glow nodes**: every emissive piece lives in its own node with exactly one material, so the game can recolour
it with `GltfNodeModifiers` without touching the stone:

| Node | Parent | Material | What |
|---|---|---|---|
| `core` | `body` | `core` | the chest crystal (already its own node) |
| `eyes` | `head` | `eyes` | both eye slits |
| `seams_torso` | `torso` | `seam` | all seam strips on the torso |
| `seams_shoulder_L` / `_R` | `shoulder_*` | `seam` | seams and joint glow on each shoulder |
| `seams_upperarm_L` / `_R` | `upperarm_*` | `seam` | seams and elbow glow |
| `seams_fist_L` / `_R` | `fist_*` | `seam` | wrist glow (both sides must be visible from the front) |

No stone mesh may use `core`, `eyes` or `seam`; no glow node may contain stone. If a part has no seams, it gets no
glow node (say which ones exist in the report).

## Materials (in the GLB)

- `stone_light`, `stone_dark`, `funnel`, `debris`: not emissive.
- `core`, `eyes`, `seam`: emissive, default cyan (resting look), with a base colour close to the emissive colour.
- The game overrides the glow materials at runtime: core + eyes take the attack colour while casting, seams take the
  phase colour, white on a hit, dim during Overload, white-hot core and eyes in phase 4.

## Animation clips (glTF animation names, 30 fps)

Rigid node animation only (TRS on nodes, no skinning). The game can't move nodes itself, so all body motion is in
these clips; the game only moves/turns/scales the root entity and recolours glow nodes.

**Rest pose** = frame 0 of `idle`. Every one-shot that starts or ends "at rest" must start or end exactly on it, so
switching clips doesn't pop. The funnel rings, tip and rocks may spin in every clip (they're nearly round, so a small
jump at a switch is fine), but their rest angles at time 0 are the same in every clip.

| Clip | Loop | Length | From → to | Use |
|---|---|---|---|---|
| `idle` | yes | 4 s | rest → rest | phases 1–3 |
| `idle_enraged` | yes | 4 s | rest → rest | phase 4: faster, fists clenched, funnel faster |
| `windup_<k>` | no | 0.6 s | rest → `<k>` pose | the first 0.6 s of a cast |
| `charge_<k>` | yes | 1 s | `<k>` pose → `<k>` pose | the rest of the cast (trembling, holding the pose) |
| `fire_<k>` | no | 0.8–1.2 s | `<k>` pose → strike → rest | when the cast bar fills |
| `hit` | no | 0.4 s | rest → recoil → rest | a big hit while idle |
| `overload_in` | no | 0.8 s | rest → slumped | Overload starts |
| `overload` | yes | 2 s | slumped → slumped | during Overload (6.5 s) |
| `overload_out` | no | 0.8 s | slumped → rest | Overload ends |
| `death` | no | 2.5 s | rest → broken apart | beaten (the game hides it afterwards) |

`<k>` is each attack kind: `bolts`, `orb`, `clap` (the tall clap uses it too), `sweep`, `shards`, `skyfall`.

| `<k>` | Wind-up pose | Fire |
|---|---|---|
| `bolts` (red lightning discs on the floor) | both fists raised overhead, head up | both fists slam down toward the floor |
| `orb` (magenta orb thrown at you) | fists brought together in front of the core, cupping it | both arms thrust forward (throw), recoil |
| `clap` (ring shockwave on the floor) | arms opened wide with bent elbows, fists far apart in front at chest height, chest out (straight out to the sides they would not fit the Crown's opening) | fists smash together in front, a shockwave jolt down the funnel |
| `sweep` (a horizontal beam that sweeps and reverses) | torso twisted to one side, the right arm pulled back across the body | a wide horizontal backhand across the front, then back |
| `shards` (Shardlings that chase you) | hunched forward, shoulders shaking, rocks orbiting faster | arms flung outward and down, rocks burst out and come back |
| `skyfall` (the sky turns white) | both arms raised high and wide to the sky, head back, funnel fast | arms sweep down, the body drops a little, then recovers |

**Arena rule** (model units): in every clip but `death`, anything more than 1.1 m above the core stays within 4.9 m
of the vertical axis through the core (the Titan rises through the Crown tier's open centre). Below that height the
arms may reach wider. `model/check_titan.py` and `tools/check-titan.mjs` check it.

Every clip has a channel for every animated node, also the ones it leaves at rest, so switching clips always puts
every node back. Each clip turns the rings, tip and rocks a whole number of times: they are on their rest angles at
the start and at the end of every clip.

## Game timing (for reference)

Cast lengths (`T.CAST_SECONDS`): bolts 2.3, orb 2.0, clap 2.2, sweep 2.4, shards 1.8, skyfall 2.3 s. The game plays
`windup_<k>`, then `charge_<k>` until the cast bar fills, then `fire_<k>`, then `idle` (or `idle_enraged`). A move with
two kinds uses the first kind's clips.
