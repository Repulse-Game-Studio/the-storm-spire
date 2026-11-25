// The Storm Spire's colour language, in one place. Every gameplay thing gets its own hue, so one look tells you
// what something is and what to do about it. The cast bar (boss panel) uses the same colour as the attack it announces.
//
//   red      LIGHTNING: the strike discs and the aim beam (step off the disc)
//   orange   PRISM SWEEP: the sweeping beam (jump it, or hide). It flashes white before it reverses
//   gold     YOU: your wisp, its sparks, the Lance, the Ward, a parried orb, the gate and signs. Also the RUNES (stomp them)
//   green    HEAL: the potions on the tiers (and their light), heal numbers
//   mint     UPDRAFTS: live vents, their air columns and the guide pillars over them
//   cyan     THUNDERCLAP: the low ring and its pillar (jump it)
//   violet   TALL THUNDERCLAP: the tall ring and its pillar (double jump it)
//   magenta  STORM ORB: the orb and the target ring under you (parry it, or run sideways)
//   blue     SHARDLINGS: the crystals that chase you (their fuse turns red)
//   white    SKYFALL: the sky turning white (get under cover)
//   orange → red on the floor: a tier CHARGING, then CHARGED (get off it)
//   steel    level decoration only (shelter trim, the gate lintel): dim, so it never competes with the above
//
// The Sentinel itself keeps its per-phase colours on its seams (sentinel.ts, look.ts). During a cast its core and eyes
// glow in the attack's colour.
import { Color4 } from '@dcl/sdk/math'
import { rgb } from './lib'
import type { StormAttack } from '@shared/spire/tuning'

export const HUE = {
  lightning: rgb(1, 0.12, 0.08),
  sweep: rgb(1, 0.45, 0.02),
  you: rgb(1, 0.82, 0.35),
  heal: rgb(0.25, 1, 0.35),
  updraft: rgb(0.2, 1, 0.7),
  clap: rgb(0.2, 0.9, 1),
  tall: rgb(0.65, 0.3, 1),
  orb: rgb(1, 0.2, 0.85),
  shard: rgb(0.25, 0.45, 1),
  skyfall: rgb(1, 1, 1),
  charging: rgb(1, 0.5, 0.1),
  charged: rgb(1, 0.15, 0.1),
  steel: rgb(0.35, 0.45, 0.6)
}

/** `c` with alpha `a` (translucent markers, ghosts, air columns). */
export const alpha = (c: Color4, a: number) => Color4.create(c.r, c.g, c.b, a)

/** The colour of an attack's cast bar (and the boss's core and eyes while it casts). `tall` = the tall thunderclap. */
export function castHue(kind: StormAttack, tall = false): Color4 {
  if (kind === 'bolts') return HUE.lightning
  if (kind === 'orb') return HUE.orb
  if (kind === 'clap') return tall ? HUE.tall : HUE.clap
  if (kind === 'sweep') return HUE.sweep
  if (kind === 'shards') return HUE.shard
  return HUE.skyfall
}
