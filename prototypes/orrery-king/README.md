# The Orrery King (throwaway prototype)

A boss fight built on Decentraland's own avatar movement. A seated mechanical king sits on a
13 m pedestal at the centre of a giant orrery. Six planets ride rotating arms around him, and you
climb them to reach him. This is Decentraland only, with no web/three.js build, so the repo's
`shared/` rules don't apply. It's spike code, not something to build on.

## Run it

```bash
npm --prefix prototypes/orrery-king install   # first time only
npm run proto:orrery                          # from the repo root (same as `npm --prefix prototypes/orrery-king start`)
```

Proton on Linux: `npm run proto:orrery -- --no-client --port 8000`, then `npm run dcl:proton`.
Build / type-check: `npm --prefix prototypes/orrery-king run build`.

The scene is 4×4 parcels (64 × 64 m), so the height limit is log2(17) × 20 ≈ 81 m. The highest
thing is about 22 m up.

## Controls and loop

Movement is the normal Decentraland avatar: walk, run, jump, double jump (jump again in the air)
and glide (jump again during the double jump, or hold it).

1. Spawn in the south-west corner. Step on the green **START** pad at the foot of the ramp, or
   press **Start** in the debug panel. The **5:00** clock starts.
2. Climb the ramp to the start deck (8 m). Jump onto planet **1 Ash** when it swings past.
3. Each planet has a glowing **core** on its deck. Touching a core launches you upward (a geyser
   impulse, every touch). The first touch also **locks** the planet: it stops, goes grey, and one of
   the king's six **shield rings** disappears.
4. Work inward:
   | # | Planet | Radius | Height | Speed (deg/s) | How you get there |
   |---|---|---|---|---|---|
   | 1 | Ash | 25 | 8 | +6 | jump from the start deck |
   | 2 | Brass | 20 | 8 | −9 | same height: jump |
   | 3 | Cinder | 15.5 | 14 | +8 | up: Brass's core geyser + double jump |
   | 4 | Dusk | 12 | 10 | −16 | down to a faster orbit: double jump, glide |
   | 5 | Ember | 8.5 | 17 | +12 | up: Dusk's geyser + double jump |
   | 6 | Frost | 5.5 | 13 | −24 | down to a faster orbit: double jump, glide |
5. When all six are locked, use Frost's geyser (or glide from Ember) and glide onto the king's
   **crown** (a trigger zone above his head). That wins and shows the win screen. If you touch the
   crown before the shield is down, it knocks you back.
6. If you fall to the floor, nothing kills you. Walk back to the ramp and lose time.
7. Every minute all unlocked orbits speed up by one step (x1.00 → x1.25 → … → x2.00).
8. At **0:00** the arms swing into a line, the king fires the **eclipse** (an expanding bright
   sphere plus a beam along the aligned arms, with a white screen flash), and you die. The death
   screen's **Restart** teleports you to the start with `movePlayerTo` and resets the fight.

The king slowly turns to face you all fight.

### Debug panel (top left)

- **Start**: starts the clock without the pad.
- **Skip timer to 0:10**: tests the eclipse and the death screen.
- **Lock all cores**: tests the crown and the win screen.
- **Carry assist**: the platform-riding fallback (see below).
- **Push −/+**: scales every impulse and force (the geyser, the crown knockback and carry assist),
  because their real units are only known once tried in the client.
- **Restart**: resets everything at any time.

## Built-ins it uses

| Built-in | Used for |
|---|---|
| Avatar jump / double jump / glide | All traversal |
| `AvatarLocomotionSettings` | Glide speed and fall speed for the whole scene (`LOCOMOTION`) |
| `Physics.applyImpulseToPlayer` | Core geyser launches |
| `Physics.applyKnockbackToPlayer` | Crown shield repels you |
| `Physics.applyForceToPlayer` / `removeForceFromPlayer` | Optional carry assist |
| `TriggerArea` | Start pad, ride detection per planet, cores, crown |
| `InputModifier` (`disableAll`) | Freezes the player on the death screen |
| `movePlayerTo` | Restart teleport |
| React-ECS UI | HUD, debug panel, death / win screens, eclipse flash |

## Riding the planets (the main risk)

**What I chose:** each planet hangs off its own **pivot entity** at the centre of the orrery. A
scene system sets the pivot's `Transform.rotation` every frame. The planet's deck (a cylinder
`MeshCollider`), core, triggers and label are children of the pivot, so the engine moves them on a
circle. The arms have no collider, so they never sweep the player.

**Why:**
- The offline reference (`docs/dcl-sdk-reference/`) has nothing about carrying players. It now
  points to the official sdk-skills. Decentraland's own `rotating-platforms` example scene shows
  that rotating platforms are meant to be rideable. As far as I know, the current (Unity) Explorer
  carries the avatar on whatever physics collider it stands on, by following that collider's world
  pose change each frame, whether a Tween or the scene script moved it. **I haven't confirmed this
  in the client.**
- Script-driven Transforms give exact control, which a Tween doesn't: per-planet speeds that step
  up every minute, stopping a planet on lock without a snap, the eclipse alignment, a clean reset,
  and knowing each planet's world velocity for the assist. With `Tween.setRotateContinuous` the
  script would lose track of the real angle, and the speed units aren't documented.
- The downside is that the scene runs at its own tick rate (about 30 Hz), so riding may look
  slightly steppy. If that's bad, switching the pivots to `Tween.setRotateContinuous` is a small
  change in `orrery.ts`, because the pivot is the only thing that moves.

**Fallback:** if the client doesn't carry you, turn on **Carry assist**. While the per-planet ride
trigger says you're on an unlocked planet, it applies `Physics.applyForceToPlayer` along the
planet's direction of travel, with strength = tangential speed (m/s) × `CARRY_ASSIST_GAIN` × Push.
That's a force, not a position lock, so tune it with Push −/+ until you stay roughly on the deck.
I didn't use per-frame `movePlayerTo` for this because it fights player input.

**Things to check first in the client:**
1. Standing still on Ash: does the avatar ride along?
2. Does a `TriggerArea` parented to a moving pivot fire enter/exit correctly? The HUD shows
   "Riding N Name" when it does.
3. Is the geyser impulse high enough for the up steps (Brass → Cinder is +6 m, Dusk → Ember is
   +7 m)? If not, raise Push or `GEYSER_IMPULSE`.
4. Is the ramp sloped the right way? Its pitch sign is worked out, not tested.

## Tuning knobs

Every number is in `src/tuning.ts`:

- **Timer:** `FIGHT_SECONDS` (300), `SPEED_UP_EVERY` (60), `SPEED_STEP` (0.25),
  `DEBUG_SKIP_TO` (10)
- **Eclipse:** `ECLIPSE_ALIGN_SECONDS`, `ECLIPSE_BEAM_SECONDS`, `ECLIPSE_MAX_DIAMETER`,
  `ECLIPSE_ALIGN_DEG`
- **Planets:** `PLANETS` (name, radius, height, speed, colour), `START_ANGLES`, `DECK_DIAMETER`,
  `CORE_DIAMETER`
- **Geyser:** `GEYSER_IMPULSE`, `GEYSER_COOLDOWN`
- **Carry assist:** `CARRY_ASSIST_DEFAULT`, `CARRY_ASSIST_GAIN`
- **Avatar:** `LOCOMOTION` (any `AvatarLocomotionSettings` field, e.g. `jumpHeight`,
  `doubleJumpHeight`, `glidingFallingSpeed`)
- **King:** `PEDESTAL_HEIGHT`, `KING_TURN_DEG_PER_S`, `SHIELD_SPIN_DEG_PER_S`, `CROWN_ZONE`
- **Start:** `RAMP_FOOT`, `START_DECK`, `RESPAWN`

## Files

- `src/tuning.ts`: all tuning numbers
- `src/orrery.ts`: arena, planets, king, shields, fight rules and the per-frame system
- `src/ui.tsx`: HUD, debug panel, death / win screens
- `src/lib.ts`: primitive, label and trigger helpers (started from the mechanics lab's)
