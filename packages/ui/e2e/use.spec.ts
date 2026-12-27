import type { Page } from '@playwright/test';
import { expect, test } from './lab.ts';

const stored = (page: Page, key: string): Promise<string | null> => page.evaluate((k) => localStorage.getItem(k), key);
const dialog = (page: Page) => page.getByRole('dialog');

test('save, reopen, and save again without a question', async ({ lab, page }) => {
  await lab.buildLedCircuit();
  await expect(page.locator('.unsaved')).toHaveText('● Not saved');
  await page.keyboard.press('Control+s');
  await dialog(page).getByLabel('Name').fill('My lamp');
  await page.keyboard.press('Enter');
  await expect(page.locator('.project-name')).toHaveText('My lamp');
  await expect(page.locator('.unsaved')).toHaveText('');
  await lab.click([-3, -4]);
  await page.keyboard.press('Delete');
  await page.keyboard.press('Control+z');
  await expect(page.locator('.unsaved')).toHaveText('');

  await page.reload();
  await lab.counts(0, 0);
  await page.keyboard.press('Control+o');
  await dialog(page).getByRole('button', { name: 'My lamp' }).click();
  await lab.counts(4, 4);
  await page.keyboard.press('f');
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+d');
  await page.keyboard.press('Control+s');
  await expect(page.locator('.message')).toHaveText('Saved in “My lamp”.');
  await expect(dialog(page)).toHaveCount(0);
});

test('work that was not saved comes back after a crash', async ({ lab, page }) => {
  await lab.place('resistor', [0, 0]);
  await expect.poll(() => stored(page, 'anu:autosave:(never saved)')).toContain('resistor');
  await page.reload();
  await expect(dialog(page)).toContainText('Do you want that work back?');
  await dialog(page).getByRole('button', { name: 'Yes, bring it back' }).click();
  await lab.counts(1, 0);
  await expect(page.locator('.unsaved')).toHaveText('● Not saved');
  // Thrown away, it does not come back.
  await page.reload();
  await dialog(page).getByRole('button', { name: 'No, throw it away' }).click();
  await expect.poll(() => stored(page, 'anu:autosave:(never saved)')).toBeNull();
  await lab.counts(0, 0);
});

test('a value that is still being typed is saved too', async ({ lab, page }) => {
  await lab.place('resistor', [0, 0]);
  await lab.click([0, 0]);
  await page.getByLabel('Resistance').fill('4k7');
  await page.keyboard.press('Control+s');
  await dialog(page).getByLabel('Name').fill('Typed');
  await page.keyboard.press('Enter');
  await expect(page.locator('.message')).toHaveText('Saved in “Typed”.');
  expect(await stored(page, 'anu:project:Typed')).toContain('4700');
  // The same when the window is closed: it asks, because there is new work.
  await page.getByLabel('Resistance').fill('330');
  await page.evaluate(() => void window.anuHost.requestClose());
  await expect(dialog(page)).toContainText('Save your work?');
});

test('closing asks about unsaved work', async ({ lab, page }) => {
  const close = (): Promise<{ answer: Promise<boolean> }> => page.evaluateHandle(() => ({ answer: window.anuHost.requestClose() })) as never;
  const answer = async (button: string): Promise<boolean> => {
    const handle = await close();
    await dialog(page).getByRole('button', { name: button, exact: true }).click();
    return page.evaluate((h) => h.answer, handle);
  };
  // An untouched example is nobody's work.
  await lab.example('led');
  expect(await page.evaluate(() => window.anuHost.requestClose())).toBe(true);
  await page.keyboard.press('Control+a');
  await page.keyboard.press('r');
  expect(await answer('Cancel')).toBe(false);
  expect(await answer('Don’t save')).toBe(true);
});

test('a project changed on disk is not overwritten without asking', async ({ lab, page }) => {
  await lab.place('resistor', [0, 0]);
  await page.keyboard.press('Control+s');
  await dialog(page).getByLabel('Name').fill('Shared');
  await page.keyboard.press('Enter');
  await expect(page.locator('.project-name')).toHaveText('Shared');
  await page.evaluate(() => localStorage.setItem('anu:project:Shared', JSON.stringify({ 'anu.json': 'theirs' })));
  await lab.canvas.focus();
  await page.keyboard.press('r');
  await page.keyboard.press('Control+s');
  await dialog(page).getByRole('button', { name: 'Cancel' }).click();
  expect(await stored(page, 'anu:project:Shared')).toContain('theirs');
  await page.keyboard.press('Control+s');
  await dialog(page).getByRole('button', { name: 'Replace it with mine' }).click();
  await expect.poll(() => stored(page, 'anu:project:Shared')).toContain('resistor');
});

test('a damaged project says what was left out; a newer one is read only', async ({ lab, page }) => {
  await page.evaluate(() => {
    const head = { format: 'anu-project', formatVersion: 1, minReaderVersion: 1, id: 'p1', name: 'x' };
    const parts = [{ id: 'a', type: 'resistor', label: 'R1', x: 0, y: 0, turn: 0, mirror: false, props: { ohms: -4 } }, { id: 'b', type: 'flux', label: '<img src=x>', x: 6, y: 0 }];
    const body = { formatVersion: 1, minReaderVersion: 1, parts, wires: [{ id: 'w', a: { part: 'a', pin: '9' }, b: { part: 'a', pin: '1' }, bends: [] }] };
    const save = (name: string, version: number): void =>
      localStorage.setItem(`anu:project:${name}`, JSON.stringify({ 'anu.json': JSON.stringify({ ...head, minReaderVersion: version, formatVersion: version }), 'circuit.json': JSON.stringify(body) }));
    save('Broken', 1);
    save('Newer', 9);
  });
  await lab.command('open').click();
  await dialog(page).getByRole('button', { name: 'Broken' }).click();
  await expect(dialog(page)).toContainText('R1: Resistance was not usable');
  await expect(dialog(page)).toContainText('<img src=x> is a kind of part');
  await expect(dialog(page)).toContainText('A wire that led nowhere');
  await page.keyboard.press('Enter');
  await lab.counts(2, 0);

  await lab.command('open').click();
  await dialog(page).getByRole('button', { name: 'Newer' }).click();
  await expect(dialog(page)).toContainText('Made by a newer Anu');
  await page.keyboard.press('Enter');
  await expect(page.locator('.unsaved')).toHaveText('Read only');
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Delete');
  await expect(page.locator('.message')).toContainText('can only be looked at');
  await lab.counts(2, 0);
  await expect(lab.command('save')).toHaveAttribute('aria-disabled', 'true');
});

test('the palette finds parts and commands', async ({ lab, page }) => {
  await page.keyboard.press('Control+k');
  await page.keyboard.type('lamp');
  await expect(dialog(page).getByRole('option').first()).toContainText('LED');
  await page.keyboard.press('Enter');
  await expect(lab.canvas).toHaveAttribute('data-mode', 'place');
  await lab.click([0, 0]);
  await lab.counts(1, 0);
  await page.keyboard.press('Control+k');
  await page.keyboard.type('colours');
  await page.keyboard.press('Enter');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.keyboard.press('?');
  await expect(dialog(page)).toContainText('Go to the next pin');
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
});

test('measure: volts beside the pointer, clips, the oscilloscope and a warning', async ({ lab, page }) => {
  await lab.example('divider');
  await expect(page.getByRole('button', { name: /Channel 1 is on V1 \+/ })).toBeVisible();
  await lab.power(true);
  await lab.point([4, 0]);
  await expect(page.locator('.pointer-note')).toHaveText('9.00 V · 2.81 mA');
  await expect(page.locator('.channel-2 [data-reading=average]')).toHaveText('6.19 V');
  await lab.command('clip-2').click();
  await lab.click([4, 11]);
  await expect(page.locator('.channel-2 [data-reading=average]')).toHaveText('0 V');
  await lab.command('scope-auto').click();
  await expect(page.getByLabel('Channel 1, volts for each square')).toHaveValue('2');

  await lab.drawer('warnings');
  await expect(page.locator('.warnings')).toContainText('Nothing is wrong');
  await lab.click([0, 14]);
  await lab.click([0, 13]);
  await page.keyboard.press('Delete');
  await expect(page.locator('[data-code=no-ground]')).toContainText('Note');
  // The tab and the status bar count it too.
  await expect(page.locator('[data-drawer=warnings]')).toContainText('1');
  await expect(page.locator('[data-status=warnings]')).toHaveText('1 warning');
  await expect(page.locator('[aria-live]')).toContainText('There is no ground');
});

test('a warning picks its part', async ({ lab, page }) => {
  await lab.example('led');
  await lab.power(true);
  await lab.click([5, 0]);
  await page.getByLabel('Resistance').fill('10');
  await page.keyboard.press('Enter');
  // Something dangerous opens the drawer by itself.
  await expect(page.locator('#drawer-warnings')).toBeVisible();
  await page.getByRole('button', { name: /Danger, LED1/ }).click();
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('LED1');
});

test('pause, reset and speed', async ({ lab, page }) => {
  await lab.example('led');
  await lab.power(true);
  const time = page.locator('.time');
  await expect(time).toHaveText(/^0\.[3-9]\d s$/);
  await lab.command('pause').click();
  await expect(lab.command('pause')).toHaveAttribute('aria-pressed', 'true');
  await lab.command('reset').click();
  await expect(time).toHaveText('0.00 s');
  await page.getByLabel('Speed').selectOption('10');
  await lab.command('pause').click();
  await expect(time).toHaveText(/^[2-9]\.\d+ s$/);
  await expect(page.locator('.slow')).toHaveText('Running at 40 % of the chosen speed');
  await page.getByLabel('Speed').selectOption('1');
  await expect(page.locator('.slow')).toBeHidden();
  await lab.power(false);
  await expect(time).toHaveText('—');
  await expect(page.locator('.legend')).toBeHidden();
});

test('switches, buttons and sliders are used with a click and moved with a drag', async ({ lab, page }) => {
  await lab.example('button');
  await lab.power(true);
  await lab.click([15, 4]);
  await expect(lab.reading('glow')).toHaveText('0%');
  // Held down, the button joins its pins.
  await lab.point([4, -0.2]);
  await expect(page.locator('.pointer-note')).toHaveText('Hold to press');
  await page.mouse.down();
  await expect(lab.reading('glow')).toHaveText(/^[5-9]\d%$/);
  await page.mouse.up();
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('S1');
  await expect(lab.reading('amps')).toHaveText('0 A');
  // The same with the keyboard.
  await page.keyboard.down('Enter');
  await expect(lab.reading('amps')).toHaveText(/mA$/);
  await page.keyboard.up('Enter');
  await expect(lab.reading('amps')).toHaveText('0 A');

  await lab.command('zoom-out').click();
  await lab.command('zoom-out').click();
  await lab.place('switch', [4, -5]);
  const on = page.getByLabel('On', { exact: true });
  await lab.click([4, -5]);
  await expect(on).toBeChecked();
  await lab.drag([4, -5], [6, -5]);
  await expect(on).toBeChecked();
  await lab.click([6, -5]);
  await expect(on).not.toBeChecked();

  await lab.place('potentiometer', [12, -5]);
  await lab.click([12, -5]);
  const slider = page.getByRole('slider');
  await expect(slider).toBeFocused();
  // The slider stands beside the part it moves, never over it.
  const [knob, popup] = [await lab.at([12, -5]), (await page.locator('.slider-popup').boundingBox())!];
  expect(knob.x < popup.x || knob.x > popup.x + popup.width || knob.y < popup.y || knob.y > popup.y + popup.height).toBe(true);
  await page.keyboard.press('End');
  await expect(page.getByLabel('Position', { exact: true })).toHaveValue('100');
  await page.keyboard.press('Home');
  await expect(page.locator('.slider-popup output')).toHaveText('0%');
  await page.keyboard.press('Escape');
  await expect(slider).toBeHidden();
  await expect(lab.canvas).toBeFocused();
});

test('with the real simulator: an LED lights, and the oscilloscope measures a wave', async ({ lab, page }) => {
  await lab.open('real');
  await lab.example('led');
  await lab.power(true);
  await lab.click([10, 4]);
  await expect(lab.reading('amps')).toHaveText(/^1\d\.\d mA$/);
  await expect(lab.reading('glow')).not.toHaveText('0%');
  await lab.command('new').click();
  await lab.example('wave');
  await lab.power(true);
  await expect(page.locator('.channel-1 [data-reading=hertz]')).toHaveText(/^(199|200|201) Hz$/);
  await expect(page.locator('.channel-2 [data-reading=hertz]')).toHaveText(/^(199|200|201) Hz$/);
  await lab.command('scope-auto').click();
  await expect(page.getByLabel('Channel 1, volts for each square')).toHaveValue('1');
  // On a screen that is far too slow it says so, and one press of Auto still finds the wave.
  await page.getByLabel('Time/div').selectOption('1');
  await expect(page.locator('.channel-1 [data-reading=hertz]')).toHaveText('Too fast', { timeout: 15_000 });
  await lab.command('scope-auto').click();
  await expect(page.locator('.channel-1 [data-reading=hertz]')).toHaveText(/^(199|200|201) Hz$/);
  await expect(page.getByLabel('Time/div')).toHaveValue('0.002');
});

test('when the simulator crashes, the window says so and goes on by itself', async ({ lab, page }) => {
  await lab.example('led');
  await lab.power(true);
  await lab.click([5, 0]);
  await expect(lab.reading('amps')).toHaveText('14.6 mA');
  await page.workers()[0]!.evaluate(() => void setTimeout(() => {
    throw new Error('crash');
  }));
  await expect(page.locator('[aria-live]')).toContainText('The simulator stopped. Starting it again');
  await expect(page.locator('.warnings')).toContainText('Nothing is wrong');
  await expect(lab.reading('amps')).toHaveText('14.6 mA');
});

test('a question that was just answered never swallows the next one', async ({ lab, page }) => {
  await lab.buildLedCircuit();
  await lab.command('new').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  // Cancel, and ask again before the browser has drawn another frame.
  await page.evaluate(async () => {
    const button = (text: string): HTMLElement => [...document.querySelectorAll<HTMLElement>('dialog[open] button')].find((b) => b.textContent === text)!;
    button('Cancel').click();
    for (let i = 0; i < 50; i++) await null; // promises go on, but nothing is drawn
    document.querySelector<HTMLElement>('[data-command="new"]')!.click();
  });
  await expect(page.getByRole('button', { name: 'Don’t save' })).toBeVisible();
});
