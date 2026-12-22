import { defineConfig } from 'vitest/config';

// Every workspace package is its own Vitest project (H1, D-55).
export default defineConfig({
  test: {
    projects: ['packages/*', 'apps/*', 'games/*'],
  },
});
