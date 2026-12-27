import { expect, test } from './lab.ts';

test('the Learn screen shows every example as a card with its own drawing, and Open puts it on the page', async ({ lab, page }) => {
  await lab.screen('Learn').click();
  await expect(page.getByRole('heading', { name: 'Learn', exact: true })).toBeFocused();
  await expect(page.getByRole('heading', { name: 'Your first circuit in 1 minute' })).toBeVisible();
  const cards = page.locator('.lesson');
  expect(await cards.count()).toBeGreaterThanOrEqual(15);
  const wrong = await cards.evaluateAll((all) =>
    all.flatMap((card) => {
      const name = card.querySelector('h3')?.textContent ?? '?';
      const picture = card.querySelector<SVGSVGElement>('svg.example-picture');
      const drawn = [...(picture?.querySelectorAll<SVGPathElement>('path') ?? [])].filter((path) => path.getTotalLength() > 2 && getComputedStyle(path).stroke !== 'none');
      const box = picture?.getBoundingClientRect();
      return [
        drawn.length < 2 && `${name}: no drawing`,
        (!box || box.width < 100 || box.height < 60) && `${name}: the picture has no room`,
        card.querySelectorAll('[data-example]').length !== 1 && `${name}: not exactly one Open button`,
        !card.querySelector('.level')?.textContent && `${name}: no level`,
        !card.querySelector('.lesson-learn')?.textContent?.startsWith('You learn: ') && `${name}: does not say what is learned`,
      ].filter(Boolean);
    }),
  );
  expect(wrong).toEqual([]);
  // Each Open button says which example it opens.
  await expect(page.getByRole('button', { name: 'Open the example Light an LED' })).toBeVisible();

  await lab.example('led');
  await expect(lab.canvas).toBeVisible();
  await lab.counts(4, 4);
  await expect(page.locator('.welcome')).toBeHidden();
});

test('the Learn screen can be used with the keyboard alone', async ({ lab, page }) => {
  await lab.screen('Learn').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Learn', exact: true })).toBeFocused();
  const open = page.locator('[data-example="divider"]');
  await open.focus();
  await expect(open).toBeFocused();
  await page.keyboard.press('Enter');
  await lab.counts(4, 4);
  await expect(lab.canvas).toBeVisible();
});

test('an empty page welcomes with three choices, and "Start empty" is remembered', async ({ lab, page }) => {
  const card = page.locator('.welcome');
  await expect(card.getByRole('heading', { name: 'Welcome to Anu' })).toBeVisible();
  await expect(card.locator('[data-welcome]')).toHaveText([/^Start empty/, /^Open an example/, /^Take the tour/]);
  await expect(card.locator('.welcome-hint')).toBeHidden();
  // All of it is inside the page's area, and so can be clicked.
  const inside = await card.evaluate((el) => {
    const [c, area] = [el.getBoundingClientRect(), el.parentElement!.getBoundingClientRect()];
    return c.left >= area.left && c.right <= area.right && c.top >= area.top && c.bottom <= area.bottom && el.scrollHeight <= el.clientHeight + 1;
  });
  expect(inside).toBe(true);

  await card.locator('[data-welcome=examples]').click();
  await expect(page.getByRole('heading', { name: 'Learn', exact: true })).toBeVisible();
  await lab.screen('Design').click();

  await card.locator('[data-welcome=empty]').click();
  await expect(card.locator('.welcome-hint')).toHaveText('Drag a part from the left onto this page.');
  await expect(card.locator('.welcome-full')).toBeHidden();
  // The keys go to the page now.
  await expect(lab.canvas).toBeFocused();

  await page.reload();
  await expect(lab.canvas).toHaveAttribute('data-view', /,/);
  await expect(card.locator('.welcome-hint')).toHaveText('Drag a part from the left onto this page.');
  await expect(card.locator('.welcome-full')).toBeHidden();
  // The one line takes no click away from the page: a part can be put down right under it, and then it goes.
  await lab.place('resistor', [0, 0]);
  await lab.counts(1, 0);
  await expect(card).toBeHidden();
});

test('the tour walks round the window, stays inside it, and Esc ends it', async ({ lab, page }) => {
  const start = page.locator('[data-welcome=tour]');
  await start.click();
  const tour = page.getByRole('dialog', { name: 'Tour' });
  const [next, ring] = [tour.locator('[data-tour=next]'), page.locator('.tour-ring')];
  await expect(tour).toContainText('Step 1 of');
  const steps = Number((await tour.locator('.tour-count').textContent())!.split(' of ')[1]);
  expect(steps).toBeGreaterThanOrEqual(5);
  const titles = new Set<string>();
  for (let step = 1; step <= steps; step++) {
    await expect(tour.locator('.tour-count')).toHaveText(`Step ${step} of ${steps}`);
    await expect(next).toBeFocused();
    await expect(next).toHaveText(step < steps ? 'Next' : 'Done');
    titles.add((await tour.getByRole('heading').textContent())!);
    // The card and the ring have arrived, and both are whole inside the window.
    await expect
      .poll(() =>
        page.evaluate(async () => {
          await Promise.allSettled(document.getAnimations().map((a) => a.finished));
          return ['.tour', '.tour-ring'].map((name) => {
            const r = document.querySelector(name)!.getBoundingClientRect();
            return r.width > 20 && r.height > 20 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
          });
        }),
      )
      .toEqual([true, true]);
    if (step < steps) await page.keyboard.press('Enter');
  }
  expect(titles.size, 'every step is about something else').toBe(steps);
  await tour.locator('[data-tour=back]').click();
  await expect(tour.locator('.tour-count')).toHaveText(`Step ${steps - 1} of ${steps}`);
  await next.click();
  await next.click();
  await expect(tour).toBeHidden();
  await expect(ring).toBeHidden();
  await expect(start).toBeFocused();

  // Again, and out with Esc: nothing else reacts to that key.
  await lab.place('resistor', [0, 4]);
  await lab.click([0, 4]);
  await lab.screen('Learn').click();
  await page.locator('[data-learn=tour]').click();
  await expect(tour).toContainText('Step 1 of');
  await expect(lab.canvas).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(tour).toBeHidden();
  await expect(page.locator('.tour-ring')).toHaveCount(0);
  await expect(lab.canvas).toBeFocused();
  // The resistor is still picked: Esc ended the tour only.
  await expect(page.locator('.inspector')).toContainText('Resistor');
});
