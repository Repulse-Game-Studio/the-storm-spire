// The Decentraland Creator Hub "Fantasy" asset-pack models the Overgrown Garden look uses (looks.ts, lookdecor.ts) and
// the practice crystals (platforms/dcl/src/practice.ts), by our slug. tools/fetch-fantasy.mjs downloads each one from
// the Creator Hub's content server (the same files the Creator Hub copies into a scene), re-pivots it and writes
// assets/models/fantasy/<slug>.glb plus the shared atlas texture, and writes fantasyglb.ts (each model's size). Place
// them as `fantasy/<slug>` (Assets.model).
//
// `pivot`: 'base' = the bottom centre is the origin (stands on a floor); 'top' = the top centre (hangs from a slab).
// No runtime imports (tests and tools load this with node --test).

export type FantasyModel = { name: string; pivot?: 'base' | 'top' }

export const FANTASY: Record<string, FantasyModel> = {
  // Shelters and the gate
  stone_brick_wall: { name: 'Stone Brick Wall' },
  tall_wooden_column: { name: 'Tall Wooden Column' },
  broken_squared_stone_column: { name: 'Broken Squared Stone Column' },
  stone_archway: { name: 'Stone Archway' },
  swamp_vine_tree_lamp: { name: 'Swamp Vine Tree Lamp' },
  // Crystals (hanging under the tiers, and the practice crystals)
  blue_crystal: { name: 'Blue Crystal' },
  // Plants
  vines: { name: 'Vines', pivot: 'top' },
  low_hanging_vines: { name: 'Low Hanging Vines', pivot: 'top' },
  tall_pink_acacia_tree: { name: 'Tall Pink Acacia Tree' },
  tall_turquoise_acacia_tree: { name: 'Tall Turquoise Acacia Tree' },
  grass_mound_large: { name: 'Large Light Green Grass Mound' },
  grass_mound_small: { name: 'Small Green Grass Mound' },
  cyan_leaf_shrub: { name: 'Cyan Leaf Shrub' },
  dracaena: { name: 'Dracaena' },
  purple_heart_plant: { name: 'Purple Heart Plant' },
  wild_long_mushrooms: { name: 'Wild Long Mushrooms' },
  mysterious_mushroom: { name: 'Mysterious Mushroom' },
  witches_mushroom: { name: 'Witches Mushroom' },
  large_log: { name: 'Large Log' },
  // The base camp
  fairy_fountain: { name: 'Fairy Fountain' },
  // Rock for the cliff rim and the far mountains (never under the tiers)
  rock_hudson: { name: 'Rock Hudson' },
  chris_rock: { name: 'Chris Rock' },
  el_cap_stone: { name: 'El Cap Stone' },
  dog_mountain: { name: 'Dog Mountain' }
}

/**
 * The Creator Hub's tileable ground textures (the "Ground" items), copied to assets/textures/fantasy/<key>.jpg. The
 * garden tiles Mossy Keystone over the pads and the scene floor.
 */
export const FANTASY_FLOORS = {
  mossy_keystone: { name: 'Mossy Keystone', file: 'Floor_Rock_04.jpg' }
} as const
export type FloorKey = keyof typeof FANTASY_FLOORS
