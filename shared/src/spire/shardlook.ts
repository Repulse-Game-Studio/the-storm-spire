// How a Shardling looks: the "Titan Pup" model (assets/models/shardling.glb, an original model made for this game, a
// small cousin of the Tempest Titan; docs/concepts/shardling/titan-pup/CONTRACT.md is the model <-> game contract).
// Pure data, used by both builds and the tools (tools/check-shardling.mjs checks the GLB against it).
//
// The model's origin is the floor point under its funnel, +Z is its face, Y up, 1.2 m tall at scale 1. The game puts
// the root on the surface the Shardling stands on, turns it (yaw only) to face you and recolours its glow nodes; all
// other motion is in the clips.

export type ShardClip = 'emerge' | 'chase' | 'hit' | 'fuse' | 'burst'

/** Every clip the game plays, with the contract's loop flag and length (CONTRACT.md, "Animation clips"). */
export const SHARD_CLIPS: Record<ShardClip, { loop: boolean; seconds: number }> = {
  emerge: { loop: false, seconds: 0.7 }, // = T.SHARD_EMERGE
  chase: { loop: true, seconds: 1 },
  hit: { loop: false, seconds: 0.25 },
  fuse: { loop: false, seconds: 1 }, // = T.SHARD_FUSE
  burst: { loop: false, seconds: 0.6 }
}

/** The glow nodes by their GltfNodeModifiers path (slash-joined node names from the root node) and their material. */
export const SHARD_GLOW: { path: string; material: string }[] = [
  { path: 'Shardling/rig/body/core', material: 'core' },
  { path: 'Shardling/rig/body/glow_body', material: 'glow' },
  { path: 'Shardling/rig/fist_L/glow_fist_L', material: 'glow' },
  { path: 'Shardling/rig/fist_R/glow_fist_R', material: 'glow' }
]

/** An emissive look for the glow nodes: colour (linear 0-1) and emissive intensity. */
export type ShardGlow = { color: [number, number, number]; intensity: number }

export const SHARDLING = {
  /** assets/models/<model>.glb */
  model: 'shardling',
  /** The root node (GltfNodeModifiers paths start with it). */
  root: 'Shardling',
  /** The model's height at scale 1 (m); the game uses scale 1. */
  height: 1.2,
  /**
   * The hit centre's height above the origin (m, adds.ts shardCenter), on the funnel axis. The rest pose leans 12°
   * forward, so the core itself sits 0.60 m up and 0.34 m in front of it, inside T.SHARD_HIT_RADIUS.
   */
  coreY: 0.6,
  /** Turning speed toward the player, degrees per second (yaw only). */
  turnDegPerSec: 360,
  /** Crossfade between clips, seconds. */
  fadeSeconds: 0.1,
  /** Contract budget (tools/check-shardling.mjs): up to 8 are alive at once. */
  budget: { triangles: 700, primitives: 13, kb: 150 },
  /**
   * The glow colour plan. With no override the model shows its own baked cyan (also what a client without
   * GltfNodeModifiers shows all the time).
   */
  glow: {
    hit: { color: [1, 1, 1], intensity: 4 } as ShardGlow,
    fuse: { color: [1, 0.12, 0.08], intensity: 3.5 } as ShardGlow // palette.ts HUE.lightning: red = it hurts
  }
}
