import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

const GAMES_DIR = path.join(import.meta.dirname, '../../games');
const REGISTRY_ID = 'virtual:controller-registry';

/**
 * Generates lazy imports for every custom controller entry named in a game
 * manifest, so each custom pad is its own chunk and layout games add nothing.
 * Manifests are validated by the Worker catalog; here only the entry is read.
 */
function controllerRegistry(): Plugin {
  return {
    name: 'pd-controller-registry',
    resolveId: (id) => (id === REGISTRY_ID ? `\0${REGISTRY_ID}` : undefined),
    load(id) {
      if (id !== `\0${REGISTRY_ID}`) {
        return undefined;
      }
      const lines: string[] = [];
      for (const game of readdirSync(GAMES_DIR, { withFileTypes: true })) {
        if (!game.isDirectory()) {
          continue;
        }
        const manifestPath = path.join(GAMES_DIR, game.name, 'manifest.json');
        this.addWatchFile(manifestPath);
        const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
          id: string;
          controller?: { kind?: string; entry?: string };
        };
        const entry = manifest.controller?.kind === 'custom' ? manifest.controller.entry : undefined;
        if (entry && !entry.split(/[\\/]/).includes('..')) {
          const file = path.join(GAMES_DIR, game.name, entry).replaceAll('\\', '/');
          lines.push(`  ${JSON.stringify(`${manifest.id}/${entry}`)}: () => import(${JSON.stringify(file)}),`);
        }
      }
      return `export default {\n${lines.join('\n')}\n};\n`;
    },
  };
}

// The controller builds into the Worker's Static Assets under /play/ and is
// served for /j/<code> (D-60). Hashed file names make the assets immutable.
export default defineConfig({
  base: '/play/',
  plugins: [controllerRegistry()],
  define: { __APP_VERSION__: JSON.stringify(version) },
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  build: {
    outDir: '../worker/public/play',
    emptyOutDir: true,
    target: 'es2022',
  },
});
