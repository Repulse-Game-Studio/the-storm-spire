# Shardling: model ↔ game contract

The Blender side (`model/`) and the game side (`platforms/dcl/src/adds.ts` and `shared/src/spire/look.ts`) both work
against this file. If one side needs to change it, update this file and say so.

## The file

- One GLB: `model/shardling.glb`. The asset pipeline copies it unchanged to `assets/models/shardling.glb`
  (`npm run models -- shardling`; no recolour, no variants: the hit and fuse looks are recoloured at runtime).
- Origin = the floor point under the funnel axis. glTF axes: +Y up, the Shardling faces +Z. Metres, 1.2 m tall at
  scale 1; the game uses scale 1.
- Plain glTF: no Draco/meshopt. `KHR_materials_emissive_strength` is allowed.
- Every material single-sided (`doubleSided: false`).
- Budget: at most 700 triangles, 1,600 GPU vertices, 13 primitives, 150 KB. (13, not 12: the tree below has 11 mesh
  nodes and `body` needs two materials, `stone_light` and `stone_dark`. As built (pass 2): 661, 1,534, 13 and 100 KB.)

## Nodes (glTF node names, unique, stable)

```
Shardling                 root, never animated
└─ rig                    the whole creature: emerge rise, lean, bob, hit recoil (pivot on the funnel axis, 0.67 m up)
   ├─ body                swell and shake (pivot at the core centre)
   │  ├─ core             glow: material core
   │  └─ glow_body        glow: material glow (eyes + seams)
   ├─ fist_L              pivot at the wrist
   │  └─ glow_fist_L      glow: material glow (wrist band)
   ├─ fist_R
   │  └─ glow_fist_R      glow: material glow
   ├─ funnel              pivot on the axis at ring 1's height
   │  ├─ ring_1, ring_2, ring_3   spin about Y
   │  └─ tip
   └─ orbit               spins about Y
      └─ rock             tumbles
```

`_L` is the Shardling's own left (+X, since it faces +Z). The glow node paths the game uses with
`GltfNodeModifiers`: `Shardling/rig/body/core`, `Shardling/rig/body/glow_body`, `Shardling/rig/fist_L/glow_fist_L`,
`Shardling/rig/fist_R/glow_fist_R`.

No stone mesh may use `core` or `glow`; no glow node may contain stone. Each glow node has exactly one material.

## Materials (in the GLB)

`stone_light`, `stone_dark`, `funnel`, `debris`: not emissive. `core`, `glow`: emissive, default cyan, with a base
colour close to the emissive colour. The game overrides `core` and `glow` at runtime (white flash on a hit, red
during the fuse); with no overrides the model shows its baked cyan.

## Animation clips (glTF animation names, 30 fps, rigid TRS only)

The game only places and yaws the root; all other motion is in these clips. **Rest pose** = frame 0 of `chase`: it
already leans 12° forward (`rig`), so the lean holds through `chase` without a pop at the loop. At rest the core is
0.60 m above the origin and 0.34 m in front of it, the top is at 1.19 m and the funnel tip trails 0.13 m behind.
(Pass 2: the top was 1.23 m in pass 1; the body is rounder now and its highest point is further back.)

| Clip | Loop | Length | From → to | What it does |
|---|---|---|---|---|
| `emerge` | no | 0.7 s | under the floor → rest | `rig` starts 1.3 m lower (all of it under the floor), rises and pops up with a small overshoot; fists spread as it comes out |
| `chase` | yes | 1.0 s | rest → rest | leaning 12° forward (the rest pose), two small hops (0.08 m), fists pump out of step, funnel spins |
| `hit` | no | 0.25 s | rest → rest | knocked back (`rig` tilts back 15° and moves 0.12 m back), the body squashes, then recovers |
| `fuse` | no | 1.0 s | rest → swollen | it stops leaning, the body swells to 1.15, the fists spread out and up, everything trembles harder and harder, the funnel speeds up |
| `burst` | no | 0.6 s | rest → broken apart | in 0.1 s the body swells and then pops (scales to 0.01 by 0.2 s, the eyes, seams and core with it); the fists, rings, tip and rock fly outwards (1 to 2 m) and fall; from 0.2 s the core comes back out of the pop as a flying shard. The game hides the model when it ends |

The game plays: `emerge` → `chase` (loops); a hit while chasing → `hit` → `chase`; in fuse range → `fuse` → `burst`;
shot dead → `burst`. It crossfades about 0.1 s between clips, so `burst` from the end of `fuse` is fine.

- Every clip keys every animated node (`rig`, `body`, `core`, `fist_L`, `fist_R`, `funnel`, `ring_1`…`ring_3`, `tip`,
  `orbit`, `rock`), also the ones it leaves at rest, so switching clips always puts every node back.
- Rings, tip, orbit and rock turn a whole number of times in every looping clip and in `emerge` and `hit`, so they
  are on their rest angles at the start and end of those clips. Speeds (turns per second): chase rings 1, 2, 3
  (not 1, 1.5, 2: 1.5 turns can't loop in 1.0 s), tip 3, orbit 1; fuse starts at twice that and speeds up to 4, 6, 8.
  In `hit` (0.25 s) they stall and come back, as the Titan's do.
- `hit` is 7.5 frames long: its last key is at 0.25 s, between two frames.
- No part may sink deeper into another than it does at rest, in any clip but `burst`.
- Nothing above the floor (y > 0) may show in the first frame of `emerge`.
