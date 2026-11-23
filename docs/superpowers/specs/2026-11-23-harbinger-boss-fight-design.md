# Harbinger Boss Fight — Design

Date: 2026-11-23
Status: approved 2026-11-23 (team asked to proceed to the task breakdown)

## Intent

A Decentraland game-jam entry: a **5-minute boss fight** against the
**Harbinger**, a huge sword-wielding demon from the team's Iragon (Unreal)
project. It ships twice from one codebase (see `AGENTS.md`):

- a **Decentraland World** (SDK7), the jam entry;
- a **three.js web build** hosted on the team's own site.

The team wants the fight to feel like a real action-game boss: readable,
telegraphed attacks, and a player who fights back with a sword and shield,
blocks, dodges and manages stamina. They want to use their own and other
external assets rather than Decentraland's built-in ones.

## Goals

1. A complete, winnable solo fight: intro → combat → victory or defeat → retry.
2. Every boss attack is **telegraphed** (wind-up animation + ground marker)
   so damage always feels earned.
3. The player fights as **their own Decentraland avatar** with an attached
   sword and shield, using **attack, block and dodge**, all gated by **stamina**.
4. A hard **5:00 clock**: if the boss isn't dead when it hits zero, it
   enrages and wipes the player.
5. Identical rules on both builds (shared code), within Decentraland's
   scene limits.

## Non-goals

- Multiplayer. Each player fights their **own local instance**. No
  `syncEntity`, no authoritative server.
- Leaderboards, persistence, progression, loot, multiple bosses.
- Mobile/touch controls.
- Decentraland Creator Hub placement (everything is placed in shared code).

## Anti-goals (would make it a failure even if it "works")

- Damage the player couldn't see coming (untelegraphed or off-marker hits).
- Hits that feel random because the hit check and what the player sees
  disagree (e.g. dodge i-frames not matching the roll).
- Game logic forked between platforms.
- Blowing Decentraland's scene limits so the World fails to load or deploy.

## Decisions made with the team

| Topic | Decision |
|---|---|
| Deployment | Decentraland **World** (needs a NAME/ENS on the deploying wallet) |
| Arena | **3×3 parcels = 48×48 m** |
| Boss | The **Harbinger** (`BP_DemonBoss`, mesh `SK_Harbinger_DemonMonster_UE4_Skeleton`) from Iragon |
| First mechanics | Telegraphed **slam** and **swing** attacks; build up from there |
| Player | Decentraland's built-in movement; **sword + shield, attack, block, dodge, stamina bar** |
| Player animation approach | **Approach A** (below): the real avatar with attached gear and scene emotes |
| Animations | Free clips usable on both platforms (CC0, Mixamo, or the team's own Iragon work). Unreal Marketplace packs in Iragon are **not** used |
| Retargeting | The **team retargets in Blender** to the Decentraland avatar rig; tracked as its own tasks (T0.6, T2.6) |
| Tracking | `docs/TASKS.md` holds the task breakdown and done/not-done status |
| Players | **Solo** instance per player |
| Time | **5-minute clock**: boss not dead at 0:00 → enrage → player wiped |
| Death | **Player death ends the game** (results screen, retry restarts the whole fight) |
| Assets | External/own assets preferred; the team supplies or downloads them on request |
| Movement parity | It's fine that Decentraland and web movement differ |

## Approaches considered (player character)

- **A. Real avatar + attachments + scene emotes — CHOSEN.** `AvatarAttach`
  puts sword/shield on the avatar's hands; attacks/block/dodge play as scene
  emotes (`triggerSceneEmote`, upper-body mask for block); dodge moves the
  player with `movePlayerTo({duration})`; knockback with
  `applyKnockbackToPlayer`; `InputModifier` briefly locks movement during
  committed actions. Keeps the player's identity and wearables. Cost: Iragon
  clips (UE4 mannequin skeleton) must be retargeted to the Decentraland avatar
  rig; emote start latency/blending is client-controlled, so feel is the risk.
- **B. Hide avatar, puppet a custom knight.** `AvatarModifierArea` hides
  avatars; our own knight model follows the player and plays Iragon clips
  directly. Full animation control, no retarget, identical on web. Rejected:
  players lose their own avatar, foot-sliding against DCL movement speed.
- **(Multiplayer raid)** was considered and dropped in favour of solo: it
  needs the `auth-server` SDK tag (not 7.33.0), a headless server and much
  more testing.

## Constraints

- **Decentraland limits for 9 parcels:** ~90k triangles, ~1,800 entities,
  materials ≈ log2(10)×20 ≈ 66, textures ≈ 33, height ≈ 66 m. The boss mesh
  alone is ~20.4k tris, 63 joints, 5 materials. Verify the exact formulas
  against current docs when budgeting.
- **Decentraland input:** pointer (left click), E (`IA_PRIMARY`),
  F (`IA_SECONDARY`), 1–4 (`IA_ACTION_3..6`). Right mouse, Shift (run),
  Space (jump) and WASD belong to the client.
- **Animations in Decentraland** must live inside the same `.glb` as the
  skinned mesh (`Animator` plays clips by name).
- **Scene emotes** are separate `.glb` files whose names end in
  `_emote.glb`, rigged to the Decentraland avatar skeleton.
- **Textures:** PNG/JPG, power-of-two, ≤1024 px (the enemy library holds
  `.webp`; the export cache holds PNG sources).
- **Shared code rules** from `AGENTS.md`: no engine/DOM/Node imports, no
  `setTimeout`; every engine feature goes through `Platform`, implemented in
  both adapters.
- **Licensing (rule in `AGENTS.md` → Licences):** only free assets that are
  allowed in both a Decentraland scene and a public web game. The team's
  own Harbinger work is fine once confirmed (T1.1). Marketplace packs in
  Iragon (Frank Slash Pack, MCO mocap) are out, so player clips come from
  CC0/Mixamo (T0.3), and any boss clips from those packs are replaced.
  Every shipped asset is credited in `assets/CREDITS.md`.

## Source assets (outside the repo)

| What | Where |
|---|---|
| Boss mesh (glTF) | `/mnt/files/Projects/Iragon-enemy-library/characters/Game/Characters/DemonMonster/Meshes/` |
| Boss sword | `Iragon-enemy-library/meshes/Game/.../SM_DemonSword.gltf` |
| Boss unit file / profile | `Iragon-enemy-library/characters/enemies/BP_DemonBoss.json`, `profiles/BP_DemonBoss.json` (sword socket `DemonBossSocket`, original melee dmg 25, capsule r 0.56 m × h 2.3 m before scaling) |
| Boss clips | `Iragon-enemy-library/anims/Game/Characters/DemonMonster/Animations/`: `Boss_Idle`, `Boss_Walk_F_RM`, `Boss_Run_F_RM`, `Boss_BattleEntrance_RM`, `Monster_Taunt_02`, `Boss_Attack_SwingAndSlam_RM`, `Anim_Harbinger_AirHammerSlam`, `Boss_Attack_Uppercut_RM`, `Boss_Attack_ChargedComboAttack_RM`, `Boss_Attack_Running_WithAOEBlow_RM`, `Boss_Attack_Running_Simple_RM`, `Anim_Harbinger_DashFull`, `Anim_Harbniger_SpearThrow`, `Monster_Attack_05` (hit/death clips per the profile's resolved roles) |
| Boss textures (PNG) | `/mnt/files/Projects/Iragon-export-cache/textures/Game/Characters/DemonMonster/` |
| Boss SFX | `Iragon-export-cache/audio/Master_Bank/Harbinger*.ogg` (slam, swing, voice, step, enrage, charge, spear, shockwave) |
| Fight music (7 stems) | `Iragon-export-cache/audio/Music_Bank/HarbingerFight{Drums,Bass,Orchestra,Synths,Gtrs,Vocals,MusicFX}.ogg` |
| Player clips | **Not from Iragon** (those are Marketplace packs). Chosen in T0.3 from free sources (Quaternius UAL, Mixamo) for the roles: attack ×3, block loop, dodge, hit, knockback, death |
| Shields | `Iragon-export-cache/meshes/Game/Characters/Soldier/Meshes/Shield/SM_Shield`, `.../Skeleton_Weapons/.../WEAPONS_W_shield_01_mesh` |

Paths outside the repo go in `.env.local` (like the Proton launcher), not
hard-coded.

## The design

### Fight flow

1. **Lobby.** Player spawns at the arena's south edge. A clickable start
   object ("Challenge the Harbinger") begins the fight. While idle, the
   Harbinger stands dormant in the centre.
2. **Intro (~6 s).** `Boss_BattleEntrance_RM` + taunt + enrage roar; music
   starts; HUD appears; clock starts at 5:00 after the intro ends.
3. **Combat.** Boss AI loop (below). Phases escalate by boss HP.
4. **End.**
   - Boss HP 0 → death animation → **Victory** screen (clear time).
   - Player HP 0 → death emote, input locked → **Defeat** screen.
   - Clock 0:00 → boss enrage animation → unblockable, undodgeable
     arena-wide slam → player dies → **Defeat ("Out of time")**.
   - Results show time, boss HP remaining, and a **Retry** button that resets
     everything (boss, player HP/stamina, clock, music) and replays the intro.

### Boss

- **State machine** in shared code: `dormant → intro → choose → windup →
  active → recover → choose … → dead | enraged`. Movement between attacks:
  turn toward the player, walk/run to the attack's preferred range.
- **Root motion:** clips are played in place (root translation stripped by
  the asset pipeline); the boss's position is moved by code along the
  clip's travel so hitboxes and transform agree on both platforms.
- **Telegraphs:** each attack has a wind-up (animation + ground marker that
  fills over the wind-up time) then an **impact frame**. At the impact frame
  the shared code tests the player's feet position against the attack shape.
  Shapes: **circle**, **cone/arc** (origin + facing + angle + radius),
  **line/rectangle**, **ring** (inner/outer radius, for shockwaves).
- **Markers** are flat emissive planes/decals spawned and scaled by shared
  code (no particles needed, works in Decentraland).
- **First attack set (milestone 2):**
  - **Swing** — frontal arc ~120°, radius ~8 m, wind-up ~0.9 s. Blockable.
  - **Slam** — circle ~5 m radius centred ahead of the boss (or on the
    player's position at wind-up start), wind-up ~1.2 s. Not blockable
    (dodge or leave the marker).
- **Later attacks (phases, milestone 3)**, mapped to existing clips:
  swing-and-slam combo, air hammer slam (leap to player, circle + shockwave
  ring), uppercut, charged combo, running AOE blow, dash (line), spear throw
  (line projectile), enrage taunt.
- **Phases (proposal):** P1 100–70 % HP: swing + slam. P2 70–35 %: adds
  combos and air hammer slam, shorter recoveries. P3 <35 %: adds dash, spear
  throw, running AOE, faster wind-ups. Each phase transition plays the
  taunt/enrage and adds music stems.
- **Scale:** the Harbinger is scaled up to read as "large" (target ~5–6 m
  tall; tune by feel). Hurtbox is a vertical capsule around the body.

### Player

- **Stats (starting values, tune in play):** HP 100, stamina 100, stamina
  regen 25/s after 0.8 s of not spending.
- **Attack — left click.** Light attack, chains up to 3 hits (Combo01_1–3)
  if clicked within a window. Cost 15 stamina each. Hits if the boss hurtbox
  is within ~3.5 m of the player and within ±60° of the player's facing at
  the attack's hit frame. Damage per hit tuned so a clean fight takes ~3–4
  minutes.
- **Block — hold E.** Upper-body block emote (walking allowed, slower).
  Blocks blockable attacks hitting from the front (±75°): damage reduced
  ~80 %, costs stamina proportional to the hit. Stamina at 0 while blocking →
  **guard break** (short stagger, no block).
- **Dodge — F.** Roll ~4 m in the current movement direction (backwards if
  standing still) over ~0.4 s, via `movePlayerTo({duration})` on
  Decentraland and the controller on web. **I-frames** ~0.3 s. Cost 25
  stamina. Not possible at 0 stamina.
- **Getting hit:** damage, hit emote, knockback away from the impact
  (`applyKnockbackToPlayer`), brief input lock on heavy hits.
- **Gear:** sword on right hand, shield on left, via `AvatarAttach`
  (Decentraland) and bone attachment (web), visible only during the fight
  (or always in the arena — builder's call).
- **Other players in the same World** would be visible swinging at nothing;
  hide other avatars inside the arena during your fight with
  `AvatarModifierArea` (`excludeIds` = yourself).

### HUD (both builds, visually close)

- Boss name + large HP bar (top centre), phase pips.
- Clock `5:00` counting down (top), turns red under 0:30.
- Player HP and stamina bars (bottom left).
- Centre banners: "THE HARBINGER", "PHASE 2", "VICTORY", "DEFEATED", "OUT OF TIME".
- Results panel with **Retry** (clickable on both builds).
- `HudModel` grows from text lines to structured data (bars, timer, banner,
  results), each UI renders it.

### Audio

- SFX per attack (wind-up voice/charge, swing, impact), footsteps, player
  hit/block/whoosh (sources TBD; team supplies).
- Music: the 7 stems start in sync; phases fade stems in (e.g. P1 drums +
  bass + synths, P2 + orchestra + guitars, P3 + vocals + FX). If stem sync
  drifts in Decentraland, fall back to one full mix per phase.

### Arena

- 48×48 m floor covering all 9 parcels, a readable ring or bounding walls so
  the player can't leave mid-fight (in Decentraland the scene edge would
  otherwise let them walk out), lighting/sky matching a dark demon theme.
  Art sources from Iragon or CC0 packs; the team supplies on request.

### Platform additions (each implemented in both adapters, documented in `AGENTS.md`)

| Capability | Decentraland | Web |
|---|---|---|
| Play/stop a model's animation clip (loop, speed, crossfade) | `Animator` | `AnimationMixer` |
| One-shot sounds and looping/stem music with volume | `AudioSource` | Web Audio / three `Audio` |
| Input: action down/up for pointer, E, F | `inputSystem` | keyboard + mouse mapping |
| Player rotation/facing | `PlayerEntity` transform rotation | controller yaw |
| Play a player emote (with upper-body mask) | `triggerSceneEmote` | stand-in avatar plays the same clip |
| Attach a model to a player hand | `AvatarAttach` | parent to hand bone |
| Move the player over a duration (dodge) | `movePlayerTo({duration})` | controller |
| Knockback/impulse | `physics.applyKnockbackToPlayer` | controller velocity |
| Lock/unlock player movement | `InputModifier` | controller flag |
| Hide other avatars in an area | `AvatarModifierArea` | no-op |

### Asset pipeline

- A build tool in `tools/` (using `@gltf-transform`, already a dependency)
  that reads the Iragon sources and writes into `assets/`:
  - `assets/models/harbinger.glb`: boss mesh + sword on its socket bone +
    the boss clips cleared in T1.1 merged, root translation stripped, textures converted to
    PNG ≤1024 px, morph targets stripped.
  - `assets/models/player-sword.glb`, `player-shield.glb`.
  - `assets/emotes/*_emote.glb`: the free player clips **retargeted by the
    team in Blender** to the Decentraland avatar rig (T0.6 for the spike
    clip, T2.6 for the full set).
  - `assets/audio/...`: chosen SFX and the 7 stems.
- Registered in `shared/src/assets.ts` as usual.
- **Web stand-in avatar** needs a humanoid model on the **Decentraland avatar
  rig** so it can play the same emote clips; the team supplies or approves one.

### World settings

- `shared/world.json`: parcels `0,0`…`2,2`, base `0,0`, spawn at the south
  edge facing the centre, plus the World name; `tools/sync-dcl.mjs` writes
  `worldConfiguration` into `scene.json`.
- Turn `debug.orientationMarkers` off once the coordinate checks pass.

## Milestones

Tracked task by task in [`docs/TASKS.md`](../../TASKS.md); summary:

0. **Spike (throwaway):** one free slash clip retargeted to a Decentraland
   `_emote.glb`, a sword attached to the avatar's right hand, triggered by
   left click in the Decentraland preview. Also run the pending orientation
   checks in `coords.ts`. Decide whether approach A feels good enough.
   **Fallback:** if emotes feel late or loose, keep A but drive hit timing
   from input, not the emote, so the emotes are cosmetic.
1. **Pipeline + arena + boss on stage:** 3×3 World, arena, Harbinger GLB with
   clips playing on both builds, new `Platform` methods for animation/audio/input.
2. **Core loop:** swing + slam with telegraphs, player HP/stamina/attack/
   block/dodge, HUD, 5:00 clock + enrage wipe, victory/defeat/retry.
3. **Phases:** more attacks from the clip list, phase transitions, music stems.
4. **Polish:** intro, SFX, markers/VFX, balancing to ~5 minutes, licence
   check done, deploy to the World (only with the team's go-ahead).

## Left to the builder

- Exact numbers (damage, timings, radii, speeds, boss scale): start from the
  values above and tune by playing.
- Code structure inside `shared/src/mechanics/` (state machines, hit-shape
  maths), and whether to add a unit-test runner for the pure mechanics.
- Marker visuals, HUD styling (keep both builds close), arena layout details.
- Whether gear is visible only in-fight or always in the arena.
- How root-motion travel is extracted (sampled from the clip at build time
  vs. hand-tuned per attack).
