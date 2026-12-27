import { defineConfig, devices } from '@playwright/test';

const PORT = 3000;

export default defineConfig({
  testDir: 'tests',
  // Generous: the first run after a code change can be slow while Vite recompiles.
  // Back to 30 s in #18b, now that only the 3D tests wait for the 3D engine (E15).
  timeout: 30_000,
  expect: { timeout: 5_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  // On GitHub the failed tests are also named on the pull request.
  reporter: [['list'], ['html', { open: 'never' }], ...(process.env.CI ? [['github']] : [])],

  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },

  projects: [
    {
      name: 'chrome',
      use: {
        ...devices['Desktop Chrome'],
        // Use the locally installed Google Chrome instead of downloading a browser.
        channel: 'chrome',
        launchOptions: {
          // Headless Chrome has no GPU; allow software WebGL so the 3D viewer can start.
          args: ['--enable-unsafe-swiftshader'],
        },
      },
    },
  ],

  webServer: {
    command: `npm run website -- --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 30_000,
  },
});
