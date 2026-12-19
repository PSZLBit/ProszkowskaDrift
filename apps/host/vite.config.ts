import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

const GAMES_DIR = path.join(import.meta.dirname, '../../games');
const CATALOG_ID = 'virtual:game-catalog';

/**
 * Generates the host's game catalog from `games/<id>/manifest.json`: every
 * manifest, plus a lazy import of its `screen` entry (D-61), so each game's
 * screen module is its own chunk. The host validates the manifests with
 * `parseManifest` at runtime, as the Worker catalog does.
 */
function gameCatalog(): Plugin {
  return {
    name: 'pd-game-catalog',
    resolveId: (id) => (id === CATALOG_ID ? `\0${CATALOG_ID}` : undefined),
    load(id) {
      if (id !== `\0${CATALOG_ID}`) {
        return undefined;
      }
      const imports: string[] = [];
      const entries: string[] = [];
      for (const game of readdirSync(GAMES_DIR, { withFileTypes: true })) {
        if (!game.isDirectory()) {
          continue;
        }
        const manifestPath = path.join(GAMES_DIR, game.name, 'manifest.json');
        this.addWatchFile(manifestPath);
        const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as { screen?: unknown };
        const name = `manifest${imports.length}`;
        imports.push(`import ${name} from ${JSON.stringify(manifestPath.replaceAll('\\', '/'))};`);
        const screen = typeof manifest.screen === 'string' ? manifest.screen : undefined;
        const loader =
          screen && !screen.split(/[\\/]/).includes('..')
            ? `() => import(${JSON.stringify(path.join(GAMES_DIR, game.name, screen).replaceAll('\\', '/'))})`
            : 'undefined';
        entries.push(`  { manifest: ${name}, loadScreen: ${loader} },`);
      }
      return `${imports.join('\n')}\nexport default [\n${entries.join('\n')}\n];\n`;
    },
  };
}

// The host page builds into the Worker's Static Assets under /host/ and is
// served for / (D-61), next to the controller under /play/. Hashed file names
// make the assets immutable. A game's screen chunk can be large (Phaser is
// about 1.2 MB minified, D-63); it loads only when that game is hosted, so
// the warning limit is raised to 1.5 MB.
export default defineConfig({
  base: '/host/',
  plugins: [gameCatalog()],
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  build: {
    outDir: '../worker/public/host',
    emptyOutDir: true,
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
  },
});
