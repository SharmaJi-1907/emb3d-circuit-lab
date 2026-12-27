import { expect, test } from './lab.ts';

test('build a circuit with the mouse, switch it on, change a value, and undo everything', async ({ lab, page }) => {
  await lab.buildLedCircuit();
  await lab.power(true);
  await lab.click([2, 0]);
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('LED1');
  await expect(lab.reading('glow')).toHaveText(/^[5-9]\d%$/);
  // The light is really painted: red, round the LED.
  await expect.poll(async () => (await lab.paint([2.4, 1]))[0]).toBeGreaterThan(150);

  await lab.click([-3, -4]);
  const ohms = page.getByLabel('Resistance');
  await expect(lab.reading('amps')).toHaveText('6.93 mA');
  await ohms.fill('4k7');
  await expect(lab.reading('amps')).toHaveText('6.93 mA');
  await ohms.press('Enter');
  await expect(ohms).toHaveValue('4.7k');
  await expect(lab.reading('amps')).toHaveText('1.49 mA');
  await ohms.fill('5G');
  await ohms.press('Enter');
  await expect(page.getByRole('alert')).toHaveText('Resistance must be from 10 mΩ to 1 GΩ.');
  await ohms.press('Escape');
  await expect(ohms).toHaveValue('4.7k');

  await lab.canvas.focus();
  for (let i = 0; i < 9; i++) await page.keyboard.press('Control+z');
  await lab.counts(0, 0);
  await expect(lab.command('undo')).toHaveAttribute('aria-disabled', 'true');
  for (let i = 0; i < 9; i++) await page.keyboard.press('Control+Shift+Z');
  await lab.counts(4, 4);
  await expect(lab.command('redo')).toHaveAttribute('aria-disabled', 'true');
});

test('drag a part out of the list; a pin put down on a pin is joined to it', async ({ lab, page }) => {
  await lab.place('resistor', [0, 0]);
  const from = (await lab.part('capacitor').boundingBox())!;
  await page.mouse.move(from.x + 30, from.y + 20);
  await page.mouse.down();
  await lab.point([4, 0], 8);
  await expect(page.locator('.pointer-note')).toHaveText('Will be joined here');
  await page.mouse.up();
  await lab.counts(2, 1);
  // The card of the capacitor that was dropped: its pins are behind a tab.
  await page.locator('[data-card=pins]').click();
  await expect(page.getByRole('row', { name: /^1\b.*R1 pin 2/ })).toBeVisible();
  // One step, the joining included.
  await page.keyboard.press('Control+z');
  await lab.counts(1, 0);
});

test('a drag is one undo step, and Esc puts everything back', async ({ lab, page }) => {
  await lab.place('resistor', [0, 0]);
  await lab.place('resistor', [0, 4]);
  await lab.drag([2, 0], [2, 4]);
  await lab.counts(2, 1);

  await lab.point([0, 0]);
  await page.mouse.down();
  await lab.point([-6, -3], 8);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await lab.click([0, 0]);
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('R1');

  await lab.drag([0, 0], [-6, -3]);
  await lab.click([-6, -3]);
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('R1');
  await page.keyboard.press('Control+z');
  await lab.click([0, 0]);
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('R1');

  // Half a wire, then Esc: nothing is left of it.
  await lab.click([-2, 0]);
  await lab.click([-6, 0]);
  await page.keyboard.press('Escape');
  await expect(lab.canvas).toHaveAttribute('data-mode', 'idle');
  await lab.counts(2, 1);
});

test('wires: corners, a junction in the middle of a wire, and a loose end', async ({ lab, page }) => {
  await lab.place('resistor', [0, 0]);
  await lab.place('resistor', [0, 6]);
  await page.keyboard.press('w');
  await lab.click([2, 0]);
  await lab.click([8, 0]);
  await lab.click([8, 6]);
  await expect(lab.canvas).toHaveAttribute('data-mode', 'wire');
  await lab.point([2, 6]);
  await expect(page.locator('.pointer-note')).toHaveText('Join to R2 pin 2');
  await lab.click([2, 6]);
  await lab.counts(2, 1);
  // The card of the part that was placed last lies over this corner of the page: Esc puts it away.
  await page.keyboard.press('Escape');
  await expect(page.locator('.inspector')).toBeHidden();
  // From the middle of that wire to empty paper.
  await lab.drag([8, 3], [12, 3]);
  await lab.counts(2, 3);
  await lab.click([10, 3]);
  await expect(page.locator('.inspector h2')).toHaveText('Wire');
  await expect(page.locator('.inspector')).toContainText('R1 pin 2');
  await page.keyboard.press('Delete');
  await lab.counts(2, 1);
});

test('pick with a rubber band, copy, paste, cut, duplicate, turn and pick everything', async ({ lab, page }) => {
  await lab.place('resistor', [0, 0]);
  await lab.place('capacitor', [0, 4]);
  await lab.drag([2, 0], [2, 4]);
  await lab.drag([-4, -3], [5, 7]);
  await expect(page.locator('.inspector')).toContainText('2 parts and 1 wire.');
  await page.keyboard.press('Control+c');
  await lab.point([-10, 0]);
  await page.keyboard.press('Control+v');
  await lab.counts(4, 2);
  await page.keyboard.press('Control+x');
  await lab.counts(2, 1);
  await page.keyboard.press('Control+v');
  await lab.counts(4, 2);
  await page.keyboard.press('Control+d');
  await lab.counts(6, 3);
  await page.keyboard.press('Control+a');
  await expect(page.locator('.inspector')).toContainText('6 parts and 3 wires.');
  await page.keyboard.press('r');
  await page.keyboard.press('m');
  await expect(lab.command('undo')).not.toHaveAttribute('aria-disabled');
  await page.keyboard.press('Delete');
  await lab.counts(0, 0);
});

test('zoom keeps the place under the pointer; Space and drag moves the page', async ({ lab, page }) => {
  await lab.place('resistor', [0, 0]);
  const before = await lab.at([2, 0]);
  await page.mouse.move(before.x, before.y);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -200);
  await page.keyboard.up('Control');
  await expect.poll(async () => (await lab.at([0, 0])).x).toBeLessThan(before.x - 60);
  const after = await lab.at([2, 0]);
  expect(Math.abs(after.x - before.x)).toBeLessThan(1);
  expect(Math.abs(after.y - before.y)).toBeLessThan(1);

  await lab.canvas.focus();
  // Without the card of the resistor, which lies over that corner of the page.
  await page.keyboard.press('Escape');
  await expect(page.locator('.inspector')).toBeHidden();
  await page.keyboard.down('Space');
  await lab.drag([6, 3], [8, 3]);
  await page.keyboard.up('Space');
  expect((await lab.at([2, 0])).x).toBeGreaterThan(after.x + 20);
  await lab.counts(1, 0);
  await page.keyboard.press('f');
  await expect.poll(async () => Math.abs((await lab.at([0, 0])).x - before.x)).toBeLessThan(400);
});

test('build and use a circuit with the keyboard alone', async ({ lab, page }) => {
  const key = (...keys: string[]): Promise<void> => keys.reduce((p, k) => p.then(() => page.keyboard.press(k)), Promise.resolve());
  const times = (k: string, n: number): string[] => Array.from({ length: n }, () => k);
  await key('/');
  await page.keyboard.type('battery');
  await key('Enter', ...times('ArrowLeft', 6), 'Enter');
  await lab.counts(1, 0);
  await key('/');
  await page.keyboard.type('resistor');
  await key('Enter', 'r', ...times('ArrowRight', 2), 'Enter');
  await key('/');
  await page.keyboard.type('ground');
  await key('Enter', ...times('ArrowDown', 5), ...times('ArrowLeft', 6), 'Enter');
  await lab.counts(3, 0);
  // Battery + to R1 1, battery − to R1 2, ground to battery −. N walks from pin to pin.
  await key('n', 'w', 'Enter', 'n', 'n', 'Enter');
  await lab.counts(3, 1);
  await expect(page.locator('[aria-live]')).toContainText('Joined to R1 pin 1');
  await key('n', 'w', 'Enter', 'Shift+N', 'Shift+N', 'Enter');
  await lab.counts(3, 2);
  await key('n', 'n', 'n', 'w', 'Enter', 'n', 'n', 'Enter');
  await lab.counts(3, 3);
  await key('p', 'l');
  await expect(page.locator('.text-list')).toContainText('R1 Resistor, 1 kΩ');
  await expect(page.locator('.text-list')).toContainText('Pin 1: joined to V1 +');
  await expect(page.locator('.text-list')).toContainText('GND: joined to V1 − and R1 pin 2');
  await page.locator('.text-list [data-id]', { hasText: 'R1' }).press('Enter');
  await expect(lab.reading('volts')).toHaveText('9.00 V');
});
