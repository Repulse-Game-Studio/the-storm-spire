// The HUD glyph atlas (assets/ui/glyphs.png, drawn by tools/make-hud.mjs): one-colour white silhouettes, tinted in
// the client. 8 x 6 cells of 128 px. Keys are the code ids (AbilityId, TalentId), so a lookup needs no name table.
// Pure data: shared so the web HUD can use the same atlas later.

export const ATLAS = { cols: 8, rows: 6, cell: 128, w: 1024, h: 768 }

/** [column, row] from the top-left. */
export const ICON_CELL: Record<string, [number, number]> = {
  // Row 0: abilities (and the passive wisp)
  wisp: [0, 0],
  ward: [1, 0],
  lance: [2, 0],
  dash: [3, 0],
  sunflare: [4, 0], // unused: the cell stays so the atlas layout doesn't shift
  tonic: [5, 0],
  // Rows 1 and 2: talents
  wisphaste: [0, 1],
  wispedge: [1, 1],
  splitspark: [2, 1],
  keen: [3, 1],
  piercing: [4, 1],
  twinwisp: [5, 1],
  siphon: [6, 1],
  quickwick: [7, 1],
  tallowskin: [0, 2],
  perfectward: [1, 2],
  prismheart: [2, 2],
  featherflame: [3, 2],
  secondwind: [4, 2],
  thunderstep: [5, 2],
  satchel: [6, 2],
  // Row 3: the wisp's path and the evolutions
  sunfire: [0, 3],
  kindle: [1, 3],
  prism: [2, 3],
  refract: [3, 3],
  swarm: [4, 3],
  hive: [5, 3],
  chainspark: [6, 3],
  constellation: [7, 3],
  // Row 4: ability, climbing and risky upgrades
  slipstream: [0, 4],
  shatterstep: [1, 4],
  lightningrod: [2, 4],
  updraftrider: [3, 4],
  grounded: [4, 4],
  glasswisp: [5, 4],
  stormbound: [6, 4],
  // Row 5: the Beacon Lance's forms, their cards and the plain Lance upgrades
  stormpiercer: [0, 5],
  overcharge: [1, 5],
  forklance: [2, 5],
  branching: [3, 5],
  quickdraw: [4, 5],
  rekindle: [5, 5],
  lancefocus: [6, 5],
  lancehaste: [7, 5]
}

/**
 * UVs for a cell in the order React-ECS `uvs` wants them (bottom-left, top-left, top-right, bottom-right; v counts
 * up from the bottom of the texture), inset by `insetPx` on every side so neighbours never bleed in.
 */
export function cellUvs(id: string, insetPx = 2): number[] | null {
  const c = ICON_CELL[id]
  if (!c) return null
  const u0 = (c[0] * ATLAS.cell + insetPx) / ATLAS.w
  const u1 = ((c[0] + 1) * ATLAS.cell - insetPx) / ATLAS.w
  const vTop = 1 - (c[1] * ATLAS.cell + insetPx) / ATLAS.h
  const vBottom = 1 - ((c[1] + 1) * ATLAS.cell - insetPx) / ATLAS.h
  return [u0, vBottom, u0, vTop, u1, vTop, u1, vBottom]
}
