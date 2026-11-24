# The Storm Spire (throwaway prototype)

A boss fight that combines the best parts of the other prototypes: Tallow's spell combat and in-run
RPG progression, the Stormglass Sentinel as the boss (and its own attacks turned against it), the
Bellroot's jumpable shockwave rings, the Lighthouse's shelter-from-the-beam rule, and a vertical
level. It's a standalone SDK7 scene (4×4 parcels, 64 m × 64 m, nothing above the 81 m height limit,
primitives only, generated `.wav` sounds) and runs in Decentraland only. There's no web build, and
the repo's `shared/` rules don't apply. It's spike code, so don't build on it. Its job is to find
out whether this combination is fun enough to become the jam entry.

## Run it

Needs **Node 22.18+** (the tests run `.ts` files with `node --test`, which needs type stripping).
`node_modules` is already in place, so there's nothing to install.

```sh
npm run proto:spire                                    # from the repo root (= sdk-commands start)
# Proton on Linux: npm run proto:spire -- --no-client, then npm run dcl:proton
npm --prefix prototypes/storm-spire run build          # bundle + strict type check
npm --prefix prototypes/storm-spire test               # node --test: layout, rules and storm rules
npm --prefix prototypes/storm-spire run sfx            # regenerate assets/sfx/*.wav (no downloads)
```

## The fight

A ruined observatory spire on a mountain peak, at night, in a thunderstorm. You're a **Beacon-keeper**
with a staff that throws sunfire (warm gold against the Sentinel's cold cyan). Above the spire
floats the **Stormglass Sentinel**, a crystal eye with a crown of orbiting glass shards. **Burn it
down with spells**, and **use its own attacks against it**: stand on a mirror when its aimed bolt
lands to reflect it back, and parry its Storm Orb with the ward. You level up inside the run, unlock
abilities and pick talents. It has **3400 HP**, you have **100 HP** to start, and there's a **5:00
clock**. At 0:00 the storm breaks: an unblockable Skyfall that kills you.

### Controls

Decentraland reserves WASD, Shift, Space and right mouse, so all combat is on the free keys.
Movement is the stock avatar: walk/run, **jump**, **double jump**, **glide** (hold jump in the air).

| Key | Input action | Ability | Unlocks | Cooldown | Does |
|---|---|---|---|---|---|
| **LMB** (hold) | `IA_POINTER` | Sunspark | Lv 1 | 0.45 s | 9 dmg homing bolt along the crosshair. A hit on the pupil is a **WEAK SPOT** crit, but only while the eye is charging an attack or overloaded |
| **E** | `IA_PRIMARY` | Flare Nova | Lv 1 | 8 s | 35 dmg ring of light, 6 m around you. Shoves Shardlings and hits the eye if its body is within 6 m (it sinks to 3.5 m above the tier during an Overload so this can reach it) |
| **F** | `IA_SECONDARY` | Grounding Ward | Lv 2 | 5 s | 0.45 s ward. A Storm Orb reaching you while it's up is **parried** back for 90 dmg, staggers the eye and **refunds the ward**. Other hits taken under it deal 50 % |
| **1** (hold, release) | `IA_ACTION_3` | Beacon Lance | Lv 3 | 10 s | Charge 0.25–1.4 s: a piercing beam for 40–160 dmg (Shardlings on the line take 60 %) |
| **2** | `IA_ACTION_4` | Gale Dash | Lv 4 | 6 s | Impulse along the camera, 0.45 s untouchable |
| **3** | `IA_ACTION_5` | Dawnbreak | Lv 6 | 45 s | A sun falls on the eye: 240 dmg, 80 to every Shardling |
| **4** | `IA_ACTION_6` | Storm Tonic | Lv 1 | 1.5 s | Drink: heal 35 % max HP. Start with 1, carry 3. Shardlings drop more |
| **1 / 2 / 3** | | (talent picker) | | | Pick a talent card when the picker is open |

Every damage number is multiplied by your damage multiplier (level + talents). Crits deal ×2.

**Aim.** Sunspark leaves your chest towards the point 25 m along the camera's ray, so it follows
the crosshair despite the third-person camera. Aim assist homes in on a target within 14° of the
crosshair, and a Shardling within 6° of it is shot first. **Cover works both ways**: the spire and
the shelters block your spells too, so shooting from behind them isn't possible.

### The loop

- You spawn at a base camp at the south foot, with a short trail (three steps and one updraft vent)
  to the **Terrace gate**. **Walk through the gate** (or press **Start**) and the clock starts.
- **The eye attacks in moves** drawn from a shuffled bag for the current phase, with a short gap
  after each one resolves. Every attack is warned three ways: **a ground or world marker, a sound
  and a HUD line with a countdown**. The eye never moves while it charges an attack.
- **Hit it.** Damage gives XP (1 per 10 dmg), and **XP gives levels**. At each phase break the eye
  **Overloads**: it stalls for 6.5 s, dims, takes ×1.5 damage, and **3 storm runes** light up on
  your tier. **Jump and land on a rune** (from at least 0.9 m up) to stomp it: 80 dmg and +20 XP.
- **The fight climbs.** When the Overload ends, the eye rises to hover over the next tier (2.5 s)
  and the **updraft vents to that tier switch on** (sound, glow, HUD line). The new phase's 2.5 s
  grace starts when you arrive on the tier or after 8 s, whichever comes first.
- **The storm chases you up.** The tier you left starts to crackle (`TERRACE CHARGING 8…`). After
  8 s it's **charged**: standing on it burns (5 per 0.5 s) and slows you (walk 1.2, jog 2.2, run
  3.2 m/s), and it **stays charged for the rest of the run**. It counts from the fight's tier, not
  from where you stand, so staying low is never safe. Permanent vents on every charged tier lift you
  back up within a few seconds.
- **Falling below 1 m over a lower tier washes you back** to the nearest entry pad of the fight
  tier: black fade, a flat **15 HP**, and a 3 s cooldown before the next wash-back.
- **Level-ups** raise your HP, damage and cooldown speed, heal you a little, unlock abilities, and
  open the **talent picker** (1 of 3). **Time freezes while you choose.** It auto-picks after 12 s.
- **Win** by shattering the eye. **Lose** at 0 HP or at 0:00. The end screen comes 1.8 s after the
  moment, with run stats and a **grade**. **Retry now** puts you straight back on the Terrace (no
  approach). **Back to start** returns you to the lobby.

### The spire

Spire centre is (32, 32). The spire itself is a stone tower, radius 3 m, up to 34 m, and **always
blocks line of sight**.

| Tier | Name | Height | Shape | Mirrors | Shelters | Vents up |
|---|---|---|---|---|---|---|
| 0 | Terrace | y 4 | broad broken ring, r 13–24, three arcs (gaps at 20–40°, 140–160°, 200–220°) | 3 | 3 stone **arches** (roof 3 m up) | 3, at r 18.5, just outside the Gallery edge |
| 1 | Gallery | y 12 | narrower ring, r 9–17, four arcs joined by 1.5 m-wide bridges | 2 | 3 collapsed roof **slabs** (2.5 m up) | 4, at r 14.5 |
| 2 | Ramparts | y 20 | six separate 7×6 m platforms around r 9, with jumpable gaps | 2 | 2 **parapet** walls (2.5 m high) | 2, at r 8.7, just outside the Crown ring |
| 3 | Crown | y 28 | a disc around the broken top, r 3–7 | 1 | 2 **stub** walls (2 m high) | – |

Each tier also has 4–5 rune spots and 2–3 entry pads where a wash-back lands you. Mirrors work once
each, then shatter.

### Phases (by the Sentinel's HP)

Each phase starts at an HP threshold, but only after the Overload that breaks the one before. A
single hit can never skip a phase, and the eye can't die during an Overload. Each new phase shows a
banner and gives a **2.5 s grace** with no new attacks. Telegraphs shrink by the phase multiplier
and are never shorter than 0.8 s.

| # | Name | Tier | Starts at | Gap | Bag (one move per slot) | Forks | Orbs | Shardlings (HP) | Sweep | Gusts | Telegraph × | Eye |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Overcast | Terrace | 100 % | 2.6 s | bolts ×2, orb ×2, clap | 0 | 1 | – | – | – | 1.00 | pale blue, holds a bearing |
| 2 | Squall | Gallery | 75 % | 2.2 s | + **sweep**, **shards** | 1 | 2 | 3 (30) | 80°/s | every 17 s | 0.95 | blue |
| 3 | Tempest | Ramparts | 50 % | 1.9 s | **skyfall** ×2, clap, bolts, sweep, shards, orb+clap | 2 | 2 | 4 (36) | 90°/s | every 14 s | 0.90 | violet |
| 4 | Eye of the Storm | Crown | 25 % | 1.6 s | skyfall, sweep+clap, bolts, orb+shards, clap, sweep | 2 + trailing | 2 | 5 (42) | 105°/s, **twin** | every 12 s | 0.85 | red, **orbits** the spire (26 s a lap, r 8) |

Claps per phase: single (1); single, double (2); double, cascade, tall (3 and 4). In phases 1 to 3
the eye hovers 10 m above the tier at a bearing 5 m from the spire centre. Between moves it
sometimes (35 %) glides to a new bearing over 2 s, so a shelter that worked before may stop working.
**Skyfall never shares a move with bolts**, so you're never asked to stand on a mirror and hide at
the same time.

### Its attacks

| Attack | From | Telegraph (marker · sound · HUD) | Answer | Damage |
|---|---|---|---|---|
| **Forked bolts** | P1 | A red disc fills for 2.6 s down to 1.1 s (shorter as the fight goes on) and turns white-hot at the end, with an aim beam from the eye · charge crackle · `LIGHTNING xN` | Change direction or jump (feet 1 m up). The aimed disc leads your velocity. **Stand on a mirror when it lands to reflect it**. Side forks from P2 (5 m spread), a trailing bolt in P4 | 18 + knockback |
| **Storm Orb** | P1 | The eye's glow gathers for 0.9 s, then a pulsing ring under you · whoosh · `STORM ORB: press F or sidestep` | **Parry with F** as it reaches you (within 2.4 m), or **run sideways** (it homes at 12°/s: a small step isn't enough) | 22 + knockback |
| **Thunderclap** | P1 | The eye dives toward the tier and a pillar of light marks where the rings start, 1.5 s: **cyan = jump, violet = double jump** · rumble · `THUNDERCLAP` | **Jump each ring** as it expands over the tier (8 m/s, feet 0.8 m up; the tall ring needs 1.7 m, so a double jump). Double rings follow 1 s apart, a cascade is 3 rings 0.6 s apart. 2 runes appear afterwards | 22 + knockback |
| **Prism Sweep** | P2 | A ghost beam on the start angle with a blinking direction arrow, 1.7 s · beep, then a hum · `PRISM SWEEP clockwise` | **Jump it** (feet 0.9 m up), or be **out of the eye's sight** behind a shelter or the spire. It starts about 1.3 s of travel behind you. Reversals are announced and brake first | 25 + knockback |
| **Shardlings** | P2 | Glints on the floor, then they rise 0.7 s later · chimes · `SHARDLINGS xN` | Burn them (Nova, Sunspark, Lance). They chase you, then **light a 1 s fuse** within 1.9 m and burst. Feet 1.6 m above them are out of reach. At most 8 alive | 15 + knockback |
| **Gust** | P2 | Wind streaks and a bearing, 2.2 s · whoosh · `GUST from the NE in 2` | Brace or move inward. It pushes you for 3 s and can shove you off a bridge | force 14 |
| **Skyfall** | P3 | The eye charges for 3 s, the sky goes white, an edge glow · a rising whine · `SKYFALL: TAKE COVER 3…2…1` | Be **out of the eye's line of sight**: under an arch, slab or parapet, or behind the spire. Open ground takes the full hit | 45 + knockback |

**The shelter rule** (one rule for the whole game): *if the eye can't see you, its beams can't hit
you.* Prism Sweep and Skyfall test the line from the eye to you through the shelter volumes and the
spire. Bolts, orbs and rings ignore shelter. The 0:00 Skyfall ignores it too.

Hits give 0.6 s of i-frames. Gale Dash gives 0.45 s of i-frames.

## Reflection and parry

These are the two ways to use the eye's attacks against it.

| | Reflection | Parry |
|---|---|---|
| Needs | Stand on a mirror plate (r 1.2) when the **aimed** bolt lands, or up to 0.35 s before | Press **F** with the Storm Orb within 2.4 m |
| Damage | 250 (× your damage multiplier) | 90 (× multiplier) |
| Also | 2 s stagger, +30 XP, breaks a crown shard; **the mirror shatters** | 1.2 s stagger, +12 XP, refunds the ward |

Prismheart adds +40 % and heals 10 HP to both.

## Progression

### XP and levels

| Source | XP |
|---|---|
| Damage to the Sentinel | 1 per 10 dmg (≈ 340 over a full kill) |
| Shardling burned | 14 |
| Parry | 12 |
| Reflection | 30 |
| Rune stomped | 20 |
| Overload (each phase break) | 40 |

| Level | Total XP | Unlocks |
|---|---|---|
| 1 | 0 | Sunspark, Flare Nova, Storm Tonic |
| 2 | 60 | **Grounding Ward** (F) |
| 3 | 150 | **Beacon Lance** (1) |
| 4 | 270 | **Gale Dash** (2) |
| 5 | 420 | – |
| 6 | 600 | **Dawnbreak** (3) |
| 7 | 820 | – |
| 8 (max) | 1080 | – |

Every level gives **+12 max HP, +6 % damage, −2 % cooldowns**, heals 25 % of max HP and opens
**one talent pick**.

### Talents (1 of 3 on every level-up)

| Talent | Max | Effect per rank |
|---|---|---|
| Sunforged | 3 | +20 % damage with every spell |
| Quickflash | 3 | −12 % to all cooldowns (not the tonic) |
| Stormhide | 3 | +25 max HP and a full heal |
| Forkspark | 2 | Sunspark fires +1 side bolt (60 % damage) |
| Flareburst | 2 | Flare Nova +35 % radius, +40 % damage |
| Perfect Ground | 2 | Ward lasts +0.15 s, parries deal +50 % |
| Prismheart | 2 | Reflections and parries deal +40 % and heal 10 HP |
| Featherlight | 1 | Jump +0.6 m higher (all jumps), glide falls 40 % slower |
| Keen Light | 3 | +12 % critical chance (base 5 %) |
| Second Wind | 1 | Once per run, a lethal hit leaves you at 1 HP (1.5 s untouchable) |
| Thunderstep | 2 | Rune stomps deal +75 % and send a ring that burns Shardlings within 6 m for 40 |
| Tinker's Satchel | 2 | +1 tonic now, +1 tonic capacity, +15 % tonic drop chance |

(Internal ids still say `kindled`, `quickwick`, `tallowskin` etc. in the code.)

### Loot

Shardlings drop a **Storm Tonic vial** 30 % of the time (bobbing, 20 s). Walk over it to pick it
up. When you're full it heals 15 HP instead.

### Grade

Tallow's formula: the score is out of 100. A **win** is worth 55 plus up to 20 for time left. A
**loss** is worth up to 40 for the share of the Sentinel's HP you burned. On top of that: up to
**15 for defence** (fewer hits) and up to **10 for skill** (accuracy, plus reflections + parries +
stomps). The letters are **S ≥ 90, A ≥ 75, B ≥ 60, C ≥ 45, D**. The best grade and the best win are
kept for the session.

## Debug panel (top left, **Hide** / **Debug** toggles it)

| Button | Does |
|---|---|
| God | hits still flash and knock you back, but cost no HP |
| Start / Restart / To 0:30 / Die | start the fight (teleports you inside if needed), full reset, jump the timer, test the death screen |
| P1–P4 | skip to that phase: sets the Sentinel's HP to the phase start, charges the lower tiers, switches the vents on, moves the eye and **teleports you to that phase's tier** (forward only) |
| Overload | trigger the next phase break now |
| Bolts / Orb / Clap / Tall clap / Sweep / Shardlings / Gust / Skyfall | fire that attack now, in any phase (Shardlings use phase 2's numbers in phase 1; Clap is a single ring) |
| Runes / Stomp | show 3 runes / stomp one without jumping |
| Boss −10% | 340 damage (goes through Overloads normally) |
| +50 XP / Level up | grant XP / exactly enough for the next level (opens the picker) |
| No CD | every ability is always ready |
| Sound | mute or unmute every effect |
| AI on/off | **AI: off** stops the eye starting attacks, so you can practise one attack at a time with the buttons above |
| Aim: assist / lock / free | aim assist (default) / always home onto the eye or the nearest Shardling / no homing |
| From: camera / avatar | aim from the camera's ray, or from the avatar's facing (fallback if the camera Transform is wrong) |
| Push −/+ | scales **every** impulse (dash, knockbacks, vents, gusts), because their real units are only known in the client |
| Feet offset −/+ | live chest → feet offset (default 0.88 m) for every height check |

The readout shows feet y, the surface under you, GROUND/AIR and the jump peak (the stomp check),
chest y, radius and angle from the spire, the aim vector, the **tier under you and the fight tier**,
each tier's charge state, **`eye sees you: yes/no`**, **`on mirror: i/-`**, the Sentinel's HP, the
scheduler (next attack, last move) and the Shardling count. The panel is tall: use **Hide** on a
small screen.

## Built-ins used

| Built-in | For |
|---|---|
| `Physics.applyImpulseToPlayer` | Gale Dash, vent kick |
| `Physics.applyForceToPlayer` / `removeForceFromPlayer` | steady updraft inside a vent column |
| `Physics.applyForceToPlayerForDuration` | storm gusts |
| `Physics.applyKnockbackToPlayer` | knockback from every hit |
| `AvatarLocomotionSettings` | jump heights and glide for the whole scene, and the slow on charged stone |
| `InputModifier` | brief stun effects on hits |
| `TriggerArea` | the Terrace gate and the vent columns |
| `Tween` | particles, rings, the eye's glide, rise and dive, tier flicker |
| `SkyboxTime` / `EnvironmentFog` | the night sky and storm fog |
| `AudioSource` | every sound effect (global, round-robin voices) |
| `movePlayerTo` | restart, retry and wash-back teleports |
| React-ECS UI | the HUD, banners, overlays, debug panel and end screens |

## Files

- `src/tuning.ts`: **every number**, including the `STORM_PHASES` table and the talents.
- `src/layout.ts`: the level data (pads, shelters, mirrors, vents, rune spots, entry pads).
- `src/rules.ts`: pure rules (surface height, line of sight through blockers, tier charging, the eye's steps).
- `src/stormrules.ts`: pure helpers for the attacks (bolt aim, rings, sweep, gusts).
- `src/level.ts`: builds the spire, pads, shelters, mirrors, vents, runes, the gate, sky, fog and lightning.
- `src/fight.ts`: flow, phases, the Overload, the attack scheduler, damage to the Sentinel, stats and grade, restart, debug hooks.
- `src/climb.ts`: tier charging, the storm chasing you up, charged-stone damage and slow, wash-back.
- `src/sentinel.ts`: the eye (perch, orbit, rise, dive, crown shards, phase colours).
- `src/storm.ts`: facade over the attacks; `src/stormkit.ts` holds what they share.
- `src/bolts.ts`, `src/orb.ts`, `src/rings.ts`, `src/beams.ts`, `src/gusts.ts`: one attack each.
- `src/adds.ts`: Shardlings and tonic vials.
- `src/player.ts`: input, aim, the seven abilities, Sunspark projectiles, damage taken, the rune stomp.
- `src/progression.ts`: XP, levels, talents and every derived stat.
- `src/fx.ts`: pooled particles and floating numbers. `src/sfx.ts`: sound playback (`tools/make-sfx.mjs` makes the wavs).
- `src/state.ts`: shared run state. `src/lib.ts`: helpers (`place()`, `tuning.push`).
- `src/ui.tsx`: HUD, banners, picker, debug panel, end screens.
- `test/`: `node --test` suites for layout, rules and storm rules.

## What to check in the client

None of this has been run in a client yet. Run it with the Explorer MCP or `proto:spire` (see above).

- **Ring heights** against a single and a double jump: the cyan ring (0.8 m) and the violet tall ring (1.7 m).
- **Updraft strength** between tiers (the Push knob): do the vents lift you 8 m in a few seconds?
- **Aiming at the eye from a lower tier**: it hovers 10 m above the fight tier, so does the camera and aim assist reach it?
- **How sheltering feels**: arches, slabs, parapets, the spire. Do you read the safe spots in time, and does the eye moving between bearings feel fair?
- **Fall wash-back**: the fade, the 15 HP, landing on an entry pad of the fight tier.
- **Restart mid-climb**: start the fight, let a tier reach CHARGING or charged, stand on charged stone (slowed), then press Restart and the end-screen Retry, also inside a vent column and during a gust. No tier should keep flickering, no updraft or gust should push you, you should not be slowed, the screen should fade in from black, and the timer tick should restart.
- **The picker freeze**: with a `X CHARGING` countdown visible, press Level up. The countdown, the arrive timer and the charge damage must all stop while the picker is open and resume after.
- On a win or death with Shardlings alive, they vanish (none frozen behind the end screen). The Skyfall whine plays ahead of the strike, the vent whoosh plays when the tiers rise, plus the clap ring and mirror reflect sounds.
- **Terrace → Gallery vents** sit tangent to the Gallery's outer edge (r 18.5 with a 1.5 m radius): a rising player may graze the slab.
- **Gallery → Ramparts vents** are at r 14.5, so you need about a 1 m step inward to land on the r ≤ 12 platforms.
- **The 3 s wash-back grace** against the real teleport delay: can a second wash-back slip in, or is 3 s too long?
- **Pupil-window readability**: pupil crits only count while the eye charges or is overloaded. Can you tell when the pupil is live?
- **New sound clips** (thunder, reflect, shatter, clap, skyfall, gust, vent, crackle) are untuned by ear.
- **The taller debug panel** on your screen size.
- **Player height**: the chest-to-feet offset (0.88 m) is unconfirmed. Use the Feet offset buttons if jump or stomp checks feel off.
