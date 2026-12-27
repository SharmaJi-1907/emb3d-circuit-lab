import { defineConfig, devices } from '@playwright/test';

const VITE = '../../node_modules/.bin/vite';

/** The window on its own, with the stand-in simulator, built and served with the desktop app's security rules. */
export default defineConfig({
  testDir: 'e2e',
  outputDir: 'test-results',
  timeout: 20_000,
  expect: { timeout: 5_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  // On GitHub the failed tests are also named on the pull request.
  reporter: process.env.CI ? [['list'], ['github']] : [['list']],
  use: {
    ...devices['Desktop Chrome'],
    channel: 'chrome',
    baseURL: 'http://localhost:3100/dev/',
    viewport: { width: 1366, height: 768 },
    colorScheme: 'dark',
    screenshot: 'only-on-failure',
    // Without this, Chrome on a computer without a graphics card may refuse 3D altogether.
    launchOptions: { args: ['--enable-unsafe-swiftshader'] },
  },
  webServer: {
    command: `${VITE} build && ${VITE} preview`,
    url: 'http://localhost:3100/dev/index.html',
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
