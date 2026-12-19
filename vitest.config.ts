import { defineConfig } from 'vitest/config';

// Every workspace package is its own Vitest project (H1, hosted-platform-plan.md).
export default defineConfig({
  test: {
    projects: ['packages/*', 'apps/*', 'games/*'],
  },
});
