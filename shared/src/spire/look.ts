// How the boss looks: the Tempest Titan model (assets/models/tempest_titan.glb, an original model made for this game;
// docs/concepts/boss/tempest-titan/CONTRACT.md is the model <-> game contract). Pure data, used by both builds and the
// tools (tools/check-titan.mjs checks the GLB against it). Distances are model metres at scale 1 unless noted.
//
import type { Pad } from './layout'

// The model's origin is the centre of its chest core, +Z is its face, Y up. The game places that point where the eye
// always was (over CENTER, T.EYE_ABOVE over the fight tier), turns the model about the vertical axis through it
// (yaw only), scales it by TITAN.scale and recolours its glow nodes. All body motion is in the clips.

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
   * One scale for the whole model. 1.05: 11.3 m tall (head +3.2 m, funnel tip -8.1 m from the core), 9.6 m from fist
   * to fist, the core 1.4 m wide (the 0.7 m weak-spot zone is 1.4 m across). The idle silhouette (4.85 m from the
   * core's axis at most, 5.1 m scaled) rises through the Crown's 5.25 m open centre with 16 cm to spare; going bigger
   * means widening the Crown's centre again, and the hover heights (T.EYE_ABOVE, T.OVERLOAD_HOVER) are set so the
   * arms clear the Crown's underside over the Ramparts and the funnel clears the ground in a Terrace Overload
   * (shared/test/look.test.ts, tools/check-titan.mjs).
   */
  scale: 1.05,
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
