import { defineConfig } from '@playwright/test';

// Starts the real app, so it needs a screen. Run it with `npm run test:desktop`, after `npm run build -w @anu/desktop`.
export default defineConfig({ testDir: 'e2e', timeout: 30_000, workers: 1, reporter: 'list', outputDir: 'test-results' });
