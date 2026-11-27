// How the boss looks: the Tempest Titan model (assets/models/tempest_titan.glb, an original model made for this game;
// docs/concepts/boss/tempest-titan/CONTRACT.md is the model <-> game contract). Pure data, used by both builds and the
// tools (tools/check-titan.mjs checks the GLB against it). Distances are model metres at scale 1 unless noted.
//
import type { Pad } from './layout'

// The model's origin is the centre of its chest core, +Z is its face, Y up. The game places that point where the eye
// always was (over CENTER, titanHover above the fight tier), turns the model about the vertical axis through it
// (yaw only), scales it by titanScale(tier) and recolours its glow nodes. All body motion is in the clips.

/** The attack kinds that have their own clips (the same names as tuning.ts StormAttack). */
export const TITAN_KINDS = ['bolts', 'orb', 'clap', 'sweep', 'shards', 'skyfall'] as const
export type TitanKind = (typeof TITAN_KINDS)[number]
export type TitanClip =
  | 'idle'
  | 'idle_enraged'
  | `windup_${TitanKind}`
  | `charge_${TitanKind}`
  | `fire_${TitanKind}`
  | 'hit'
  | 'overload_in'
  | 'overload'
  | 'overload_out'
  | 'death'

type ClipSpec = { loop: boolean; seconds: number }
const kindClips = (k: TitanKind): [TitanClip, ClipSpec][] => [
  [`windup_${k}`, { loop: false, seconds: 0.6 }],
  [`charge_${k}`, { loop: true, seconds: 1 }],
  // The contract allows 0.8-1.2 s; the game uses the GLB's own length (titanglb.ts) and this only if that's missing.
  [`fire_${k}`, { loop: false, seconds: 1 }]
]

/** Every clip the game plays, with the contract's loop flag and length (CONTRACT.md, "Animation clips"). */
export const TITAN_CLIPS = Object.fromEntries([
  ['idle', { loop: true, seconds: 4 }],
  ['idle_enraged', { loop: true, seconds: 4 }],
  ...TITAN_KINDS.flatMap(kindClips),
  ['hit', { loop: false, seconds: 0.4 }],
  ['overload_in', { loop: false, seconds: 0.8 }],
  ['overload', { loop: true, seconds: 2 }],
  ['overload_out', { loop: false, seconds: 0.8 }],
  ['death', { loop: false, seconds: 2.5 }]
]) as Record<TitanClip, ClipSpec>
/** fire_<k> may be any length in this range (seconds). */
export const TITAN_FIRE_RANGE: [number, number] = [0.8, 1.2]

/** A glow slot the game recolours: the chest core, the eye slits, or the plate seams (all seam nodes together). */
export type GlowSlot = 'core' | 'eyes' | 'seams'

/** The glow nodes by their GltfNodeModifiers path (slash-joined node names from the root node), and the slot each belongs to. */
export const TITAN_GLOW: { path: string; slot: GlowSlot; material: string }[] = [
  { path: 'TempestTitan/body/core', slot: 'core', material: 'core' },
  { path: 'TempestTitan/body/head/eyes', slot: 'eyes', material: 'eyes' },
  { path: 'TempestTitan/body/torso/seams_torso', slot: 'seams', material: 'seam' },
  { path: 'TempestTitan/body/shoulder_L/seams_shoulder_L', slot: 'seams', material: 'seam' },
  { path: 'TempestTitan/body/shoulder_R/seams_shoulder_R', slot: 'seams', material: 'seam' },
  { path: 'TempestTitan/body/shoulder_L/upperarm_L/seams_upperarm_L', slot: 'seams', material: 'seam' },
  { path: 'TempestTitan/body/shoulder_R/upperarm_R/seams_upperarm_R', slot: 'seams', material: 'seam' },
  { path: 'TempestTitan/body/shoulder_L/upperarm_L/fist_L/seams_fist_L', slot: 'seams', material: 'seam' },
  { path: 'TempestTitan/body/shoulder_R/upperarm_R/fist_R/seams_fist_R', slot: 'seams', material: 'seam' }
]

/** An emissive look for a glow slot: colour (linear 0-1) and emissive intensity. */
export type Glow = { color: [number, number, number]; intensity: number }

// The colour plan. `null` = the model's own baked material (the resting cyan), so a client without GltfNodeModifiers
// shows exactly what a client with it shows at rest in phase 1.
/** Seams per phase: phase 1 the baked cyan (#3FE0F5), then blue, violet and red (the same order as the HUD's HP bar). */
export const TITAN_PHASE_SEAMS: (Glow | null)[] = [
  null,
  { color: [0.2, 0.42, 1], intensity: 2.2 },
  { color: [0.55, 0.28, 1], intensity: 2.4 },
  { color: [1, 0.22, 0.3], intensity: 2.6 }
]
export const TITAN_GLOWS = {
  /** Core and eyes while casting: the attack's colour (palette.ts castHue) at these intensities. */
  castCore: 3,
  castEyes: 4,
  /** Phase 4 at rest: core and eyes white-hot. */
  enraged: { color: [1, 0.97, 0.9], intensity: 4 } as Glow,
  /** Seams during a hit flash. */
  hit: { color: [1, 1, 1], intensity: 4 } as Glow,
  /** Seams and eyes during the Overload (stunned). The core keeps its resting glow: it is the weak spot then. */
  dim: { color: [0.16, 0.24, 0.32], intensity: 0.4 } as Glow,
  /** Everything while it breaks apart. */
  death: { color: [1, 1, 1], intensity: 5 } as Glow
}

export const TITAN = {
  /** assets/models/<model>.glb */
  model: 'tempest_titan',
  /**
   * The reference scale: T.EYE_RADIUS, T.EYE_CORE_RADIUS and bodyBack are measured on the model at this scale, and
   * every hit volume grows from them by (current scale / scale). At 1.05 it is 11.3 m tall (head +3.2 m, funnel tip
   * -8.1 m from the core), 9.6 m from fist to fist, the core 1.4 m wide. The game never shows it at one size: see
   * tierScale.
   */
  scale: 1.05,
  /**
   * The Titan grows as it climbs: its scale over each tier (Terrace, Gallery, Ramparts, Crown). Over the Terrace its
   * funnel sits in the 6 m pit; from the Gallery up its widest point (4.85 m x scale) fills about half of each ring's
   * open centre (18.5, 29.5, 38 m). 3.6 is about the most the 81 m ceiling allows over the Crown (titanHover, reachTop).
   * It glides to the next size while it rises (sentinel.ts). shared/test/look.test.ts checks every size against the
   * tiers it hovers over and rises through; tools/check-titan.mjs checks the clips.
   */
  tierScale: [1.2, 1.9, 3.0, 3.6] as number[],
  /** How far the Overload clips reach below the core at scale 1 (a bit lower than the idle silhouette's funnel). */
  overloadBottom: 8.05,
  /** How far any clip reaches above the core at scale 1 (the arms raised for bolts and Skyfall; check-titan measures it). */
  reachTop: 7.05,
  /** The root node (GltfNodeModifiers paths start with it). */
  root: 'TempestTitan',
  /**
   * The body hit sphere (T.EYE_RADIUS) is centred this far behind the core (m, along its facing, not scaled), so
   * rules.eyeCoreOffset puts the weak-spot zone (T.EYE_CORE_RADIUS) right on the core. Equals
   * eyeCoreOffset(T.EYE_RADIUS, T.EYE_CORE_RADIUS); shared/test/look.test.ts checks it.
   */
  bodyBack: 0.9,
  /** Turning speed toward the player, degrees per second (yaw only). */
  turnDegPerSec: 140,
  /** Crossfade between clips, seconds. */
  fadeSeconds: 0.15,
  /** The death clip is followed by a shrink to nothing over this many seconds (starting this long before it ends). */
  deathShrinkSeconds: 0.5,
  /**
   * The silhouette at scale 1 over the rest pose and the idle loop, measured from the GLB (tools/check-titan.mjs
   * prints it): `radii[i]` is the largest distance from the vertical axis through the core of anything between
   * heights `from + i` and `from + i + 1` (m, the core at 0). `top` / `bottom` are the highest and lowest points.
   */
  silhouette: { from: -8, radii: [2.25, 3.35, 3.7, 3.8, 4.75, 4.85, 4.7, 4.6, 4.25, 4.25, 2.6, 2.15], top: 3.05, bottom: -7.75 }
}

/** The Titan's scale over tier `t` (TITAN.tierScale; the top one past the last tier). */
export const titanScale = (t: number) => TITAN.tierScale[Math.max(0, Math.min(TITAN.tierScale.length - 1, t))]
/**
 * How far above the fight tier's floor its core hovers at scale `s`. Its shoulders and arms (the widest part, down to
 * about 3.5 m below the core at scale 1) stay over the 3 m you stand in; the funnel hangs below the floor into the
 * Bowl's open centre (nothing is under it). Low enough that the arms it raises for bolts and Skyfall
 * (TITAN.reachTop) stay under the 81 m ceiling at the Crown's size.
 */
export const titanHover = (s: number) => 3 + 3.5 * s
/**
 * How far above the fight tier's floor its core sinks during an Overload at scale `s` over a tier at height `tierY`:
 * half its hover height (closer for the wisp and the Lance), but never so low that the Overload clips touch the
 * ground (0.6 m clear; it matters over the Terrace, where the funnel hangs into the pit).
 */
export const titanSunk = (s: number, tierY: number) => Math.max(titanHover(s) / 2, 0.6 + TITAN.overloadBottom * s - tierY)

/** The silhouette's largest radius between model heights y0 and y1 (scale 1), from TITAN.silhouette. */
export function silhouetteRadius(y0: number, y1: number): number {
  const s = TITAN.silhouette
  let r = 0
  s.radii.forEach((ri, i) => {
    const lo = s.from + i
    if (lo + 1 > y0 && lo < y1) r = Math.max(r, ri)
  })
  return r
}

/**
 * How far the open centre of a tier reaches: the distance from `center` to the nearest pad of that tier (m). Anything
 * of the boss at a tier's slab height must stay inside it.
 */
export function openRadius(pads: Pad[], tier: number, center: { x: number; z: number }): number {
  let r = Infinity
  for (const p of pads) {
    if (p.tier !== tier) continue
    if (p.kind === 'arc') {
      r = Math.min(r, p.rIn)
      continue
    }
    // Box: local +X points at world (cos yaw, sin yaw), local +Z at (-sin yaw, cos yaw) (layout.ts conventions).
    const a = (p.yawDeg * Math.PI) / 180
    const dx = center.x - p.x, dz = center.z - p.z
    const lx = Math.abs(dx * Math.cos(a) + dz * Math.sin(a)), lz = Math.abs(-dx * Math.sin(a) + dz * Math.cos(a))
    r = Math.min(r, Math.hypot(Math.max(0, lx - p.w / 2), Math.max(0, lz - p.d / 2)))
  }
  return r
}
