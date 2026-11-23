# The Stormglass Sentinel (throwaway prototype)

A boss fight built on Decentraland's built-in avatar movement. It's a standalone SDK7 scene
(3×3 parcels, 48 m × 48 m, height limit ≈ 66 m) and runs in Decentraland only. There's no web build,
and the repo's `shared/` rules don't apply. It's spike code, so don't build on it.

## Run it

```sh
npm --prefix prototypes/stormglass-sentinel install
npm run proto:stormglass            # from the repo root (= sdk-commands start)
# Proton on Linux: npm run proto:stormglass -- --no-client, then npm run dcl:proton
npm --prefix prototypes/stormglass-sentinel run build   # bundle + strict type check
```

## The loop

- You spawn on the blue pad at the south edge. **Walking north across the yellow line** (or pressing
  **Start**) starts the **5:00 timer**.
- A crystal eye floats above a field of broken pillars. It never moves, but it turns to watch you.
- **Lightning:** the eye charges a strike aimed where your current velocity will carry you once
  the charge ends. A red disc marks the strike point and a yellow disc grows inside it until the
  bolt lands. **Change direction or jump** to dodge. A hit costs 1 of 3 HP and knocks you back.
  At 0 HP you die.
- **Updraft vents:** 3 of the 10 ground vents are on at any time (a glowing base and a translucent
  column), and they reshuffle every 7 s. Step in to get launched up, then glide (double jump) to a
  pillar top.
- **Mirrors:** 8 pillars have a glowing mirror plate on top. If you're standing on one when a
  strike lands, the bolt reflects into the eye for 1 hit. Each mirror works once, then shatters.
  The eye takes **5 hits** to beat, and then the win screen shows.
- After each hit, **3 random pillars crumble** (they sink and are removed). Pillars with intact
  mirrors and the pillar you're standing on are never picked.
- The charge time shrinks as the timer runs down (2.6 s → 1.1 s). **At 0:00** a huge strike
  covers the field and kills you.
- After you die (from HP or the timer), the death screen's **Restart** button calls `movePlayerTo`
  to put you back on the start pad and resets the fight, pillars included.

**Debug panel** (top left): Start, **Skip to 0:30**, Restart, and **Push −/+**. Push scales every
impulse and force, because their real units are only known once you try them in the client.

## Built-ins used

| Built-in | For |
|---|---|
| `Physics.applyImpulseToPlayer` | the kick when you enter an active vent |
| `Physics.applyForceToPlayer` / `removeForceFromPlayer` | the steady updraft while you're inside a vent column |
| `Physics.applyKnockbackToPlayer` | strike knockback and the final strike |
| `AvatarLocomotionSettings` | slower glide fall over the whole scene (`GLIDE`) |
| `TriggerArea` | the arena entry line and the vent columns |
| `Tween` | crumbling pillars (move down) and the eye shrinking on a win |
| `movePlayerTo` | restart back to the start pad |
| React-ECS UI | the timer, HP and Sentinel pips, status line, debug panel and end screens |

The player's velocity is estimated from their feet position over the last 0.3 s. Being "on a
mirror" is checked against geometry (pillar footprint and top height), not a trigger.

## Tuning knobs

Every number is in `src/tuning.ts`: the timer length and skip target, HP and Sentinel hits,
charge and cooldown times at 5:00 and at 0:00, `LEAD_FACTOR`, the velocity window and lead speed
cap, strike radius, dodge height, knockback, mirror grace time, the pillar layout (position,
height, mirror flag), crumbles per hit, the vent layout, how many vents are on and how often they
switch, vent radius, height, impulse and force, glide settings, the eye position and the finale.

## Untested or guessed

- **Impulse and force magnitudes** (`VENT_IMPULSE`, `VENT_FORCE`, `KNOCKBACK`) are guesses based on
  the mechanics lab. If vents don't get you to the tall pillars, raise Push or the constants.
- **`FEET_OFFSET` = 0.88 m** (chest to feet) comes from the repo's adapter. The dodge height and
  mirror detection depend on it.
- Whether translucent materials (vent columns, telegraph discs) render as transparent.
