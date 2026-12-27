// Pictures of every screen in both themes, to look at. They prove nothing by themselves; the checks are in the other files.
import type { Page } from '@playwright/test';
import { expect, test } from './lab.ts';

// Half of the pictures show 3D, drawn without a graphics card.
test.describe.configure({ timeout: 400_000 });
test.use({ firstView: 'own' });

const shot = (page: Page, name: string): Promise<Buffer> => page.screenshot({ path: `${process.env.ANU_SHOTS ?? 'test-results/shots'}/${name}.png` });

const SIZES = [
  [1366, 768],
  [1920, 1080],
] as const;

for (const theme of ['dark', 'light'] as const) {
  for (const [width, height] of SIZES) {
    test(`pictures: ${theme} at ${width} × ${height}`, async ({ lab, page }) => {
      const name = (what: string): string => `design-${what}-${theme}-${width}`;
      await page.setViewportSize({ width, height });
      if (theme === 'light') await lab.command('theme').click();
      await lab.view('schematic');
      await shot(page, name('1-welcome'));
      await lab.example('uno-knob');
      await lab.power(true);
      await lab.click([-13, 3]);
      await expect(page.locator('.inspector')).toBeVisible();
      await shot(page, name('2-schematic'));
      await page.locator('[data-card=pins]').click();
      await lab.drawer('scope');
      await shot(page, name('3-pins-scope'));
      await page.locator('[data-card=sheet]').click();
      await lab.drawer('warnings');
      await shot(page, name('4-sheet-warnings'));
      await page.locator('[data-drawer=warnings]').click();
      await lab.view('both');
      await shot(page, name('5-both'));
      await lab.view('bench');
      await shot(page, name('6-bench'));
      await lab.view('schematic');
      await lab.screen('Learn').click();
      await expect(page.locator('.learn h1')).toBeVisible();
      await shot(page, name('7-learn'));
      await lab.screen('Library').click();
      await shot(page, name('8-library'));
      await lab.openCode();
      await shot(page, name('9-code'));
      await lab.screen('Ask').click();
      await shot(page, name('10-ask'));
    });
  }
}

test('pictures: the smallest window, 1024 × 640', async ({ lab, page }) => {
  await page.setViewportSize({ width: 1024, height: 640 });
  await lab.example('uno-knob');
  await lab.click([-13, 3]);
  await expect(page.locator('.inspector')).toBeVisible();
  await lab.drawer('scope');
  await shot(page, 'design-small-schematic-dark-1024');
  await lab.view('both');
  await shot(page, 'design-small-both-dark-1024');
});

test('pictures: Both with the running light in dark and light, Learn, Library, Code, and the top bar at 1093 px', async ({ lab, page }) => {
  const patient = { timeout: 60_000 };
  await lab.example('uno-chaser');
  await lab.view('both');
  await expect(page.locator('.bench')).toHaveAttribute('data-state', 'ready', patient);
  await lab.command('power').click();
  await expect(page.getByRole('switch', { name: 'Power' })).toHaveAttribute('aria-checked', 'true', patient);
  await shot(page, 'last-1-both-dark');
  await lab.command('theme').click();
  await shot(page, 'last-2-both-light');
  await lab.command('theme').click();
  await lab.screen('Learn').click();
  await expect(page.locator('.learn h1')).toBeVisible();
  await shot(page, 'last-3-learn');
  await lab.screen('Library').click();
  await shot(page, 'last-4-library');
  await lab.openCode();
  await shot(page, 'last-5-code');
  await page.setViewportSize({ width: 1093, height: 614 });
  await lab.screen('Design').click();
  await lab.view('schematic');
  await lab.click([0, 0]);
  await shot(page, 'last-6-design-1093');
});
