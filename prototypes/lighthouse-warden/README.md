# The Lighthouse Warden (throwaway prototype)

A boss fight built on Decentraland's built-in avatar movement. It's a standalone SDK7
scene (4×4 parcels, height cap 81.7 m) for Decentraland only: there's no web build,
and the repo's `shared/` rules don't apply. It's spike code to find out whether the
fight is fun, not something to build on.

## Run it

```sh
npm --prefix prototypes/lighthouse-warden install
npm run proto:lighthouse                     # from the repo root (opens the client)
npm run proto:lighthouse -- --no-client      # Proton on Linux; then: npm run dcl:proton
npm --prefix prototypes/lighthouse-warden run build   # type check + bundle
```

## The loop

A lantern-headed Warden stands on a sea-stack tower. Its beam (a translucent cone)
sweeps around the arena, speeds up after each ring, and reverses direction at random.

1. You spawn on the dock. Walking onto the first rock, or pressing **Start fight**,
   starts the **5:00** clock.
2. Standing in the beam fills the **burn** meter. The meter cools in shadow, and a
   full meter kills you. Stone **canopies** on some platforms block the beam (a
   line-of-sight test against the lantern).
3. Each ring has **braziers** (dark plates). Stand on one for 2 s to light it; leaving
   resets it. Light every brazier on a ring and the Warden **staggers**: the beam goes
   out for 10 s and a **stair** rises from the sea to a launch ledge.
4. The ledge sits above and outside the next ring, too far to jump. **Double-jump and
   glide inward**, timing it against the beam. A blue **vent** on the ledge gives an
   optional upward kick first.
5. Light ring 3's braziers to beat the Warden and see the win screen.
6. With **1:00** left, the tide rises over ring 1 and the dock, and touching the water
   kills you. At 0:00 you die. Death (from the timer, burn or water) shows a death
   screen, then teleports you to the dock and resets the fight.

Before the flood, falling into the sea only washes you back to the dock and the fight
keeps running (set `SEA_KILLS_BEFORE_FLOOD` to change this).

**Controls:** normal Decentraland movement: WASD and jump, plus the client's own
double-jump and glide inputs (jump again in the air).

**Debug panel** (bottom left): *Skip to 1:05* (tests the tide and endgame), *Light
ring* (completes the current ring, which raises its stair), *Warp R1/R2/R3*,
*Restart*, and a live **impulse/force ×** knob.

## Built-ins it uses

| Built-in | For |
|---|---|
| `AvatarLocomotionSettings` | Jump, double-jump and glide numbers inside the scene |
| `Physics.applyImpulseToPlayer` | Ledge vents (upward kick) |
| `Physics.applyForceToPlayer` / `removeForceFromPlayer` | The beam pushes you outward while you're in it |
| `InputModifier` (`disableAll`) | Freezes the player on the death screen |
| `TriggerArea` | Fight start (stepping off the dock), the scene volume (locomotion), the vents |
| `Tween` | Stairs rising out of the sea |
| `VisibilityComponent` | Beam on/off, brazier flames |
| `movePlayerTo` | Restart, sea wash-back, debug warps |
| React-ECS | HUD, death/win screens, debug panel |

## Tuning knobs

Every number is in `src/tuning.ts`: the `T` block at the top, then the layout.

- **Clock:** `FIGHT_SECONDS` (300), `TIDE_AT_SECONDS_LEFT` (60), `TIDE_RISE_SECONDS`,
  `FLOOD_LEVEL`, `DEBUG_SKIP_TO_SECONDS` (65), `STAGGER_SECONDS`, `DEATH_SCREEN_SECONDS`
- **Beam:** `BEAM_SPEED_DEG_PER_SEC` (per ring), `BEAM_REVERSE_EVERY_SEC`,
  `BEAM_HALF_ARC_DEG`, `BEAM_PITCH_DEG` / `BEAM_HALF_PITCH_DEG` (elevation band),
  `BEAM_PUSH`
- **Burn:** `BURN_FILL_SECONDS`, `BURN_DECAY_PER_SEC`
- **Braziers:** `BRAZIER_LIGHT_SECONDS`, `BRAZIER_PLATE_RADIUS`
- **Movement:** `IMPULSE_SCALE` (scales every impulse and force), `LEDGE_VENT_IMPULSE`,
  `LOCOMOTION` (jump/glide settings), `FEET_BELOW_PLAYER_TRANSFORM`
- **Layout:** `RINGS` (radius, height, platform count/size, which platforms get
  braziers and canopies, where the stair starts) and `BRIDGE` (`out` sets the glide
  gap, `ledgeAboveNext` sets the drop)

## Guesses to check in the client

- Impulse and force units (`LEDGE_VENT_IMPULSE` 22, `BEAM_PUSH` 5) are copied in
  spirit from the mechanics lab, not measured. Use the live ×-knob.
- The glide gaps (6.5–7.2 m with a 3 m drop) assume the `LOCOMOTION` glide settings
  take effect.
- `FEET_BELOW_PLAYER_TRANSFORM` (0.88) assumes the player transform sits at the chest.
  If braziers won't light or the water kills too early, check this first.
- Whether the beam cone (an elliptical cylinder with radiusTop 0) renders as expected.
