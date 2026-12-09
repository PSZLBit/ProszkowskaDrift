import { defineConfig } from 'vite';

// The game is a fullscreen browser page served on the laptop (D-43). Phaser is
// added with the render slice (P5); this config only builds the TypeScript.
export default defineConfig({
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
  },
});
