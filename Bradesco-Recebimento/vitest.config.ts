import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

const r = (p: string): string => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  // Espelha os path aliases do tsconfig para o vitest resolver os imports @xxx
  resolve: {
    alias: {
      '@database': r('./src/database'),
      '@services': r('./src/services'),
      '@config': r('./src/config'),
      '@utils': r('./src/utils'),
      '@pages': r('./src/pages'),
      '@types': r('./src/types'),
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
        'playwright.config.ts'
      ],
      thresholds: {
        statements: 50,
        branches: 50,
        functions: 50,
        lines: 50
      }
    },
    testTimeout: 10000,
    hookTimeout: 10000
  }
});
