// The switch between the schematic, the 3D breadboard and both. These tests draw 3D, the others start with the schematic alone.
import type { Page } from '@playwright/test';
import { expect as quickExpect, test } from './lab.ts';

// The tests draw 3D without a graphics card, which is slow, and slower still when other tests run beside them.
const expect = quickExpect.configure({ timeout: 60_000 });
test.describe.configure({ timeout: 400_000 });
test.use({ firstView: 'own' });

const box = async (page: Page, selector: string): Promise<{ x: number; y: number; width: number; height: number }> => (await page.locator(selector).boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };

test('the view switch shows the schematic, the 3D breadboard or both, and remembers the choice', async ({ lab, page }) => {
  const views = page.locator('.views');
  // A window this wide starts with both.
  await expect(views).toHaveAttribute('data-view', 'both');
  await expect(page.getByRole('button', { name: 'Both', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(lab.canvas).toBeVisible();
  await expect(page.locator('.bench-place')).toBeVisible();

  // An example stays whole on the page in every view that has the page.
  await lab.example('led');
  const allInSight = async (): Promise<boolean> => {
    const paper = await box(page, '.page-area');
    const places = await Promise.all(([[0, 4], [5, 0], [10, 4], [0, 9]] as const).map((p) => lab.at(p)));
    return places.every((p) => p.x > paper.x && p.x < paper.x + paper.width && p.y > paper.y && p.y < paper.y + paper.height);
  };
  await expect.poll(allInSight).toBe(true);

  // The divider gives one side more room, with the keyboard too.
  const divider = page.getByRole('separator', { name: 'Width of the schematic' });
  const before = (await box(page, '.page-area')).width;
  await divider.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await box(page, '.page-area')).width).toBeGreaterThan(before + 10);
  await expect(divider).toHaveAttribute('aria-valuenow', '48');
  const edge = await box(page, '.divider');
  await page.mouse.move(edge.x + 2, edge.y + 100);
  await page.mouse.down();
  await page.mouse.move(edge.x - 118, edge.y + 100, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => (await box(page, '.page-area')).width).toBeLessThan(before - 40);
  await expect.poll(allInSight).toBe(true);

  await lab.view('bench');
  await expect(lab.canvas).toBeHidden();
  await expect(page.locator('.bench-place')).toBeVisible();
  await expect(divider).toBeHidden();
  await page.reload();
  await expect(views).toHaveAttribute('data-view', 'bench');
  await expect(page.getByRole('button', { name: '3D breadboard', exact: true })).toHaveAttribute('aria-pressed', 'true');

  // Alt+1 is the schematic alone: the breadboard makes room, and the keys go to the page.
  await page.keyboard.press('Alt+1');
  await expect(views).toHaveAttribute('data-view', 'schematic');
  await expect(page.locator('.bench-place')).toBeHidden();
  await expect(lab.canvas).toBeFocused();
  await expect(page.locator('[aria-live]')).toContainText('View: schematic');
});

test('a narrow window starts with the schematic alone', async ({ lab, page }) => {
  await page.setViewportSize({ width: 1024, height: 640 });
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.locator('.views')).toHaveAttribute('data-view', 'schematic');
  await expect(lab.canvas).toBeVisible();
  // Everything of the frame is still inside the window.
  const outside = await page.evaluate(() => [...document.querySelectorAll('.top button, .screens button, .status > *, .tool-row button, .drawer-tabs button')].filter((el) => el.checkVisibility()).filter((el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && (r.left < 0 || r.top < 0 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5);
  }).map((el) => el.textContent || el.getAttribute('aria-label')));
  expect(outside).toEqual([]);
});
