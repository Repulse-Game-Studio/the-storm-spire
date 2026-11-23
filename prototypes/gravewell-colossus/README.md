# The Gravewell Colossus (throwaway prototype)

A boss fight built only on Decentraland's built-in avatar movement: jump, double
jump, glide, and scene-applied forces and impulses. It's a standalone SDK7 scene
(3×3 parcels, primitives only). There's no web build, and the repo's `shared/` rules
don't apply. It's spike code, not something to build on.

## Run it

```sh
npm --prefix prototypes/gravewell-colossus install   # once
npm run proto:gravewell                               # from the repo root
# Proton on Linux: npm run proto:gravewell -- --no-client, then npm run dcl:proton
```

## The loop

You spawn on the blue platform in the south-west corner, at rim height.

1. **Start**: the 5:00 timer starts when you step into the sinkhole past the rim's
   inner half, or when you press **Start** on the debug panel.
2. **Pull**: a constant horizontal force pulls you toward the colossus. It's
   strongest at the pit edge and weakest (20 %) at the rim, and it gets 25 % stronger
   every minute. Walk and jump against it.
3. **Pit**: touching the red pit costs **1 of 3 HP** and launches you back out with an
   impulse. The pull pauses for 1.5 s. If the impulse fails to get you out, you're
   teleported onto tier 2 after 1.5 s. At 0 HP you die. I chose this over instant
   death because the real pull strength is still unknown.
4. **Climb**: four tiers, 2.5 m apart (double-jump height is raised to 2 m). Tiers 2
   and 3 have gaps bridged by orange **sliding panels**. If you miss one, you drop a tier.
5. **Debris**: the colossus throws a chunk from a free hand every 4 s. The interval
   drops by 0.5 s per minute, down to a 1.5 s minimum. It aims at where you are, and
   a red disc marks the landing spot. A hit knocks you **toward the centre**.
6. **Anchors**: there are gold pads on the east and west rim. Stand on one for 2 s,
   and a chain lashes that arm down (the pad turns green). Chained arms stop
   swaying and throwing (with both chained, the head keeps throwing).
7. **Core**: once both arms are chained, the chest plates slide open, a cyan core
   appears and the pull drops to 35 %. Jump off the south rim and **glide** (jump again
   in the air) into the chest to win.
8. **0:00**: the tiers slide down toward the centre with 4× pull for 5 s, then you die.
   The death screen auto-restarts after 4 s, or you can press **Restart**. Restarting
   teleports you to the start with `movePlayerTo` and resets everything.

## Built-ins used

| Built-in | Used for |
|---|---|
| `Physics.applyForceToPlayer` / `removeForceFromPlayer` | the centre pull, recomputed every 0.1 s (direction and strength) |
| `Physics.applyImpulseToPlayer` | pit launch, debris knockback toward the centre |
| `AvatarLocomotionSettings` | higher jumps and slower glide falls for the whole scene |
| `TriggerArea` | anchor pads and the core zone (the core also has a distance-check backup) |
| `Tween` + `TweenSequence` (yoyo) | sliding panels, chest plates opening, core growing, arena collapse |
| `InputModifier` (`disableAll`) | freezes the player on the death screen |
| `movePlayerTo` | restart, falling outside the bowl, pit rescue |
| React-ECS UI | timer HUD, debug panel, death and win screens |

Debris arcs are animated in a system, not with `Tween`. The scene needs the chunk's
position every frame for hit tests, and a renderer-driven tween doesn't provide it.

## Tuning knobs

Every number is in the `CFG` block at the top of `src/config.ts`: timer length,
`FORCE_SCALE`, `PULL_BASE`, `PULL_STEP_PER_MIN`, the rim, core and collapse pull
multipliers, pit launch impulse, debris interval, step, flight, knockback and spread,
`ANCHOR_HOLD_SECONDS`, collapse timing and locomotion settings.

The **debug panel** (left side) has:
- **Pull x −/+** to scale only the pull (÷/× 1.25).
- **Force x −/+** to scale every force and impulse.
- **Start**, **Skip to 0:20** (jumps to the last minute's pull, then the collapse) and **Reset**.

The HUD shows the live pull magnitude. When a value feels right, copy the multiplier
back into `CFG`.

**Force magnitudes are guesses.** They're based on the mechanics lab, which uses
15–35 for impulses and 20–25 for forces. Expect to retune `PULL_BASE`,
`PIT_LAUNCH_*` and `DEBRIS_KNOCK` on the first play.
