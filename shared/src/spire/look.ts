// How the Sentinel is put together from its models (assets/models, tools/models.recipes.mjs), so both builds
// assemble it the same way. Pure data. Distances are in units of the eye's diameter (2 × T.EYE_RADIUS) unless noted.

/** The pre-coloured copies every Sentinel piece has: phases 1–4, the hit flash and the Overload dim. */
export const SENTINEL_LOOKS = ['s0', 's1', 's2', 's3', 'hit', 'dim'] as const
export type SentinelLook = (typeof SENTINEL_LOOKS)[number]

export const SENTINEL = {
  /** The diamond body (sentinel_<look>.glb, 1 m tall, centred): its height. The hit sphere stays T.EYE_RADIUS. */
  bodySize: 1.45,
  /** Crystals under the diamond (sentinel_cluster_<look>.glb), in BODY-local units (× body height): x, y, z, size, roll°. */
  cluster: [
    [0, -0.29, -0.03, 0.31, 180],
    [0.19, -0.21, -0.07, 0.22, 144],
    [-0.19, -0.21, -0.07, 0.22, -144]
  ] as [number, number, number, number, number][],
  /** The iris (a primitive sphere, so the cast glow can take any colour) sits this far forward; the pupil a bit more. */
  irisZ: 0.5,
  pupilZ: 0.58,
  /** Iris size (x, y, z), × diameter. The pupil is 1.2 × T.EYE_CORE_RADIUS wide (metres) and 0.1 × diameter deep. */
  iris: [0.45, 0.45, 0.2] as [number, number, number],
  /** Crown: this many prisms (crown_<look>.glb, 1 m tall) on a ring of this radius, set back a little, at this scale (m). */
  crownN: 6,
  crownRadius: 0.75,
  crownBack: 0.1,
  crownScale: 1.6
}
