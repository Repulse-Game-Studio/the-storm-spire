// The Decentraland Creator Hub "Fantasy" asset-pack models the Overgrown Garden look uses (looks.ts, lookdecor.ts) and
// the practice crystals (platforms/dcl/src/practice.ts), by our slug. tools/fetch-fantasy.mjs downloads each one from
// the Creator Hub's content server (the same files the Creator Hub copies into a scene), re-pivots it and writes
// assets/models/fantasy/<slug>.glb plus the shared atlas texture, and writes fantasyglb.ts (each model's size). Place
// them as `fantasy/<slug>` (Assets.model).
//
// `pivot`: 'base' = the bottom centre is the origin (stands on a floor); 'top' = the top centre (hangs from a slab).
// `id`: the catalog asset id, for an item from another Creator Hub pack (Genesis City, Western, …) or when names repeat.
// `copy`: our own model in the pack's style (a repo path, textures embedded), placed like the rest; no download.
// `swatch`: recolour a one-colour model by pointing all its UVs at this [u, v] spot of the shared palette atlas
// (FanstasyPack_TX.png; glTF UVs, v down). Same material and texture as before, so no extra draw cost.
// No runtime imports (tests and tools load this with node --test).

export type FantasyModel = { name: string; pivot?: 'base' | 'top'; id?: string; copy?: string; swatch?: [number, number] }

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
  // The pack's vines are olive brown (#566030) and vanish against the dark tier walls: brighter palette greens.
  vines: { name: 'Vines', pivot: 'top', swatch: [0.767, 0.823] }, // #399142
  low_hanging_vines: { name: 'Low Hanging Vines', pivot: 'top', swatch: [0.8, 0.823] }, // #528c39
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
  // The base camp, and its Hearth Ring (docs/concepts/camp-hub, concept A; layout.ts CAMPFIRE)
  fairy_fountain: { name: 'Fairy Fountain' },
  // The fire ring is ours (docs/concepts/props/fire-ring/build_fire_ring.py): mossy stones, ash and a charred tepee, no
  // flames (hearth.ts adds the animated flame model in the lobby). It replaced Genesis City's Round Fire Pit, whose
  // bright orange rim clashed with the pack.
  fire_ring: { name: 'Fire Ring', copy: 'docs/concepts/props/fire-ring/fire_ring.glb' },
  medium_log: { name: 'Medium Log', id: '36180844-9b8c-49dd-866f-d5c48e9fdf6f' },
  tree_stump: { name: 'Tree Stump', id: 'd3cf58bc-16df-4c4c-9c3a-74f659164363' }, // Genesis City
  woodpile: { name: 'Logs 1', id: '2448c426-7745-4014-965f-1608b7ef90f4' }, // Western
  fairy_dust_barrel: { name: 'Fairy Dust Barrel', id: 'ed8aa130-1fbe-435a-9d79-4c4316639fc6' },
  magic_gemstone_torch: { name: 'Magic Gemstone Torch', id: 'e53ae6eb-9c7e-447d-a7fe-a95329a05233' },
  // Rock for the cliff rim and the far mountains (never under the tiers)
  rock_hudson: { name: 'Rock Hudson' },
  chris_rock: { name: 'Chris Rock' },
  el_cap_stone: { name: 'El Cap Stone' },
  dog_mountain: { name: 'Dog Mountain' },
  // Camp dressing round the Hearth Ring (lookdecor.ts): moss carpets, planting, small rocks, stepping stones and the
  // banner pillars at the path mouth. All on the shared atlas, so no new textures.
  large_green_grass_mound: { name: 'Large Green Grass Mound', swatch: [0.8, 0.856] }, // olive #74903f read mustard: moss #448034
  purple_oyster_plant: { name: 'Purple Oyster Plant' },
  red_leaf_shrub: { name: 'Red Leaf Shrub' },
  tri_spike_grass: { name: 'Tri-Spike Grass' },
  rocky_balboa: { name: 'Rocky Balboa' },
  pete_rock: { name: 'Pete Rock' },
  rock_with_you: { name: 'Rock With You' },
  ancient_stone_path: { name: 'Ancient Stone Path' },
  // Ours (docs/concepts/props/banner-pillar/build_banner_pillar.py): a mossy stone post with a wooden arm toward its
  // -Z and a bright red banner (gold leaf sprig) hanging under it, faces to +-X. The pack's Long Red Banner was maroon
  // and read as a dark strip on the post.
  banner_pillar: { name: 'Banner Pillar', copy: 'docs/concepts/props/banner-pillar/banner_pillar.glb' },
  // The swamp (looks.ts water). In the water: weeping willows by the causeway, dead trees further out, cattails and lily
  // pads where plants stood; on the camp's land, Genesis City trees with real leaf textures instead of the acacias, and
  // grass tufts (lookdecor.ts, the swamp pass). Genesis City items are by id.
  blue_weeping_willow_tree: { name: 'Blue Weeping Willow Tree' },
  violet_weeping_willow_tree: { name: 'Violet Weeping Willow Tree' },
  scary_dead_tree: { name: 'Scary Dead Tree' },
  ominous_dead_tree: { name: 'Ominous Dead Tree' },
  green_birch_tree: { name: 'Green Birch Tree', id: '88b96dee-8658-5c95-9fb9-dfe01fb37b60' },
  round_green_tree: { name: 'Round Green Tree', id: '0ce854f2-35e3-515f-a2c4-0930f3f6b14f' },
  stylized_autumn_tree: { name: 'Stylized Autumn Tree', id: '1ef15495-c505-5d62-a7cd-bb32c70967d1' },
  shore_grass: { name: 'Shore Grass', id: 'e0cbef67-93d4-5254-b2ff-c190a491fe61' },
  lily_pads: { name: 'Lily Pads', id: '5cd05fba-d274-54ee-92d3-35d5bd82c48d' },
  spiky_grass_plant: { name: 'Spiky Grass Plant', id: '9d623309-204c-5ef8-a8c0-e50a50d0fcfc' },
  // (older) lily pads on the water and reeds along the shore
  swamp_lily_pad: { name: 'Swamp Lily Pad' },
  two_spiked_grass: { name: 'Two-Spiked Grass' }
}

/**
 * The Creator Hub's tileable ground textures (the "Ground" items), copied to assets/textures/fantasy/<key>.jpg. The
 * garden tiles Mossy Keystone over the pads and the scene floor, and Grey Flagstone on the stepped rock under a
 * meshed pad (the Terrace).
 */
export const FANTASY_FLOORS = {
  mossy_keystone: { name: 'Mossy Keystone', file: 'Floor_Rock_04.jpg' },
  grey_flagstone: { name: 'Grey Flagstone', file: 'Floor_Rock_03.jpg' }
} as const
export type FloorKey = keyof typeof FANTASY_FLOORS

/**
 * Textures tools/make-camp.mjs's models use, from any Creator Hub pack: fetch-fantasy copies each `file` of the asset
 * `name` in `pack` to assets/models/fantasy/<out>, next to the models that name it.
 */
export const CAMP_TEXTURES = {
  // Decentraland's own stylised grass (the Genesis City "Bermuda Grass" ground), tiled over the camp's land.
  grass: { pack: 'Genesis City', name: 'Bermuda Grass', file: 'Floor_Grass01.png.png', out: 'camp_grass.png' }
} as const
