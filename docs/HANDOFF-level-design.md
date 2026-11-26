# Handoff: Storm Spire level-design review (2026-11-25)

Status: **review done, nothing implemented yet.** The user has not yet chosen which fixes to build.
Jam deadline: 2026-11-30 23:59 UTC (Decentraland World `rgl3.dcl.eth`).

## Where things stand

- `main` is at `cbfab6d` (merge of PR #13, cinematics and cliff rim). PR #12 (sound) is also merged.
- The DCL preview server was left running on port 8000 (`npm run dcl -- --no-client --port 8000`), and the client
  was launched with `npm run dcl:proton` (Explorer MCP on :8123). The user is playtesting.
- The pull was blocked by two untracked local videos in `assets/videos/` (`TempestTitan_intro.mp4`, `TempestTitan_outro.mp4`).
  They differed from the versions merged in PR #13, so they were moved, not deleted, to
  `/tmp/claude-1000/-mnt-files-Projects-dcl-threejs-game/486dec4a-db0f-40b5-91bf-df5cb1680d0c/scratchpad/videos-backup/`.
  That folder can be cleared on reboot; ask the user whether to keep them.
- The level-design review was a read-only code review by a Claude Fable 5.2 agent (medium effort). Nobody played the game
  for it, so anything about feel is inferred. Line numbers were correct on `cbfab6d`.

## Verdict

- There is no soft-lock: every fall leads to a vent or a wash-back, and the vents stay on.
- The pacing is sound: the fight opens on a teach beat, rises in a sawtooth, and each phase ends with an Overload rest,
  including the last one before the climax.
- The weak spots are phase 2's teaching load, the first climb, and a safe spot on the trail.

## Findings

### 1. The trail steps are a safe spot (verified)

- The approach steps are tier −1, which is never charged (`shared/src/spire/rules.ts:132`).
- The steps at y 1.6, 2.4 and 3.2 are above `WASH_Y` = 1 (`shared/src/spire/tuning.ts:278`, `platforms/dcl/src/climb.ts:146`).
- Claps only hit the fight tier (`platforms/dcl/src/rings.ts:197`), sweeps only within 0.3 m of it
  (`platforms/dcl/src/beams.ts:208-209`), and Shardlings can't leave their tier (`platforms/dcl/src/adds.ts:204-211`).
- The wisp still has line of fire from those steps in phases 1 and 2.
- So a player on the steps faces only bolts, orbs and gusts for 36 % of the boss's HP.

### 2. The Terrace's vents miss its south-east half (verified)

- The Terrace vents sit at 45°, 135° and 230° (`shared/src/spire/layout.ts:151`).
- That leaves 175° without a vent, including the gate (270°) and the nearest shelter (300°).
- The worst point is 44 m from a vent, and the west arc (157°–203°) has none.
- A fall to the ground costs 15 HP plus a teleport, while charged stone costs 10 HP/s, so jumping off beats walking.

### 3. Teaching gaps

- **Vents:** first ridden during Climb 1, under the 8 s burn timer.
- **Sweep and shelter:** the sweep first appears in phase 2, possibly as its first move, so the three Terrace arches are never used.
- **Phase 2 load:** it introduces sweep, Shardlings, gusts, forks, two orbs and double claps in a shuffled bag.
  Only phase 1 has scripted opening moves (`shared/src/spire/tuning.ts:91`, `platforms/dcl/src/fight.ts:229`).
- **Core loop:** "your wisp attacks, you dodge" is never stated (`shared/src/spire/onboarding.ts:16-20`).
- **Gale Dash (1):** never mentioned anywhere.
- **Gust tip:** it says "move inward", but inward is a drop on the Gallery and the Crown
  (`platforms/dcl/src/gusts.ts:57-58`, `shared/src/spire/onboarding.ts:54`).
- **Runes:** they spawn at random free spots (`platforms/dcl/src/level.ts:263`), often 11–53 m away or on another
  Ramparts platform, and live only 7 s.
- **Double jump:** not taught before the phase 3 tall clap (1.7 m; a single jump of 1.8 m barely clears it).

### 4. Smaller issues

- **Shardlings on the Ramparts:** they spawn anywhere on the tier (`platforms/dcl/src/adds.ts:142`), get stranded on
  other platforms, and fill the 8-slot pool.
- **Rune spots inside a vent column:** the Ramparts rune spots at 90° and 270°, and the 90° entry pad, sit inside the
  Crown vents' 1.5 m columns. Standing there when Overload 3 ends launches you.
- **No collider under the Terrace:** the rock there is decoration (`shared/src/spire/decor.ts:74-79`), so new players
  can walk under the arena into the centre pit. It's a dead end, not a lock.
- **Ward key:** F does nothing in the lobby (`platforms/dcl/src/fight.ts:474`).
- **Stale doc:** `docs/GAME.md:549-550` and `:735` describe a 20 s talent timeout, but the code pauses the fight
  (`platforms/dcl/src/fight.ts:383-419`).

## Proposed changes (ranked by impact per effort)

| # | Change | Where | Effort |
|---|---|---|---|
| 1 | Also wash the player back when `pad?.tier === -1` during the fight. Keep `WASH_Y`. | `platforms/dcl/src/climb.ts:146` | S |
| 2 | Add a Terrace vent at 315°: `vent(0, 1, 17 * S + VENT_R + 0.75, 315)`. Optionally add one at 165° and raise `UPDRAFT_POOL` to 5. | `shared/src/spire/layout.ts:151`, `platforms/dcl/src/guide.ts:23` | S |
| 3 | Turn on the next tier's vents for the last 3 s of an Overload, and let the guide pillars show them then (allow `v.to <= climb.fightTier + 1` while `run.overload > 0`). | `platforms/dcl/src/fight.ts:460-463`, `platforms/dcl/src/guide.ts:104-105` | S–M |
| 4 | Make `OPENING_MOVES` per phase: phase 2 `[['sweep'], ['shards']]`, phase 3 `[['skyfall'], ['clap']]`. Delay a phase's first gust by a full period instead of half. | `shared/src/spire/tuning.ts:91`, `platforms/dcl/src/fight.ts:229`, `platforms/dcl/src/gusts.ts:71` | S |
| 5 | In `spawnRunes`, sort free spots by distance to the player instead of shuffling. | `platforms/dcl/src/level.ts:263` | S |
| 6 | Rewrite three text lines: kicker "YOUR WISP ATTACKS. YOU DODGE."; `phaseSub[0]` "F WARDS · 1 DASHES · READ THE CAST"; gust tip "stay mid-walkway". | `shared/src/spire/onboarding.ts`, `platforms/dcl/src/gusts.ts:57-58` | S |
| 7 | Re-roll Shardling spawn points more than ~14 m from the player, keeping the 4 m minimum. | `platforms/dcl/src/adds.ts:141-144` | S |
| 8 | Put a pair of the existing lit `torch` models beside each vent base, outside the `v.r + 1.2` keep-out, and brighten `ventOff`. | `shared/src/spire/decor.ts`, `platforms/dcl/src/level.ts:37` | S–M |
| 9 | Add hidden collider boxes under the Terrace's outer rim, y 0–3, leaving the trail open. | `platforms/dcl/src/level.ts` | S–M |

Changes 1–7 are each a few lines; together they're about an hour of work. Changes 2 and 8 alter layout or decor data, so
run `npm test` after them, because the layout and decor tests cover placement. Then ask the user to playtest with
"dcl test".

## Playtest questions for the user

1. **Camp to gate:** did you know where to go in the first five seconds, and that you don't attack? Did you try to walk under the Terrace?
2. **Terrace:** did you reach a rune before it faded? When the floor crackled, how long did it take to find a vent?
3. **Gallery:** on the first Prism Sweep, did you jump it, hide, or get hit without knowing why? Did a gust push you off an edge?
4. **Ramparts:** did Shardlings ever reach you? Did the gaps feel like part of the fight or like a trap?
5. **Crown:** with the Titan about 45° overhead, could you see the red discs and the boss in the same view?

## Constraints to keep

- Prefer changes to layout, spawns, timings and text over new art.
- Use CC0 art only (Quaternius, Kenney, poly.pizza) or art already in the repo. Never use Iragon assets or the old Harbinger boss.
- Keep the sound subtle: no ambience, quiet SFX, music only during the fight.
- Proton can't play DCL video; the cinematics use a camera cut.
