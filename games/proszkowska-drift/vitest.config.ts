import { defineConfig } from 'vitest/config';

// Game logic tests run in Node; the Phaser scene and the screen module are
// covered by the end-to-end test in e2e/ (H6, D-63).
export default defineConfig({
  test: {
    name: 'proszkowska-drift',
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
