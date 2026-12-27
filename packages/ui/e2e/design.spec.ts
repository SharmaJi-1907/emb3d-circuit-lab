// The Design screen's own pieces: the parts panel, the drawer, the card of what is picked and the status bar. The view switch is in views.spec.ts.
import type { Page } from '@playwright/test';
import { expect, test } from './lab.ts';

const box = async (page: Page, selector: string): Promise<{ x: number; y: number; width: number; height: number }> => (await page.locator(selector).boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };

test('the parts panel: chips for the categories, search and tiles', async ({ lab, page }) => {
  const tiles = page.locator('.library [data-part]:visible');
  const all = await tiles.count();
  expect(all).toBeGreaterThan(20);
  const chip = (name: string) => page.getByRole('group', { name: 'Categories' }).getByRole('button', { name, exact: true });
  await expect(chip('All')).toHaveAttribute('aria-pressed', 'true');

  // One category at a time.
  await chip('Sensors').click();
  await expect(chip('Sensors')).toHaveAttribute('aria-pressed', 'true');
  await expect(chip('All')).toHaveAttribute('aria-pressed', 'false');
  const shown = await tiles.count();
  expect(shown).toBeGreaterThan(0);
  expect(shown).toBeLessThan(all);
  await expect(page.locator('.library section:visible h3')).toHaveText(['Sensors']);
  await expect(lab.part('resistor')).toBeHidden();

  // A word is looked for everywhere, whatever chip was on.
  await page.getByLabel('Search parts').fill('ohm');
  await expect(chip('All')).toHaveAttribute('aria-pressed', 'true');
  await expect(lab.part('resistor')).toBeVisible();
  await page.getByLabel('Search parts').fill('zzzz');
  await expect(page.locator('.library .none')).toBeVisible();
  await expect(tiles).toHaveCount(0);
  await page.getByLabel('Search parts').fill('');
  await expect(tiles).toHaveCount(all);

  // Every tile has a name, a picture or its symbol, and one line about it for a screen reader.
  const bare = await tiles.evaluateAll((list) => list.filter((el) => !el.querySelector('.part-picture :is(svg, img)') || !el.textContent?.trim() || !el.getAttribute('aria-description')).map((el) => el.getAttribute('data-part')));
  expect(bare).toEqual([]);
  // The tiles stand three in a row, and the search and the chips leave room for three rows of them at least.
  const tops = await tiles.evaluateAll((list) => list.slice(0, 4).map((el) => Math.round(el.getBoundingClientRect().top)));
  expect(tops[0]).toBe(tops[2]);
  expect(tops[3]).toBeGreaterThan(tops[0]!);
  const [panel, third] = [await box(page, '.library'), (await tiles.nth(8).boundingBox())!];
  expect(third.y + third.height).toBeLessThan(panel.y + panel.height);
  // The chips are one row. One that is out of sight comes when it is asked for.
  const chipTops = await page.locator('.chips .chip').evaluateAll((list) => new Set(list.map((el) => Math.round(el.getBoundingClientRect().top))).size);
  expect(chipTops).toBe(1);
  await chip('Boards').click();
  const [row, last] = [await box(page, '.chips'), (await chip('Boards').boundingBox())!];
  expect(last.x + last.width).toBeLessThanOrEqual(row.x + row.width + 1);
  await expect(page.locator('.library section:visible h3')).toHaveText(['Boards']);
  await chip('All').click();
  await expect(tiles).toHaveCount(all);
});

test('the parts panel with the keyboard, and what was used lately', async ({ lab, page }) => {
  const tiles = page.locator('.library [data-part]:visible');
  // The grid is one Tab stop; the arrow keys walk through it, and Enter picks up the part.
  await lab.canvas.focus();
  await page.keyboard.press('/');
  await expect(page.getByLabel('Search parts')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(tiles.first()).toBeFocused();
  await expect(page.locator('.part-tip')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(tiles.nth(1)).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(tiles.nth(4)).toBeFocused();
  expect(await page.locator('.library .part[tabindex="0"]').count()).toBe(1);
  const type = await tiles.nth(4).getAttribute('data-part');
  await page.keyboard.press('Enter');
  await expect(lab.canvas).toHaveAttribute('data-mode', 'place');
  await expect(lab.canvas).toBeFocused();
  await page.keyboard.press('Enter');
  await lab.counts(1, 0);
  await page.keyboard.press('Escape');

  // What was used comes first next time, also after a restart.
  await expect(page.locator(`[data-recent="${type}"]`)).toBeVisible();
  await page.reload();
  await expect(page.locator(`[data-recent="${type}"]`)).toBeVisible();
  // Dragging from there works like from the list.
  const from = await box(page, `[data-recent="${type}"]`);
  await page.mouse.move(from.x + 20, from.y + 20);
  await page.mouse.down();
  await lab.point([3, 3], 5);
  await page.mouse.up();
  await expect(lab.canvas).toHaveAttribute('data-mode', 'idle');
});

test('the drawer: one instrument at a time, shut until it is needed', async ({ lab, page }) => {
  const tab = (id: string) => page.locator(`[data-drawer="${id}"]`);
  const panes = page.locator('.drawer-pane:visible');
  await expect(panes).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Oscilloscope' })).toHaveAttribute('aria-selected', 'false');
  const paper = (await box(page, '.page-area')).height;

  await tab('scope').click();
  await expect(tab('scope')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('img', { name: 'Oscilloscope screen' })).toBeVisible();
  await expect.poll(async () => (await box(page, '.page-area')).height).toBeLessThan(paper - 100);

  // The arrow keys go along the tabs; Enter opens the one with the focus.
  await tab('scope').focus();
  await page.keyboard.press('ArrowRight');
  await expect(tab('serial')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(tab('serial')).toHaveAttribute('aria-selected', 'true');
  await expect(panes).toHaveCount(1);
  await expect(page.locator('#drawer-serial')).toContainText(/board/i);
  await tab('warnings').click();
  await expect(page.locator('#drawer-warnings')).toContainText('Switch the power on, and Anu checks the circuit for mistakes.');

  // Kept over a restart. The tab in front shuts the drawer again.
  await page.reload();
  await expect(tab('warnings')).toHaveAttribute('aria-selected', 'true');
  await tab('warnings').click();
  await expect(panes).toHaveCount(0);
  await expect.poll(async () => (await box(page, '.page-area')).height).toBe(paper);

  // A clip that is put on opens the oscilloscope, because that is where its wave is.
  await lab.example('led');
  await expect(panes).toHaveCount(0);
  await lab.canvas.focus();
  await page.keyboard.press('1');
  await lab.click([8, 0]);
  await expect(page.getByRole('img', { name: 'Oscilloscope screen' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Channel 1 is on/ })).toBeVisible();
  await page.getByRole('button', { name: 'Close the drawer' }).click();
  await expect(panes).toHaveCount(0);

  // The status bar leads to the warnings.
  await page.locator('[data-status=warnings]').click();
  await expect(page.locator('#drawer-warnings')).toBeVisible();
});

test('the card of a picked part: its values, and its pins with what they carry', async ({ lab, page }) => {
  const card = page.locator('.inspector');
  await expect(card).toBeHidden();
  await lab.example('led');
  await lab.click([5, 0]);
  await expect(card).toBeVisible();
  await expect(card.locator('h2')).toHaveText('R1 · Resistor');
  const tab = (name: string) => card.getByRole('tab', { name, exact: true });
  await expect(tab('Values')).toHaveAttribute('aria-selected', 'true');

  // A new name shows in the card's title at once.
  await page.getByLabel('Name', { exact: true }).fill('Rled');
  await page.keyboard.press('Enter');
  await expect(card.locator('h2')).toHaveText('Rled · Resistor');
  // In the field Ctrl+Z belongs to the typing; on the page it takes the new name back.
  await lab.canvas.focus();
  await page.keyboard.press('Control+z');
  await expect(card.locator('h2')).toHaveText('R1 · Resistor');

  // Pins: what each one is joined to, and with the power on what it carries.
  await tab('Pins').click();
  const rows = card.locator('.pins tbody tr');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('V1');
  await expect(rows.first().locator('.figure').first()).toBeHidden();
  await lab.power(true);
  await expect(rows.first().locator('.figure').first()).toHaveText('9.00 V');
  await expect(rows.nth(1).locator('.figure').nth(1)).toHaveText(/mA$/);
});

test('the card of a picked part: its data sheet, and folding it', async ({ lab, page }) => {
  const card = page.locator('.inspector');
  const tab = (name: string) => card.getByRole('tab', { name, exact: true });
  await lab.example('led');
  await lab.click([5, 0]);
  await tab('Pins').click();

  // Datasheet: facts under headings, each with its source, and how far we checked the part. The tab stays for the next part.
  await tab('Pins').focus();
  await page.keyboard.press('ArrowRight');
  await expect(tab('Datasheet')).toHaveAttribute('aria-selected', 'true');
  await expect(tab('Datasheet')).toBeFocused();
  await lab.click([10, 4]);
  await expect(card.locator('h2')).toHaveText('LED1 · LED');
  await expect(tab('Datasheet')).toHaveAttribute('aria-selected', 'true');
  const sheet = card.getByRole('tabpanel', { name: 'Datasheet' });
  expect(await sheet.locator('.facts > div').count()).toBeGreaterThan(2);
  await expect(sheet.locator('.facts.limits')).toContainText('30 mA');
  const sources = await sheet.locator('.sources li').count();
  expect(sources).toBeGreaterThan(0);
  const marks = await sheet.locator('.facts sup').allTextContents();
  expect(marks.length).toBeGreaterThan(0);
  expect(marks.every((m) => Number(m) >= 1 && Number(m) <= sources)).toBe(true);
  await expect(sheet).toContainText('How sure are we?');

  // Folded to its title, the card frees the drawing under it; it stays folded for the next part.
  const tall = (await box(page, '.inspector')).height;
  await card.getByRole('button', { name: 'Fold the card to its title' }).click();
  await expect(tab('Datasheet')).toBeHidden();
  await expect(card.locator('h2')).toHaveText('LED1 · LED');
  expect((await box(page, '.inspector')).height).toBeLessThan(tall / 3);
  await lab.click([5, 0]);
  await expect(card.locator('h2')).toHaveText('R1 · Resistor');
  await expect(tab('Datasheet')).toBeHidden();
  await card.getByRole('button', { name: 'Open the card' }).click();
  await expect(tab('Datasheet')).toBeVisible();
});

test('the card of a picked part lies inside the drawing, leads to the Library, and closes', async ({ lab, page }) => {
  const card = page.locator('.inspector');
  await lab.example('led');
  // The card lies inside the drawing, whole, also with its longest tab.
  await lab.click([10, 4]);
  await expect(card.locator('h2')).toHaveText('LED1 · LED');
  await card.getByRole('tab', { name: 'Datasheet', exact: true }).click();
  // What is picked is never under its own card, however tall that gets: the page moves it out.
  await expect
    .poll(async () => {
      const [at, own] = [await lab.at([10, 4]), await box(page, '.inspector')];
      return at.x < own.x || at.y < own.y;
    })
    .toBe(true);
  const [around, own] = [await box(page, '.views'), await box(page, '.inspector')];
  expect(own.x).toBeGreaterThanOrEqual(around.x);
  expect(own.y).toBeGreaterThanOrEqual(around.y);
  expect(own.x + own.width).toBeLessThanOrEqual(around.x + around.width);
  expect(own.y + own.height).toBeLessThanOrEqual(around.y + around.height);

  // From the card to the same part in the Library.
  await card.getByRole('button', { name: 'Show in Library' }).click();
  await expect(lab.screen('Library')).toHaveAttribute('aria-current', 'page');
  await lab.screen('Design').click();
  await expect(card.locator('h2')).toHaveText('LED1 · LED');

  // Closed with its button, it lets go of the part.
  await card.getByRole('button', { name: 'Close the card' }).click();
  await expect(card).toBeHidden();
  await lab.click([10, 4]);
  await expect(card).toBeVisible();
  await lab.canvas.focus();
  await page.keyboard.press('Escape');
  await expect(card).toBeHidden();
});

test('the status bar says what the simulation does, how large the page is and whether the work is saved', async ({ lab, page }) => {
  const status = page.locator('.status');
  await expect(status.locator('.run-state')).toHaveText('Stopped');
  await expect(status.locator('.status-counts')).toHaveText('Empty page');
  await lab.example('led');
  await expect(status.locator('.status-counts')).toHaveText('4 parts and 4 wires');
  await lab.power(true);
  await expect(status.locator('.run-state')).toHaveText('Running');
  await expect(page.getByRole('switch', { name: 'Power' })).toHaveText('Stop');
  await lab.command('pause').click();
  await expect(status.locator('.run-state')).toHaveText('Paused');
  await lab.power(false);
  await expect(page.getByRole('switch', { name: 'Power' })).toHaveText('Run');

  const zoom = page.locator('[data-status=zoom]');
  const before = await zoom.textContent();
  await lab.command('zoom-in').click();
  await expect(zoom).not.toHaveText(before ?? '');
  await zoom.click();
  await expect(zoom).toHaveText(before ?? '');

  // The sound of buzzers is off until it is asked for, and the choice is kept.
  const sound = page.locator('[data-command=sound]');
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  await sound.click();
  await expect(sound).toHaveAttribute('aria-pressed', 'true');
  await expect(sound).toHaveText('Sound on');
  await page.reload();
  await expect(page.locator('[data-command=sound]')).toHaveAttribute('aria-pressed', 'true');

  await lab.place('resistor', [0, 0]);
  await expect(page.locator('.status-saved')).toHaveText('Not saved');
  await page.keyboard.press('Control+s');
  await page.getByRole('dialog').getByLabel('Name').fill('Kept');
  await page.keyboard.press('Enter');
  await expect(page.locator('.status-saved')).toHaveText('Saved');
});

test('every screen is one click away in the rail, and one key', async ({ lab, page }) => {
  await expect(page.locator('.screens button')).toHaveText(['Design', 'Library', 'Code', 'Learn', 'Ask']);
  await expect(lab.screen('Design')).toHaveAttribute('aria-current', 'page');
  await page.keyboard.press('Control+4');
  await expect(lab.screen('Learn')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('.learn h1')).toBeFocused();
  await page.keyboard.press('Control+1');
  await expect(lab.canvas).toBeFocused();
  // Upload leads to the Code screen, and says what is missing when no board is plugged in.
  await page.locator('[data-top=upload]').click();
  await expect(lab.screen('Code')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('.message')).toContainText('plug in a board');

  // The zoom belongs to the schematic and is not shown on another screen. The warnings lead back to the Design screen.
  await expect(page.locator('[data-status=zoom]')).toBeHidden();
  await page.locator('[data-status=warnings]').click();
  await expect(lab.screen('Design')).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('#drawer-warnings')).toBeVisible();
  await expect(page.locator('[data-status=zoom]')).toBeVisible();
});
