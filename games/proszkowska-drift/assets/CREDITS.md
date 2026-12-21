# Asset Credits

This file records the source and licence of project assets, including
third-party assets used by the game and first-party assets used by the
documentation. Update it whenever an asset is added or replaced. It moved here
from `game/assets/CREDITS.md` when the local stack was removed (D-67).

## Parking Lot Top-Down Pixel Art Tileset ("Large Parking Lot")

- Author: Cute SCKR — <https://comshadow.itch.io>
- Source: <https://comshadow.itch.io/parking-lot-top-down-pixel-art-tileset>
- Licence: purchased copy. The itch.io terms allow personal and commercial use
  in game projects, prohibit reselling or redistributing the assets as
  standalone resources, and state that attribution is appreciated but not
  required.
- Intended use: sheets B-01, B-03, and B-05 render the map and the cars of the hosted game (D-48, D-63). The earlier Godot client used all eight tiles; it was removed in D-67.
- AI disclosure: the itch.io page marks the pack as AI-assisted.
- Files: `games/proszkowska-drift/assets/Large Parking Lot/*.png`, eight tiles.
  The folder is not committed to Git (D-34); each team member obtains the
  purchased copy and places it there locally.
- Repository policy: `/games/proszkowska-drift/assets/Large Parking Lot/` is
  ignored by `.gitignore` because the purchase terms prohibit redistributing the
  assets as standalone resources. Do not remove the ignore rule or force-add the
  files. Hosting the art for the deployed game is tracked in #129 and needs a
  licence check first.
- Purchase record: held by the project team. Do not commit receipts or personal
  data.
- Placeholder atlases: `games/proszkowska-drift/assets/placeholders/large_parking_lot/`
  contains original project-created placeholder sheets (B-01, B-03, B-05) with
  the same pixel dimensions and 48×48 grid as the purchased files, so frame
  coordinates are identical. They are committed so fresh clones and CI build
  (D-39).
- Hosted game (D-48, D-63): `games/proszkowska-drift/src/render/artUrls.ts`
  picks the sheets from the purchased folder at build time when it is installed
  locally, and the placeholders otherwise. Cloudflare Workers Builds builds from
  Git, so the deployed host page has only the placeholders. A local
  `npm run build` with the pack puts the purchased sheets into
  `apps/worker/public/host/` (gitignored); do not deploy that build by hand,
  publish it, or share it.

## Project Logo and Banner

- Source: original assets created for this project by the repository owner for
  PR #79.
- Licence: project-owned. These files are not third-party assets and are not
  redistributed as standalone resources.
- AI disclosure: no AI tools were used to create these assets.
- Files: `documentation/assets/banner.png`, `documentation/assets/logo.png`, and
  `documentation/img/favicon.ico` (derived from the logo). The Android
  launcher icons that were derived from them were removed with
  `controller-android/` (D-67).

## Pending provenance

These files of the retired Godot client predate this record and still need
source and licence details; see issue #35. They were removed from the working
tree in D-67 and remain in Git history (`game/assets/` before that commit). Do
not reuse them before their provenance is recorded:

- `game/assets/2D_TOPDOWN_PIXELART_CARS.png`
- `game/assets/image_2024-03-02_131934629.png`
