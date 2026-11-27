# The Storm Spire: game design and status

This is the game's design document: how the fight works, its numbers, the art, and what still needs checking in the
client. The repo's layout and rules are in [AGENTS.md](../AGENTS.md).

The Storm Spire is a boss fight with in-run RPG progression: the Tempest Titan's own attacks are turned
against it (parried orbs, stomped runes), its shockwave rings are jumped, a shelter hides you from its beam, and the
level is vertical. The scene is 6×7 parcels (96 m × 112 m): the 6×6 arena plus a base-camp row to the south, walled in
by a cliff rim, with the tiers 12 m apart and nothing above 81 m. The boss and the Shardlings are our own models, the
rest of the art is CC0 Quaternius models over gameplay primitives with Kenney CC0 effect textures (see **Art**), and
the sound effects are the game's own synth voices, with CC0 music during the fight (see **Sound**).

**Where it runs.** Decentraland runs the full fight: the runtime is in `platforms/dcl/src/`. The three.js web build
shows the arena so far (`shared/src/level.ts`); the fight still has to be ported. The engine-free rules and data
(layout, rules, tuning, balance, onboarding, decor) are already shared in `shared/src/spire/`, and the models and
sounds in `assets/`.

## Run it

Needs **Node 22.18+** (the tests run `.ts` files with `node --test`, which needs type stripping). Run everything
from the repo root, after `npm run setup` once.

```sh
npm run dcl                       # Decentraland preview (opens the desktop client)
# Proton on Linux: npm run dcl -- --no-client --port 8000, then npm run dcl:proton
npm run web                       # three.js build: the arena only, for now
npm run build                     # both builds (bundle + strict type check)
npm test                          # node --test shared/test/: layout, rules, storm rules, balance, onboarding, art
npm run audio                     # rebuild assets/sfx and assets/music (downloads the sources once)
npm run models                    # rebuild assets/models/*.glb (downloads the sources once)
npm run preview:art               # write tools/.cache/preview.html (three.js stand-in, see Art)
```

## Art

**The level's look is the Overgrown Garden** (`shared/src/spire/looks.ts` `garden`, placed by `lookdecor.ts`, built
at runtime by `platforms/dcl/src/looks.ts`), made from the Decentraland **Creator Hub "Fantasy" asset pack**:
24 models and the Mossy Keystone ground texture, fetched by `npm run fantasy` (`tools/fetch-fantasy.mjs`) into
`assets/models/fantasy/` and `assets/textures/fantasy/`. The tiers **float**: no rock under them. Each pad gets a
mossy brick top tiled at real size (4 m a repeat), textured sides, a moss band along its edges and a stepped earth
underside cut from boxes; vines spill over the edges and blue crystals hang from the steps of the underside. The pad
boxes themselves are colliders only (every visible face is a part, staggered so no two faces share a plane). Pink and
turquoise acacias stand on the rims with grass mounds, ferns and mushrooms; the shelters are stone brick walls on
wooden columns, the gate a Stone Archway between two glowing lamp trees, the camp has a fairy fountain, and the camp
path is a small forest (see **Onboarding**). Fantasy rock boulders line the cliff rim (kept below the Crown's
underside). `node tools/preview-looks.mjs` renders it to `tools/.cache/looks/`. The classic look below (rock under
every tier) is what the web build still draws.

The boss is our own model, the **Tempest Titan** (see below). Everything else is a **CC0 Quaternius** model, downloaded
from their [poly.pizza](https://poly.pizza/u/Quaternius) mirror (the quaternius.com Google Drive packs were over their
download quota). `tools/make-models.mjs` recolours each one to the night palette, resizes it to a unit size and writes
`assets/models/*.glb` (1.7 MB for 23 files, the Titan 0.6 MB of it) and `assets/CREDITS.md`. The recipes (source,
colour, size, pivot) are in `tools/models.recipes.mjs`, and the GLB reader/writer is `tools/glb.mjs` (no dependencies,
no Blender).

| What | Model | Notes |
|---|---|---|
| **The boss** | The **Tempest Titan** (`tempest_titan.glb`): our own model, built in Blender from `docs/concepts/boss/tempest-titan/` and copied unchanged. A slate-plated storm giant with a cyan chest core, glowing eye slits and plate seams, its lower body a funnel of spinning rings with orbiting rocks | One GLB with 25 clips (idle, a wind-up / charge / fire per attack, hit, Overload, death). Its glow nodes (core, eyes, seams) are recoloured at runtime with `GltfNodeModifiers`; at rest in phase 1 it shows its own baked cyan. Details below |
| **Shardlings** | The Titan Pup: a 1.2 m mini Tempest Titan (stone body, cyan core, floating fists, 3-ring funnel; `docs/concepts/shardling/titan-pup/`) | Cyan glow, white on a hit, red while the fuse burns and as it bursts |
| **Potions** | Potion Bottle | Green, bobbing and spinning, with a thin green light above it |
| **Updraft vents** | Our own model (`vent.glb`, built by `docs/concepts/props/vent/build_vent.py` in Blender): a ring of broken stone blocks around a bronze grate over a glowing throat | The game tints its `glow` node mint while the vent is on (`GltfNodeModifiers`); off, it shows its baked dim teal. Drawn 1.2× the updraft's radius (`T.VENT_WIND.MODEL_SCALE`, looks only). While it's on (`platforms/dcl/src/updraft.ts`, numbers in `T.VENT_WIND`): stones tumble up the column with grit and dust (`ventGrit`, `ventDust`), and a **wind sleeve** twists up round it: the `windlines` texture scrolling up two open tubes built from double-sided planes, each plane carrying its own slice of the texture coordinates (`Tween.setTextureMoveContinuous`; primitive cylinders drew their end caps as lines), mint at the foot, fading out at both ends and stopping at 75 % of the lift. A short burst of painted brush strokes rises when a vent turns on. `npm run preview:wind` shows the sleeve and strokes outside the client |
| **Under every tier** | Rock ×2 | The Terrace stands on a rocky peak; the upper tiers have broken rock hanging under them (inside their footprint, at most 2.2 m) |
| **Ruins** | Column ×2, Wall, Arch, Fox / Stag Statue, Mineral (as dim storm glass) | Colonnades on the Terrace and Gallery rims, wall tiles on every shelter wall and parapet, columns on the lean-to pillars, the arch is the Terrace gate |
| **Base camp** | Bonfire, Torch, Rock Large, Fox Statue | The only lit decoration (and the gate torches) |
| **Around the scene** | Rock Large (spire and heap), Mountain Group | Crags on a ring at r ≈ 41, peaks in the four corners, the south kept open |
| **Sky** | Cloud ×2 | Dark storm clouds at 58–70 m, the ring turns slowly |

How it fits the game:
- **Decoration never collides** (`GltfContainer` masks 0) and never changes a rule. Where a model dresses a shelter
  or the gate, the old primitive is still there as an **invisible collider**, so cover and collisions are as before.
- **Gameplay pieces stay primitives**: pads (they recolour when a tier charges), runes, the strike discs, the
  shelter roofs and their steel trim. The boss's shaped attack visuals (lightning bolts, the aim beam, the Prism
  Sweep, the Thunderclap rings and pillars, the Storm Orb and its target ring, the 0:00 sky) are **glow planes**
  (`platforms/dcl/src/glow.ts`): the Kenney effect textures on emissive planes. A bolt, beam or ring segment is a
  ribbon stretched along its line and turned around it to face the camera. Their hit sizes are unchanged; the planes
  are drawn wider (`BOLT_RIBBON_WIDTH`, `SWEEP_RIBBON_WIDTH`, `CLAP_RIBBON_WIDTH`…) because each texture's bright core
  only fills its middle.
- **Placements are data** (`shared/src/spire/decor.ts`, built from `layout.ts`); `shared/test/decor.test.ts` checks that everything stays
  inside the scene and under 81 m, that the cloud ring stays inside while it turns, that no ruin stands on a vent,
  rune spot or entry pad, and that no rock reaches into a lower tier's play space.
- **Colours** are muted night stone, so nothing competes with the gameplay hues (see **Colours**).
- **Both builds place the same art**: the web build's arena (`shared/src/level.ts`) uses the same decor data,
  Titan assembly (`look.ts`) and models, so `npm run web` is a quick way to look at it outside the client.
- A dark stone plane covers the parcels' default grass (visual only).

### The boss model (Tempest Titan)

- **Files**: the model, its build scripts and renders are in `docs/concepts/boss/tempest-titan/` (`MODELING.md`), and
  the model ↔ game contract (node names, materials, the 25 clips, rest pose) is `CONTRACT.md` there.
  `npm run models` copies the GLB to `assets/models/` and writes `shared/src/spire/titanglb.ts` (the clips and nodes
  it really has); `npm run check:titan` checks it against the contract and `look.ts` (strict).
- **Size: it grows as it climbs** (`look.ts` `TITAN.tierScale`): **1.2** over the Terrace, **1.9** over the Gallery,
  **3.0** over the Ramparts, **3.6** over the Crown. That is 12.9, 20.4, 32.3 and 38.7 m tall (head 3 m × size above
  the core, funnel tip 7.7 m × size below). Over the Terrace its funnel sits in the 6 m pit; from the Gallery up its
  widest point (4.85 m × size from its axis) fills about half of each ring's open centre. It glides to the next size
  during the 2.5 s rise between tiers. Its **core** hovers over the centre, `3 + 3.5 × size` m above the fight tier
  (7.2, 9.65, 13.5, 15.6 m): the shoulders stay over the 3 m you stand in, and the funnel hangs down into the Bowl
  (nothing is under it). In an Overload it sinks to half that, but over the Terrace no lower than keeps the funnel
  0.6 m off the ground. It turns about the vertical axis through the core (yaw only, 140°/s).
  `shared/test/look.test.ts` checks every size against the slabs it reaches, the open centre it rises through, the
  3 m over the fight tier, the ground in a Terrace Overload, and the 81 m ceiling with its arms raised
  (`TITAN.reachTop`, measured by `npm run check:titan`).
- **Hit volume** grows with it: the body sphere is `T.EYE_RADIUS` 2 m and the weak-spot zone `T.EYE_CORE_RADIUS`
  0.7 m at the reference size 1.05 (`TITAN.scale`), both × size / 1.05. The sphere is centred 0.9 m × the same factor
  behind the core, so the weak spot lands exactly on the core, which is also where the wisp aims and where the beams
  start (`eyePos`).
- **Clips** (`sentinel.ts`): idle (idle_enraged in phase 4); a cast plays `windup_<attack>` (0.6 s), then
  `charge_<attack>` until the bar fills, then `fire_<attack>` and back to idle (a combo uses its first attack's clips;
  the tall clap uses the clap ones); a big hit while idle plays `hit`; the Overload plays `overload_in`, `overload`,
  `overload_out`; beaten, it plays `death` and shrinks away over its last 0.5 s. A clip the GLB lacks plays idle.
  Clips crossfade over 0.15 s (the Platform adapter steps the Animator weights).
- **Glow** (`GltfNodeModifiers`, emissive PBR, `look.ts` colour plan): core and eyes glow the **attack's colour**
  while it casts and are **white-hot in phase 4**; the seams take the **phase colour** (cyan, blue, violet, red),
  flash **white** on a hit and go **dim** in the Overload (with the eyes; the core keeps glowing: it's the weak
  spot). At rest in phase 1 no modifier is set, so a client without `GltfNodeModifiers` still shows the cyan look.
- **Known clip reach** (`npm run check:titan` notes): dying over the Crown, its debris falls through the Gallery's
  ring (about 8 m past its inner edge).

`npm run preview:art` writes a three.js stand-in of the scene (pads, shelters, vents, the Titan, every
decoration) to check the look without the client. Open it in Chrome with `--allow-file-access-from-files`;
`#view=0` to `#view=5` pick the camera (overview, base camp, Terrace, Gallery, Crown, the Titan up close).

## Sound

Every clip is built by `npm run audio` from `tools/audio.recipes.mjs`, which names its source (credits in
`assets/CREDITS.md`). On 2026-11-25 recorded CC0 replacements for every effect were auditioned and tried in the
client, then dropped in favour of the original voices played more subtly. `docs/SOUND-SOURCES.md` has the candidates
and sources.

- **Effects** (`assets/sfx/*.mp3`): all 32 are the game's own voices from `tools/make-sfx.mjs`, softened with a
  5.5 kHz high cut and played at 0.3× their old mix (`SUBTLE` in `platforms/dcl/src/sfx.ts`).
  Ordinary wisp hits on the boss are silent (they come every few frames); crits, parries sent back and stomps play
  `crit`. The boss's wind-ups (`charge`, `hiss`, `brood`) sit at half their old mix, under the other effects.
- **Music** (`assets/music/boss.ogg`): *Final Stand* (iamoneabe, CC0, OpenGameArt), a 1-minute loop. It plays only
  during the fight: it fades in when the fight starts, from the top each time, and fades out on a win or death so
  the stinger reads. Base camp has no music and there is no ambience bed (both cut after the first client test).
- **Mix:** each effect's volume and overlap (voices) are in `platforms/dcl/src/sfx.ts` (`MIX`, scaled by `SUBTLE`). The music volume and fade
  time are `AUDIO` in `shared/src/spire/tuning.ts`.

## The fight

A ruined observatory on a mountain peak, at night, in a thunderstorm: four broken stone rings stacked
12 m apart around an open shaft of sky. You're a **Beacon-keeper**, and a little sunfire **wisp** (warm gold against
the Titan's cold cyan) floats at your shoulder. Over the open centre hangs the **Tempest Titan**, a
storm giant of slate plates with a glowing crystal core, its lower body a whirling funnel of rings and rocks. **You can't shoot: the wisp does all the shooting.** It
starts weak, and **levels and wisp talents are what make it strong**. Your job is to survive, keep the wisp in
sight of the eye, **read its cast bar and dodge**, parry its Storm Orb with the ward, Gale Dash out of trouble and
stomp the runes. You have three abilities from the start (Grounding Ward, Gale Dash and Beacon Lance), level up inside
the run and pick talents. It has **5000 HP**, you have **100 HP** to start, and there's a **5:00
clock**. At 0:00 the storm breaks: an unblockable Skyfall that kills you.

### Controls

Decentraland reserves WASD, Shift, Space and right mouse, so all combat is on the free keys.
Movement is the stock avatar: walk/run, **jump**, **double jump**, **glide** (hold jump in the air).

| Key | Input action | Ability | Unlocks | Cooldown | Does |
|---|---|---|---|---|---|
| – (passive) | – | **Wisp** | start | 1.0 s | Fires a Sunspark on its own (7 dmg at Lv 1). See **The wisp** below. The HUD slot shows its damage per bolt and shots per second |
| **F** | `IA_SECONDARY` | Grounding Ward | start | 5 s | 0.45 s ward. A Storm Orb reaching you while it's up is **parried** back for 25 dmg, staggers the eye and **refunds the ward**. Other hits taken under it deal 50 % |
| **1** | `IA_ACTION_3` | Gale Dash | start | 6 s | Impulse along the camera, 0.45 s untouchable |
| **2** (hold, release) | `IA_ACTION_4` | Beacon Lance | start | 16 s | Charge 0.25–1.4 s: a piercing beam for 10–40 dmg along the crosshair, snapping onto the eye within 14° (Shardlings on the line take 60 %). Released early it fizzles (no cooldown spent); held 3 s it fires anyway (3 s of real time, also with Quickdraw) |
| **E** (tap / hold) | `IA_PRIMARY` | Talent tray | | | Tap: highlight the next card. Hold 0.4 s: take it. (Mouse freed: click a card to highlight it, click it again to take it.) End screen: Retry (F: Back to start) |

LMB and keys 3–4 are unbound and E only drives the talent tray: **you can't shoot** (the Lance is a charged ability,
not a gun). The Lance, parries and stomps are multiplied by your **spell damage** multiplier (+3 % per level). The wisp doesn't use it; it
has its own growth (below). Crits deal ×2.

**Aim** (Beacon Lance and Gale Dash only). The Lance leaves your chest towards the point 32 m along the camera's ray,
so it follows the crosshair despite the third-person camera, and snaps onto the eye within 14°. The dash goes along the
same ray (kept level). **Cover works both ways**: the shelters block the Lance and the wisp's bolts too.

**The wisp.** A small warm-gold light (the Ember Bud: a gold core in three closed petals) floats beside your right
shoulder (0.9 m right, 1.5 m above your feet, 0.3 m behind, relative to the avatar's facing). It trails
you with an eased follow and bobs gently. It's there in the lobby too, but it only fires during the fight,
on fight time (it holds fire while the talent tray pauses the fight). **It is your only Sunspark**: a
homing bolt every **1.0 s for 7 dmg** at level 1 (about 7 dps). Base
crit is 5 %, and a hit on its chest **core** is a **WEAK SPOT** crit while the eye charges an attack or is
overloaded. It shoots the **nearest Shardling within 10 m of you** first, else the eye, and only if the
target is within 60 m and nothing is in the way (a shelter or a pad's slab). No target, no shot: it waits
and fires the moment one is in the clear.

**How the wisp looks** (`shared/src/spire/wisplook.ts`, drawn in `companion.ts` and `player.ts`). The look shows
the upgrades, and every colour stays light, warm or pearly so it can't be read as an attack (red and orange mean
"dodge"):
- **The path sets the form and the colour.** The Ember Bud until level 2. When you pick the aspect in the fight the
  bud's petals fold open (0.6 s), then, with a swell, a burst of sparkles and the level-up chime, the path's own model
  takes its place (`docs/concepts/wisp/`): **Sunfire** the **Sun
  Sprite**, a white-hot little flame spirit with big eyes, ember hands and a crown of rays; **Prism** the **Astrolabe
  Lantern**, a pearly core in silver gimbal rings, its halo slowly drifting through soft rainbow tints; **Swarm** the
  **Lantern Moth**, a honey-lime moth of light with four tiny motes buzzing around it. Each plays an idle loop
  (flicker, ring spin, flutter) and a fire clip on every shot (hands thrust, rings snap into line, wings flare), and
  turns to face what it just shot at, then back to your facing. The HUD badge's flame takes the path's colour.
- **It shoots what its path is:** gold and Sunfire fire **fireballs with a comet tail**, Prism **thin spinning
  crystal shards that glint**, Swarm **little motes that wobble** on their way (the wobble is only drawn: hits use the
  true flight line). Overcharged (Lightning Rod) and Slipstream-boosted bolts are drawn bigger, a boosted tail longer.
- **Power shows too:** every 2 ranks of wisp talents (the aspect doesn't count) it grows 14 % and gains a spark
  orbiting it, up to 3. Each evolution adds a ring around it. The twin and the third wisp share the look.

**How the wisp grows:**
- Every level: **+10 % damage** and a **3 % shorter interval** (compounding).
- The wisp talents (below):
  - **Wisp Edge** and **Wisp Haste** for damage and rate.
  - **Forkspark** side bolts.
  - **Keen Light** crits.
  - **Piercing Light** through Shardlings.
  - **Twin Wisp**: a second, smaller wisp on your left shoulder, firing on its own timer at 50 % damage.
  - **Soul Siphon** heals.
- **The path**: at level 2 you choose an aspect (**Sunfire** burn, **Prism** shards or a **Swarm** of motes), and
  only its own path card follows. At level 3 you choose the **Beacon Lance's form** (Stormpiercer, Fork Lance or
  Quickdraw) the same way. **Evolutions** (Chain Spark, Constellation) unlock from maxed talents, and two
  **risky** cards (Glass Wisp, Stormbound) trade HP or safety for damage (see **Talents**).
- Every level-up offer includes **at least one wisp talent** while any is still open.

At level 6 with Wisp Edge II, Wisp Haste I, Forkspark I and Twin Wisp, it does about 58 dps. The **Stats**
panel shows its damage, shots per second and DPS. The debug **Wisp: off** button stops it firing (you then
deal no Sunspark damage). The end screen counts its shots and hits (**Wisp hits**).

### The loop

- You spawn at a base camp at the south foot, with a short trail (four 0.8 m steps you hop up, no updraft)
  to the **Terrace gate**. The lobby title and a gold beam with the gate marker tell you what to do
  (see **Onboarding and HUD**). **Walk through the gate** (or press **Start**) and the clock starts.
- **Every phase opens with its new moves** (`OPENING_MOVES`): 3 s before the first move, then phase 1 always
  opens with **lightning** (step off the red disc), then a **Storm Orb**; phase 2 with a **Prism Sweep**, then
  **Shardlings**; phase 3 with a **Skyfall**, then a **Thunderclap**. After that the bag is shuffled. A phase's first
  gust comes a full gust period after it starts.
- **The eye attacks in moves** drawn from a shuffled bag for the current phase, with a gap
  after each one resolves. **Every move starts with a cast bar** (see **The cast bar** below): its name, what to
  do, and a bar that fills in the attack's colour. The attack fires the moment the bar is full. Every attack is
  also warned in the world (a marker, and its core and eyes glow the attack's colour while it winds up) and with a sound. The eye stays over the arena centre the whole fight: it only
  moves up, when a new phase starts, and turns to face you.
- **Your wisp hits it.** Damage gives XP (0.085 per point), and **XP gives levels**. At each phase break the eye
  **Overloads**: it stalls for 6.5 s, dims, is **immune to everything but stomps** (they deal ×1.5; the wisp holds fire, a Lance or parry does nothing and a line says so once), and **3 storm runes** light up on
  your tier. **Jump and land on a rune** (from at least 0.9 m up) to stomp it: 20 dmg and +25 XP.
- **The fight climbs.** When the Overload ends, the eye rises 12 m to hover over the next tier (2.5 s)
  and the **updraft vents to that tier switch on** (sound, glow, HUD line). You have to be up there
  with it: the tiers below get charged. The new phase's 2.5 s
  grace starts when you arrive on the tier or after 8 s, whichever comes first.
  While you ride a vent, an invisible **lid** 5.5 m over the tier it lifts you to (6 m around the vent,
  `layout.ts VENT_LIDS`) stops the lift's momentum, a jump or a dash from carrying you past your tier; it's solid
  only during the ride and 3 s after, so it never stands in mid-air as a platform.
- **The day turns to night as it climbs.** In the Overgrown Garden look the Terrace fight is at 16:00 and each tier
  is later (about 18:00, 19:50), down to 21:40 over the Crown, the haze darkening with it (`looks.ts skyAt`; the
  client glides the sky to each new time). A new run goes back to the afternoon.
- **Third person only**: a camera-mode area over the whole scene keeps first person out (it hides your avatar, the
  rings and the discs under your feet).
- **The storm chases you up.** The tier you left starts to crackle (`TERRACE CHARGING 8…`). After
  8 s it's **charged**: standing on it burns (5 per 0.5 s) and slows you (walk 1.2, jog 2.2, run
  3.2 m/s), and it **stays charged for the rest of the run**. It counts from the fight's tier, not
  from where you stand, so staying low is never safe. Permanent vents on every charged tier lift you
  back up within a few seconds.
- **Falling below 1 m over a lower tier washes you back** to the nearest entry pad of the fight
  tier: black fade, a flat **15 HP**, and a 3 s cooldown before the next wash-back. Standing on the camp trail's
  steps for 1.5 s during the fight does the same (the approach is never charged, so it would be a safe spot).
- **Level-ups** raise your HP, damage and cooldown speed, heal you a little, and
  open the **talent tray** (1 of 3). **The fight pauses until you choose**: the clock, the Titan, the adds,
  the wisp and your cooldowns stop, your avatar can't move (the camera still turns) and the models hold still.
  There's no timeout. Tap E to move the highlight, hold E (0.4 s) to take it. Or free the mouse: a click highlights
  a card, a click on the highlighted card takes it, so a stray click never takes one. Card 1 is a wisp talent
  whenever one is offered, so holding E straight away is a safe pick.
- **Win** by shattering the eye. **Lose** at 0 HP or at 0:00. The end screen comes 1.8 s after the
  moment, with the run's **style score** and its **rank**. **Retry now** puts you straight back on the Terrace (no
  approach). **Back to start** returns you to the lobby.

### The arena

The arena is **the Bowl**: the tiers are stands around the boss, each one **higher and further out** than the one
below, so no tier roofs another and the room grows as the fight climbs. The centre is (48, 48) and it's **open sky**
all the way down: the eye hovers over the middle, its funnel hanging into the Bowl. Radii are metres from the centre
(`shared/src/spire/layout.ts`). The tiers are **12 m apart**, so each climbing vent lifts you 14 m (12 m plus 2 m of
overshoot); a vent stands on a tier's **outer** edge and at the top you step **outward** onto the next tier, 1.5–2 m
across. The shelters are the only cover. From the base camp the path runs north **under** the Crown, a Ramparts
platform and a Gallery gap to the gate on the Terrace.

| Tier | Name | Height | Shape | Shelters | Vents up |
|---|---|---|---|---|---|
| 0 | Terrace | y 4 (reached from the camp by a curved path to the foot of a straight 20-step stair up to the gate, ~36 m in all, walked) | one full ring around the 6 m pit, r 6–17, no gaps, about 790 m² (one generated mesh in the Garden look, `npm run pads`) | none (shelters removed) | 3, mid-platform (r 11.5) at 60°, 180°, 300°; the lift tosses you out onto a Gallery arc |
| 1 | Gallery | y 16 | r 18.5–27, 3 arcs centred N, 210°, 330° (compass N, 120°, 240°) with 10° gaps (3.2–4.7 m) at 30°, 150° and due S, about 1,050 m² | none (shelters removed) | 3, in the middle of each arc (r 22.75); the lift tosses you out onto the Ramparts |
| 2 | Ramparts | y 28 | r 29.5–36, 6 arcs with 7° gaps (3.6–4.4 m) every 60°, each gap halfway between two Gallery gaps (never over one), about 1,200 m² | none (shelters removed) | 3, in the middle of three arcs (r 32.75); the lift tosses you out onto the Crown |
| 3 | Crown | y 40 | a full ring along the cliff, r 38–44 (the outer edge 4 m from the scene edge), about 1,550 m² | 4 stone **arch lean-tos** (4 m deep) | – |

The eye hovers 7.2 / 9.65 / 13.5 / 15.6 m above the fight tier (55.6 m over the Crown) and nothing goes above 81 m.
Along the north, east and west edges the cliff crags that would stand under the Crown are slim spires that stop
below its rock underside.
Each tier also has 4–5 rune spots (runes light the free ones nearest you) and 2–3 entry pads where a wash-back lands you.

### Phases (by the Titan's HP)

Each phase starts at an HP threshold, but only after the Overload that breaks the one before. A
single hit can never skip a phase, and the eye can't die during an Overload. Each new phase shows a
banner and gives a **2.5 s grace** with no new attacks. Casts and telegraphs shrink by the phase multiplier
and are never shorter than 0.8 s.

| # | Name | Tier | Starts at | Gap | Bag (one move per slot) | Forks | Orbs | Shardlings (HP) | Sweep | Gusts | Telegraph × | Eye |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Overcast | Terrace | 100 % | 1.0 s | bolts ×3, orb ×2, clap, bolts+clap | 0 | 1 | – | – | – | 1.00 | pale blue |
| 2 | Squall | Gallery | 90 % | 0.9 s | bolts ×3, orb ×2, clap, **sweep**, **shards**, bolts+shards | 1 | 2 | 3 (12) | 80°/s | every 17 s | 0.95 | blue |
| 3 | Tempest | Ramparts | 64 % | 0.8 s | **skyfall** ×2, bolts ×2, clap, sweep, shards, orb+clap, bolts+orb | 2 | 2 | 4 (15) | 90°/s | every 14 s | 0.90 | violet |
| 4 | Eye of the Storm | Crown | 34 % | 0.7 s | skyfall, bolts, sweep, sweep+clap, bolts+orb, orb+shards, bolts+clap | 2 + trailing | 2 | 5 (16) | 105°/s, **twin** | every 12 s | 0.85 | red |

Claps per phase: single (1); single, double (2); double, cascade, tall (3 and 4). In every phase the
eye hovers **over the arena centre**, above the fight tier (higher as it grows). It never moves sideways: it rises
(and grows) to the next tier (2.5 s) only when a new phase starts, sinks to half its hover during an Overload,
and always turns to face you. So a shelter that covers you from the centre keeps covering you.
**Skyfall never shares a move with bolts**: both draw red discs, so one storm of circles at a time.

### The cast bar

The eye never attacks without casting first. The **cast bar** sits in the boss panel at the top, right under the
Titan's HP bar: one line with the move's **name** in the attack's colour, **a few words on what to do** and the
seconds left, then a thin **bar that fills** in that colour. A combo joins both names and both lines with `+` / `·`.

The attack's own telegraph (the disc, the pillar, the ghost beam, the red circles) starts during the cast, timed so that
**the attack fires the moment the bar is full** (`castPlan` in `shared/src/spire/stormrules.ts`). When it's full, the bar blinks
"NOW!" while the attack runs (at least 0.6 s). The gap before the next cast only starts once the move has resolved.
While it casts, the eye holds still, winds up (a pose per attack), its **core and eyes glow the attack's colour**, and its
core is a weak spot.

| Attack | Cast at phase 1 (s) | Own telegraph inside it | Cast bar says |
|---|---|---|---|
| Lightning | 2.3 | the disc: 1.8 s, down to 1.1 s late in the fight | Step off the red disc |
| Storm Orb | 2.0 | 0.9 s wind-up, then it flies | Run sideways (with the Ward: Press F as it hits, or run sideways) |
| Thunderclap | 2.2 | 1.5 s pillar | Jump the cyan ring twice / Jump both rings twice / Jump every ring twice / Double jump violet twice |
| Prism Sweep | 2.4 | 1.7 s ghost beam | Jump the beam, or take cover |
| Shardlings | 1.8 | none: they rise as it fills | Keep moving |
| Skyfall | 2.3 | 1.8 s for the first circle, the rest strike over the next 1.1 s | Step out of every red circle |

Casts scale with the phase's telegraph multiplier (1.00 / 0.95 / 0.90 / 0.85) and are never shorter than the attack's
own telegraph. A combo casts as long as the longer of the two, and both fire together. Every number is
`CAST_SECONDS` / `CAST_LIVE_MIN` in `shared/src/spire/tuning.ts`. Gusts aren't cast: they're a timer with a status line.

**Dodging pays.** When a move has fully resolved and you weren't hit during it, you get **"DODGED" and +8 XP**
(`DODGE_XP`; a Shardlings-only move doesn't count, they haven't attacked yet). The end screen counts your dodges.

### Its attacks

See **Colours** below for the world colours.

| Attack | From | Telegraph (marker · sound) | Answer | Damage |
|---|---|---|---|---|
| **Forked bolts** | P1 (the most common move: 2 or more in every bag) | A red disc fills for 1.8 s down to 1.1 s (shorter as the fight goes on) and turns white-hot at the end, with a red aim beam from the eye · charge crackle | Change direction or jump (feet 1 m up). The aimed disc leads your velocity. Side forks from P2 (5 m spread), a trailing bolt in P4 | 18 + knockback |
| **Storm Orb** | P1 | A magenta orb gathers on the eye for 0.9 s, then a pulsing magenta ring under you · whoosh | **Parry with F** as it reaches you (within 2.4 m), or **run sideways** (it homes at 12°/s: a small step isn't enough). With 2 orbs they launch **one after the other** (0.8 s apart, the second gathering 1.2 m to the side), each aiming at you when it leaves, so moving between them makes them come from different angles. Where an orb lands it **blasts**: a magenta shock ring grows on the floor to 3.2 m, and you take **12** (smaller knockback) if you're inside it | 22 + knockback (a burst within 1.6 m of you counts as a hit); 12 splash |
| **Thunderclap** | P1 | A pillar of light marks where the rings start (the eye stays put), 1.5 s: **cyan = jump, violet = double jump** · rumble | **Jump each ring twice**: it expands over the tier (11 m/s, feet 0.8 m up; the tall ring needs 1.7 m, so a double jump), rests 0.35 s at its widest, then **comes back** to where it started at 11 m/s and has to be jumped again. The boss doesn't wait for the rings: once every ring is out it casts its next move (a clap move waits at the back of the bag until the rings are back). Double rings follow 1 s apart, a cascade is 3 rings 0.6 s apart. 2 runes appear afterwards | 22 + knockback |
| **Prism Sweep** | P2 | An orange ghost beam on the start angle with a blinking direction arrow, 1.7 s · beep, then a hum. The beam flashes white before it reverses | **Jump it** (feet 0.9 m up), or be **out of the eye's sight** behind a shelter. It starts about 1.3 s of travel behind you. Reversals are announced and brake first | 25 + knockback |
| **Shardlings** | P2 | Little stone Titans rise out of the floor (0.7 s) · chimes | Your wisp shoots the ones within 10 m of you first; Thunderstep burns them. 12 / 15 / 16 HP in phases 2 / 3 / 4. They rise 4–14 m from you (`SHARD_SPAWN_CLEAR` … `SHARD_SPAWN_FAR`) and fly straight at you, floating 0.35 m over their tier: they cross gaps and the centre pit but never change height, so they can't follow you to another tier. Within 1.9 m they **light a 1 s fuse** and burst. Feet 1.6 m above them are out of reach. At most 8 alive | 15 + knockback |
| **Gust** | P2 | Wind streaks and a bearing, 2.2 s · whoosh · `GUST from the NE in 2` | Walk into the wind. It pushes you for 3 s and can shove you off a bridge | force 14 |
| **Skyfall** | P3 | A lightning storm: up to 16 red circles across the fight tier (5.5 m apart), one under your feet and three more within 8 m. The first strikes after 1.8 s, the rest ripple outward over 1.1 s · warning tone, thunder | **Step out of every circle** and stand on the ground between them. Shelters don't help | 22 + knockback per strike |

**The shelter rule** (one rule for the whole game): *if the eye can't see you, its beams can't hit
you.* The Prism Sweep tests the line from the eye to your chest through the shelter volumes.
Bolts, orbs, rings and Skyfall's lightning storm ignore shelter. The 0:00 finale ignores it too.

With the eye always over the centre and 10 m up, cover means **putting the shelter between you and the
centre**. The Terrace arches and Gallery slabs are **lean-tos**: a roof with a solid back wall on the
centre-facing side (floor to roof, as wide as the roof, 0.4 m thick) and the open side facing outward.
**Duck in under the roof** and the eye can't see you: that's about 25 m² under each one, plus a strip of
floor just outside the open side (about 40 m² per arch, 32 m² per slab). The Ramparts parapets
(about 15 m² of floor behind each) and the Crown stub walls (about 10 m² behind each) are walls you
crouch behind on the outward side. `shared/test/layout.test.ts` checks that every point under every roof is
hidden from the eye's hover point (chest 1 m above the feet), that there are at least 8 m² behind every
parapet and stub, and that no rune, entry pad or vent sits inside a wall.

Hits give 0.6 s of i-frames. Gale Dash gives 0.45 s of i-frames.

## Parry

The one way to send an attack back: press **F** with the Storm Orb within 2.4 m. It deals 25 (× spell damage,
Perfect Ground +50 %, Prismheart +40 % and 10 HP healed), staggers the eye for 1.2 s, gives +15 XP and refunds the
ward.

## Progression

### XP and levels

| Source | XP |
|---|---|
| Damage to the Titan | 0.085 per point (≈ 425 over a full kill) |
| Shardling burned | 14 |
| A move dodged (no hit during it) | 8 |
| Parry | 15 |
| Rune stomped | 25 |
| Overload (each phase break) | 50 |

| Level | Total XP |
|---|---|
| 1 | 0 |
| 2 | 60 |
| 3 | 150 |
| 4 | 270 |
| 5 | 560 |
| 6 | 910 |
| 7 | 1330 |
| 8 (max) | 1830 |

Nothing unlocks on a level-up: the wisp, Grounding Ward (F), Gale Dash (1) and Beacon Lance (2) are all there from the start.

Levels 5 and up are stretched so the wisp's late snowball doesn't max you out early. Every level
gives **the wisp +10 % damage and a 3 % shorter interval**, **+12 max HP, +3 % spell damage, −2 %
cooldowns**, heals 25 % of max HP and opens **one talent pick**.

### Balance (`shared/src/spire/balance.ts`, `shared/test/balance.test.ts`)

`shared/src/spire/balance.ts` is a pure model. It holds the wisp formulas the game itself uses (damage, interval, DPS), the
talent offer, and a coarse 5-minute fight simulation. `shared/test/balance.test.ts` runs a **typical run** and a run
that **never takes a wisp talent** over 40 seeded talent offers and checks the curve. The typical run's
assumptions are listed at the top of the test:
- the wisp has a clear line 70 % of the time;
- 25 % of its eye hits land on the core (the weak spot);
- 8 moves dodged a minute, 3 parries, 2 stomps per Overload, the Lance released at 75 % charge on cooldown;
- half of every Shardling wave burned;
- the best wisp card taken at every level-up.

Current result (40 seeds):

| | 1:00 | 2:00 | 3:00 | 4:00 | 5:00 |
|---|---|---|---|---|---|
| Typical run: level · eye HP | 3.0 · 4436 | 4.0 · 3454 | 5.0 · 2212 | 6.0 · 684 | dead (mean kill 4:18, 35/40 seeds) |
| No wisp talents: level · eye HP | 2.0 · 4507 | 4.0 · 3903 | 4.0 · 3273 | 5.0 · 2578 | 1926 left (61 % dealt, 0/40 kill it) |

Typical levels: 2 at 0:34, 3 at 0:54, 4 at 1:21, 6 at 3:37. Typical phase breaks (Overload starts): 0:54, 2:16, 3:24.
The no-wisp-talent run never takes an aspect, so every later offer is the aspects again and it ends with no talents
at all (in the game you can't skip: the tray takes card 1).

What the model counts:
- **The wisp**: its base damage and rate, the wisp talents, Sunfire's burn (at full stacks, scaled by the 70 % uptime
  like everything else), Prism's shards (all into the eye), Chain Spark's arcs, Swarm's motes, the second and third
  wisps, Glass Wisp and Stormbound (4 stacks on average). Base wisp: 7.35 dps (with base crits).
- **The Beacon Lance**: fired on cooldown from the start, with its forms, their cards and the plain upgrades (forks
  reach the eye 60 % of the time, `FORK_EYE_SHARE`; Rekindle's refund × the uptime). `balance.test.ts` checks that
  the three aspects and the three forms each kill within a few seconds of one another.
- **Overloads**: only stomps hurt the eye (×1.5); the wisp, the Lance and parries do nothing between phases.
- The ability and climbing upgrades aren't in the model.

`shared/test/tuning.test.ts` checks the attack rate (the average cast + gap per move), and
`shared/test/balance.test.ts` checks when phase 1 ends and that no phase drags.

### Talents (1 of 3 on every level-up)

**The offer** (`talentOffer` in `shared/src/spire/balance.ts`):
- **The first level-up (level 2) is the wisp's path:** the three **aspects**, Sunfire, Prism and Swarm, under the
  title "Choose your wisp". You take one, and the other two are gone for the run.
- **The second level-up (level 3) is the Lance's form:** **Stormpiercer**, **Fork Lance** and **Quickdraw**, under the
  title "Choose your Lance". You take one, and the other two are gone for the run. (This offer has no wisp card.)
- After that, a card is offered only once its **needs** are met: an aspect's or a form's **path card** needs it, an
  **evolution** needs its two talents maxed. An evolution that's ready is always **card 1** until you take it.
- Every later offer has at least one wisp card while any is open, and a wisp card goes first (the default highlight).
- Aspects, forms, path cards, evolutions and risky cards say so in a small line at the top of the card (WISP PATH,
  LANCE FORM in cyan, PATH CARD, EVOLUTION, RISKY).

**The path** (one aspect per run, and its own card):

| Talent | Needs | Max | Effect per rank |
|---|---|---|---|
| Sunfire | – | 1 | Every wisp hit on the eye adds a **burn stack** (up to 5) and keeps them all burning for 4 s. Each stack burns 9 % of a main bolt's damage per second, ticking every 0.5 s, **even when the wisp can't see the eye** |
| Kindle | Sunfire | 2 | +4 burn stacks and +25 % burn damage |
| Prism | – | 1 | Every wisp hit on the eye splits off **1 shard** for 30 % of the hit: it hits the nearest Shardling within 10 m of you, else the eye |
| Refraction | Prism | 2 | +1 shard per hit |
| Swarm | – | 1 | The wisp fires **3 motes** of 42 % (fanned ±11°, homing back in) instead of one bolt. Each rolls its own crit |
| Hive | Swarm | 2 | +1 mote per volley |

**The Lance's form** (one per run, and its own card; formulas `lance*` in `balance.ts`):

| Talent | Needs | Max | Effect per rank |
|---|---|---|---|
| Stormpiercer | – | 1 | Lance **+60 % damage**, the beam 1.5× wider (hit and glow), and Shardlings on the line take **full** damage (else 60 %) |
| Overcharge | Stormpiercer | 2 | +30 % Lance damage, and the beam **passes through cover** and the pads' slabs |
| Fork Lance | – | 1 | On release, **2 forks** leap from you, each for 50 % of the Lance: to the nearest Shardlings within 12 m (ones the beam missed first), else to the eye (a fork to the eye stops at cover) |
| Branching | Fork Lance | 2 | +1 fork, and every fork deals +15 % |
| Quickdraw | – | 1 | The Lance **charges twice as fast** and its cooldown is 45 % shorter, but it deals 20 % less |
| Rekindle | Quickdraw | 2 | A Lance that hits the eye gets 25 % of its cooldown back |

**Plain Lance upgrades** (in the pool after the form pick): **Focused Beam** (max 3, +20 % Lance damage) and **Swift
Beacon** (max 2, −15 % Lance cooldown and it charges 15 % faster).

**Evolutions** (offered as card 1 once both talents are maxed):

| Talent | Needs | Effect |
|---|---|---|
| Chain Spark | Forkspark II + Keen Light III | Every wisp crit arcs on for 50 % of its damage: to the nearest other Shardling within 8 m of the hit, else the eye |
| Constellation | Twin Wisp + Wisp Haste III | A third wisp over your head (2.4 m up), its own timer, 50 % damage |

**Ability and climbing upgrades:**

| Talent | Max | Effect |
|---|---|---|
| Slipstream | 1 | Gale Dash leaves a pale gale trail for 5 s (points sampled while the dash runs). A wisp bolt that passes within 1.8 m of it deals **double** (once; it grows) |
| Shatterstep | 1 | While the dash's i-frames run (0.45 s), every Shardling within 2 m of you shatters |
| Lightning Rod | 1 | A lightning strike (a bolt disc or a Skyfall circle) that catches you **while the ward is up** is grounded: no damage, and the next wisp bolt deals **×4** (up to 3 stored; the badge shows ROD ×n) |
| Updraft Rider | 1 | Starting to ride a live updraft in the fight fires a free fan of 6 full wisp bolts at the eye (at most every 4 s) |
| Grounded | 1 | Charged stone no longer slows you and burns for half (2.5 per tick, the fraction carried over) |

**Risky** (wisp cards with a cost):

| Talent | Max | Effect |
|---|---|---|
| Glass Wisp | 1 | +60 % wisp damage, −30 max HP |
| Stormbound | 1 | Every move you dodge: +1 stack (+6 % wisp damage, up to 10). Every hit you take: −3 stacks. The badge shows STORM n |

Over the wisp badge, a small line shows the live state: BURN n (Sunfire), ROD ×n (Lightning Rod), STORM n (Stormbound).
The debug panel's **< Give … >** grants any talent (needs and aspects ignored: it's for testing).

**Wisp talents** (every offer has at least one while any is open):

| Talent | Max | Effect per rank |
|---|---|---|
| Wisp Edge | 3 | +35 % wisp damage |
| Wisp Haste | 3 | −15 % wisp interval |
| Forkspark | 2 | The wisp fires +1 side bolt (50 % damage) |
| Keen Light | 3 | +12 % critical chance (base 5 %; every crit) |
| Piercing Light | 1 | Wisp bolts pierce Shardlings and fly on to the eye |
| Twin Wisp | 1 | A second wisp on your left shoulder, its own timer, 50 % damage |
| Soul Siphon | 2 | Every wisp hit on the eye heals 1 HP |

**Other talents:**

| Talent | Max | Effect per rank |
|---|---|---|
| Quickflash | 3 | −12 % to all cooldowns (not the wisp) |
| Stormhide | 3 | +25 max HP and a full heal |
| Perfect Ground | 2 | Ward lasts +0.15 s, parries deal +50 % |
| Prismheart | 2 | Parries deal +40 % and heal 10 HP |
| Featherlight | 1 | Jump +0.6 m higher (all jumps), glide falls 40 % slower |
| Second Wind | 1 | Once per run, a lethal hit leaves you at 1 HP (1.5 s untouchable) |
| Thunderstep | 2 | Rune stomps deal +75 % and send a ring that burns Shardlings within 6 m for 40 |

With everything maxed, a level-up gives one more (uncapped) rank of Wisp Edge. Some internal ids differ from the
names on the cards (`quickwick` is Quickflash, `tallowskin` Stormhide, `featherflame` Featherlight, `splitspark`
Forkspark).

### Potions

There's no potion inventory. **One green potion lies on each tier** (Terrace, Gallery, Ramparts, Crown), at a
random spot that's re-rolled at every fight start and Retry. Walk over it to drink it: it heals **35 % of your max
HP**. At full HP it stays where it is ("FULL HP"), so you can come back for it. Each one can be drunk once per
run. A thin green light above it marks it across the tier, and the low-HP hint points at it while the fight
tier's potion is still there.

Where it may lie (`potionSpot` / `potionKeepOut` in `shared/src/spire/rules.ts`, `shared/test/potions.test.ts`):
on the tier's pads, at least 1.5 m from an edge, and clear of the vents that board or land on that tier, the rune
spots, the entry pads, the shelters and the Terrace gate. Shardlings don't drop anything.

### Style score and rank

The end screen adds up a **style score** (`shared/src/spire/score.ts`, tested in `shared/test/score.test.ts`;
tuned on 2026-11-27 against two playtest wins):

| Row | Points |
|---|---|
| A move dodged | +150 |
| A parry | +400 |
| A weak-spot Lance (a Beacon Lance on the core while it casts, on top of its Lance hit; the wisp's core hits don't count) | +1 000 |
| A Beacon Lance that reached the boss | +500 |
| A rune stomped | +300 |
| A Shardling shattered | +100 |
| On a win: each second left on the clock | +100 |
| On a loss: each point of damage dealt | +1 |
| Each wash-back | −500 |
| Each hit taken (charged-stone ticks and wash-backs aren't hits): the last row, it takes 10 % of everything above it, compounding: 1 hit takes 10 %, 5 take 41 %, 10 take 65 %. The screen shows that real share ("5 hits = −41%") | −10 % each |

The total (never below 0) earns a rank: **D** Drizzle, **C** Cloudburst (2 500), **B** Barrage (7 000), **A**
Ascendant (11 000), **S** Stormborn (20 000), **SS** Supercell (22 000), **SSS** Sky Shatterer (24 500). For scale, the
flawless playtest win (2:07 left, 9 Lances, 22 dodges, 3 parries) is about 23 200 before weak spots: SS. With two
weak-spot Lances it is 25 200: SSS with no hits, SS with 1, S with 2 and A from 3. Without weak spots, 1 hit is S and 2
are A. A messy win (10 hits, 30 s left) keeps about 3 000 (C). The best score and the best win are kept for the
session.

## Onboarding and HUD

The HUD follows the approved mock (`docs/hud-moodboard/final.html` in the design repo, drawn at 1920 x 1080). Every
player-facing string lives in `shared/src/spire/onboarding.ts` (tested in `shared/test/onboarding.test.ts`); the HUD
is `platforms/dcl/src/ui.tsx` + `platforms/dcl/src/hud/`; the world markers are in `platforms/dcl/src/guide.ts`.
**There is no text in the world**: no signs, labels or floating numbers.

**Look.** Storm-violet slabs (#170a38) with a 3 px bright violet rim (#9378ff) and a hard 5 px near-black shadow,
leaning 14 degrees; warning yellow (#ffe14d) for you and your keys, cyan for the Titan, magenta for the attack
name, green HP. Names and numbers in Archivo Black Italic, the lobby title, level-up heading and tape in Anton (both
SIL OFL, `assets/fonts/`). React-ECS can't skew or clip, so every slanted shape is a flat PNG drawn by
`tools/make-hud.mjs` (`npm run hud`) from the numbers in `platforms/dcl/src/hud/shapes.ts`, cut with a horizontal
nine-slice; text sits upright on top. Glyphs are one-colour white silhouettes in one atlas, tinted in the client.

**Lobby.** On the left: a small yellow caption, THE STORM SPIRE in tall Anton, and the yellow tape "Walk through the
gate · 5:00 on the clock". It shows for 6 s and goes early once you walk 2.5 m up the trail, and again on Restart.

**The walk in.** The camp path is a small forest path with a gentle S-bend (`layout.ts CAMP_ROUTE`, about 43 m), long
enough to read the **kit card** on the right of the screen (`hud/kitcard.tsx`, text in `onboarding.ts KIT_CARD`), which
shows the whole lobby: your wisp ("shoots for you, all on its own. You dodge"), F Grounding Ward, 1 Gale Dash,
2 Beacon Lance, jumping the rings and riding the updrafts. Just before the steps stand three **practice crystals**
(`layout.ts PRACTICE_CRYSTALS`, `practice.ts`): your wisp shoots any within 11 m of you, one spark breaks one, and
each gives 10 XP ("Crystal shattered: +10 XP"), which carries into the fight (30 in all, under the 60 of level 2, so
no level-up before the gate). They come back when the run resets to the lobby.

**World cues (image markers, no text):**
- Lobby: a soft gold beam over the gate with the gold gate marker bobbing inside it.
- Below the fight tier: an updraft marker over every live updraft out of your tier (the vent's own wind tunnel shows where it is).
- Overload: a stomp marker over each active rune until your first stomp of the run.
- Skyfall: the red circles themselves (no shelter markers: shelters don't help against it).

**Fight HUD** (fixed 1920 x 1080 virtual canvas):
- **Top centre, the boss block**: the name, the phase chip (yellow; it becomes the Overload countdown during an
  Overload; cyan WEAK SPOT / STAGGERED chips join it), and the HP bar: one inked bar with a lightning bolt at each
  phase threshold (90 / 64 / 34 %). A passed phase greys its bolt; a hit leaves a white chip.
- **Top right**: the clock in a violet slab (yellow and pulsing in the last 30 s).
- **The cast slot** under the boss: a magenta slab with the attack name and a violet slab with what to do (the key,
  if any, in yellow), sliding in from both sides, with a drain line under them. When nothing is casting it carries a
  warning (gust, Overload, tier charging: the first one of each kind per run with its FIRST TIME line), a status
  line (`say()`: talents taken, potions, "still cooling down") or the urgent objective (charged stone,
  climb to the fight tier, stomp the runes). It moves up while the level-up cards are open.
- **Bottom left**: the yellow level block, the big HP number "81 / 112", the slanted HP bar (magenta and pulsing
  under 30 %) and the yellow XP line.
- **Bottom right, the kit**: the wisp's round gold badge (a ring pulses out with each shot) with its real damage
  rate under it ("WISP 4.4/S"), then one upright violet square per ability (Grounding Ward, Gale Dash and
  Beacon Lance, all from the start). While the Lance charges, an inked lance in the middle of the screen fills with light. A stripe on the bottom edge gives the state: yellow ready, cyan filling while cooling, grey otherwise.
  The key or the cooldown seconds (cyan) sits under the slot, never on the icon.
- **Phase change**: a lightning bolt draws across the screen left to right, one soft white flash, then the phase
  name pops in (thick outline, hard shadow, violet glow) over a yellow subtitle; it holds about 1.5 s. Overload and
  the win use the same treatment without the flash.
- **Level-up**: centred "Level 4!", three violet cut-corner cards rising in (yellow name, white description, rank
  pips), the selected one yellow with near-black text and lifted. Tap E moves it, hold E takes it; the fight is
  paused until you choose (no timeout). Cards are clickable.
- **Centre**: the skill pop over the avatar (DODGED, JUMPED, PARRY, STOMP, SHELTERED for a sweep hidden from).
- **Edges**: a vignette, red on a hit, green on a heal, gold on a level-up, white ramping up during a Skyfall cast,
  faint magenta held under 30 % HP.
- **Top left (dev only)**: the **Debug** button at left 360, only when `world.json` `debug.hud` is true.

**Screen sizes and phones.** The HUD's virtual canvas takes the screen's shape (`shared/src/spire/screenfit.ts`,
`platforms/dcl/src/hud/view.ts`): 1920 x 1080 on a 16:9 desktop, wider on an ultrawide and taller on a 16:10 screen,
so the pieces on an edge sit on that edge. On a phone the canvas is 900 tall (the HUD 1.2x bigger), inside the
device's safe area, and the layout changes for touch:

- The ability squares are the buttons: a column on the right, under the clock and above the client's own buttons.
  Tap the Ward and the Dash, hold the Lance. They have no key tabs.
- The blade and the wisp badge sit at the bottom centre, between the client's stick and its buttons.
- Text names no keys (`TOUCH` in onboarding.ts): the kit card says TAP / HOLD, the cast slot WARD, the level-up
  "tap a card, tap it again to take it", the end screen's buttons are tapped, and a tap anywhere skips a cinematic.
- The level-up and the end screen tighten up to fit the shorter canvas; the boss's cast and the cast slot wait while
  the cards are open.

`world.json` `debug.mobile: true` forces the phone layout on a desktop (resize the window to 20:9 to see a phone's
shape); it must be false when deploying.

A missing image draws a plain colour instead and a missing font falls back to the built-in sans:
`tools/sync-dcl.mjs` lists the files that exist in `platforms/dcl/src/hud/art.generated.json`.

### Colours

Every gameplay thing in the world has its own hue, so one look tells you what it is (`platforms/dcl/src/palette.ts`, which every
module and the cast bar use):

| Colour | Means |
|---|---|
| red | **Lightning**: the strike discs and the aim beam (a Shardling's fuse too) |
| orange | **Prism Sweep** (it flashes white before it reverses) |
| gold | **You**: the wisp, its sparks, the Ward, a parried orb, the gate and its marker; also the **runes** to stomp |
| green | heal: the potions on the tiers (and their light), heal numbers |
| mint | **updrafts**: live vents, their air columns and the guide pillars |
| cyan | **Thunderclap** ring and pillar (jump) |
| violet | **tall Thunderclap** ring and pillar (double jump) |
| magenta | **Storm Orb** and the ring under you |
| blue | **Shardlings** |
| white | **Skyfall**'s cast bar (its strikes are red circles, like lightning) and the 0:00 finale's white sky |
| orange → red floor | a tier **charging**, then **charged** |
| dim steel | decoration only (shelter trim, the storm glass on the rims) |
| night stone | all the models around the arena (only the base-camp fire and the gate torches are lit) |

The Titan keeps its per-phase colours (cyan, blue, violet, red) on its plate seams (white on a hit, dim in the Overload);
while it casts, its core and eyes glow the attack's colour, and in phase 4 they burn white-hot.

## Debug panel (starts hidden: the **Debug** button top left opens it, **Hide** closes it)

| Button | Does |
|---|---|
| God | hits still flash and knock you back, but cost no HP |
| Start / Restart / To 0:30 / Die | start the fight (teleports you inside if needed), full reset, jump the timer, test the death screen |
| P1–P4 | skip to that phase: sets the Titan's HP to the phase start, charges the lower tiers, switches the vents on, moves the eye and **teleports you to that phase's tier** (forward only) |
| Overload | trigger the next phase break now |
| Bolts / Orb / Clap / Tall clap / Sweep / Shardlings / Gust / Skyfall | cast that attack now, in any phase, through the cast bar (ignored while another cast runs; Gust isn't cast, it starts now; Shardlings use phase 2's numbers in phase 1; Clap is a single ring) |
| Runes / Stomp | show 3 runes / stomp one without jumping |
| Boss −10% | 500 damage (10 % of its HP; it also works during an Overload) |
| Intro / Outro | play that cinematic on its own (the game carries on underneath) |
| +50 XP / Level up | grant XP / exactly enough for the next level (opens the talent tray) |
| No CD | every ability is always ready |
| Wisp on/off | **Wisp: off** stops the wisps firing (they still follow you): a run with no Sunspark damage at all |
| Sound | mute or unmute every effect and the music |
| Music | mute or unmute just the music |
| AI on/off | **AI: off** stops the eye starting attacks, so you can practise one attack at a time with the buttons above |
| Calm | **Calm: ON** is the effects preview: no attacks, no gusts, no damage (charged stone too) and the clock stands still. Turning it on clears the attack, Shardlings and gust in progress. The attack buttons still fire anything |
| Wind | **Wind: sleeve / sleeve+strokes / strokes** cycles the updraft presets (debris always shows); **Sleeve: pbr / cutout / unlit** redraws the sleeve with the next material (unlit draws it solid in the client) |
| Vents | **Vents: on** turns every updraft on at once, in the lobby too, to look at the vent model and its wind tunnel. Restart turns them off |
| From: camera / avatar | aim the Dash from the camera's ray, or from the avatar's facing (fallback if the camera Transform is wrong) |
| Push −/+ | scales **every** impulse (dash, knockbacks, vents, gusts), because their real units are only known in the client |
| Feet offset −/+ | the chest → feet offset for every height check. It's measured in play (stand still on a floor for 0.5 s, twice in a row: `(measured)`); pressing −/+ switches to `(manual)` and stops the measuring |

The readout shows feet y, the surface under you, GROUND/AIR and the jump peak (the stomp check),
chest y, radius and angle from the centre, the aim vector, the **tier under you and the fight tier**,
each tier's charge state, **`eye sees you: yes/no`**, **`wisp: eye/shard/none/-/off`** (what it last
shot at; `none` = nothing in range and in the clear), the Titan's HP, the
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
| `InputModifier` | movement locked while the talent tray pauses the fight, on death and during a cinematic |
| `TriggerArea` | the Terrace gate and the vent columns |
| `ParticleSystem` | the boss-fight effects (`vfx.ts`): strike impacts, the core charge, the storm aura, orb trails, parry pops, Overload and the death |
| `Tween` | the small primitive bursts, the rune circles' spin and the boss shrinking away after its death clip |
| `Animator` | the boss's 25 clips (crossfaded by stepping state weights in `adapter.ts`) |
| `GltfNodeModifiers` | the boss's glow: core, eyes and plate seams recoloured per cast, phase, hit and Overload |
| `SkyboxTime` / `EnvironmentFog` | the night sky and storm fog |
| `AudioSource` | every sound effect (global, round-robin voices), and the fight music (global, `loop`, faded by volume) |
| `movePlayerTo` | restart, retry and wash-back teleports |
| `VideoPlayer` / `VirtualCamera` / `MainCamera` | the intro and outro cinematics: a camera cut to a screen playing the video (`cinema.ts`) |
| React-ECS UI | the HUD, banners, overlays, debug panel and end screens |

## Files

- `shared/src/spire/tuning.ts`: **every number**, including the `STORM_PHASES` table and the talents.
- `shared/src/spire/layout.ts`: the level data (pads, shelters, vents, rune spots, entry pads).
- `shared/src/spire/rules.ts`: pure rules (surface height, line of sight through blockers, tier charging, the wisp's anchor, target choice and line of fire).
- `shared/src/spire/stormrules.ts`: pure helpers for the attacks (bolt aim, rings, sweep, gusts).
- `shared/src/spire/arena.ts`: the pads and shelters cut into boxes (both builds use it).
- `shared/src/spire/decor.ts`: where every decoration model goes (pure data from `layout.ts`); `tools/make-models.mjs` builds the models.
- `shared/src/spire/shardlook.ts`, `shared/src/spire/wisplook.ts`: the Shardling model's data (clips, glow nodes, budget) and the wisp's look per path and power tier.
- `shared/src/spire/look.ts`: the boss model's data: scale, clips, glow nodes and colour plan, its measured silhouette (both builds and the tools use it). `shared/src/spire/titanglb.ts` is generated: what the shipped GLB holds.
- `shared/src/level.ts`: the arena through Platform (the web build; the start of the three.js port).
- `platforms/dcl/src/level.ts`: builds the pads, shelters, vents, runes, the gate, sky, fog and lightning, and places the decoration.
- `platforms/dcl/src/fight.ts`: flow, phases, the Overload, the attack scheduler, damage to the Titan, the pause while the talent tray is open, stats and style score, restart, debug hooks.
- `platforms/dcl/src/cinema.ts`: the intro and outro videos (a camera cut to a screen; skipped on a client that can't play them).
- `shared/src/spire/score.ts`: the end screen's style score and ranks.
- `platforms/dcl/src/climb.ts`: tier charging, the storm chasing you up, charged-stone damage and slow, wash-back.
- `platforms/dcl/src/sentinel.ts`: the boss (hovers over the centre, rises and sinks, turns to face you, the clip state machine, the glow, the hit test).
- `platforms/dcl/src/storm.ts`: facade over the attacks and the cast (`beginCast`: the bar, then each attack fires as it fills); `platforms/dcl/src/stormkit.ts` holds what they share, including the cast state the HUD draws.
- `platforms/dcl/src/bolts.ts`, `platforms/dcl/src/orb.ts`, `platforms/dcl/src/rings.ts`, `platforms/dcl/src/beams.ts` (the Prism Sweep and the 0:00 finale), `platforms/dcl/src/skyfall.ts`, `platforms/dcl/src/gusts.ts`: one attack each.
- `platforms/dcl/src/adds.ts`: Shardlings.
- `platforms/dcl/src/potions.ts`: the potions (one per tier, drunk by walking over them).
- `platforms/dcl/src/player.ts`: input, aim (Lance and Dash), the three abilities (Ward, Dash, Lance and its forms), the Sunspark projectiles the wisps fire (`fireSunspark`), damage taken, the rune stomp.
- `platforms/dcl/src/companion.ts`: the wisps (follow, bob, auto-fire on their own fight-time timers through `fireSunspark`, Twin Wisp).
- `shared/src/spire/balance.ts`: pure balance model: the wisp formulas (used by the game), the talent offer, the fight simulation for `shared/test/balance.test.ts`.
- `platforms/dcl/src/progression.ts`: XP, levels, talents (the offer always has a wisp talent) and every derived stat, including the wisp's.
- `platforms/dcl/src/vfx.ts`: the boss-fight particle effects (native `ParticleSystem`, Kenney CC0 textures), built from the recipes in `shared/src/spire/fx.ts` by `platforms/dcl/src/particles.ts`. `tools/make-fx.mjs` builds the textures; `platforms/dcl-fxlab` shows every effect in both texture sets (research: `docs/research/boss-vfx.md`). `platforms/dcl/src/glow.ts`: the glow planes for the shaped visuals (bolts, beams, rings, orb, sky; textures `boltline` and `beam`), and `vfx.ts` also runs the gust streaks and the Prism Sweep's sparks.
- `platforms/dcl/src/fx.ts`: the small pooled primitive bursts (the player's sparks, glass, motes). `platforms/dcl/src/sfx.ts`: sound playback; `platforms/dcl/src/music.ts`: the fight music (`tools/make-audio.mjs` builds every clip from `tools/audio.recipes.mjs`).
- `platforms/dcl/src/palette.ts`: the colour language (every gameplay colour, and the cast bar's colour per attack).
- `platforms/dcl/src/state.ts`: shared run state. `platforms/dcl/src/lib.ts`: helpers (`place()`, `model()`, `tuning.push`).
- `platforms/dcl/src/ui.tsx`: HUD root. `platforms/dcl/src/hud/`: `shapes.ts` (every shape's numbers, shared with `tools/make-hud.mjs`), `theme.ts` (palette, easing), `parts.tsx` (text with hard shadow, slabs, fills, boxes, glyphs, key caps), `art.ts` (which art and fonts exist), `boss.tsx` (boss block, clock, cast slot), `player.tsx` (player block, kit), `levelup.tsx` (cards), `banner.tsx` (phase change, pops, vignette), `screens.tsx` (lobby, end screen), `debug.tsx`. The glyph atlas map is `shared/src/spire/uiatlas.ts`.
- `shared/src/spire/onboarding.ts`: every onboarding string, plus the pure rules (`objective`, first-time lines, `castLine`).
- `platforms/dcl/src/guide.ts`: world guidance (gate beam and marker, updraft markers, stomp markers) and the live objective state.
- `shared/test/`: `node --test` suites for layout (including the gate beam), rules, storm rules (including the opening bag), balance, onboarding, the art placement (`decor.test.ts`) and the boss's size and hit volume (`look.test.ts`).

## What to check in the client

**The Bowl and the growing Titan (new, unplayed):**

- **Phase 1 room**: the Terrace is now the smallest tier (about 690 m² around the 6 m pit). Is there room to dodge bolts, the orb and the first claps?
- **The Titan's size per tier** (1.2 / 1.9 / 3.0 / 3.6): does it read as growing, and does it fill each ring well? Does the glide to the new size during the rise look right?
- **Long throws on the outer tiers**: the eye is 40–50 m away from the Crown. The Storm Orb flies 11 m/s and homes at 12°/s, so it now takes about 4 s to reach you there (about 2.5 s on today's Terrace). Is it still a dodge or a parry, or does it need a faster flight out there?
- **The Prism Sweep on the Crown**: at 105°/s the beam's tip moves about 75 m/s at r 41. Can you still read it and jump it?
- **The walk in**: the path from the camp runs under the Crown and a Ramparts platform. Is the gate easy to find, and does the walk feel like entering the Bowl?
- **The cliff behind the Crown**: the crags there stop below its underside, so the flat 50 m wall shows above them. Does it look right?


- **The Beacon Lance** (back on key 2, not seen in the client yet): hold 2 and the inked lance in the middle of the
  screen fills with light, an orange glow grows in front of you, release fires a beam ribbon that fades in 0.3 s. Does
  the beam read against the sky and the eye, and does key 2 (`IA_ACTION_4`) reach the scene in the client? Opening the
  talent tray mid-charge drops the charge with no cooldown spent.
- **The Lance forms** (new 2026-11-26, not seen in the client yet): the level-3 tray ("Choose your Lance", cyan LANCE
  FORM chips) and the new row of icons. Stormpiercer's wider beam, Fork Lance's thinner forks leaping to Shardlings or
  the eye (do they read as forks, not stray beams?), Quickdraw's fast charge on the meter, Rekindle's shorter
  cooldown after an eye hit, Overcharge firing through a shelter.
- **The returning Thunderclap** (new 2026-11-26): every ring rests a moment at its widest and comes back to its
  pillar's spot. Is the way back readable (a second JUMPED!), and does a cascade's crossing rings feel fair?
- **The walk-up and the rim** (not seen in the client yet): you spawn in the new base-camp row (z -16..0) and walk a
  columned path to the trail. Does the cliff rim hide the client's grass and trees from the camp and from the top tiers,
  and do the invisible edge walls stop you leaving? Climbing or gliding onto any Terrace pad (not only through the
  gate) should start the fight (and the intro, the first time).
- **The cinematics** (not seen in the client yet; `platforms/dcl/src/cinema.ts`): step through the gate for the intro,
  beat the Titan for the outro (or use **Intro** / **Outro** in the debug panel). Does the video fill the screen the
  right way up and not mirrored (if not: the plane's UVs in `cinema.ts`), does it start within a second, is its sound
  there, does **E** skip it, and does the cut back land on your own camera with movement unlocked?
  **Not on this Linux machine:** the Explorer's video player only decodes in D3D11 hardware, which Proton doesn't
  provide (`[UUAV] … no D3D11 hardware decoder; hardware decoding is mandatory`), so every video errors and the game
  skips the cinematic. Check them on a Windows or Mac client.
  **The intro is the Titan's entrance:** until it has played, the lobby has no Titan (and no aura). On a client that
  can't play the video (it reports an error as soon as the player is created) it shows from the start; every fight
  shows it. Check on Windows/Mac that the arena is empty over the pit on arrival and the Titan is there after the cut.
- **The base-camp trail** (the updraft vent there is gone): can you hop up the four 0.8 m steps to the Terrace with a
  walking jump as well as a running one, and does nothing launch you any more?
- **The wisp's new look** (not seen in the client yet): the path-change swell and colour at level 2 (use **Give**
  on Sunfire, Prism, Swarm in a running fight), Prism's drift (smooth enough at 24 steps per 6 s?), Swarm's buzzing
  motes, the orbiting sparks and rings (Give Wisp Edge a few times, then Chain Spark), and the three projectiles:
  are the fireball and its tail big enough at 20 m, does the crystal spin read, do the motes wobble visibly? Do they
  ever look like an enemy attack? Watch the frame rate with Swarm + 3 wisps (each bolt is now up to 4 entities).
- **The new talents** (none played yet; use the debug **< Give … >** button): the "Choose your wisp" offer at level 2
  and the small tag line on the cards (does it fit, is it readable on the yellow selected card?). Sunfire's BURN
  count and ember puffs on the eye; Prism's shards to nearby Shardlings; Swarm's motes (do 5 motes + 2 forks from 3
  wisps run out of the 40-bolt pool?); Chain Spark's arcs; the third wisp over your head (does it block the camera?);
  the Slipstream trail spheres and the bigger boosted bolts; Shatterstep through a Shardling pack; Lightning Rod
  (ward right as a disc strikes: GROUNDED!, ROD x1, a big bolt); Updraft Rider's fan as you step into a vent;
  Grounded on charged stone; Glass Wisp's lower max HP; Stormbound's STORM count and the "drained" line. Does the
  line over the wisp badge sit clear of the HP bar?
- **The glow planes** (new, `glow.ts`; not seen in the client yet): do the lightning bolts, the red aim beam, the
  Prism Sweep and the Thunderclap rings show at all (a plane seen from its back may be invisible: they're turned so
  +Z points away from the camera, like the decals), and do they read as well as the old boxes? Is the sweep easy to
  judge for a jump, and is each clap ring's height clear (cyan vs violet)? Do the joints of a bolt meet? Is the 90 m
  white sky at 0:00 visible, and do the gust streaks (particles pushed along the wind) show the direction?
- **The particle effects** (new, `vfx.ts`; the FX lab looked right, the fight hasn't been played with them): lightning impacts (bolts, Skyfall, the finale), the spinning rune circles on every strike disc (do they end exactly when the strike lands?), the core charge pulling motes into the chest in the cast's colour then flashing, the storm aura up the Titan's funnel (blue, then the phase colour, white in phase 4), Thunderclap sparks, the orb's magenta trail (gold once parried), the Overload burst and the death (crackle, a swelling white core, then the blast as the model shrinks). Watch the frame rate during Skyfall (16 strikes) and the explorer's particle counter (`n / 1000`). Do they still read with bloom off (the Low preset)?
- **The Tempest Titan** (new): does it read from every tier, and is the core easy to see and aim at? Do the
  `GltfNodeModifiers` recolours apply at all (the log says `GLTF Node path '…' not found` if a path is wrong), and
  do the cast colours, phase seams, hit flash, Overload dim and white-hot phase 4 glow at night? Do the clips play
  and crossfade without pops (wind-up → charge → fire → idle, hit, Overload, death)? What does a one-shot clip do when
  it ends (hold its last frame or snap to the bind pose)? Is the 140°/s turn right? Does the frame rate hold?
- **The art**: are the Shardlings (blue → white → red) still
  easy to spot against the stone? Do the glTF colours and glow match the preview (emissive strength differs between
  renderers)? Do the gate torches face out from the arch, and are the statues facing the eye (the glTF handedness
  flip can mirror them)? Is the frame rate fine with about 250 models?

- **The feet height is now measured**: stand still on the base camp ground for a second and the scene logs
  `[storm-spire] feet offset measured: …`. The debug panel's Feet line says `(measured)`. Then check the two bugs it
  should fix: a Thunderclap ring hurts you when you don't jump it (and says JUMPED! when you do), and standing on
  charged stone burns 5 HP every 0.5 s and slows you.
- **The cast bar** (now in the boss panel, under the HP bar): readable at a glance mid-fight? Is a 2.3 s Lightning
  cast with a 1.8 s disc fair, now that it's the most common move? Does the pace (casts plus gaps of 1.0 / 0.9 /
  0.8 / 0.7 s) feel right? Do the "DODGED +8 XP" pops feel rewarding or noisy?
- **The pacing** (see Balance): does phase 1 feel exciting, and is it over in about a minute? Is the
  faster attack rate still readable, or does the cast bar flicker from one move to the next? Do you take too much
  damage now that moves come about twice as often as before the pacing passes (watch HP and potions in phases 3 and 4)?
- **The new colours**: can you tell the magenta orb, mint updrafts, gold runes, blue Shardlings, orange sweep and
  cyan / violet rings apart at a glance? Does the core and eye glow read as "it's casting this"?

Most of this hasn't been run in a client yet. Run it with the Explorer MCP or `npm run dcl` (see above).

- **Onboarding, first 10 seconds**: spawn fresh. Do you get the goal, "your wisp shoots", the cast bar and the climb from the title card? Do you see the gold gate beam with its marker, and is the world free of text?
- **Glyphs**: `*`, `<>` and `^` are ASCII placeholders. Try ✦ ◆ ▲ ↑ in `GLYPH` (`shared/src/spire/onboarding.ts`) and keep them if the font renders them. The em dash (—) and middle dot (·) are already used across the HUD; confirm they render.
- **The cast slot when idle**: does the urgent line (charged stone, climb, stomp the runes) show at the right time, and do status lines read well in the violet slab?
- **World markers**: the "UPDRAFT ^ Tier" labels over the vents (are they visible from across the tier?), and "STOMP" over the runes.
- **HUD at 1280×720**: does anything overflow? Check the longest cast (TALL THUNDERCLAP), the FIRST TIME warning lines in the cast slot, the kit, and the debug panel.

- **Ring heights** against a single and a double jump: the cyan ring (0.8 m) and the violet tall ring (1.7 m).
- **Updraft strength for the 14 m lifts** (the Push knob): tiers are 12 m apart, and `VENT_IMPULSE` / `VENT_FORCE` (18 / 45) are a first guess. Do the vents carry you all the way up in a few seconds without launching you far past the tier?
- **Dropping 12 m** to a lower tier (a missed jump, a gust): does it read as a fall rather than a teleport, and is the way back up obvious?
- **Aiming at the eye from a lower tier**: in the Bowl the lower tiers are further in, so you look up and in at it (from the Ramparts to the Crown fight it hovers about 28 m above you, 30 m in). Do the camera and aim assist reach it?
- **Does the open centre read well?** With no column, is the shaft of sky readable as "the eye's space", is the eye easy to keep in view while climbing, and do players try to jump into the hole?
- **How sheltering feels** with the eye always at the centre: do the arch and slab lean-tos read as "duck in here" (open side outward, back wall towards the eye)? Is the back wall in the way when you climb or dodge a ring on the Terrace and Gallery? Are the parapets and stub walls (now wider, and the stubs taller) easy to get behind in time?
- **Fall wash-back**: the fade, the 15 HP, landing on an entry pad of the fight tier.
- **Restart mid-climb**: start the fight, let a tier reach CHARGING or charged, stand on charged stone (slowed), then press Restart and the end-screen Retry, also inside a vent column and during a gust. No tier should keep flickering, no updraft or gust should push you, you should not be slowed, the screen should fade in from black, and the timer tick should restart.
- **The talent tray**: press Level up mid-fight. The fight pauses (clock, Titan, adds, wisp, cooldowns), your avatar can't move and the models hold still. Tap E moves the highlight, holding E 0.4 s takes it (a gold bar fills), and with the mouse freed a click highlights a card and a second click takes it. There is no timeout.
- On a win or death with Shardlings alive, they vanish (none frozen behind the end screen). The 0:00 finale's thunder plays, the vent whoosh plays when the tiers rise, plus the clap ring sound.
- **Vents in the Bowl** stand on a tier's outer edge and you step outward 1.5–2 m onto the next tier at the top: does the lift carry you high enough to step across, and is it obvious which way to step?
- **Gallery → Ramparts vents** are at r 20.75, so you need about a 1.25 m step inward to land on the platforms (outer faces at r ≈ 18).
- **The 3 s wash-back grace** against the real teleport delay: can a second wash-back slip in, or is 3 s too long?
- **The wisp's feel and position**: is 0.9 m right, 1.5 m up, 0.3 m behind a good spot for the third-person camera (visible, not in the way of the crosshair)? Does the follow (`COMPANION_FOLLOW` 6) trail nicely or lag when you run, and does it swing too much when the avatar turns? Is the bob (0.12 m) noticeable?
- **Wisp-first damage**: does the fight feel active enough without shooting, with dodging, parries, stomps and the dash as your inputs? Is the level-1 wisp (7 dmg/s) readable as "weak but growing", and does a good run feel like it snowballs from about 3:00? The balance model says a typical run kills at about 4:18 and a run with no wisp talents can't. Check that against a real run's end screen (time, Wisp hits, level).
- **Shardlings**: 12 / 15 / 16 HP and the wisp only shoots ones within 10 m of you. Do they get to you too often in phases 3 and 4 at low level?
- **Twin Wisp**: does a second, smaller wisp on the left shoulder read well and stay out of the camera's way?
- **The wisp and cover**: it floats 0.9 m to your right, so it can peek past a wall you're hiding behind and keep shooting, or be blocked while you aren't.
- **Weak-spot readability**: core crits only count while the eye casts or charges an attack, or is overloaded. Can you tell when the core is live (it glows the attack's colour while casting; in the Overload the seams and eyes go dim but the core keeps glowing)?
- **The sound mix** (2026-11-25): the synth effects now play at 0.3× (`SUBTLE` in `sfx.ts`) with a soft high cut,
  under *Final Stand* at 0.3. Are the effects still readable as telegraphs, or too quiet now (start with the bolt
  `charge` and the clap `hiss` wind-ups)? Does `music/boss.ogg` load and loop without a gap?
- **The taller debug panel** on your screen size.
- **Player height**: the chest-to-feet offset starts at a 0.88 m guess and is measured in play (see the first item). The Feet offset buttons switch to manual if the measurement is ever wrong.
