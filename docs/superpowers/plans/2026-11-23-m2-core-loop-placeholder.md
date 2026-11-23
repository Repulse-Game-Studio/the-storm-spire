# M2 Core Loop on a Placeholder Boss — Implementation Plan

> **For agentic workers:** executed natively in one session (team asked to start straight away). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A playable Harbinger fight (lobby → intro → combat → victory / defeat / out of time → retry) on both builds, using a primitive stand-in boss, before the boss GLB (T1.3/T1.8) and the player emotes (T0.6/T2.6) exist.

**Architecture:** Pure rule modules in `shared/src/mechanics/` (shapes, fight flow, player combat, boss brain) hold all state and emit events. One glue module (`encounter.ts`) reads input through `Platform`, steps the rules, and drives thin view modules (boss stand-in, telegraph markers) that only spawn and move entities. The HUD gets a structured `HudModel`; both UIs render it plainly, since the final UI is built separately.

**Tech Stack:** TypeScript, Decentraland SDK7 7.33.0, three.js 0.187, `@gltf-transform/core` for generated marker GLBs.

**Spec:** `docs/superpowers/specs/2026-11-23-harbinger-boss-fight-design.md` (and `docs/TASKS.md`).

## Global Constraints

- `shared/` imports no `@dcl/*`, `three`, DOM or Node; no `setTimeout` (count `dt`).
- Every new `Platform` method is implemented in both adapters and documented in the `AGENTS.md` Platform table.
- World space = Decentraland space. Yaw is in degrees around +Y: 0 = facing +Z (north), +90 = facing +X (east), the same as `quatFromEulerDeg(0, yaw, 0)`.
- Starting numbers come from the spec: player HP 100, stamina 100, regen 25/s after 0.8 s, attack 15, dodge 25, block ±75° and −80 % damage, i-frames 0.3 s, player reach 3.5 m and ±60°, swing 120° × 8 m with a 0.9 s wind-up (blockable), slam 5 m circle with a 1.2 s wind-up (unblockable), clock 5:00 (red under 0:30).
- All tuning numbers are in one file, `shared/src/mechanics/tuning.ts`.
- The world and arena are placeholders (the team builds the arena and final UI separately). The World name is a placeholder until the team supplies the real NAME.
- The test runner (T1.2) is skipped for now, at the team's request. Mechanics are checked with a throwaway headless simulation in the scratchpad, not committed.

## Review Focus

1. **Player outside the arena on Decentraland** (they can walk off the scene): the boss must stay clamped inside the world bounds, not chase them out.
2. **A retry mid-telegraph**: every marker, spark and pending hit is cleared, and no stale impact lands after a reset.
3. **Starting the fight while standing next to the boss**: the intro doesn't damage anyone, and combat only starts after the intro.
4. **Holding E with 0 stamina**: no block, and no guard-break loop that locks the player forever.
5. **Clock hitting 0 while the boss is mid-attack**: the pending attack is dropped, and the enrage wipe always follows.

The headless sim covers 2, 3 and 5. 1 and 4 are covered by the rules modules (clamp; `block` requires stamina > 0, and the stagger ends).

---

### Task 1: World 3×3 + World config (T0.1)
**Files:** `shared/world.json`, `tools/sync-dcl.mjs`, `shared/src/level.ts`
- [ ] Parcels `0,0`…`2,2`, spawn `(24, 0, 4)` looking at `(24, 1, 24)`, `worldConfiguration.name = "harbinger-placeholder.dcl.eth"`.
- [ ] `sync-dcl.mjs` copies `world.worldConfiguration` into `scene.json`.
- [ ] The floor is one textured tile per parcel, so the 16 m texture isn't stretched.
- [ ] Verify: `npm run build`; `scene.json` has 9 parcels and `worldConfiguration`.

### Task 2: Platform input, facing and empty entities (T1.6)
**Files:** `shared/src/platform.ts`, `shared/src/types.ts`, `shared/src/math.ts`, both adapters, `platforms/web/src/main.ts`, `AGENTS.md`
**Produces:** `type Action = 'pointer' | 'primary' | 'secondary'`; `actionDown(a): boolean` (held); `actionPressed(a): boolean` (went down this frame); `getPlayerYaw(): number | null`; `spawnEmpty(t): EntityId`; math `yawDegFromQuat(q)`, `quatFromYawDeg(yaw)`, `forwardFromYawDeg(yaw)`, `angleDiffDeg(a, b)`.
- [ ] DCL: `inputSystem.isPressed` / `isTriggered(…, PET_DOWN)` for `IA_POINTER`, `IA_PRIMARY` and `IA_SECONDARY`; yaw from the `PlayerEntity` rotation.
- [ ] Web: left mouse (only while the pointer is locked), E and F; edges cleared after the systems run; yaw from the avatar's world direction through `coords.ts`.
- [ ] The HUD debug line shows the held actions and the yaw.

### Task 3: Hit shapes (T2.1)
**Files:** `shared/src/mechanics/shapes.ts`
**Produces:** `type HitShape = Circle | Arc | Rect | Ring` (fields below); `shapeContains(shape, p: Vec3): boolean` (XZ plane only).
- `circle {center, radius}`, `arc {origin, yawDeg, angleDeg, radius}`, `rect {origin, yawDeg, length, width}` (runs forward from the origin), `ring {center, inner, outer}`.
- [ ] Sim checks: arc 120°/8 m from (0,0,0) yaw 0 → (0,0,5) in, (5,0,0) out, (0,0,9) out; ring 3–5 → r=4 in, r=2 out.

### Task 4: Fight flow and clock (T2.2)
**Files:** `shared/src/mechanics/fight.ts`
**Produces:** `class FightFlow { phase: 'lobby'|'intro'|'combat'|'enrage'|'victory'|'defeat'|'timeout'; clock: number; combatTime: number; start(); update(dt): FightEvent[]; enrageDone(); playerDied(); bossDied(); reset() }`, with `FightEvent = {type:'combat-start'} | {type:'enrage'}`.
- [ ] `start()` works only in lobby or a result phase (retry resets first). The intro lasts `TUNING.fight.introSec`, the clock is 300 s and counts only in combat, and hitting 0 → `enrage`.

### Task 5: Player combat (T2.3, logic part of T2.7)
**Files:** `shared/src/mechanics/player-combat.ts`
**Produces:** `class PlayerCombat { hp; stamina; blocking; update(dt, input: {attack: boolean; block: boolean; dodge: boolean}): PlayerEvent[]; takeHit(hit: IncomingHit, playerPos, playerYaw): HitResult; reset() }`. `PlayerEvent = {type:'attack-hit', comboIndex, damage}`. `IncomingHit = {damage; blockable; dodgeable; from: Vec3; heavy?}`. `HitResult = 'hit'|'blocked'|'guard-break'|'dodged'|'ignored'`.
- [ ] 3-hit combo with an input buffer and a combo window; the hit frame comes off the input (the T0.8 fallback). Block only when stamina > 0 and not staggered. Guard break → 1 s stagger. Dodge i-frames 0.3 s, not possible at 0 stamina, and no movement yet (needs T2.4).

### Task 6: Boss brain: swing and slam (T2.9 on a stand-in)
**Files:** `shared/src/mechanics/boss.ts`
**Produces:** `class BossBrain { state; position; yawDeg; hp; update(dt, playerPos): BossEvent[]; startIntro(); enrage(); takeDamage(n); reset() }`. `BossEvent = {type:'windup', attack, shape, duration} | {type:'impact', attack, shape, hit: IncomingHit} | {type:'died'}`.
- [ ] choose → approach (turn + walk) → windup → impact → recover. The facing locks at wind-up. The slam centres on the player, clamped to the boss's reach. Position is clamped to the world bounds. Enrage drops any pending attack and does an arena-wide disc that can't be blocked or dodged.

### Task 7: Views: telegraph markers and stand-in boss (T2.8)
**Files:** `tools/generate-placeholder-assets.mjs`, `assets/models/telegraph-*.glb`, `shared/src/assets.ts`, `shared/src/mechanics/telegraph.ts`, `shared/src/mechanics/boss-view.ts`, web `adapter.ts` (cache/clone GLBs; translucent meshes cast no shadow)
- [ ] Unit-radius disc and 120° sector GLBs in three looks (`base`, `fill`, `flash`). The fill scales from 0 to 1 over the wind-up, and the flash shows for 0.25 s at impact.
- [ ] The stand-in is a ~5.5 m cylinder body, a head, a facing visor, and a sword arm that rises during the wind-up and drops at impact. It sinks into the floor on death.

### Task 8: Encounter glue, start trigger, enrage, HUD v2 (T2.10, T2.11, T2.12)
**Files:** `shared/src/mechanics/encounter.ts`, `shared/src/game.ts`, `shared/src/types.ts` (`HudModel`), `platforms/web/src/ui.ts` + `style.css` + `index.html`, `platforms/dcl/src/ui.tsx`
- [ ] A start stone near the spawn ("Challenge the Harbinger"), which becomes "Retry" after a result. The HUD Retry button calls `retryFight()`.
- [ ] `HudModel`: `boss {name, hp, max} | null`, `clock {seconds, warning} | null`, `player {hp, maxHp, stamina, maxStamina} | null`, `banner`, `results {title, lines} | null`, plus the debug `lines`.
- [ ] Verify: `npm run typecheck`, `npm run build`; the headless sim plays out four scripts (idle → defeat, perfect damage → victory, invulnerable → timeout, retry mid-telegraph) and prints the outcomes.

### Task 9: Tracker
- [ ] Mark the touched tasks `[~] @agent` in `docs/TASKS.md`, with notes on what's still blocked (emotes, dodge movement, knockback, the real boss model, the in-client checks).
