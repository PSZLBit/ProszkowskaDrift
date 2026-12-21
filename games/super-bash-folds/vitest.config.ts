import { defineConfig } from 'vitest/config';

// Pure logic and the vendored engine run in Node; the screen and the phone pad
// in a browser are covered by the end-to-end test in e2e/ (D-68).
export default defineConfig({
  test: {
    name: 'super-bash-folds',
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
