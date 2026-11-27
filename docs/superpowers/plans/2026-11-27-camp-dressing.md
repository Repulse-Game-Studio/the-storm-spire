# Camp Dressing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fill the bare ground round the Hearth Ring with moss, planting, rocks, two trees, stepping stones and banner pillars.

**Architecture:** New Fantasy-pack models listed in `shared/src/spire/fantasy.ts` (fetched by `tools/fetch-fantasy.mjs`), placed by a new block at the end of the camp section of `shared/src/spire/lookdecor.ts` with its own seeded random.

**Tech Stack:** TypeScript (shared, pure), node --test, Decentraland SDK7 preview.

**Spec:** docs/superpowers/specs/2026-11-27-camp-dressing-design.md

## Global Constraints

- Level triangles (looks.test.ts) stay <= 336,000; this pass adds about 12-15k.
- No decoration on the plaza (x 42-54, z -9..-1), the path, the seats (fire r <= 4.2 m) or the ring's east mouth (+-60 deg).
- Fantasy pack models only (shared atlas). The main random sequence and existing decoration ids must not change.

## Review Focus

- The ring's east mouth must stay open toward the plaza: a player walking from spawn to the seats meets no plant.
- Nothing may sit on a seat or in the fire: check in the client from the plaza and seated.
- The cliff rim and forest path must look exactly as before (own random).
- Banners must face the spawn (south) and hang on the pillar, not float.
- Moss patches must not cover the fire ring's ash or stand up over log tops.

---

### Task 1: List the new models

**Files:** Modify `shared/src/spire/fantasy.ts`; regenerated `shared/src/spire/fantasyglb.ts`.

- [ ] Add slugs: large_green_grass_mound ('Large Green Grass Mound'), purple_oyster_plant, red_leaf_shrub, tri_spike_grass ('Tri-Spike Grass'), rocky_balboa, pete_rock, rock_with_you, ancient_stone_path, small_stone_pillar, long_red_banner.
- [ ] Run `npm run fantasy`; expect each slug printed with its triangle count.

### Task 2: Place the dressing

**Files:** Modify `shared/src/spire/lookdecor.ts` (end of the camp section, after the forest path block).

- [ ] Block with a local seeded random; keep-out helper (fire r 4.2, east mouth, plaza, route, existing camp props).
- [ ] Moss carpets, back-edge planting clusters (south z -11..-8, west x 12-28), north-west framing, two acacias, two stepping stones (x 40.5-42), two pillars + banners at (43.5, -0.8) and (52.5, -0.8).
- [ ] Run `npm test`: expect all pass (decor rules + triangle budget).
- [ ] `npm run sync:dcl`, look in the client from the plaza and from a seat; adjust.
- [ ] Commit on a new branch from main.
