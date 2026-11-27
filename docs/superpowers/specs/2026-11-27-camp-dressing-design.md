# Camp dressing: fill in round the Hearth Ring

## Why

The Hearth Ring (docs/concepts/camp-hub, concept A) is built, but the area round it is bare paving up to the crags. The
concept image shows the ring sitting in moss and grass, framed by flowering bushes, ferns, boulders and trees, with
stepping stones and banner pillars toward the path. Goal: the camp reads as a sheltered, lived-in spot before the climb.

## Goals / non-goals

- Goals: moss ground under and round the ring; a planted edge between the ring and the crags (south) and to the west;
  two acacias behind the ring; stepping stones from the ring's open east side to the plaza; two stone pillars with
  red banners flanking the path mouth, outside the torches.
- Non-goals: ivy on the crags (expensive, little gain); the east strip (x 55-78); any gameplay or sitting change;
  the crystals and vines (left as they are for now).
- Anti-goals: blocking the spawn -> path line, the plaza (x 42-54, z -9..-1), the seats or the ring's open east
  mouth; drifting from the Fantasy pack style; reshuffling existing decoration (hand edits, the cliff rim).

## Constraints

- Triangle budget: looks.test.ts caps the level at 336k (80 % of 420k incl. the fight's 35k). Spend about 12-15k.
- Decoration never collides (lookdecor.ts rules); decor.test.ts rules apply (inside scene, keep-outs, etc.).
- Fantasy pack only: every new model uses the shared palette atlas, so no new textures.

## Approaches

1. **Fantasy-pack props placed in lookdecor.ts (chosen).** Flattened Large Green Grass Mounds as moss carpets,
   shrubs, grass tufts, small rocks, Ancient Stone Path stones, Small Stone Pillar + Long Red Banner. Cheap, same
   atlas, no tooling change beyond listing them in fantasy.ts.
2. A grass ground texture (Genesis City Bermuda/Centipede Grass) as a plane under the camp. Near-zero triangles, but
   a second visual style and a new texture; the mossy keystone floor would show a hard edge.
3. A custom camp ground mesh. Best control, but new tooling for a decoration pass.

## Design

- New models in fantasy.ts: large_green_grass_mound, purple_oyster_plant, red_leaf_shrub, tri_spike_grass,
  rocky_balboa, pete_rock, rock_with_you, ancient_stone_path, small_stone_pillar, long_red_banner.
- lookdecor.ts: a "camp dressing" block appended at the end of the camp section, using its **own seeded random**
  so the main sequence (forest path, cliff rim) and existing ids keep their placements.
- Keep-outs inside the block: seat ring r + 1 m round the fire, the ring's east mouth (+-60 deg), the plaza, the
  path, the fountain, woodpile, barrel and mushrooms.

Left to the builder: exact positions and scales, tuned by looking in the client; fine-tuning later via the Creator
Hub round trip.
