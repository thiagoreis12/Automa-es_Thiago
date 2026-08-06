import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

const r = (p: string): string => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@config': r('./src/config'),
      '@services': r('./src/services'),
      '@utils': r('./src/utils'),
      '@pages': r('./src/pages'),
      '@browser': r('./src/browser'),
    },
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.test.ts'],
    exclude: ['node_modules', 'dist', 'tests/e2e'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'lcov'],
      reportsDirectory: './coverage',
      exclude: [
        'node_modules',
        'dist',
        'tests',
        '**/*.test.ts',
        '**/*.spec.ts',
        'vitest.config.ts',
        'playwright.config.ts',
      ],
    },
    testTimeout: 10000,
    hookTimeout: 10000,
  },
});
