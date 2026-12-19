import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

// The controller builds into the Worker's Static Assets under /play/ and is
// served for /j/<code> (D-60). Hashed file names make the assets immutable.
export default defineConfig({
  base: '/play/',
  define: { __APP_VERSION__: JSON.stringify(version) },
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  build: {
    outDir: '../worker/public/play',
    emptyOutDir: true,
    target: 'es2022',
  },
});
