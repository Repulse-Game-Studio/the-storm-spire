# Art to-do: primitives and missing effects

Everything in the Decentraland build that still draws as a plain box, sphere or cylinder, or has a sound with little
or nothing to see. The boss, Shardlings, decor, videos and the boss attack effects are done and not listed.
Pads, vents, runes and strike discs recolour in play, so a model for them needs a glow node the game can tint
(`GltfNodeModifiers`, as `sentinel.ts` and `adds.ts` do).

## Player and wisp (seen the most, do first)

- [x] **Wisp companion**: one Blender model per path (Sun Sprite, Astrolabe Lantern, Lantern Moth; `docs/concepts/wisp/`)
  with `idle` and `fire` clips, hatched out of the Ember Bud (level 1) by its `open` clip. Check in the client: the facing, the fire
  clip's timing against the bolt, and the size at the shoulder
- [ ] **Grounding Ward (F)**: one tinted sphere (`player.ts:186`)
- [ ] **Gale Dash (1)**: an 8-cube ember burst at the feet, no wind or streak (`player.ts:749`)
- [ ] **Slipstream trail**: a row of glowing spheres (`player.ts:189`)
- [ ] **Wisp bolt "Prism crystal"**: a glowing cube under the comet planes (`player.ts:166`)

## Gameplay pieces

- [x] **Updraft vents**: Blender model (`docs/concepts/props/vent/`) with a tintable glow node. A wind sleeve,
  debris and a burst of strokes rise out of it. Check in the client: the sleeve's scroll direction, inside view, fade
- [ ] **Strike target discs** (Lightning, Skyfall): two flat cylinders (`bolts.ts:47`, `skyfall.ts:32`)
- [ ] **Shardling fuse disc**: a flat cylinder (`adds.ts:67`)
- [ ] **Runes**: two glowing cylinders and box beacons (`level.ts:249`)
- [ ] **Gate beam**: a glowing cylinder (the updraft guide pillars are removed) (`guide.ts:45`)
- [ ] **Potion light**: a translucent box over the bottle (`potions.ts:31`)
- [ ] **Tier charging**: pads only flicker orange then red, no crackle sparks or arcs (`level.ts:123`)

## Arena

- [ ] **Shelter roofs and steel trim**: boxes (`level.ts:94`)
- [ ] **Lightning flashes at the scene edge**: two big glowing boxes (`level.ts:362`)
- [ ] **Cliff rim and ground**: boxes (`level.ts:328`)
- [ ] **Placeholders**: `assets/sky/sky.png`, `assets/textures/floor.png`, `assets/models/marker.glb`
  (`tools/generate-placeholder-assets.mjs`)

## Moments with sound but thin visuals

- [ ] **Wash-back fall**: a screen fade only
- [ ] **Level-up, potion pickup, Shardling death**: small primitive bursts (`fx.ts` `rise`, `glassBurst`) instead of
  `shared/src/spire/fx.ts` particle recipes

## HUD

- [ ] **Glyphs** `*`, `<>`, `^` are ASCII placeholders (`GLYPH` in `shared/src/spire/onboarding.ts`)

## Not started

- [ ] **Web build**: shows the arena only; none of the fight effects exist there yet
