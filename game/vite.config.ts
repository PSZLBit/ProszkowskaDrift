import { defineConfig } from 'vite';

// The game is a fullscreen browser page served on the laptop (D-43). Phaser ships
// as one bundle of about 1.2 MB minified; the page runs locally, so the default
// 500 kB warning is raised to 1.5 MB.
export default defineConfig({
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    chunkSizeWarningLimit: 1500,
  },
});
