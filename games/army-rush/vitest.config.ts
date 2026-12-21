import { defineConfig } from 'vitest/config';

// Pure logic runs in Node; the TV screen is covered by the end-to-end test in e2e/ (D-70).
export default defineConfig({
  test: {
    name: 'army-rush',
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
