# Harbinger Boss Fight — Task Breakdown

The single place that tracks what's done and what isn't. Design:
[`docs/superpowers/specs/2026-11-23-harbinger-boss-fight-design.md`](superpowers/specs/2026-11-23-harbinger-boss-fight-design.md).

**Jam deadline:** 2026-12-01 · **Minimum shippable cut:** milestones 0–2
plus the ship tasks in milestone 4 (`T4.6`–`T4.9`). Milestone 3 and the rest
of 4 are stretch.

**Target schedule** (deploys are done by Nov 30 so Dec 1 is a buffer day):

| Dates | Milestone | Critical path |
|---|---|---|
| Nov 23–24 | M0 Foundations and spike | T0.3 → T0.6 (first Blender retarget) → T0.8 go/no-go by **end of Nov 24** |
| Nov 24–26 | M1 Pipeline, arena, boss on stage | T1.1 boss asset clearance by **Nov 25** |
| Nov 26–29 | M2 Core loop | T2.6 full Blender retarget set by **Nov 27** |
| Nov 29–30 | M4 ship tasks (T4.3, T4.6–T4.8), plus M3 only if M2 is done | Web deploy and World deploy on **Nov 30** |
| Dec 1 | T4.9 jam submission, buffer | |

## How to use this file

- `- [ ]` not started · `- [~]` in progress (add who: `[~] @name`) · `- [x]` done and verified.
- Tick a task only when its **Done when** is true on **both** builds
  (unless the task is single-platform).
- **Owner:** `team` = a person (Blender, Decentraland client checks, asset
  picks, approvals); `agent` = coding work an AI agent can do in the repo.
- **Needs:** task IDs that must be done first.
- Before a milestone starts, its detailed step-by-step plan goes in
  `docs/superpowers/plans/` and is linked next to the milestone heading.
- Add new tasks at the end of the right milestone with the next free ID.
  Never reuse an ID.

---

## Milestone 0 — Foundations and spike

Goal: settle the risky part, the player's animations on Decentraland's avatar, before building on it.
Plan: _not written yet_ (T0.1 is covered by the M2 plan)

- [~] @agent **T0.1 World setup: 3×3 parcels and World config** — owner: agent
  `world.json` → parcels `0,0`…`2,2`, spawn at the south edge facing the
  centre, World name; `tools/sync-dcl.mjs` writes `worldConfiguration` into
  `scene.json`; floor covers 48×48 m.
  _Done when:_ both builds show a 48×48 m floor and the web player is clamped to it; `npm run build` passes.
  _Status:_ parcels, spawn (24,0,4) → centre, floor tiles and `worldConfiguration` done; `npm run build` passes. The World name is a **placeholder** (`harbinger-placeholder.dcl.eth` in `world.json`), so the team sets the real NAME before T4.8. Still needs the floor checked in both previews.
- [ ] **T0.2 Orientation checks** — owner: team + agent · needs: T0.1
  Run the `coords.ts` checks from `AGENTS.md` side by side; fix only the constants in `coords.ts` if a check fails.
  _Done when:_ red cube east, blue cube north, marker nose and green slab match on both builds.
- [x] **T0.3 Choose the player animation source** — owner: team (agent researches) · needs: —
  Free clips usable in Decentraland **and** on the web (see Licences in `AGENTS.md`).
  Roles: attack ×3 (combo), block loop (upper body), dodge/roll, hit, heavy hit/knockback, death, victory (optional).
  Candidates: Quaternius Universal Animation Library (CC0), Mixamo.
  _Done when:_ a source is picked for every role and recorded in `assets/CREDITS.md`.
  _Status (2026-11-23):_ Quaternius UAL 1 + 2, Standard (free) tier, CC0. Attack 1–3 = UAL2 `Sword_Regular_A/B/C`, block = UAL2 `Sword_Block` (guard pose held), dodge = UAL1 `Roll`, hit = UAL1 `Hit_Chest`, knockback = UAL2 `Hit_Knockback` + `LayToIdle`, death = UAL1 `Death01`. Victory skipped (optional). Packs are in `/mnt/files/Projects/free-anim-sources/quaternius/` (`QUATERNIUS_UAL_DIR`).
- [x] **T0.4 Get the Decentraland avatar rig** — owner: team
  The official avatar armature/reference file for scene emotes, plus the emote export rules (naming `*_emote.glb`, frame rate, length limits).
  _Done when:_ the rig file is in a known place and the export rules are noted in this task.
  _Status (2026-11-23):_ `/mnt/files/Projects/free-anim-sources/decentraland/`: `Avatar_File.blend` (rig + base bodies) and the official sample `Flag_Emote.glb`, both from [decentraland/docs](https://github.com/decentraland/docs/tree/main/creator/images/emotes). Rules ([creating emotes](https://docs.decentraland.org/creator/wearables-and-emotes/emotes/creating-emotes.md), [scene emotes](https://docs.decentraland.org/creator/scenes-sdk7/interactivity/avatars/avatar-animations.md)): file name ends `_emote.glb`; 30 fps (the .blend ships at 24, change it); ≤ 10 s / 300 frames; ≤ 3 MB; one clip per file; avatar moves ≤ 1 m sideways/forward, ≤ 4 m up; key the first and last frames; armature `Armature` with `Avatar_*` bones (prop: `Armature_Prop`, clips `Name_Avatar`/`Name_Prop`). `triggerSceneEmote({ src, loop })`, optional `mask: AvatarMask.AM_UPPER_BODY`; full-body emotes stop when the player moves. Optional Blender add-on: "Decentraland Tools" (validates emotes).
- [ ] **T0.5 Player sword and shield models** — owner: team (supplies) + agent (optimises)
  Free/own models → `assets/models/player-sword.glb`, `player-shield.glb`, with low triangle counts and the grip at the origin.
  _Done when:_ both GLBs are in `assets/`, registered in `shared/src/assets.ts`, and credited.
- [~] **T0.6 Retarget ONE attack clip to the Decentraland rig** — owner: agent (built) + team (client check) · needs: T0.3, T0.4
  → `assets/emotes/attack1_emote.glb`.
  _Done when:_ the emote plays correctly on an avatar in the Decentraland preview.
  _Status (2026-11-23):_ built without Blender by `npm run assets:emotes` (`tools/build-emotes.mjs` + `tools/lib/retarget.mjs`): UAL is retargeted onto the official rig copied from `Flag_Emote.glb`. Checked by rendering it on the `Avatar_File.blend` body in three.js; passes the glTF validator. **Left:** play it in the Decentraland preview.
- [ ] **T0.7 Spike (throwaway): attached sword plus emote on click** — owner: agent · needs: T0.1, T0.5, T0.6
  Decentraland only: sword on the right hand via `AvatarAttach`, left click triggers the emote. Lives on a spike branch and isn't merged.
  _Done when:_ it runs in the Decentraland preview.
- [ ] **T0.8 Go/no-go on approach A** — owner: team · needs: T0.7
  Play the spike in the real Decentraland client. **Fallback if emotes feel late or loose:** keep approach A, but hit timing runs off the input rather than the emote, and emotes become cosmetic.
  _Done when:_ the decision is written here.

## Milestone 1 — Pipeline, arena, boss on stage

Plan: _not written yet_

- [x] **T1.1 Confirm the boss assets are cleared** — owner: team
  Confirm the team owns the Harbinger mesh, textures, sword, SFX and music stems. Several boss clips may come from Marketplace packs (e.g. hit/death from the Frank RPG and MCO mocap packs). List which boss clips are usable and which need free replacements.
  _Done when:_ every boss asset to be shipped is marked "own" or "replace" here.
  _Status (2026-11-23, confirmed by the team):_ **own:** Harbinger mesh + textures, `SM_DemonSword`, SFX, music stems, and the clips `Boss_Idle`, `Boss_Walk_F_RM`, `Boss_Run_F_RM`, `Boss_BattleEntrance_RM`, `Monster_Taunt_02`, `Boss_Attack_SwingAndSlam_RM`, `Anim_Harbinger_AirHammerSlam`, `Boss_Attack_Uppercut_RM`, `Boss_Attack_ChargedComboAttack_RM`, `Boss_Attack_Running_WithAOEBlow_RM`, `Boss_Attack_Running_Simple_RM`, `Anim_Harbinger_DashFull`, `Anim_Harbniger_SpearThrow`, `Monster_Attack_05`. **replace** (Marketplace): hit `Frank_RPG_Warrior_Hit_Knockback`, death `MOB1_Stand_Relaxed_Death_B`, block/step/hit `Frank_RPG_*`, `Frank_RPG_Katana_*`, `SK_Mannequin_Mage_Attack04_R` → replaced by CC0 UAL `Hit_Chest`, `Hit_Head`, `Hit_Knockback`, `LayToIdle`, `Death01` retargeted onto the boss.
- [ ] **T1.2 Test runner for shared mechanics** — owner: agent
  Add Vitest at the root, with tests under `shared/test/` and type-checked without DOM/Node in the shared code; `npm test` runs it, and CI runs it too.
  _Done when:_ a sample test passes locally and in CI.
- [~] **T1.3 Boss asset build tool** — owner: agent · needs: T1.1
  `tools/build-harbinger.mjs` (gltf-transform): mesh, sword on `DemonBossSocket`, and the cleared clips merged into `assets/models/harbinger.glb`; root translation stripped; morph targets stripped; textures PNG ≤1024 px. Source paths come from `.env.local`. Writes a short report (triangles, materials, textures, clip names and durations, root-motion travel per clip).
  _Done when:_ the GLB loads in both builds and the report is generated.
  _Status (2026-11-23):_ `npm run assets:harbinger` → `assets/models/harbinger.glb` (4.5 MB, 22.4k tris, 6 materials, 10 textures at 1024 px, 19 clips), `shared/src/generated/harbinger.ts`, `docs/assets/harbinger-report.md`. Meshopt/quantization decoded (Decentraland can't rely on them); opaque textures are JPEG, alpha ones PNG. Faces +Z. 0 glTF validator issues. Loads and animates in the web build. **Left:** check it in the Decentraland preview.
- [~] **T1.4 Platform: animation** — owner: agent
  Play or stop a model clip with loop, speed and crossfade (Decentraland `Animator`, web `AnimationMixer`); document it in the `AGENTS.md` Platform table.
  _Done when:_ a test model plays and switches clips on both builds.
  _Status (2026-11-23):_ `playAnimation` / `stopAnimation` in both adapters, documented in `AGENTS.md`. Test: `world.json → debug.clipViewer` spawns the boss; clicking it plays the next clip. Verified on web (Idle → Walk → Run → BattleEntrance). **Left:** the same check in the Decentraland preview (that the empty `Animator` stops auto-play, crossfade weights, restart).
- [ ] **T1.5 Platform: audio** — owner: agent
  One-shot sounds (optionally positional) and looping tracks with volume control (enough to fade music stems); Decentraland `AudioSource`, web Web Audio.
  _Done when:_ a sound and a looping track play and fade on both builds.
- [~] @agent **T1.6 Platform: input and facing** — owner: agent
  Action down/up for pointer, E (`IA_PRIMARY`) and F (`IA_SECONDARY`); player facing (yaw). The web build maps left click, E and F.
  _Done when:_ the HUD shows the pressed action and the player's yaw on both builds.
  _Status:_ `actionDown`/`actionPressed`/`getPlayerYaw` on both adapters; the HUD debug panel shows the held buttons and the facing. Still needs a check in the Decentraland preview (global `IA_POINTER` presses).
- [ ] **T1.7 Arena** — owner: team (art direction and assets) + agent (build)
  48×48 m arena: a bounding ring or walls the player can't leave, a dark demon-themed sky and lighting, and props within budget.
  _Done when:_ both builds look close, and the player can't leave the arena.
- [~] @agent **T1.8 Boss on stage** — owner: agent · needs: T1.3, T1.4
  Spawn the Harbinger in the centre, scaled to ~5–6 m, playing its idle loop. A debug key cycles through every clip.
  _Done when:_ every clip plays correctly on both builds, facing the right way.
  _Status:_ the fight now uses `harbinger.glb` (`boss-view.ts`), scaled to 6 m, with an invisible cylinder collider. Clips: `BattleEntrance` intro (walks in 12 m, sped up to 6.3 s), `Idle`/`Walk` (walk speed taken from the clip), `SwingAndSlam` (swing, cut after the sweep), `Attack05` (slam), `AirHammerSlam` (enrage wipe), `Hit` flinch, `Death`, `Taunt` after a player loss. Impact frames were traced from the GLB (see `plans/2026-11-23-boss-and-emotes-integration.md`). Still to do: check it in the Decentraland preview (facing, scale, clip blending). The clip viewer is behind `debug.clipViewer`.
- [ ] **T1.9 Scene budget check** — owner: agent
  Count triangles, entities, materials and textures against the 9-parcel Decentraland limits; the check runs in `npm run build`.
  _Done when:_ the build prints the budget and fails if it's exceeded.

## Milestone 2 — Core loop (minimum fight)

Plan: [`plans/2026-11-23-m2-core-loop-placeholder.md`](superpowers/plans/2026-11-23-m2-core-loop-placeholder.md) (the rules on a stand-in boss; the T2.4/T2.6 work gets its own plan)

- [~] @agent **T2.1 Hit shapes** — owner: agent · needs: T1.2
  `shared/src/mechanics/shapes.ts`: circle, cone/arc, rectangle/line and ring tests against a point; unit-tested.
  _Status:_ `shared/src/mechanics/shapes.ts` done and checked with a throwaway headless sim; unit tests wait for T1.2.
- [~] @agent **T2.2 Fight flow and clock** — owner: agent · needs: T1.2
  States lobby → intro → combat → victory / defeat / timeout, a 5:00 clock that starts after the intro, and a retry that resets everything; unit-tested.
  _Status:_ `shared/src/mechanics/fight.ts` done (adds an `enrage` phase between combat and timeout); sim-checked; unit tests wait for T1.2.
- [~] @agent **T2.3 Player combat stats** — owner: agent · needs: T1.2
  HP 100, stamina 100, regen 25/s after 0.8 s; costs: attack 15, dodge 25; block ±75° cuts damage by ~80 % and drains stamina; guard break at 0 stamina; dodge i-frames ~0.3 s; unit-tested.
  _Status:_ `shared/src/mechanics/player-combat.ts` done; all numbers in `tuning.ts`; sim-checked; unit tests wait for T1.2.
- [~] @agent **T2.4 Platform: player actions** — owner: agent · needs: T0.8
  Play an emote (with an upper-body mask), attach a model to a hand, move the player over a duration, knockback, lock/unlock movement, hide other avatars in an area (no-op on web).
  _Done when:_ each one works in the Decentraland preview and has a web equivalent.
  _Status:_ `movePlayerTo`, `pushPlayer`, `setMovementLocked` and `playPlayerEmote`/`stopPlayerEmote` (upper-body mask) are done; emotes are a no-op on web until T2.5. Still to do: emotes, hand attachments and hiding other avatars (after T0.8). Check in the client that `movePlayerTo` with a duration and `InputModifier` behave, and tune `IMPULSE_PER_MPS` in `platforms/dcl/src/adapter.ts`.
- [ ] **T2.5 Web stand-in avatar** — owner: team (supplies the model) + agent
  A humanoid on the Decentraland avatar rig replaces the capsule in `player.ts`, plays the same emote clips and holds the sword and shield on its hand bones.
  _Done when:_ the web avatar plays every player emote with the gear in its hands.
- [~] **T2.6 Retarget the full player set** — owner: agent (built) + team (client check) · needs: T0.8
  Attack 1–3, block loop (upper body), dodge (forward/back/left/right or one roll), hit, heavy hit/knockback, death → `assets/emotes/*_emote.glb`.
  _Done when:_ every clip plays in the Decentraland preview and on the web stand-in.
  _Status (2026-11-23):_ built ahead of T0.8 because it's the same tool: `assets/emotes/` `attack1-3`, `block` (loop), `dodge`, `hit`, `knockdown`, `death`, `dead` (loop), table in `shared/src/generated/emotes.ts` (attacks/dodge are in place; `travel` says how far to move the player). All render correctly on the Decentraland base body. **Left:** Decentraland preview and the web stand-in (T2.5).
- [~] @agent **T2.7 Player actions wired** — owner: agent · needs: T1.6, T2.3, T2.4, T2.6
  Left click: 3-hit combo. Hold E: block. F: dodge in the movement direction (backwards when standing still).
  _Status:_ rules wired with input-timed hits (the T0.8 fallback): click combo, hold E block, F dodge (a 4 m roll the way you move, or backwards when standing still; it stops short of the boss), with movement locked while rolling, staggered or dead. Still to do: emotes (T2.6).
  _Status:_ emotes wired through `player-view.ts`: attack1–3 and block (upper body), dodge, hit, knockdown (heavy hits; you're immune while down), death → dead. Combo, dodge and knockdown timings match the emotes. Decentraland only until T2.5.
- [~] @agent **T2.8 Telegraph markers** — owner: agent · needs: T2.1
  Flat emissive ground markers for each shape that fill up over the wind-up and then flash on impact.
  _Status:_ `telegraph.ts` plus generated marker GLBs (`assets/models/telegraph/`: disc and 120° arc, each with base/fill/flash looks), pooled. Rect and ring markers come with M3. Still needs a check that the arc points the right way on both builds (same yaw-fix question as T0.2).
- [~] @agent **T2.9 Boss AI: swing and slam** — owner: agent · needs: T1.8, T2.1, T2.8
  State machine (choose → windup → active → recover); turns toward the player and walks into range. Swing: a 120° arc, ~8 m, 0.9 s wind-up, blockable. Slam: a ~5 m circle, 1.2 s wind-up, unblockable.
  _Status:_ swing and slam now play the real clips. Hit shapes are sized to the sword's measured reach: swing 120° × 5.5 m, slam a 3.5 m circle 3.4 m in front of the boss (no longer on the player's position).
- [~] @agent **T2.10 Damage both ways** — owner: agent · needs: T2.7, T2.9
  Boss impact frames apply damage and knockback to the player (respecting block and i-frames); player hits on the boss hurtbox (≤3.5 m, ±60°) reduce boss HP.
  _Status:_ boss impacts → player (block, i-frames, guard break, heavy-hit stagger); player hits → boss hurtbox (3.5 m, ±60°) with a spark; knockback away from the blow (stronger on heavy hits, weaker when blocked). Feel still to be tuned in play.
- [~] @agent **T2.11 HUD v2** — owner: agent · needs: T2.2
  A structured `HudModel`: boss name and HP bar, a clock (red under 0:30), player HP and stamina, banners, and a results panel with Retry. Both UIs show it and look close.
  _Status:_ structured `HudModel` with boss bar, clock, player bars, status, banner and results + Retry, rendered **plainly** on both builds. The final UI is designed separately.
- [~] @agent **T2.12 Start trigger, intro and enrage wipe** — owner: agent · needs: T2.2, T2.9
  A clickable start object, the intro (battle entrance + taunt), and at 0:00 the enrage → an unblockable arena-wide slam → defeat ("Out of time").
  _Status:_ the intro is the real `BattleEntrance`; the enrage wipe is `AirHammerSlam` slowed to a 2.3 s wind-up. Still to do: the taunt.
- [ ] **T2.13 Playtest the minimum fight** — owner: team · needs: T2.1–T2.12
  A full run on both builds: win, die and time out each happen correctly, and retry works.

## Milestone 3 — Phases and more attacks (stretch)

Plan: _not written yet_

- [ ] **T3.1 Phase system** — owner: agent — phases at 100–70 %, 70–35 % and <35 % boss HP; each transition plays a taunt and shows a banner.
- [ ] **T3.2 Swing-and-slam combo** — owner: agent
- [ ] **T3.3 Air hammer slam plus shockwave ring** — owner: agent
- [ ] **T3.4 Uppercut** — owner: agent
- [ ] **T3.5 Charged combo** — owner: agent
- [ ] **T3.6 Running attack with area blow** — owner: agent
- [ ] **T3.7 Dash (line)** — owner: agent
- [ ] **T3.8 Spear throw (line projectile)** — owner: agent
- [ ] **T3.9 Music stems per phase** — owner: agent · needs: T1.5, T3.1 — stems fade in by phase; fall back to one full mix per phase if they drift out of sync in Decentraland.

## Milestone 4 — Polish and ship

Plan: _not written yet_

- [ ] **T4.1 SFX pass** — owner: team (sources) + agent — boss wind-ups, impacts and steps; player swing, hit, block and dodge sounds.
- [ ] **T4.2 VFX pass** — owner: agent — impact flashes and dust from primitives and models (Decentraland has no particle system).
- [ ] **T4.3 Balance to about 5 minutes** — owner: team + agent — a clean fight should take ~3–4 minutes; the clock adds the pressure.
- [ ] **T4.4 Hide other avatars during the fight** — owner: agent · needs: T2.4
- [ ] **T4.5 Performance pass** — owner: agent — Decentraland limits are met with headroom; the web build holds 60 fps on a mid-range laptop.
- [ ] **T4.6 Licence audit** — owner: team — every shipped asset is in `assets/CREDITS.md` with its source and licence; no Marketplace-only content ships.
- [ ] **T4.7 Web deploy** — owner: team + agent — build `platforms/web/dist` and host it on the team's site.
- [ ] **T4.8 Decentraland World deploy** — owner: team — **only with the team's explicit go-ahead**; needs a wallet holding the World's NAME or ENS.
- [ ] **T4.9 Jam submission** — owner: team — check the jam rules, thumbnail and description.
