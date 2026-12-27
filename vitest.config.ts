import { defineConfig } from 'vitest/config';

// Unit and property tests for Anu. The website's browser tests are in apps/website/tests/smoke (Playwright).
export default defineConfig({
  test: {
    include: ['packages/*/test/**/*.test.ts', 'apps/*/test/**/*.test.ts'],
    // These only say when to give up on something that never comes. The usual 5 s and 1 s are too short on a busy computer:
    // some tests start two other programs. How fast Anu has to be is checked inside the tests.
    testTimeout: 30_000,
    expect: { poll: { timeout: 10_000 } },
  },
});
