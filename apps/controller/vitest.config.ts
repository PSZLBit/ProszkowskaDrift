import { defineConfig, mergeConfig } from 'vitest/config';
import viteConfig from './vite.config';

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      name: 'controller',
      environment: 'happy-dom',
      include: ['tests/**/*.test.{ts,tsx}'],
    },
  }),
);
