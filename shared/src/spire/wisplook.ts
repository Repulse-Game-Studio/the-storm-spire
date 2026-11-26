// How the wisp LOOKS, from the talents you have: its colours (set by the path you choose at level 2), how strong it
// looks (size, brightness, orbiting sparks, the evolution ring) and what it shoots. Pure data and rules, shared so the
// web build can draw the same wisp later. Decentraland draws it in platforms/dcl/src/companion.ts (the wisps) and
// player.ts (the bolts). No runtime imports: `node --test` loads it directly.
//
// Colour language (platforms/dcl/src/palette.ts): gold is YOURS, and red / orange mean "dodge this", so every path
// stays in a light, warm or pearly family that can't be read as an attack.
import type { TalentId } from './tuning'

export type Rgb = [number, number, number]
/** What the wisp shoots: a fireball with a comet tail, a spinning crystal shard, or little wobbling motes. */
export type BoltLook = 'comet' | 'shard' | 'mote'
export type WispPath = 'base' | 'sunfire' | 'prism' | 'swarm'

export type WispColours = {
  core: Rgb // the bright centre
  halo: Rgb // the soft glow around it
  bolt: Rgb // the projectile's head (fireball, crystal, mote)
  trail: Rgb // the comet tail / the crystal's glint
  look: BoltLook
  /** Prism: the core and halo drift through these tints (one full cycle every PRISM_CYCLE seconds). */
  cycle?: Rgb[]
  /** Swarm: this many tiny motes buzz around the wisp. */
  buzz?: number
}

export const WISP_COLOURS: Record<WispPath, WispColours> = {
  // Level 1, before the path: the gold it always had.
  base: { core: [1, 0.82, 0.35], halo: [1, 0.75, 0.3], bolt: [1, 0.85, 0.4], trail: [1, 0.68, 0.25], look: 'comet' },
  // A white-hot little sun: a pale gold core in a bright gold halo, fireballs with a long warm tail.
  sunfire: { core: [1, 0.97, 0.84], halo: [1, 0.78, 0.32], bolt: [1, 0.93, 0.7], trail: [1, 0.62, 0.22], look: 'comet' },
  // Pearly, drifting through soft rainbow tints; it shoots thin spinning crystal shards that glint.
  prism: {
    core: [0.95, 0.94, 1],
    halo: [0.8, 0.85, 1],
    bolt: [0.92, 0.96, 1],
    trail: [1, 1, 1],
    look: 'shard',
    cycle: [[1, 0.84, 0.95], [0.84, 0.92, 1], [0.86, 1, 0.94], [1, 0.97, 0.84]]
  },
  // Honey-lime, with tiny motes buzzing around it; it shoots little wobbling motes.
  swarm: { core: [0.9, 1, 0.45], halo: [0.78, 0.95, 0.3], bolt: [0.92, 1, 0.5], trail: [0.8, 0.95, 0.35], look: 'mote', buzz: 4 }
}

export const WISP_LOOK = {
  PRISM_CYCLE: 6, // seconds for Prism's tints to come round
  PRISM_STEPS: 24, // … in this many colour steps (each is a material write, so not every frame)
  TIER_EVERY: 2, // one power tier per this many wisp-talent ranks (the aspect itself doesn't count) …
  TIER_MAX: 3, // … up to this many
  TIER_SIZE: 0.14, // each tier: +14 % size …
  TIER_GLOW: 0.25, // … and +25 % brightness
  ORBIT_R: 0.42, // the orbiting sparks circle this far out (× the wisp's size) …
  ORBIT_HZ: 0.55, // … this many turns a second
  ORBIT_SIZE: 0.35,
  RING_SIZE: 1.15, // the evolution ring (× the wisp's size)
  BUZZ_R: 0.35, // Swarm's buzzing motes stay within this (× size)
  BUZZ_SIZE: 0.09,
  CHANGE_SECONDS: 0.7, // the path change: the wisp swells and flashes this long
  // The bolts
  COMET_HEAD: 2, // fireball sprite size (× SPARK_SIZE × the bolt's size) …
  COMET_TAIL: 1.3, // … tail length in metres …
  COMET_TAIL_W: 0.55, // … and width (× the head)
  SHARD_LEN: 2.2, // crystal shard: length and thickness (× SPARK_SIZE) …
  SHARD_THICK: 0.42,
  SHARD_SPIN: 720, // … spinning this many degrees a second around its flight line
  MOTE_SIZE: 1.6, // mote sprite (× SPARK_SIZE × size) …
  MOTE_WOBBLE: 0.22, // … wobbling this far off its line (m) …
  MOTE_WOBBLE_HZ: 7 // … this fast
}

type Ranks = Partial<Record<TalentId, number>>
type TalentShape = Record<TalentId, { wisp: boolean; tag?: string }>

/** The path the wisp's look follows: the aspect taken, or 'base' before level 2's pick. */
export function wispPath(r: Ranks): WispPath {
  if ((r.sunfire ?? 0) > 0) return 'sunfire'
  if ((r.prism ?? 0) > 0) return 'prism'
  if ((r.swarm ?? 0) > 0) return 'swarm'
  return 'base'
}

/** Power tier 0..TIER_MAX: one per TIER_EVERY ranks of wisp talents, not counting the aspect (that's the colour). */
export function wispTier(r: Ranks, defs: TalentShape): number {
  let n = 0
  for (const id of Object.keys(defs) as TalentId[]) if (defs[id].wisp && defs[id].tag !== 'aspect') n += r[id] ?? 0
  return Math.min(WISP_LOOK.TIER_MAX, Math.floor(n / WISP_LOOK.TIER_EVERY))
}

/** Evolutions taken (each one thickens and speeds up the ring around the wisp). */
export function wispEvolutions(r: Ranks, defs: TalentShape): number {
  let n = 0
  for (const id of Object.keys(defs) as TalentId[]) if (defs[id].tag === 'evolution') n += (r[id] ?? 0) > 0 ? 1 : 0
  return n
}

/** Prism's tint at time `t` (seconds), quantised to PRISM_STEPS steps so the material is only rewritten on a step. */
export function cycleTint(cycle: Rgb[], t: number): Rgb {
  const steps = WISP_LOOK.PRISM_STEPS
  const k = Math.floor((((t / WISP_LOOK.PRISM_CYCLE) % 1) + 1) % 1 * steps) / steps
  const f = k * cycle.length
  const i = Math.floor(f) % cycle.length
  const j = (i + 1) % cycle.length
  const m = f - Math.floor(f)
  const a = cycle[i], b = cycle[j]
  return [a[0] + (b[0] - a[0]) * m, a[1] + (b[1] - a[1]) * m, a[2] + (b[2] - a[2]) * m]
}

/** A path's model: the gold orb turns into it when the aspect is picked at level 2 (docs/concepts/wisp/). */
export type WispModel = {
  model: string // assets/models/<model>.glb
  scale: number // × the wisp's size (1 = the model's own size, about 0.4 m)
  halo: number // the soft halo sphere around it, × the orb's halo size …
  haloAlpha: number // … and its opacity (the orb's is 0.22). 0 = no halo: in the client the sphere reads as a tinted disc over the model
}
export type ModelPath = Exclude<WispPath, 'base'>

export const WISP_MODELS: Record<ModelPath, WispModel> = {
  sunfire: { model: 'wisp_sunfire', scale: 1, halo: 0.8, haloAlpha: 0 }, // the Sun Sprite
  prism: { model: 'wisp_prism', scale: 1, halo: 0.8, haloAlpha: 0 }, // the Astrolabe Lantern
  swarm: { model: 'wisp_swarm', scale: 1, halo: 0.8, haloAlpha: 0 } // the Lantern Moth
}

/** The clips every wisp model has (tools/check-wisps.mjs holds the shipped GLBs to these). Only part nodes move:
 *  the game moves, bobs, scales and turns the root. `fire` starts and ends on idle's first frame. */
export const WISP_CLIPS = {
  idle: { seconds: 2, loop: true },
  fire: { seconds: 0.35, loop: false }
} as const
export const WISP_ROOT = 'wisp'
export const WISP_FADE = 0.1 // cross-fade between idle and fire (s)
export const WISP_BUDGET = { triangles: 600, kb: 120 }
