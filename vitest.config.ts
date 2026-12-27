import { defineConfig } from 'vitest/config';

// Unit and property tests for Anu. The website's browser tests are in tests/smoke (Playwright).
export default defineConfig({
  test: { include: ['packages/*/test/**/*.test.ts', 'apps/*/test/**/*.test.ts'] },
});
