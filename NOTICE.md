# Licence notes

The code and the team's own assets are under the [MIT licence](LICENSE). The notes below explain which files
the licence does and doesn't cover.

## Third-party assets in `assets/`

These keep their own licences (CC0 and SIL OFL 1.1). Every file is listed with its source and author in
[`assets/CREDITS.md`](assets/CREDITS.md).

## The team's own assets

The MIT licence covers the team's own assets: models, animations, cinematics, HUD art and generated sounds.
Some of them were made with AI tools; [`assets/CREDITS.md`](assets/CREDITS.md) marks which ones.

## Decentraland Creator Hub assets (not in this repository)

These assets are **not** part of this repository and are **not** covered by the MIT licence.

The Decentraland scene uses models and a ground texture from the Decentraland Creator Hub asset packs (the
"Fantasy" pack, by the Decentraland Foundation). They are not committed here. At build time,
`tools/fetch-fantasy.mjs` downloads them from Decentraland's own content server (builder-items.decentraland.org,
the same files the Creator Hub adds to a scene) into `assets/models/fantasy/` and `assets/textures/fantasy/`. Both
folders are git-ignored. The files are deployed with the scene to its Decentraland World and used only inside
Decentraland, as the Creator Hub intends. They remain the property of the Decentraland Foundation under
Decentraland's terms.

This repository holds only:

- our code that names, places and fetches them (`shared/src/spire/fantasy.ts` and `lookdecor.ts`);
- the sizes it measured from them (`shared/src/spire/fantasyglb.ts`).
