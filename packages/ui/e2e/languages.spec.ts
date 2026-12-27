import type { Page } from '@playwright/test';
import { expect, test } from './lab.ts';

const shot = (page: Page, name: string): Promise<Buffer> => page.screenshot({ path: `${process.env.ANU_SHOTS ?? 'test-results/shots'}/${name}.png` });
const dialog = (page: Page) => page.getByRole('dialog');
const verdict = (page: Page) => page.locator('.results .verdict').first();
const language = (page: Page, id: string) => dialog(page).locator(`[data-language="${id}"]`);
const pretend = (page: Page, mood: object): Promise<void> => page.evaluate((m) => window.anuHost.code.pretend(m), mood);
const PICO = { id: 'ttyACM0', name: 'Raspberry Pi Pico (ttyACM0)', board: null };
const DRIVE = { id: 'drive-0123456789abcdef', name: 'Raspberry Pi Pico, waiting for a program (drive RPI-RP2)', board: 'arduino:mbed_rp2040:pico', drive: true };

test('a new program in another language: what the board cannot run says why, the template works, and Undo brings the old code back', async ({ lab, page }) => {
  await lab.openCode();
  const now = lab.command('program-new');
  await expect(now).toHaveText('Arduino C++');
  await now.click();
  await expect(language(page, 'arduino').getByRole('radio')).toBeChecked();
  for (const id of ['c', 'cpp', 'asm']) await expect(language(page, id).getByRole('radio')).toBeEnabled();
  await expect(language(page, 'python').getByRole('radio')).toBeDisabled();
  await expect(language(page, 'python')).toContainText('too small for MicroPython');
  await expect(language(page, 'rust').getByRole('radio')).toBeDisabled();
  await expect(language(page, 'rust')).toContainText('Not possible yet.');
  await shot(page, 'languages');

  // With the keys alone.
  await page.keyboard.press('ArrowDown');
  await expect(language(page, 'cpp').getByRole('radio')).toBeChecked();
  await language(page, 'asm').click();
  await dialog(page).getByRole('button', { name: 'Make it' }).click();
  await expect(now).toHaveText('Assembly');
  await expect(page.getByRole('tab', { name: 'main.S' })).toBeVisible();
  await expect(lab.code).toContainText('sbi DDRB, LIGHT');
  await shot(page, 'language-assembly');
  await lab.command('build').click();
  await expect(verdict(page)).toHaveText('Built. No problems found');

  // Another board, which this program is not for: the build says so in words.
  await page.locator('#code-board').selectOption('arduino:mbed_rp2040:pico');
  await lab.command('build').click();
  await expect(page.locator('.results')).toContainText('assembly only for boards with an AVR chip');
  await page.locator('#code-board').selectOption('arduino:avr:uno');

  await lab.command('undo').click();
  await expect(now).toHaveText('Arduino C++');
  await expect(page.getByRole('tab', { name: 'sketch.ino' })).toBeVisible();
  await expect(lab.code).toContainText('digitalWrite(LED_BUILTIN, HIGH);');
});

test('a Python project is there with its text when the Code screen is opened for the first time', async ({ lab, page }) => {
  await lab.example('pico-blink');
  await lab.openCode();
  await expect(page.getByRole('tab', { name: 'main.py' })).toHaveAttribute('aria-selected', 'true');
  await expect(lab.code).toContainText('led.toggle()');
  await expect(lab.command('program-new')).toHaveText('MicroPython');
  await lab.writeCode('print("mine")\n');
  await expect(lab.code).toContainText('print("mine")');
  await lab.command('undo').click();
  await expect(lab.code).toContainText('led.toggle()');
});

/** A new MicroPython program for the Pico, with a pretend one plugged in. */
async function python(lab: import('./lab.ts').Lab, page: Page): Promise<void> {
  await lab.openCode();
  await pretend(page, { ports: [PICO] });
  await page.locator('#code-board').selectOption('arduino:mbed_rp2040:pico');
  await lab.command('program-new').click();
  await language(page, 'python').click();
  await dialog(page).getByRole('button', { name: 'Make it' }).click();
  await expect(page.getByRole('tab', { name: 'main.py' })).toBeVisible();
}

test('Python on a real board: run it, stop it, keep it, and an error leads to its line', async ({ lab, page }) => {
  await python(lab, page);
  // Nothing is built, and nothing can be stopped line by line.
  await expect(lab.command('build')).toHaveAttribute('aria-disabled', 'true');
  await expect(page.locator('[data-command="debug"]')).toBeHidden();

  await lab.writeCode('print("hello from the Pico")\nwhile True:\n    pass\n');
  await lab.command('python-run').click();
  await expect(page.locator('.serial-out')).toContainText('hello from the Pico');
  await expect(page.locator('.results')).toContainText('not yet with a real board');
  await shot(page, 'python-running');
  // The bar has its most buttons now. They stay apart, and inside the window.
  const boxes = await page.locator('.code-tools > :visible').evaluateAll((all) => all.map((el) => el.getBoundingClientRect()).filter((b) => b.width > 0).map(({ left, right, top, bottom }) => ({ left, right, top, bottom })));
  const width = await page.evaluate(() => innerWidth);
  boxes.forEach((a, i) => {
    expect(a.right).toBeLessThanOrEqual(width);
    for (const b of boxes.slice(i + 1)) expect(a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1).toBe(true);
  });
  await lab.command('python-stop').click();
  await expect(page.locator('.serial-out')).toContainText('>>>');

  await lab.writeCode('print("one")\nnobody()\n');
  await lab.command('upload').click();
  const problem = page.locator('.problems li');
  await expect(problem).toContainText('main.py, line 2');
  await expect(problem).toContainText('The name nobody is not known here.');
  await shot(page, 'python-error');
  await problem.getByRole('button').click();
  await expect(page.locator('.cm-lineNumbers .cm-activeLineGutter')).toHaveText('2');
});

test('MicroPython is put on a board only after its size and what is lost were shown', async ({ lab, page }) => {
  await python(lab, page);
  await lab.command('firmware').click();
  await expect(dialog(page)).toContainText('to download from micropython.org. It takes the place of everything that is on the board now.');
  await expect(dialog(page)).toContainText('not yet with a real board');
  const go = dialog(page).getByRole('button', { name: 'Download and install' });
  // The Pico is there as a port, and not yet as a drive.
  await expect(page.locator('#firmware-place')).toContainText('No drive found yet');
  await expect(go).toHaveAttribute('disabled', '');
  await shot(page, 'firmware');

  await pretend(page, { ports: [DRIVE], pace: 200 });
  await expect(page.locator('#firmware-place')).toContainText('waiting for a program');
  await go.click();
  await expect(dialog(page).locator('.busy')).toContainText('Do not unplug it.');
  // It cannot be left half-way.
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page).locator('.verdict')).toContainText('MicroPython is on the board.');
  await dialog(page).getByRole('button', { name: 'Close' }).click();
  await expect(dialog(page)).toHaveCount(0);
});
