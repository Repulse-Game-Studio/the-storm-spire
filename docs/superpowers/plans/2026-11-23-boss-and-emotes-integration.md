# Harbinger GLB + Player Emotes Integration — Plan

> Executed natively right after PR #3 (boss GLB, animation API, emotes) landed. Covers T1.8, the emote part of T2.4, and T2.7.

**Goal:** Replace the primitive stand-in boss with `assets/models/harbinger.glb`, drive its clips from the boss brain, and play the player emotes from the combat rules, with the hit timing, hit shapes and telegraphs matching what the clips show.

**Spec:** `docs/superpowers/specs/2026-11-23-harbinger-boss-fight-design.md`

## Measured clip timings (sword tip / hand / hips traced through each clip, native scale)

| Use | Clip | Impact (clip s) | Notes |
|---|---|---|---|
| Swing | `SwingAndSlam` | 1.8 (horizontal sweep 1.6–2.0) | Cut at 2.5 s, before the slam wind-up starts; the full clip is the M3 combo (2nd impact 4.05 s) |
| Slam | `Attack05` | 2.0 | Overhead; the tip lands about 1.3 m in front (native) |
| Enrage wipe | `AirHammerSlam` | 1.62 | Leap, lands about 1.0–1.6 m in front |
| Intro | `BattleEntrance` | — | 8.17 s, travels 4.6 m (native) forward |
| Player combo | `attack1/2/3` | 0.27 / 0.27 / 0.67 | attack3's big blow is the second slash |
| Dodge | `dodge` | — | Dive 0.1–0.9 s, up by 1.4 s |
| Knockdown | `knockdown` | — | Down 0.4–1.4 s, up by about 2.2 s |

**Reach:** the sword tip lands at most about 1.4–1.6 m in front of the boss at native scale. At a 6 m boss (×2.61) that's about 3.7 m. So the swing arc becomes 120° × 5.5 m, and the slam becomes a 3.5 m circle 3.4 m in front of the boss, instead of the stand-in's 8 m arc and a slam on the player's position (anti-goal: hit checks must match what the player sees).

## Decisions

- **Boss scale:** 6 m (top of the 5–6 m target). Native 2.30 m → ×2.61.
- **Attack clips** are played from frame 0 at a tuned speed. `windup = impactAt / speed` and `recover = (endAt − impactAt) / speed`, so the telegraph's fill and the clip's impact frame always agree.
- **Attack travel** is ignored (clips play in place, and the boss transform stays where the hit shapes are computed). Intro travel and walking are applied by code along the facing.
- **Walk speed** comes from the clip (`Walk.travel / duration × scale`), so the feet don't slide.
- **Collision:** the GLB has no collider (22k skinned triangles). An invisible cylinder inside the body is the collider, which needs `SpawnOptions.visible`.
- **Player emotes:** new `Platform.playPlayerEmote(path, {loop, upperBody})` and `stopPlayerEmote()`. Decentraland uses `triggerSceneEmote` / `stopEmote`. The web build is a no-op until the stand-in avatar (T2.5).
  - Attacks and block use the upper-body mask, so walking doesn't cancel them.
  - Dodge, hit, knockdown and death are full-body; movement is locked for dodge, knockdown and death anyway.
- **Knockdown (heavy hit)** lasts as long as the clip (2.2 s) and makes the player immune to dodgeable hits while down, so the boss can't hit you while you lie there.
- **Boss reactions:** `Hit` when the player lands a blow while the boss is idle or walking (no interrupting attacks), `Death` on death, `Taunt` after the player loses.

## Steps

- [ ] `SpawnOptions.visible`, `playPlayerEmote`, `stopPlayerEmote` in both adapters + AGENTS.md
- [ ] `tuning.ts`: clip-driven attacks (clip, speed, impactAt, endAt), new shapes, scale, emote-matched player timings
- [ ] `boss.ts`: intro travel, `moving`, `attackId`, `gloat`, slam in front of the boss, invulnerable during the intro
- [ ] `boss-view.ts`: GLB + invisible collider + clip selection + flinch
- [ ] `player-combat.ts`: `attack-start` event, knockdown immunity; encounter plays emotes
- [ ] Headless sim updated; `npm run typecheck`, `npm run build`
- [ ] TASKS.md: T1.8, T2.4, T2.7 statuses
