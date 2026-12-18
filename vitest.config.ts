import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/core/**/*.ts'],
      exclude: ['src/core/types.ts'],
      reporter: ['text', 'lcov'],
      thresholds: {
        lines: 75,
        functions: 80,
        statements: 75,
        branches: 65,
      },
    },
  },
});
