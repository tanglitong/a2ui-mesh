import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    fileParallelism: false,
    coverage: {
      enabled: true,
      // Demo applications are integration fixtures with their own deterministic
      // package tests and three-service E2E gate. Keep the global unit-coverage
      // threshold focused on reusable/runtime packages instead of counting
      // executable composition roots and React demo wiring as uncovered library
      // branches.
      exclude: [
        'apps/demo-business-api/src/**',
        'apps/demo-gateway/src/**',
        'apps/react-demo/src/**',
      ],
      include: ['apps/*/src/**/*.ts', 'packages/*/src/**/*.ts'],
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      thresholds: {
        branches: 80,
        functions: 85,
        lines: 85,
        statements: 85,
      },
    },
    environment: 'node',
    include: [
      'tests/**/*.test.{ts,tsx}',
      'apps/*/src/**/*.test.{ts,tsx}',
      'packages/*/src/**/*.test.{ts,tsx}',
    ],
    passWithNoTests: false,
    restoreMocks: true,
  },
});
