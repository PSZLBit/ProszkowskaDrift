import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    name: 'room-core',
    include: ['tests/**/*.test.ts'],
  },
});
