# Vendored engine

Source: <https://github.com/blancmathis/Super_Bash_Folds>, commit
`1028a3b739ef54efdcbe5a2ef0ad1714fe569c47`, folder `src/game`, MIT (`LICENSE`).
Its tests are in `tests/engine`.

Local changes (D-68), kept small so a newer upstream version can be merged:

- `assetUrl.ts` is new: upstream `/assets/...` paths become URLs of files that
  Vite bundles from `assets/`. `audio.ts`, `items.ts`, `fighterVisuals.ts`, and
  `characterAssets.ts` use it, and the stage registry imports from `assets/`.
- `characterAssets.ts` imports the 2D animation metadata as JSON instead of a
  build-time define; the atlas status defines and the URL revision are removed.
- `characterAssets.ts` and `render.ts`: `preloadMatch` rejects when the stage or a
  frequently used animation does not load, and requests failed images again in
  the next match. Upstream starts the match without them.
- `render.ts` has no three.js renderer for 3D stages; the only stage is 2D.
- `engine.ts`: an up attack or up special pressed during the jump squat replaces
  the jump, because the pad jumps with the stick (D-73). Test:
  `tests/engine/stickJump.test.ts`.
- Left out: menus, keyboard and gamepad input, settings storage, the content
  tools, and the website.
