/**
 * Vitest Configuration
 *
 * Test runner config for unit and integration tests.
 * Uses jsdom environment for React component tests.
 *
 * Sprint: S1.11 — Phase 1 Integration & QA
 * @see docs/12-TESTING-STRATEGY.md
 */

import react from '@vitejs/plugin-react';
import { resolve } from 'path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': resolve(__dirname, './src'),
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/__tests__/setup.ts'],
    include: ['src/**/*.{test,spec}.{ts,tsx}'],
    exclude: ['node_modules', '.next', 'dist'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'text-summary', 'lcov'],
      include: ['src/lib/**', 'src/config/**'],
      exclude: ['src/lib/supabase/**', 'src/lib/firebase/**', 'src/**/*.d.ts', 'src/**/index.ts'],
      thresholds: {
        statements: 50,
        branches: 50,
        functions: 50,
        lines: 50,
      },
    },
  },
});
